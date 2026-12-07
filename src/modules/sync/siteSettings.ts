/** Syncs the per-site Quick Copy export rules, which live in the database. */

import type { SiteSetting } from "./settingsFile";

const SETTING = "quickCopySite";

export async function collectSiteSettings(): Promise<SiteSetting[]> {
  const rows = await Zotero.DB.queryAsync(
    "SELECT key, value FROM settings WHERE setting = ?",
    [SETTING],
  );
  return (rows ?? []).map((row) => ({
    key: String(row.key),
    value: String(row.value),
  }));
}

/** Replaces the local rules with the given ones, all or nothing. */
export async function applySiteSettings(
  settings: SiteSetting[],
): Promise<void> {
  await Zotero.DB.executeTransaction(async () => {
    await Zotero.DB.queryAsync("DELETE FROM settings WHERE setting = ?", [
      SETTING,
    ]);
    for (const { key, value } of settings) {
      await Zotero.DB.queryAsync(
        "INSERT INTO settings (setting, key, value) VALUES (?, ?, ?)",
        [SETTING, key, value],
      );
    }
  });
  // Quick Copy keeps the rules in memory
  await Zotero.QuickCopy.loadSiteSettings();
}
