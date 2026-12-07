/**
 * What the user chose to sync on this device: the on/off state of each kind
 * of data, and the selection of plugins.
 */

import {
  type PluginSelection,
  isAnyPluginSelected,
  parsePluginChoices,
} from "./pluginSelection";

/** The kinds of data that are synced as a whole. Plugins are chosen one by one. */
export const CATEGORY_IDS = [
  "zoteroPreferences",
  "citationStyles",
  "siteSettings",
] as const;

export type CategoryId = (typeof CATEGORY_IDS)[number];

const PREFIX = "extensions.zotero.settingsync.sync";
const PLUGIN_FALLBACK_KEY = `${PREFIX}.plugins`;
const PLUGIN_CHOICES_KEY = `${PREFIX}.pluginChoices`;

/** Categories that covered plugins before they could be chosen one by one. */
const LEGACY_PLUGIN_KEYS = [
  `${PREFIX}.pluginPreferences`,
  `${PREFIX}.installedPlugins`,
];

function prefKey(id: CategoryId): string {
  return `${PREFIX}.${id}`;
}

export function isCategoryEnabled(id: CategoryId): boolean {
  // Categories default to enabled; only an explicit `false` turns one off
  return Zotero.Prefs.get(prefKey(id), true) !== false;
}

export function setCategoryEnabled(id: CategoryId, enabled: boolean): void {
  Zotero.Prefs.set(prefKey(id), enabled, true);
}

export function getPluginSelection(): PluginSelection {
  const choices = Zotero.Prefs.get(PLUGIN_CHOICES_KEY, true);
  return {
    fallback: Zotero.Prefs.get(PLUGIN_FALLBACK_KEY, true) !== false,
    choices: typeof choices === "string" ? parsePluginChoices(choices) : {},
  };
}

export function setPluginSelection(selection: PluginSelection): void {
  Zotero.Prefs.set(PLUGIN_FALLBACK_KEY, selection.fallback, true);
  Zotero.Prefs.set(PLUGIN_CHOICES_KEY, JSON.stringify(selection.choices), true);
}

/** Whether the user's choices leave anything to sync. */
export function isAnythingSelected(): boolean {
  return (
    CATEGORY_IDS.some(isCategoryEnabled) ||
    isAnyPluginSelected(getPluginSelection())
  );
}

/**
 * Carries over the choices of the two former plugin categories. Plugins are
 * only synced if both were, so nothing the user turned off starts syncing.
 */
export function migrateLegacyPluginCategories(): void {
  if (LEGACY_PLUGIN_KEYS.some((key) => Zotero.Prefs.get(key, true) === false)) {
    Zotero.Prefs.set(PLUGIN_FALLBACK_KEY, false, true);
  }
  for (const key of LEGACY_PLUGIN_KEYS) Zotero.Prefs.clear(key, true);
}
