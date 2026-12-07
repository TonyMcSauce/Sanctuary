-- Sanctuary initial schema.
--
-- Identity model: Firebase Authentication is the identity provider. Supabase
-- verifies the Firebase ID token (Third-party auth integration) and exposes its
-- claims through auth.jwt(). A Firebase UID is a string, not a uuid, so every
-- owner_id is TEXT and compared with auth.jwt() ->> 'sub'. auth.uid() must NOT
-- be used because it casts to uuid.
--
-- Every user-owned row carries owner_id, and Row Level Security guarantees
-- a signed in user can only ever see and change their own rows.

-- gen_random_uuid() is built into Postgres 13+, so no extension is required.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- The verified Firebase UID of the caller, or null when unauthenticated.
create or replace function public.current_owner()
returns text
language sql
stable
as $$ select nullif(auth.jwt() ->> 'sub', '') $$;

-- Server side bookkeeping for sync: bump version and timestamp on every update.
create or replace function public.touch_row()
returns trigger
language plpgsql
as $$
begin
  new.version    := old.version + 1;
  new.updated_at := now();
  new.owner_id   := old.owner_id;   -- ownership can never be reassigned
  new.created_at := old.created_at;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- Common columns on synced entities:
--   id          client generated uuid, so records can be created offline
--   owner_id    Firebase UID, defaults to the caller's verified identity
--   version     incremented by the server on every update (conflict detection)
--   deleted_at  tombstone so deletions propagate to other devices
-- ---------------------------------------------------------------------------

-- Profile row, one per account. id is the Firebase UID.
create table public.users (
  id           text primary key default public.current_owner(),
  owner_id     text not null default public.current_owner(),
  email        text,
  display_name text,
  version      integer not null default 1,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  constraint users_id_is_owner check (id = owner_id)
);

create table public.user_preferences (
  id         uuid primary key default gen_random_uuid(),
  owner_id   text not null default public.current_owner(),
  theme      text not null default 'system' check (theme in ('system', 'light', 'dark')),
  accent     text not null default 'dusk',
  settings   jsonb not null default '{}'::jsonb,
  version    integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (owner_id)
);

create table public.folders (
  id         uuid primary key default gen_random_uuid(),
  owner_id   text not null default public.current_owner(),
  parent_id  uuid,
  name       text not null,
  scope      text not null default 'notes' check (scope in ('notes', 'library')),
  sort_order integer not null default 0,
  version    integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, owner_id),
  -- Composite keys stop a user linking their rows to someone else's rows.
  foreign key (parent_id, owner_id) references public.folders (id, owner_id) on delete cascade
);

create table public.notes (
  id            uuid primary key default gen_random_uuid(),
  owner_id      text not null default public.current_owner(),
  folder_id     uuid,
  title         text not null default '',
  body          text not null default '',
  body_format   text not null default 'html',
  plain_text    text not null default '',
  is_favourite  boolean not null default false,
  is_pinned     boolean not null default false,
  is_daily      boolean not null default false,
  daily_date    date,
  search        tsvector generated always as (
                  to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(plain_text, ''))
                ) stored,
  version       integer not null default 1,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  unique (id, owner_id),
  foreign key (folder_id, owner_id) references public.folders (id, owner_id) on delete set null (folder_id)
);

create table public.tags (
  id         uuid primary key default gen_random_uuid(),
  owner_id   text not null default public.current_owner(),
  name       text not null,
  colour     text,
  version    integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, owner_id)
);

create table public.note_tags (
  id         uuid primary key default gen_random_uuid(),
  owner_id   text not null default public.current_owner(),
  note_id    uuid not null,
  tag_id     uuid not null,
  version    integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (note_id, tag_id),
  foreign key (note_id, owner_id) references public.notes (id, owner_id) on delete cascade,
  foreign key (tag_id, owner_id) references public.tags (id, owner_id) on delete cascade
);

create table public.journal_entries (
  id          uuid primary key default gen_random_uuid(),
  owner_id    text not null default public.current_owner(),
  entry_date  date not null,
  title       text not null default '',
  body        text not null default '',
  body_format text not null default 'html',
  plain_text  text not null default '',
  mood        smallint check (mood between 1 and 5),
  is_private  boolean not null default false,
  version     integer not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  unique (id, owner_id)
);

create table public.tasks (
  id               uuid primary key default gen_random_uuid(),
  owner_id         text not null default public.current_owner(),
  title            text not null,
  description      text not null default '',
  status           text not null default 'open' check (status in ('open', 'done', 'archived')),
  priority         smallint not null default 0 check (priority between 0 and 3),
  category         text,
  tags             text[] not null default '{}',
  due_at           timestamptz,
  remind_at        timestamptz,
  recurrence       text,                 -- RFC 5545 RRULE string
  completed_at     timestamptz,
  note_id          uuid,
  journal_entry_id uuid,
  version          integer not null default 1,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  deleted_at       timestamptz,
  unique (id, owner_id),
  foreign key (note_id, owner_id) references public.notes (id, owner_id) on delete set null (note_id),
  foreign key (journal_entry_id, owner_id) references public.journal_entries (id, owner_id) on delete set null (journal_entry_id)
);

