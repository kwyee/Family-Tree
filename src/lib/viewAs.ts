/**
 * "View as" lens: whose seat honorifics are computed from. Kept per tree and
 * signed-in user in sessionStorage, so it survives a refresh but ends with the
 * tab. It never touches the database and never widens visibility.
 */

export function viewAsStorageKey(treeId: string, userId: string): string {
  return `familytree:viewas:v1:${treeId}:${userId}`;
}

/** The saved person id, or null for your own perspective. */
export function loadViewAs(treeId: string, userId: string): string | null {
  try {
    return sessionStorage.getItem(viewAsStorageKey(treeId, userId)) || null;
  } catch {
    // storage unavailable (blocked): start from your own perspective
    return null;
  }
}

/** Saves the person viewed as; null goes back to your own perspective. */
export function saveViewAs(treeId: string, userId: string, personId: string | null): void {
  try {
    const key = viewAsStorageKey(treeId, userId);
    if (personId) sessionStorage.setItem(key, personId);
    else sessionStorage.removeItem(key);
  } catch {
    // storage full or unavailable: the lens just won't survive a reload
  }
}
