import { getString } from "../utils/locale";

const COLLECTION_NAME = "[PreferenceSync] DO NOT DELETE";
const ATTACHMENT_NAME = "preferences.json";

// Default Zotero styles - excluded from sync
const DEFAULT_STYLES = [
  "american-chemical-society.csl",
  "american-medical-association.csl",
  "american-political-science-association.csl",
  "american-sociological-association.csl",
  "apa.csl",
  "chicago-author-date.csl",
  "chicago-notes-bibliography.csl",
  "chicago-shortened-notes-bibliography.csl",
  "elsevier-harvard.csl",
  "harvard-cite-them-right.csl",
  "ieee.csl",
  "modern-humanities-research-association-notes.csl",
  "modern-language-association.csl",
  "nature.csl",
  "vancouver.csl",
];

const PREF_KEYS = [
  "browser.theme.toolbar-theme",
  "intl.locale.requested",
  "extensions.zotero.itemPaneHeader",
  "extensions.zotero.itemPaneHeader.bibEntry.style",
  "extensions.zotero.itemPaneHeader.bibEntry.locale",
  "extensions.zotero.downloadAssociatedFiles",
  "extensions.zotero.autoRecognizeFiles",
  "extensions.zotero.automaticSnapshots",
  "extensions.zotero.autoRenameFiles",
  "extensions.zotero.autoRenameFiles.fileTypes",
  "extensions.zotero.autoRenameFiles.linked",
  "extensions.zotero.attachmentRenameTemplate",
  "extensions.zotero.fileHandler.pdf",
  "extensions.zotero.fileHandler.epub",
  "extensions.zotero.fileHandler.snapshot",
  "extensions.zotero.openReaderInNewWindow",
  "extensions.zotero.tabs.title.reader",
  "extensions.zotero.reader.autoDisableTool.image",
  "extensions.zotero.reader.autoDisableTool.note",
  "extensions.zotero.reader.autoDisableTool.text",
  "extensions.zotero.reader.ebookFontFamily",
  "extensions.zotero.reader.ebookHyphenate",
  "extensions.zotero.openURL.resolver",
  "extensions.zotero.automaticTags",
  "extensions.zotero.trashAutoEmptyDays",
  "extensions.zotero.groups.copyChildNotes",
  "extensions.zotero.groups.copyChildFileAttachments",
  "extensions.zotero.groups.copyAnnotations",
  "extensions.zotero.groups.copyChildLinks",
  "extensions.zotero.groups.copyTags",
  "extensions.zotero.sync.autoSync",
  "extensions.zotero.sync.fulltext.enabled",
  "extensions.zotero.sync.storage.enabled",
  "extensions.zotero.sync.storage.protocol",
  "extensions.zotero.sync.storage.scheme",
  "extensions.zotero.sync.storage.url",
  "extensions.zotero.sync.storage.username",
  "extensions.zotero.sync.storage.downloadMode.personal",
  "extensions.zotero.sync.storage.groups.enabled",
  "extensions.zotero.sync.storage.downloadMode.groups",
  "extensions.zotero.export.quickCopy.setting",
  "extensions.zotero.export.quickCopy.locale",
  "extensions.zotero.export.noteQuickCopy.setting",
  "extensions.zotero.export.quickCopy.dragLimit",
  "extensions.zotero.export.citePaperJournalArticleURL",
  "extensions.zotero.integration.useClassicAddCitationDialog",
  "extensions.zotero.automaticScraperUpdates",
  "extensions.zotero.reportTranslationFailure",
  "extensions.zotero.httpServer.localAPI.enabled",
  "bidi.browser.ui",
  // Excluded: baseAttachmentPath and dataDir are device-specific
  "extensions.zotero.keys.newItem",
  "extensions.zotero.keys.newNote",
  "extensions.zotero.keys.library",
  "extensions.zotero.keys.quicksearch",
  "extensions.zotero.keys.copySelectedItemCitationsToClipboard",
  "extensions.zotero.keys.copySelectedItemsToClipboard",
  "extensions.zotero.keys.toggleAllRead",
  "extensions.zotero.feeds.sortAscending",
  "extensions.zotero.feeds.defaultTTL",
  "extensions.zotero.feeds.defaultCleanupReadAfter",
  "extensions.zotero.feeds.defaultCleanupUnreadAfter",
  "extensions.zotero.fulltext.textMaxLength",
  "extensions.zotero.fulltext.pdfMaxPages",
];

