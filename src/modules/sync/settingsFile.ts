/**
 * The format of the settings file: parsing, validation and upgrading of data
 * written by older versions. Pure, so it can be tested without Zotero.
 */

import { SETTINGS_VERSION } from "./constants";
import { SyncError } from "./errors";
import { isPluginPreferenceKey, isZoteroPreferenceKey } from "./prefKeys";

export type PreferenceValue = string | number | boolean;

/**
 * Preference values by key. `null` marks a preference whose value is
 * device-specific on the source device and must be left alone when applying.
 */
export type PreferenceSnapshot = Record<string, PreferenceValue | null>;

export interface SiteSetting {
  key: string;
  value: string;
}

export interface SettingsData {
  version: number;
  timestamp?: string;
  zoteroPreferences?: PreferenceSnapshot;
  pluginPreferences?: PreferenceSnapshot;
  siteSettings?: SiteSetting[];
}

/**
 * Whether a file of this version lists every preference in its scope, so a
 * preference missing from it is known to be unset on the source device.
 */
export function isCompleteSnapshot(data: SettingsData): boolean {
  return data.version >= 3;
}

export function createSettings(): SettingsData {
  return { version: SETTINGS_VERSION };
}

export function serializeSettings(data: SettingsData): string {
  return JSON.stringify(data, null, 2);
}

/**
 * Parses and validates the contents of a settings file.
 *
 * Each preference map is reduced to the keys its category may hold, which
 * also drops anything an older version stored that should not be synced.
 *
 * A file written by a newer version of the plugin is refused rather than
 * read: what this version does not understand would be dropped, and an
 * upload would then write the file back without it.
 *
 * @throws SyncError if the content is not a valid settings file, or was
 *   written by a newer version of the plugin
 */
export function parseSettings(text: string): SettingsData {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw invalidFormat();
  }
  if (!isPlainObject(raw)) throw invalidFormat();
  if (typeof raw.version === "number" && raw.version > SETTINGS_VERSION) {
    throw new SyncError("pref-error-newer-version");
  }

  // Version 1 kept every preference in a single map
  const legacy = readSnapshot(raw.preferences);
  const zotero = readSnapshot(raw.zoteroPreferences) ?? legacy;
  const plugin = readSnapshot(raw.pluginPreferences) ?? legacy;

  const data: SettingsData = {
    version: typeof raw.version === "number" ? raw.version : 1,
  };
  if (typeof raw.timestamp === "string") data.timestamp = raw.timestamp;
  if (zotero) {
    data.zoteroPreferences = filterKeys(zotero, isZoteroPreferenceKey);
  }
  if (plugin) {
    data.pluginPreferences = filterKeys(plugin, isPluginPreferenceKey);
  }
  if (raw.siteSettings !== undefined) {
    data.siteSettings = readSiteSettings(raw.siteSettings);
  }
  return data;
}

function invalidFormat(): SyncError {
  return new SyncError("pref-error-format");
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPreferenceValue(value: unknown): value is PreferenceValue | null {
  return (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isInteger(value))
  );
}

function readSnapshot(value: unknown): PreferenceSnapshot | undefined {
  if (value === undefined) return undefined;
  if (!isPlainObject(value)) throw invalidFormat();
  if (!Object.values(value).every(isPreferenceValue)) throw invalidFormat();
  return value as PreferenceSnapshot;
}

function readSiteSettings(value: unknown): SiteSetting[] {
  if (!Array.isArray(value)) throw invalidFormat();
  return value.map((entry) => {
    if (
      !isPlainObject(entry) ||
      typeof entry.key !== "string" ||
      typeof entry.value !== "string"
    ) {
      throw invalidFormat();
    }
    return { key: entry.key, value: entry.value };
  });
}

/** The part of a snapshot whose keys pass a test. */
export function filterKeys(
  snapshot: PreferenceSnapshot,
  shouldKeep: (key: string) => boolean,
): PreferenceSnapshot {
  return Object.fromEntries(
    Object.entries(snapshot).filter(([key]) => shouldKeep(key)),
  );
}
