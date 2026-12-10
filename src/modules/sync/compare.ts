/**
 * Tells how this device's data differs from what was synced. Pure, so it can
 * be tested without Zotero: callers gather both sides and pass them in.
 */

import { isDevicePath } from "./devicePath";
import type {
  PreferenceSnapshot,
  PreferenceValue,
  SiteSetting,
} from "./settingsFile";

/** What differs between this device and the cloud, by key or filename. */
export interface Difference {
  /** On this device only: applying from the cloud would remove or reset it. */
  localOnly: string[];
  /** In the cloud only: applying from the cloud would add it. */
  cloudOnly: string[];
  /** On both sides with different values or contents. */
  changed: string[];
  /** On both sides, but the cloud copy cannot be checked from here. */
  unknown: string[];
}

export function emptyDifference(): Difference {
  return { localOnly: [], cloudOnly: [], changed: [], unknown: [] };
}

/** Whether nothing is known to differ. Unknown entries do not count. */
export function isSame(diff: Difference): boolean {
  return (
    !diff.localOnly.length && !diff.cloudOnly.length && !diff.changed.length
  );
}

export function countDifferences(diff: Difference): number {
  return diff.localOnly.length + diff.cloudOnly.length + diff.changed.length;
}

/** Whether a value is one that applying leaves alone on either device. */
function isDeviceSpecific(value: PreferenceValue | null | undefined): boolean {
  return value === null || isDevicePath(value);
}

/**
 * Compares local preferences with a synced snapshot, following the rules by
 * which the snapshot is applied: a device-specific value on either side is
 * never compared, and a local preference missing from the snapshot only
 * differs if applying would reset it.
 *
 * @param wouldReset - whether applying the snapshot resets a local
 *   preference it does not hold
 */
export function compareSnapshots(
  local: PreferenceSnapshot,
  cloud: PreferenceSnapshot,
  wouldReset: (key: string) => boolean,
): Difference {
  const diff = emptyDifference();
  for (const [key, cloudValue] of Object.entries(cloud)) {
    if (isDeviceSpecific(cloudValue)) continue;
    const localValue = local[key];
    if (localValue === undefined) diff.cloudOnly.push(key);
    else if (isDeviceSpecific(localValue)) continue;
    else if (localValue !== cloudValue) diff.changed.push(key);
  }
  for (const [key, localValue] of Object.entries(local)) {
    if (key in cloud || isDeviceSpecific(localValue)) continue;
    if (wouldReset(key)) diff.localOnly.push(key);
  }
  return sortDifference(diff);
}

/** Compares site rules as sets: their order carries no meaning. */
export function compareSiteSettings(
  local: SiteSetting[],
  cloud: SiteSetting[],
): Difference {
  return compareMaps(toMap(local), toMap(cloud));
}

function toMap(settings: SiteSetting[]): Map<string, string> {
  return new Map(settings.map(({ key, value }) => [key, value]));
}

/**
 * Compares files by name and content hash.
 *
 * @param cloud - hash of each synced file, `null` where it is not known
 */
export function compareFiles(
  local: Map<string, string>,
  cloud: Map<string, string | null>,
): Difference {
  return compareMaps(normalizeHashes(local), normalizeHashes(cloud));
}

function normalizeHashes<T extends string | null>(
  hashes: Map<string, T>,
): Map<string, T> {
  return new Map(
    [...hashes].map(([name, hash]) => [
      name,
      (hash === null ? null : hash.trim().toLowerCase()) as T,
    ]),
  );
}

function compareMaps(
  local: Map<string, string>,
  cloud: Map<string, string | null>,
): Difference {
  const diff = emptyDifference();
  for (const [name, cloudValue] of cloud) {
    const localValue = local.get(name);
    if (localValue === undefined) diff.cloudOnly.push(name);
    else if (cloudValue === null) diff.unknown.push(name);
    else if (localValue !== cloudValue) diff.changed.push(name);
  }
  for (const name of local.keys()) {
    if (!cloud.has(name)) diff.localOnly.push(name);
  }
  return sortDifference(diff);
}

function sortDifference(diff: Difference): Difference {
  for (const list of Object.values(diff)) list.sort();
  return diff;
}

/** How a plugin's file here compares with the synced one. */
export type PluginFileState =
  | "same"
  | "cloud-newer"
  | "local-newer"
  | "differs"
  | "local-only"
  | "cloud-only"
  | "unknown";

/** One side of a plugin file comparison. */
export interface PluginFile {
  /** Content hash; `null` if it is not known. */
  hash: string | null;
  /** Version the file declares; `null` if it could not be read. */
  version: string | null;
}

/**
 * Compares a plugin's installed file with the synced one. Identical files
 * are the same; otherwise versions decide, as they do when applying, so a
 * rebuilt or re-signed file of the same version is not a difference.
 *
 * @param compareVersions - negative, zero or positive as `a` is older than,
 *   as new as or newer than `b`
 */
export function comparePluginFile(
  local: PluginFile | undefined,
  cloud: PluginFile | undefined,
  compareVersions: (a: string, b: string) => number,
): PluginFileState {
  if (!cloud) return local ? "local-only" : "same";
  if (!local) return "cloud-only";

  const localHash = local.hash?.trim().toLowerCase();
  const cloudHash = cloud.hash?.trim().toLowerCase();
  if (localHash && localHash === cloudHash) return "same";

  if (local.version && cloud.version) {
    const order = compareVersions(local.version, cloud.version);
    if (order === 0) return "same";
    return order < 0 ? "cloud-newer" : "local-newer";
  }
  return localHash && cloudHash ? "differs" : "unknown";
}

/** Which way an operation copies data. */
export type Direction = "upload" | "apply";

/** Why an operation leaves a difference as it is. */
export type SkipReason =
  /** The user set it to No. */
  | "excluded"
  /** The plugin is disabled on this device. */
  | "disabled"
  /** Applying never downgrades a plugin. */
  | "local-newer"
  /** Applying never removes a plugin. */
  | "never-removed"
  /** Nothing of this kind is in the cloud to apply. */
  | "nothing-in-cloud"
  /** No styles are in the cloud, and applying then removes none. */
  | "no-cloud-styles";

/**
 * Why an operation leaves a plugin file in this state as it is, or
 * `undefined` if it changes it. Uploading replaces every file that differs;
 * applying installs only a newer or missing plugin.
 */
export function skipPluginFile(
  state: PluginFileState,
  direction: Direction,
): SkipReason | undefined {
  if (direction === "upload") return undefined;
  if (state === "local-newer") return "local-newer";
  if (state === "local-only") return "never-removed";
  return undefined;
}

/**
 * Whether applying needs the cloud's copy of a plugin file in this state.
 * Files whose version cannot be compared are fetched, and installed if newer.
 */
export function needsDownload(state: PluginFileState): boolean {
  return state !== "same" && !skipPluginFile(state, "apply");
}
