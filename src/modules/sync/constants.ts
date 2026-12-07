/** Name of the library collection that holds everything this plugin syncs. */
export const COLLECTION_NAME = "[SettingsSync] DO NOT DELETE";

/** Attachment in the collection that holds preferences and site settings. */
export const SETTINGS_FILENAME = "settings.json";

/**
 * Format version of the settings file.
 *
 * - 1: a single `preferences` map
 * - 2: separate `zoteroPreferences` and `pluginPreferences` maps
 * - 3: maps are complete for their scope; a `null` value marks a preference
 *      that is device-specific on the source and must be left alone
 */
export const SETTINGS_VERSION = 3;

export const STYLE_EXTENSION = ".csl";
export const PLUGIN_EXTENSION = ".xpi";
