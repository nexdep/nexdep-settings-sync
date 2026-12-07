/**
 * The two operations the plugin offers, and the state the UI shows.
 *
 * Both operations throw on failure: a `SyncError` carries a message for the
 * user, anything else is unexpected.
 */

import { isCategoryEnabled } from "./categories";
import { SETTINGS_VERSION } from "./constants";
import { SyncError } from "./errors";
import { applyPlugins, uploadPlugins } from "./plugins";
import {
  applyPluginPreferences,
  applyZoteroPreferences,
  collectPluginPreferences,
  collectZoteroPreferences,
} from "./preferences";
import {
  type SettingsData,
  createSettings,
  isCompleteSnapshot,
} from "./settingsFile";
import {
  readLocalSettings,
  readSettings,
  writeSettings,
} from "./settingsStore";
import { applySiteSettings, collectSiteSettings } from "./siteSettings";
import {
  getCollection,
  isUploaded,
  resolveCollection,
  resolveOrCreateCollection,
} from "./store";
import { applyStyles, uploadStyles } from "./styles";
import { isSyncReady, syncLibrary } from "./zoteroSync";

export { SyncError, isSyncReady };

/** Saves this device's settings to the library and uploads them. */
export async function syncToCloud(): Promise<void> {
  // Pull first, so this device builds on what others have already synced
  // instead of creating a second collection
  await syncLibrary();

  const collection = await resolveOrCreateCollection();
  await writeSettings(collection, await buildSettings(collection));
  if (isCategoryEnabled("citationStyles")) await uploadStyles(collection);
  if (isCategoryEnabled("installedPlugins")) await uploadPlugins(collection);

  await syncLibrary();
  if (!isUploaded(collection)) {
    throw new SyncError("pref-error-upload-incomplete");
  }
}

/** Downloads the synced settings and applies them to this device. */
export async function applyFromCloud(): Promise<void> {
  await syncLibrary();

  const collection = await resolveCollection();
  if (!collection) throw new SyncError("pref-error-no-data");
  const settings = await readSettings(collection);
  if (!settings) throw new SyncError("pref-error-no-file");
  const complete = isCompleteSnapshot(settings);

  // Plugins go first: installing one registers its default preferences,
  // which the synced configuration then overrides
  if (isCategoryEnabled("citationStyles")) await applyStyles(collection);
  if (isCategoryEnabled("installedPlugins")) await applyPlugins(collection);
  if (isCategoryEnabled("zoteroPreferences") && settings.zoteroPreferences) {
    applyZoteroPreferences(settings.zoteroPreferences, complete);
  }
  if (isCategoryEnabled("pluginPreferences") && settings.pluginPreferences) {
    applyPluginPreferences(settings.pluginPreferences, complete);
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
  const collection = getCollection();
  const settings = collection && (await readLocalSettings(collection));
  if (!settings) return "never";
  return settings.timestamp ? new Date(settings.timestamp) : "unknown";
}

/**
 * The settings to upload: this device's data for the enabled categories, on
 * top of whatever was synced before for the disabled ones.
 */
async function buildSettings(
  collection: Zotero.Collection,
): Promise<SettingsData> {
  const settings = await readPreviousSettings(collection);
  const wasComplete = isCompleteSnapshot(settings);

  settings.timestamp = new Date().toISOString();
  if (isCategoryEnabled("zoteroPreferences")) {
    settings.zoteroPreferences = collectZoteroPreferences();
  }
  if (isCategoryEnabled("pluginPreferences")) {
    settings.pluginPreferences = collectPluginPreferences();
  }
  if (isCategoryEnabled("siteSettings")) {
    settings.siteSettings = await collectSiteSettings();
  }

  // The file is only as complete as its oldest part: a preference map
  // carried over from an older format must keep being treated as partial
  const carriesOldMap =
    (!isCategoryEnabled("zoteroPreferences") && settings.zoteroPreferences) ||
    (!isCategoryEnabled("pluginPreferences") && settings.pluginPreferences);
  if (wasComplete || !carriesOldMap) settings.version = SETTINGS_VERSION;
  return settings;
}

async function readPreviousSettings(
  collection: Zotero.Collection,
): Promise<SettingsData> {
  try {
    return (await readSettings(collection)) ?? createSettings();
  } catch (e) {
    // An unreadable file cannot be built on; it is about to be replaced
    ztoolkit.log("Starting from empty settings", e);
    return createSettings();
  }
}
