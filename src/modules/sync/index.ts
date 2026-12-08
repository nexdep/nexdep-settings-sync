/**
 * The two operations the plugin offers, and the state the UI shows.
 *
 * Both operations throw on failure: a `SyncError` carries a message for the
 * user, anything else is unexpected.
 */

import {
  type CategoryId,
  getPluginSelection,
  isCategoryEnabled,
} from "./categories";
import {
  type Difference,
  type PluginFileState,
  compareSiteSettings,
  emptyDifference,
  isSame,
} from "./compare";
import { SETTINGS_FILENAME, SETTINGS_VERSION } from "./constants";
import { SyncError } from "./errors";
import {
  type PluginFilter,
  createPluginFilter,
  findOwner,
} from "./pluginSelection";
import {
  applyPlugins,
  comparePlugins,
  getInstalledPlugins,
  uploadPlugins,
} from "./plugins";
import {
  applyPluginPreferences,
  applyZoteroPreferences,
  collectPluginPreferences,
  collectZoteroPreferences,
  comparePluginPreferences,
  compareZoteroPreferences,
} from "./preferences";
import { getPreferenceNamespace } from "./prefKeys";
import {
  type SettingsData,
  createSettings,
  filterKeys,
  isCompleteSnapshot,
} from "./settingsFile";
import {
  readLocalSettings,
  readSettings,
  writeSettings,
} from "./settingsStore";
import { applySiteSettings, collectSiteSettings } from "./siteSettings";
import {
  findFile,
  getContainer,
  isUploaded,
  resolveContainer,
  resolveOrCreateContainer,
} from "./store";
import { applyStyles, compareStyles, uploadStyles } from "./styles";
import { isSyncReady, syncLibrary } from "./zoteroSync";

export { SyncError, isSyncReady };

/** Saves this device's settings to the library and uploads them. */
export async function syncToCloud(): Promise<void> {
  // Pull first, so this device builds on what others have already synced
  // instead of creating a second container
  await syncLibrary();

  const container = await resolveOrCreateContainer();
  const plugins = await getInstalledPlugins();
  const filter = createPluginFilter(getPluginSelection(), plugins);
  await writeSettings(container, await buildSettings(container, filter));
  if (isCategoryEnabled("citationStyles")) await uploadStyles(container);
  await uploadPlugins(container, plugins, filter);

  await syncLibrary();
  if (!isUploaded(container)) {
    throw new SyncError("pref-error-upload-incomplete");
  }
}

/** Downloads the synced settings and applies them to this device. */
export async function applyFromCloud(): Promise<void> {
  await syncLibrary();

  const container = await resolveContainer();
  if (!container) throw new SyncError("pref-error-no-data");
  const settings = await readSettings(container);
  if (!settings) throw new SyncError("pref-error-no-file");
  const complete = isCompleteSnapshot(settings);
  const filter = createPluginFilter(
    getPluginSelection(),
    await getInstalledPlugins(),
  );

  // Plugins go first: installing one registers its default preferences,
  // which the synced configuration then overrides
  if (isCategoryEnabled("citationStyles")) await applyStyles(container);
  await applyPlugins(container, filter);
  if (isCategoryEnabled("zoteroPreferences") && settings.zoteroPreferences) {
    applyZoteroPreferences(settings.zoteroPreferences, complete);
  }
  if (settings.pluginPreferences) {
    applyPluginPreferences(
      settings.pluginPreferences,
      complete,
      filter.includesPreference,
    );
  }
  if (isCategoryEnabled("siteSettings") && settings.siteSettings) {
    await applySiteSettings(settings.siteSettings);
  }
}

/**
 * When settings were last synced to the cloud, as far as this device knows:
 * a date, `"unknown"` if the file carries none, or `"never"`.
 */
export async function getLastSynced(): Promise<Date | "unknown" | "never"> {
  const container = await getContainer();
  const settings = container && (await readLocalSettings(container));
  if (!settings) return "never";
  return settings.timestamp ? new Date(settings.timestamp) : "unknown";
}

/**
 * - `same`: nothing known to differ
 * - `differs`: see the difference
 * - `not-synced`: nothing of this kind is in the cloud yet
 * - `unknown`: the cloud copy is not on this device or cannot be read
 */
export type CategoryState = "same" | "differs" | "not-synced" | "unknown";

export interface CategoryStatus {
  state: CategoryState;
  diff?: Difference;
  /** Whether the user syncs this; if not, the state is for information. */
  synced: boolean;
}

export interface PluginStatus {
  id: string;
  /** The plugin's name, or its ID if it is not installed here. */
  name: string;
  file: PluginFileState;
  /** The plugin's settings that differ, by key. */
  preferences: string[];
  /** Whether the user syncs this plugin. */
  synced: boolean;
}

export interface SyncStatus {
  categories: Record<CategoryId, CategoryStatus>;
  plugins: PluginStatus[];
  /**
   * Settings that differ and belong to no plugin installed here, by key.
   * They follow the "All plugins" choice.
   */
  otherPluginPreferences: { keys: string[]; synced: boolean };
}

/**
 * How this device differs from what is in the cloud, for each kind of data.
 * Changes nothing, and touches the network only when asked to.
 *
 * @param refresh - sync the library first and download the settings file if
 *   needed, rather than compare with what is already on this device
 */
