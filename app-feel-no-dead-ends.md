# To paste into the app-feel skill

## 1. Add this as the new last section (after section 8)

## 9. No dead ends

A dead end is any screen where the person can see something is wrong but has no tap that gets them out, so the only exit is a reload or killing the app. It is the fastest way to make an app feel broken. The rule: **every screen, state and error has a visible way forward, and it never needs a reload.**

Real case: a note was open on a laptop app and deleted in a browser. When the laptop caught up, it showed "This note is not here" with nothing to press. The fix was a plain explanation plus a "Back to your notes" button.

1. **Handle "the thing I am looking at is gone".** Anything opened by id (a note, task, file, chat) can vanish: deleted on another device, removed by sync, or opened from an old link. Render a friendly not found state with a primary button back to the list, and `navigate(back, { replace: true })` so Back does not return to the missing page. Say why it may be gone, and that nothing else was affected. Consider leaving automatically with a short toast when the person was mid read and nothing is lost.
2. **Every error and empty state has an action.** "Could not load", "No results", "Offline", "Not allowed", "Not found": each carries Try again, Clear search, Go back or Go home. Never a message alone.
3. **Full screen layers always have an exit.** An editor, viewer, recorder or onboarding step that covers the app needs a visible close or back control that works on every state, including loading, error and empty. On phones, do not hide the back arrow unless a Save and close or Done button replaces it.
4. **Loading must end.** Every spinner has a timeout that turns into an error with Try again. A button that shows a spinner after a tap needs a guaranteed way to finish, or to reset itself (for example, an update button that reloads on a timer if the service worker event never arrives).
5. **State can change under the person's feet.** Data arrives from sync, other tabs and other devices. For each screen ask: what if the record is deleted, renamed, locked or moved right now? What if the session ends, the network drops or the permission is revoked? Each answer must be a screen with a way out.
6. **Permission denied is not the end.** Say what is blocked, how to allow it in plain steps for this device, and offer a way to carry on without it (pick a file instead of recording).
7. **Test it on purpose.** Open the item in two windows, delete it in one, and watch the other. Cut the network mid action. Open a stale link. Revoke the permission. If any result needs a reload, fix it before saying done.

## 2. Add this line to the checklist in section 7, after step 5

6. Walk the dead end checks in section 9: from every screen, state and error, can a person get out with one tap and no reload?

## 3. In the description at the top, after "forms that start empty," add

and screens with no way out,