export async function registerPrefsScripts(_window: Window) {
  addon.data.prefs = { window: _window };
  bindPrefEvents();
  updateSyncStatus();
  updateLastSyncTime();
  setInterval(updateSyncStatus, 1000);
  setInterval(updateLastSyncTime, 1000);
}

function bindPrefEvents() {
  const doc = addon.data.prefs?.window.document;
  if (!doc) return;
  doc
    .getElementById("prefsync-btn-sync")
    ?.addEventListener("command", onSyncToCloud);
  doc
    .getElementById("prefsync-btn-apply")
    ?.addEventListener("command", onApplyFromCloud);
}

function setButtonLoading(
  btnId: string,
  loading: boolean,
  loadingText?: string,
) {
  const btn = addon.data.prefs?.window.document?.getElementById(
    btnId,
  ) as HTMLButtonElement | null;
  if (!btn) return;
  btn.disabled = loading;
  if (loading && loadingText) {
    btn.setAttribute("data-original-label", btn.getAttribute("label") || "");
    btn.setAttribute("label", loadingText);
  } else {
    const original = btn.getAttribute("data-original-label");
    if (original) btn.setAttribute("label", original);
  }
}

function showToast(message: string, type: "success" | "fail" = "success") {
  new ztoolkit.ProgressWindow(getString("pref-toast-title"), {
    closeOnClick: true,
  })
    .createLine({ text: message, type, progress: 100 })
    .show();
}

async function isSyncReady(): Promise<boolean> {
  const autoSync = Zotero.Prefs.get("sync.autoSync") as boolean;
  const apiKey = await Zotero.Sync.Data.Local.getAPIKey();
  return autoSync && !!apiKey;
}

async function updateSyncStatus() {
  const statusEl = addon.data.prefs?.window.document?.getElementById(
    "prefsync-status",
  ) as HTMLElement | null;
  if (!statusEl) return;
  if (await isSyncReady()) {
    statusEl.textContent = getString("pref-status-ready");
    statusEl.style.color = "#5cb85c";
  } else {
    statusEl.textContent = getString("pref-status-not-ready");
    statusEl.style.color = "#f0ad4e";
  }
}

async function updateLastSyncTime() {
  const el = addon.data.prefs?.window.document?.getElementById(
    "prefsync-last-sync",
  ) as HTMLElement | null;
  if (!el) return;

  try {
    const libraryID = Zotero.Libraries.userLibraryID;
    const collections = Zotero.Collections.getByLibrary(libraryID);
    const collection = collections.find(
      (c: Zotero.Collection) => c.name === COLLECTION_NAME,
    );
    if (!collection) {
      el.textContent = getString("pref-last-synced-never");
      return;
    }
    const attachment = await findPreferencesAttachment(collection);
    if (!attachment) {
      el.textContent = getString("pref-last-synced-never");
      return;
    }
    const filePath = await attachment.getFilePathAsync();
    if (!filePath) {
      el.textContent = getString("pref-last-synced-never");
      return;
    }
    const content = await Zotero.File.getContentsAsync(filePath);
    const data = JSON.parse(content as string);
    if (data.timestamp) {
      const date = new Date(data.timestamp);
      el.textContent = getString("pref-last-synced", {
        args: { time: date.toLocaleString() },
      });
    } else {
      el.textContent = getString("pref-last-synced-unknown");
    }
  } catch {
    el.textContent = getString("pref-last-synced-never");
  }
}