export async function getSyncStatus({
  refresh = false,
}: { refresh?: boolean } = {}): Promise<SyncStatus> {
  if (refresh) await syncLibrary();
  const container = await getContainer();
  const settings = container
    ? await (refresh ? readSettings(container) : readLocalSettings(container))
    : null;
  const complete = !!settings && isCompleteSnapshot(settings);
  const installed = await getInstalledPlugins();
  const filter = createPluginFilter(getPluginSelection(), installed);

  // A settings file in the cloud that is not on this device cannot be
  // compared; one without data of a kind means that kind was never synced
  const missingState: CategoryState =
    !settings && container && findFile(container, SETTINGS_FILENAME)
      ? "unknown"
      : "not-synced";

  // Kinds the user does not sync are compared too, for information
  const categories: Record<CategoryId, CategoryStatus> = {
    zoteroPreferences: {
      ...(settings?.zoteroPreferences
        ? fromDiff(
            compareZoteroPreferences(settings.zoteroPreferences, complete),
          )
        : { state: missingState }),
      synced: isCategoryEnabled("zoteroPreferences"),
    },
    siteSettings: {
      ...(settings?.siteSettings
        ? fromDiff(
            compareSiteSettings(
              await collectSiteSettings(),
              settings.siteSettings,
            ),
          )
        : { state: missingState }),
      synced: isCategoryEnabled("siteSettings"),
    },
    citationStyles: {
      // Every sync writes the settings file, so styles have been synced too
      ...(container && findFile(container, SETTINGS_FILENAME)
        ? fromDiff(await compareStyles(container))
        : { state: "not-synced" as const }),
      synced: isCategoryEnabled("citationStyles"),
    },
  };

  // Plugin settings, attributed to the plugin they belong to. Those of
  // plugins the user does not sync are compared too, for information.
  const preferenceDiff = settings?.pluginPreferences
    ? comparePluginPreferences(settings.pluginPreferences, complete, () => true)
    : emptyDifference();
  const preferencesByPlugin = new Map<string, string[]>();
  const otherPluginPreferences: string[] = [];
  for (const key of [
    ...preferenceDiff.localOnly,
    ...preferenceDiff.cloudOnly,
    ...preferenceDiff.changed,
  ].sort()) {
    const owner = findOwner(getPreferenceNamespace(key), installed);
    if (!owner) {
      otherPluginPreferences.push(key);
      continue;
    }
    const keys = preferencesByPlugin.get(owner.id) ?? [];
    keys.push(key);
    preferencesByPlugin.set(owner.id, keys);
  }

  const files = container
    ? await comparePlugins(container, installed)
    : installed.map((plugin) => ({
        id: plugin.id,
        state: "local-only" as const,
      }));
  const fileStates = new Map(files.map((file) => [file.id, file.state]));
  const ids = new Set([...fileStates.keys(), ...preferencesByPlugin.keys()]);
  const names = new Map(installed.map((plugin) => [plugin.id, plugin.name]));
  const plugins = [...ids]
    .map((id) => ({
      id,
      name: names.get(id) ?? id,
      file: fileStates.get(id) ?? ("same" as const),
      preferences: preferencesByPlugin.get(id) ?? [],
      synced: filter.includesPlugin(id),
    }))
    // Plugins that are not synced go last
    .sort(
      (a, b) =>
        Number(b.synced) - Number(a.synced) || a.name.localeCompare(b.name),
    );

  return {
    categories,
    plugins,
    otherPluginPreferences: {
      keys: otherPluginPreferences,
      synced: otherPluginPreferences.some(filter.includesPreference),
    },
  };
}

function fromDiff(diff: Difference): Omit<CategoryStatus, "synced"> {
  const state = !isSame(diff)
    ? "differs"
    : diff.unknown.length
      ? "unknown"
      : "same";
  return { state, diff };
}

/**
 * The settings to upload: this device's data for the enabled categories and
 * the synced plugins, on top of whatever was synced before for the rest.
 */
async function buildSettings(
  container: Zotero.Item,
  filter: PluginFilter,
): Promise<SettingsData> {
  const settings = await readPreviousSettings(container);
  const wasComplete = isCompleteSnapshot(settings);

  settings.timestamp = new Date().toISOString();
  if (isCategoryEnabled("zoteroPreferences")) {
    settings.zoteroPreferences = collectZoteroPreferences();
  }
  const keptPluginPreferences = filterKeys(
    settings.pluginPreferences ?? {},
    (key) => !filter.includesPreference(key),
  );
  settings.pluginPreferences = {
    ...keptPluginPreferences,
    ...collectPluginPreferences(filter.includesPreference),
  };
  if (isCategoryEnabled("siteSettings")) {
    settings.siteSettings = await collectSiteSettings();
  }

  // The file is only as complete as its oldest part: preferences carried
  // over from an older format must keep being treated as partial
  const carriesOldPreferences =
    (!isCategoryEnabled("zoteroPreferences") && settings.zoteroPreferences) ||
    Object.keys(keptPluginPreferences).length > 0;
  if (wasComplete || !carriesOldPreferences) {
    settings.version = SETTINGS_VERSION;
  }
  return settings;
}

async function readPreviousSettings(
  container: Zotero.Item,
): Promise<SettingsData> {
  try {
    return (await readSettings(container)) ?? createSettings();
  } catch (e) {
    // An unreadable file cannot be built on; it is about to be replaced
    ztoolkit.log("Starting from empty settings", e);
    return createSettings();
  }
}
