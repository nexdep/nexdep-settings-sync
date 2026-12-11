/**
 * Which upload to the cloud this device already knows about, by the
 * timestamp of the settings file. The startup check tells the user about an
 * upload only once, and never about one made or applied here.
 */

const LAST_SEEN_KEY = "extensions.zotero.settingsync.lastSeenCloudTimestamp";

/** The timestamp of the last upload known here, or `""` if none. */
export function getLastSeenCloud(): string {
  const value = Zotero.Prefs.get(LAST_SEEN_KEY, true);
  return typeof value === "string" ? value : "";
}

export function markCloudSeen(timestamp: string | undefined): void {
  if (timestamp) Zotero.Prefs.set(LAST_SEEN_KEY, timestamp, true);
}
