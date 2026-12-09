/** Reads preferences into a snapshot and applies a snapshot to this device. */

import { type Difference, type Direction, compareSnapshots } from "./compare";
import { isDevicePath } from "./devicePath";
import {
  ZOTERO_PREF_KEYS,
  getPreferenceNamespace,
  isPluginPreferenceKey,
  isZoteroPreferenceKey,
} from "./prefKeys";
import type { PreferenceSnapshot, PreferenceValue } from "./settingsFile";

/** A set of preferences that is synced as one category. */
interface PreferenceScope {
  /** The keys of this scope that exist on this device. */
  localKeys(): string[];
  includes(key: string): boolean;
  /**
   * Whether a local preference missing from a complete snapshot may be
   * reset, because the snapshot is known to cover it.
   */
  covers(key: string, snapshot: PreferenceSnapshot): boolean;
}

const zoteroScope: PreferenceScope = {
  localKeys: () => [...ZOTERO_PREF_KEYS],
  includes: isZoteroPreferenceKey,
  covers: () => true,
};

/**
 * The settings of third-party plugins.
 *
 * @param isSynced - tells which of them belong to a plugin that is synced
 */
function pluginScope(isSynced: (key: string) => boolean): PreferenceScope {
  const includes = (key: string) => isPluginPreferenceKey(key) && isSynced(key);
  return {
    localKeys: () =>
      Zotero.Prefs.rootBranch.getChildList("extensions.").filter(includes),
    includes,
    // A snapshot only speaks for the plugins it holds settings for. A plugin
    // installed on this device alone keeps its configuration.
    covers: (key, snapshot) => {
      const namespace = getPreferenceNamespace(key);
      return Object.keys(snapshot).some(
        (other) => getPreferenceNamespace(other) === namespace,
      );
    },
  };
}

export function collectZoteroPreferences(): PreferenceSnapshot {
  return collect(zoteroScope);
}

export function collectPluginPreferences(
  isSynced: (key: string) => boolean,
): PreferenceSnapshot {
  return collect(pluginScope(isSynced));
}

/**
 * @param complete - whether the snapshot lists every preference in its scope
 *   (see `isCompleteSnapshot`); if so, preferences it lacks are reset
 */
export function applyZoteroPreferences(
  snapshot: PreferenceSnapshot,
  complete: boolean,
): void {
  apply(zoteroScope, snapshot, complete);
}

export function applyPluginPreferences(
  snapshot: PreferenceSnapshot,
  complete: boolean,
  isSynced: (key: string) => boolean,
): void {
  apply(pluginScope(isSynced), snapshot, complete);
}

/**
 * How this device's Zotero preferences differ from a synced snapshot, under
 * the rules by which the operation in the given direction would change it.
 */
export function compareZoteroPreferences(
  snapshot: PreferenceSnapshot,
  complete: boolean,
  direction: Direction = "apply",
): Difference {
  return compare(zoteroScope, snapshot, complete, direction);
}

export function comparePluginPreferences(
  snapshot: PreferenceSnapshot,
  complete: boolean,
  isSynced: (key: string) => boolean,
  direction: Direction = "apply",
): Difference {
  return compare(pluginScope(isSynced), snapshot, complete, direction);
}

function compare(
  scope: PreferenceScope,
  snapshot: PreferenceSnapshot,
  complete: boolean,
  direction: Direction,
): Difference {
  const inScope = Object.fromEntries(
    Object.entries(snapshot).filter(([key]) => scope.includes(key)),
  );
  // Uploading adds every local preference the snapshot lacks. Applying
  // mirrors `resetMissing`: only a preference the user changed is reset.
  const wouldReset = (key: string) =>
    direction === "upload" ||
    (complete &&
      Zotero.Prefs.rootBranch.prefHasUserValue(key) &&
      scope.covers(key, inScope));
  return compareSnapshots(collect(scope), inScope, wouldReset);
}

function read(key: string): PreferenceValue | undefined {
  try {
    return Zotero.Prefs.get(key, true) as PreferenceValue | undefined;
  } catch {
    return undefined;
  }
}

function collect(scope: PreferenceScope): PreferenceSnapshot {
  const snapshot: PreferenceSnapshot = {};
  for (const key of scope.localKeys()) {
    const value = read(key);
    if (value === undefined) continue;
    snapshot[key] = isDevicePath(value) ? null : value;
  }
  return snapshot;
}

function apply(
  scope: PreferenceScope,
  snapshot: PreferenceSnapshot,
  complete: boolean,
): void {
  for (const [key, value] of Object.entries(snapshot)) {
    if (!scope.includes(key)) continue;
    // A preference that holds a path on either device is device-specific
    if (value === null || isDevicePath(value) || isDevicePath(read(key))) {
      continue;
    }
    try {
      Zotero.Prefs.set(key, value, true);
    } catch (e) {
      ztoolkit.log(`Could not set preference ${key}`, e);
    }
  }

  if (complete) resetMissing(scope, snapshot);
}

/** Resets preferences that were reset or removed on the source device. */
function resetMissing(
  scope: PreferenceScope,
  snapshot: PreferenceSnapshot,
): void {
  for (const key of scope.localKeys()) {
    if (key in snapshot) continue;
    if (!Zotero.Prefs.rootBranch.prefHasUserValue(key)) continue;
    if (isDevicePath(read(key)) || !scope.covers(key, snapshot)) continue;
    Zotero.Prefs.clear(key, true);
  }
}