async function getOrCreateCollection(): Promise<Zotero.Collection> {
  const libraryID = Zotero.Libraries.userLibraryID;
  const collections = Zotero.Collections.getByLibrary(libraryID);
  let collection = collections.find(
    (c: Zotero.Collection) => c.name === COLLECTION_NAME,
  );
  if (!collection) {
    collection = new Zotero.Collection({ libraryID, name: COLLECTION_NAME });
    await collection.saveTx();
  }
  return collection;
}

async function findPreferencesAttachment(
  collection: Zotero.Collection,
): Promise<Zotero.Item | null> {
  const itemIDs = collection.getChildItems(true);
  for (const id of itemIDs) {
    const item = Zotero.Items.get(id);
    if (item.isAttachment() && item.attachmentFilename === ATTACHMENT_NAME) {
      return item;
    }
  }
  return null;
}

function getStylesDir(): string {
  return PathUtils.join(Zotero.DataDirectory.dir, "styles");
}

async function getCustomStyles(): Promise<string[]> {
  const stylesDir = getStylesDir();
  const files = await IOUtils.getChildren(stylesDir);
  return files
    .map((f: string) => PathUtils.filename(f))
    .filter((f: string) => f.endsWith(".csl") && !DEFAULT_STYLES.includes(f));
}

async function syncStylesToCloud(
  collection: Zotero.Collection,
): Promise<number> {
  const customStyles = await getCustomStyles();
  const stylesDir = getStylesDir();

  const itemIDs = collection.getChildItems(true);
  for (const id of itemIDs) {
    const item = Zotero.Items.get(id);
    if (item.isAttachment() && item.attachmentFilename?.endsWith(".csl")) {
      await item.eraseTx();
    }
  }
  for (const styleName of customStyles) {
    const stylePath = PathUtils.join(stylesDir, styleName);
    await Zotero.Attachments.importFromFile({
      file: stylePath,
      parentItemID: undefined,
      collections: [collection.id],
    });
  }

  return customStyles.length;
}

async function applyStylesFromCloud(
  collection: Zotero.Collection,
): Promise<number> {
  const stylesDir = getStylesDir();
  let count = 0;

  const itemIDs = collection.getChildItems(true);
  for (const id of itemIDs) {
    const item = Zotero.Items.get(id);
    if (item.isAttachment() && item.attachmentFilename?.endsWith(".csl")) {
      const sourcePath = await item.getFilePathAsync();
      if (sourcePath) {
        const destPath = PathUtils.join(stylesDir, item.attachmentFilename);
        await IOUtils.copy(sourcePath, destPath);
        count++;
      }
    }
  }

  return count;
}

function getAllPreferences(): Record<string, any> {
  const prefs: Record<string, any> = {};
  for (const key of PREF_KEYS) {
    try {
      prefs[key] = Zotero.Prefs.get(key, true);
    } catch {
      // Skip if pref doesn't exist
    }
  }
  return prefs;
}

function applyPreferences(prefs: Record<string, any>) {
  for (const [key, value] of Object.entries(prefs)) {
    if (value !== undefined) {
      try {
        Zotero.Prefs.set(key, value, true);
      } catch {
        // Skip if pref can't be set
      }
    }
  }
}

async function getSiteSettings(): Promise<
  Array<{ key: string; value: string }>
> {
  const rows = await Zotero.DB.queryAsync(
    "SELECT key, value FROM settings WHERE setting = 'quickCopySite'",
  );
  return (rows || []).map((r: any) => ({ key: r.key, value: r.value }));
}

async function applySiteSettings(
  settings: Array<{ key: string; value: string }>,
) {
  await Zotero.DB.queryAsync(
    "DELETE FROM settings WHERE setting = 'quickCopySite'",
  );
  for (const s of settings) {
    await Zotero.DB.queryAsync(
      "INSERT INTO settings (setting, key, value) VALUES (?, ?, ?)",
      ["quickCopySite", s.key, s.value],
    );
  }
}

