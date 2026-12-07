/** Title of the library item that holds everything this plugin syncs. */
export const CONTAINER_TITLE = "[SettingsSync] DO NOT DELETE";

/** Explanation shown in the item's abstract, for a user who comes across it. */
export const CONTAINER_NOTE =
  "Created by the Settings Sync plugin. The attached files hold your synced " +
  "Zotero settings, citation styles and plugins. Deleting this item removes " +
  "them from every device.";

/** Name of the collection that held the files before the item was used. */
export const LEGACY_COLLECTION_NAME = CONTAINER_TITLE;

/** Attachment that holds preferences and site settings. */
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
