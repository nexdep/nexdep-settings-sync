/**
 * The optional check, when Zotero starts, for settings another device has
 * synced since this one last looked. It only tells the user: applying them
 * stays a choice made in the pane.
 */

import { getString } from "../utils/locale";
import { showToast } from "../utils/toast";
import {
  findCloudUpdate,
  getLastSeenCloud,
  isSyncReady,
  markCloudSeen,
} from "./sync";
import { isAnythingSelected } from "./sync/categories";

const ENABLED_KEY = "extensions.zotero.settingsync.checkOnStartup";
/** How long to wait at most for Zotero's own sync at startup. */
const STARTUP_SYNC_TIMEOUT_MS = 2 * 60 * 1000;
const TOAST_CLOSE_MS = 15 * 1000;

export function isStartupCheckEnabled(): boolean {
  return Zotero.Prefs.get(ENABLED_KEY, true) === true;
}

/**
 * Checks the cloud in the background, if the user asked to, once Zotero's
 * own startup sync is over. Never throws: failures are only logged, since
 * the user did not start anything.
 */
export function startStartupCheck(): void {
  if (!isStartupCheckEnabled()) return;
  void runStartupCheck().catch((e) => ztoolkit.log("Startup check failed", e));
}

async function runStartupCheck(): Promise<void> {
  await waitForStartupSync();
  if (!addon.data.alive || !isAnythingSelected()) return;
  if (!(await isSyncReady())) return;

  const update = await findCloudUpdate();
  // An upload made, applied or matched here is not news: what differs since
  // then was changed on this device
  if (!addon.data.alive || !update?.timestamp) return;
  if (update.timestamp === getLastSeenCloud()) return;

  if (update.changes === 0) {
    markCloudSeen(update.timestamp);
    return;
  }
  // Not marked as seen: the user is reminded at every start until they apply
  // the upload or sync this device's settings over it
  showToast(
    getString("pref-startup-update", {
      args: {
        count: update.changes,
        time: new Date(update.timestamp).toLocaleString(),
      },
    }),
    "default",
    { closeTime: TOAST_CLOSE_MS, onClick: openSettingsPane },
  );
}

/** Opens Zotero's settings at the plugin's pane. */
function openSettingsPane(): void {
  if (!addon.data.alive || !addon.data.prefsPaneID) return;
  Zotero.Utilities.Internal.openPreferences(addon.data.prefsPaneID);
}

/**
 * Lets Zotero's sync at startup finish first, so the library is synced only
 * once more and the toast does not come while Zotero is still busy.
 */
async function waitForStartupSync(): Promise<void> {
  // Not in zotero-types; resolved once the main window's startup sync ends,
  // or at once if there is none
  const startupSync = (
    Zotero as unknown as { startupSyncPromise?: Promise<void> }
  ).startupSyncPromise;
  await Promise.race([
    startupSync ?? Promise.resolve(),
    new Promise<void>((resolve) =>
      ztoolkit.getGlobal("setTimeout")(resolve, STARTUP_SYNC_TIMEOUT_MS),
    ),
  ]);
}
