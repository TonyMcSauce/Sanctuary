/**
 * Local database (IndexedDB). Implemented in Milestone 3.
 *
 * Account isolation rule, decided now so it cannot be forgotten later:
 * every user gets their own IndexedDB database named by their Firebase UID,
 * and all local data is wiped on sign out. A different account can never see
 * another account's cached information.
 */
export const localDatabaseName = (uid: string) => `sanctuary-${uid}`
