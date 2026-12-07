/** The kinds of data the user can choose to sync, and their on/off state. */

export const CATEGORY_IDS = [
  "zoteroPreferences",
  "pluginPreferences",
  "installedPlugins",
  "citationStyles",
  "siteSettings",
] as const;

export type CategoryId = (typeof CATEGORY_IDS)[number];

function prefKey(id: CategoryId): string {
  return `extensions.zotero.settingsync.sync.${id}`;
}

export function isCategoryEnabled(id: CategoryId): boolean {
  // Categories default to enabled; only an explicit `false` turns one off
  return Zotero.Prefs.get(prefKey(id), true) !== false;
}

export function setCategoryEnabled(id: CategoryId, enabled: boolean): void {
  Zotero.Prefs.set(prefKey(id), enabled, true);
}

export function isAnyCategoryEnabled(): boolean {
  return CATEGORY_IDS.some(isCategoryEnabled);
}
