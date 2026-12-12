/**
 * Which upload to the cloud this device is done with, by the timestamp of
 * the settings file: one made or applied here, or one that had nothing to
 * change here. The startup check does not tell the user about it.
 */

const LAST_SEEN_KEY = "extensions.zotero.settingsync.lastSeenCloudTimestamp";

/** The timestamp of the last upload this device is done with, or `""` if none. */
export function getLastSeenCloud(): string {
  const value = Zotero.Prefs.get(LAST_SEEN_KEY, true);
  return typeof value === "string" ? value : "";
}

export function markCloudSeen(timestamp: string | undefined): void {
  if (timestamp) Zotero.Prefs.set(LAST_SEEN_KEY, timestamp, true);
}
