/** Reads and writes the settings file kept in the plugin's collection. */

import { SETTINGS_FILENAME } from "./constants";
import { SyncError } from "./errors";
import {
  type SettingsData,
  parseSettings,
  serializeSettings,
} from "./settingsFile";
import { ensureLocalPath, findFile, getLocalPath, putFile } from "./store";

/**
 * The synced settings, downloading the file if needed.
 *
 * @returns `null` if nothing has been synced to this collection yet
 * @throws SyncError if the file cannot be obtained or is not valid
 */
export async function readSettings(
  collection: Zotero.Collection,
): Promise<SettingsData | null> {
  const item = findFile(collection, SETTINGS_FILENAME);
  if (!item) return null;
  const path = await ensureLocalPath(item);
  if (!path) throw new SyncError("pref-error-access");
  return parseFile(path);
}

/**
 * The synced settings as far as they are already on this device. Never
 * touches the network, so it is cheap enough to call from the UI.
 *
 * @returns `null` if there is no settings file on this device
 * @throws SyncError if the file is not valid
 */
export async function readLocalSettings(
  collection: Zotero.Collection,
): Promise<SettingsData | null> {
  const item = findFile(collection, SETTINGS_FILENAME);
  const path = item && (await getLocalPath(item));
  return path ? parseFile(path) : null;
}

export async function writeSettings(
  collection: Zotero.Collection,
  data: SettingsData,
): Promise<void> {
  const tempPath = PathUtils.join(
    Zotero.getTempDirectory().path,
    SETTINGS_FILENAME,
  );
  await Zotero.File.putContentsAsync(tempPath, serializeSettings(data));
  try {
    await putFile(collection, tempPath);
  } finally {
    await IOUtils.remove(tempPath, { ignoreAbsent: true });
  }
}

async function parseFile(path: string): Promise<SettingsData> {
  return parseSettings((await Zotero.File.getContentsAsync(path)) as string);
}