async function onSyncToCloud() {
  if (!(await isSyncReady())) {
    addon.data.prefs?.window.alert(getString("pref-alert-not-ready"));
    return;
  }

  setButtonLoading("prefsync-btn-sync", true, getString("pref-syncing"));
  setButtonLoading("prefsync-btn-apply", true);

  try {
    const collection = await getOrCreateCollection();
    const siteSettings = await getSiteSettings();
    const data = {
      version: 1,
      timestamp: new Date().toISOString(),
      preferences: getAllPreferences(),
      siteSettings,
    };
    const jsonContent = JSON.stringify(data, null, 2);

    let attachment = await findPreferencesAttachment(collection);
    const tempPath = PathUtils.join(
      Zotero.getTempDirectory().path,
      ATTACHMENT_NAME,
    );
    await Zotero.File.putContentsAsync(tempPath, jsonContent);

    if (attachment) {
      const attachmentPath = await attachment.getFilePathAsync();
      if (attachmentPath) {
        await Zotero.File.putContentsAsync(attachmentPath, jsonContent);
        await attachment.saveTx();
      }
    } else {
      attachment = await Zotero.Attachments.importFromFile({
        file: tempPath,
        parentItemID: undefined,
        collections: [collection.id],
      });
    }

    const styleCount = await syncStylesToCloud(collection);

    await Zotero.Sync.Runner.sync();
    updateLastSyncTime();
    showToast(
      getString("pref-sync-success", {
        args: {
          prefs: Object.keys(data.preferences).length,
          styles: styleCount,
          sites: siteSettings.length,
        },
      }),
      "success",
    );
  } catch (e) {
    showToast(
      getString("pref-error-sync", { args: { error: String(e) } }),
      "fail",
    );
  } finally {
    setButtonLoading("prefsync-btn-sync", false);
    setButtonLoading("prefsync-btn-apply", false);
  }
}

async function onApplyFromCloud() {
  if (!(await isSyncReady())) {
    addon.data.prefs?.window.alert(getString("pref-alert-not-ready"));
    return;
  }

  setButtonLoading("prefsync-btn-apply", true, getString("pref-applying"));
  setButtonLoading("prefsync-btn-sync", true);

  try {
    await Zotero.Sync.Runner.sync();

    const libraryID = Zotero.Libraries.userLibraryID;
    const collections = Zotero.Collections.getByLibrary(libraryID);
    const collection = collections.find(
      (c: Zotero.Collection) => c.name === COLLECTION_NAME,
    );

    if (!collection) {
      showToast(getString("pref-error-no-data"), "fail");
      return;
    }

    const attachment = await findPreferencesAttachment(collection);
    if (!attachment) {
      showToast(getString("pref-error-no-file"), "fail");
      return;
    }

    const filePath = await attachment.getFilePathAsync();
    if (!filePath) {
      showToast(getString("pref-error-access"), "fail");
      return;
    }

    const content = await Zotero.File.getContentsAsync(filePath);
    const data = JSON.parse(content as string);

    if (!data.preferences) {
      showToast(getString("pref-error-format"), "fail");
      return;
    }

    applyPreferences(data.preferences);
    if (data.siteSettings) await applySiteSettings(data.siteSettings);

    const styleCount = await applyStylesFromCloud(collection);
    const siteCount = data.siteSettings?.length || 0;

    showToast(
      getString("pref-apply-success", {
        args: {
          prefs: Object.keys(data.preferences).length,
          styles: styleCount,
          sites: siteCount,
        },
      }),
      "success",
    );

    const win = addon.data.prefs?.window;
    if (win?.confirm(getString("pref-confirm-restart"))) {
      Zotero.Utilities.Internal.quit(true);
    }
  } catch (e) {
    showToast(
      getString("pref-error-apply", { args: { error: String(e) } }),
      "fail",
    );
  } finally {
    setButtonLoading("prefsync-btn-apply", false);
    setButtonLoading("prefsync-btn-sync", false);
  }
}
