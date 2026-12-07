/** Zotero's own sync: whether it is set up, and running it to completion. */

import { SyncError } from "./errors";

/** Whether the user is logged in to Zotero sync with auto-sync enabled. */
export async function isSyncReady(): Promise<boolean> {
  const autoSync = Zotero.Prefs.get("extensions.zotero.sync.autoSync", true);
  return !!autoSync && !!(await Zotero.Sync.Data.Local.getAPIKey());
}

/**
 * Syncs the personal library and waits for it to finish.
 *
 * Zotero's sync reports failures (offline, server errors, and so on) in its
 * own UI rather than by throwing, so success is judged by whether the
 * library's last-sync time moved forward.
 *
 * @throws SyncError if the library did not sync
 */
export async function syncLibrary(): Promise<void> {
  const library = Zotero.Libraries.userLibrary;
  // Zotero stores the last-sync time in whole seconds
  const startedAt = Math.floor(Date.now() / 1000) * 1000;

  await Zotero.Sync.Runner.sync({ libraries: [library.libraryID] });

  const lastSync: Date | false | null = library.lastSync;
  if (!lastSync || lastSync.getTime() < startedAt) {
    throw new SyncError("pref-error-zotero-sync");
  }
}