create table public.subtasks (
  id         uuid primary key default gen_random_uuid(),
  owner_id   text not null default public.current_owner(),
  task_id    uuid not null,
  title      text not null,
  is_done    boolean not null default false,
  sort_order integer not null default 0,
  version    integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (task_id, owner_id) references public.tasks (id, owner_id) on delete cascade
);

-- One row per account describing how the vault key is derived and wrapped.
-- Salts and wrapped keys only. No passphrase or plaintext key is ever stored.
create table public.vault_metadata (
  id                    uuid primary key default gen_random_uuid(),
  owner_id              text not null default public.current_owner(),
  kdf                   text not null check (kdf in ('argon2id', 'pbkdf2-sha256')),
  kdf_params            jsonb not null,
  salt                  text not null,
  wrapped_key           text not null,   -- vault key encrypted by the passphrase derived key
  wrapped_key_iv        text not null,
  recovery_wrapped_key  text,            -- vault key encrypted by the recovery key
  recovery_iv           text,
  format_version        integer not null default 1,
  version               integer not null default 1,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  deleted_at            timestamptz,
  unique (owner_id)
);

-- Everything inside the vault is ciphertext produced on the client.
-- Titles and types are encrypted too, so the server learns nothing about content.
create table public.vault_items (
  id         uuid primary key default gen_random_uuid(),
  owner_id   text not null default public.current_owner(),
  ciphertext text not null,              -- base64 AES-256-GCM output
  iv         text not null,              -- base64 96 bit nonce, unique per encryption
  format_version integer not null default 1,
  version    integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, owner_id)
);

create table public.files (
  id           uuid primary key default gen_random_uuid(),
  owner_id     text not null default public.current_owner(),
  folder_id    uuid,
  name         text not null,
  mime_type    text not null default 'application/octet-stream',
  size_bytes   bigint not null default 0 check (size_bytes >= 0),
  storage_path text,                     -- location in object storage
  is_encrypted boolean not null default false,
  tags         text[] not null default '{}',
  version      integer not null default 1,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  unique (id, owner_id),
  foreign key (folder_id, owner_id) references public.folders (id, owner_id) on delete set null (folder_id)
);

-- Per device sync cursor.
create table public.sync_metadata (
  id             uuid primary key default gen_random_uuid(),
  owner_id       text not null default public.current_owner(),
  device_id      text not null,
  last_synced_at timestamptz,
  cursor         jsonb not null default '{}'::jsonb,
  version        integer not null default 1,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz,
  unique (owner_id, device_id)
);

-- ---------------------------------------------------------------------------
-- Indexes (owner first, because every query is scoped by owner)
-- ---------------------------------------------------------------------------

create index folders_owner_parent_idx   on public.folders (owner_id, parent_id);
create index notes_owner_updated_idx    on public.notes (owner_id, updated_at desc);
create index notes_owner_folder_idx     on public.notes (owner_id, folder_id);
create index notes_owner_pinned_idx     on public.notes (owner_id) where is_pinned and deleted_at is null;
create unique index notes_daily_unique  on public.notes (owner_id, daily_date) where is_daily and deleted_at is null;
create index notes_search_idx           on public.notes using gin (search);
create index tags_owner_name_idx        on public.tags (owner_id, lower(name));
create index note_tags_owner_note_idx   on public.note_tags (owner_id, note_id);
create index note_tags_owner_tag_idx    on public.note_tags (owner_id, tag_id);
create index tasks_owner_status_due_idx on public.tasks (owner_id, status, due_at);
create index tasks_owner_updated_idx    on public.tasks (owner_id, updated_at desc);
create index tasks_tags_idx             on public.tasks using gin (tags);
create index subtasks_owner_task_idx    on public.subtasks (owner_id, task_id);
create index journal_owner_date_idx     on public.journal_entries (owner_id, entry_date desc);
create index vault_items_owner_upd_idx  on public.vault_items (owner_id, updated_at desc);
create index files_owner_folder_idx     on public.files (owner_id, folder_id);
create index files_owner_updated_idx    on public.files (owner_id, updated_at desc);
create index files_tags_idx             on public.files using gin (tags);

-- ---------------------------------------------------------------------------
-- Triggers, Row Level Security and grants, applied uniformly to every table
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
  owned_tables text[] := array[
    'users', 'user_preferences', 'folders', 'notes', 'tags', 'note_tags',
    'journal_entries', 'tasks', 'subtasks', 'vault_metadata', 'vault_items',
    'files', 'sync_metadata'
  ];
begin
  foreach t in array owned_tables loop
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_row()',
                   t || '_touch', t);

    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);

    -- No access at all for anonymous callers.
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);

    execute format($p$create policy %I on public.%I for select to authenticated
                      using (owner_id = (select public.current_owner()))$p$, t || '_select_own', t);
    execute format($p$create policy %I on public.%I for insert to authenticated
                      with check (owner_id = (select public.current_owner()))$p$, t || '_insert_own', t);
    execute format($p$create policy %I on public.%I for update to authenticated
                      using (owner_id = (select public.current_owner()))
                      with check (owner_id = (select public.current_owner()))$p$, t || '_update_own', t);
    execute format($p$create policy %I on public.%I for delete to authenticated
                      using (owner_id = (select public.current_owner()))$p$, t || '_delete_own', t);
  end loop;
end
$$;
