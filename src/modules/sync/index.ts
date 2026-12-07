/**
 * The two operations the plugin offers, and the state the UI shows.
 *
 * Both operations throw on failure: a `SyncError` carries a message for the
 * user, anything else is unexpected.
 */

import { getPluginSelection, isCategoryEnabled } from "./categories";
import { SETTINGS_VERSION } from "./constants";
import { SyncError } from "./errors";
import { type PluginFilter, createPluginFilter } from "./pluginSelection";
import { applyPlugins, getInstalledPlugins, uploadPlugins } from "./plugins";
import {
  applyPluginPreferences,
  applyZoteroPreferences,
  collectPluginPreferences,
  collectZoteroPreferences,
} from "./preferences";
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
  getContainer,
  isUploaded,
  resolveContainer,
  resolveOrCreateContainer,
} from "./store";
import { applyStyles, uploadStyles } from "./styles";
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
