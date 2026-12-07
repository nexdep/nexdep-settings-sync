import { getString } from "../utils/locale";

const COLLECTION_NAME = "[SettingsSync] DO NOT DELETE";
const ATTACHMENT_NAME = "settings.json";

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
  "mhra-notes.csl",
  "modern-language-association.csl",
  "nature.csl",
  "nlm-citation-sequence.csl",
];

// Detects values that are absolute file paths on this device. Erring on the
// side of exclusion is deliberate: skipping a setting is harmless, while
// applying another device's path can point Zotero at a missing location.
function isDevicePath(value: any): boolean {
  if (typeof value !== "string") return false;
  const v = value.trim();
  return (
    // Windows drive path, either slash style and any letter case: C:\ d:/
    /^[A-Za-z]:[\\/]/.test(v) ||
    // Windows UNC / network share: \\server\share
    /^\\\\[^\\]/.test(v) ||
    // Unix absolute path: /mnt/data, /Volumes/Ext, /usr/bin/app
    /^\/[^/]/.test(v) ||
    // Home-relative path: ~/Zotero or ~\Zotero
    /^~[\\/]/.test(v) ||
    // file: URL
    /^file:\/\//i.test(v)
  );
}

type PreferenceMap = Record<string, any>;

// Curated Zotero-owned preferences. Third-party plugin prefs are collected
// dynamically from the remaining extensions.* keys.
const ZOTERO_PREF_KEYS = [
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
] as const;

const ZOTERO_PREF_KEY_SET = new Set<string>(ZOTERO_PREF_KEYS);
const SETTINGSYNC_PREF_PREFIX = "extensions.zotero.settingsync.";

const SYNC_CATEGORIES = [
  {
    id: "zoteroPreferences",
    prefKey: "extensions.zotero.settingsync.sync.zoteroPreferences",
  },
  {
    id: "pluginPreferences",
    prefKey: "extensions.zotero.settingsync.sync.pluginPreferences",
  },
  {
    id: "installedPlugins",
    prefKey: "extensions.zotero.settingsync.sync.installedPlugins",
  },
  {
    id: "citationStyles",
    prefKey: "extensions.zotero.settingsync.sync.citationStyles",
  },
  {
    id: "siteSettings",
    prefKey: "extensions.zotero.settingsync.sync.siteSettings",
  },
] as const;

function isCategoryEnabled(id: string): boolean {
  const cat = SYNC_CATEGORIES.find((c) => c.id === id);
  if (!cat) return true;
  try {
    return Zotero.Prefs.get(cat.prefKey, true) as boolean;
  } catch {
    return true;
  }
}

export async function registerPrefsScripts(_window: Window) {
  addon.data.prefs = { window: _window };
  bindPrefEvents();
  const tick = () => {
    updateSyncStatus();
    updateLastSyncTime();
  };
  tick();
  setInterval(tick, 1000);
}

function updateButtonState(doc: Document) {
  const anyChecked = SYNC_CATEGORIES.some((cat) => isCategoryEnabled(cat.id));
  const syncBtn = doc.getElementById(
    "prefsync-btn-sync",
  ) as HTMLButtonElement | null;
  const applyBtn = doc.getElementById(
    "prefsync-btn-apply",
  ) as HTMLButtonElement | null;
  if (syncBtn) syncBtn.disabled = !anyChecked;
  if (applyBtn) applyBtn.disabled = !anyChecked;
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

  for (const cat of SYNC_CATEGORIES) {
    const cb = doc.getElementById(`prefsync-cat-${cat.id}`);
    if (cb) {
      (cb as any).checked = isCategoryEnabled(cat.id);
      cb.addEventListener("command", () => {
        Zotero.Prefs.set(cat.prefKey, (cb as any).checked, true);
        updateButtonState(doc);
      });
    }
  }
  updateButtonState(doc);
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
  const autoSync = Zotero.Prefs.get(
    "extensions.zotero.sync.autoSync",
    true,
  ) as boolean;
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
    const collection = getCollection();
    const attachment =
      collection && (await findPreferencesAttachment(collection));
    const filePath = attachment && (await attachment.getFilePathAsync());
    if (!filePath) {
      el.textContent = getString("pref-last-synced-never");
      return;
    }
    const data = JSON.parse(
      (await Zotero.File.getContentsAsync(filePath)) as string,
    );
    el.textContent = data.timestamp
      ? getString("pref-last-synced", {
          args: { time: new Date(data.timestamp).toLocaleString() },
        })
      : getString("pref-last-synced-unknown");
  } catch {
    el.textContent = getString("pref-last-synced-never");
  }
}

function getCollection(): Zotero.Collection | undefined {
  return Zotero.Collections.getByLibrary(Zotero.Libraries.userLibraryID).find(
    (c: Zotero.Collection) => c.name === COLLECTION_NAME,
  );
}

async function getOrCreateCollection(): Promise<Zotero.Collection> {
  let collection = getCollection();
  if (!collection) {
    collection = new Zotero.Collection({
      libraryID: Zotero.Libraries.userLibraryID,
      name: COLLECTION_NAME,
    });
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

async function syncStylesToCloud(collection: Zotero.Collection) {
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
    await Zotero.Attachments.importFromFile({
      file: PathUtils.join(stylesDir, styleName),
      parentItemID: undefined,
      collections: [collection.id],
    });
  }
}

async function applyStylesFromCloud(collection: Zotero.Collection) {
  const stylesDir = getStylesDir();

  // Copy the cloud styles first, and only then consider removing anything
  // local, so a failure or an empty cloud copy never loses local styles.
  const cloudStyles = new Set<string>();
  let allAvailable = true;
  const itemIDs = collection.getChildItems(true);
  for (const id of itemIDs) {
    const item = Zotero.Items.get(id);
    if (item.isAttachment() && item.attachmentFilename?.endsWith(".csl")) {
      const name = item.attachmentFilename;
      cloudStyles.add(name);
      const sourcePath = await item.getFilePathAsync();
      if (sourcePath) {
        await IOUtils.copy(sourcePath, PathUtils.join(stylesDir, name));
      } else {
        // File not downloaded on this device (e.g. "download as needed")
        allAvailable = false;
      }
    }
  }

  // Mirror removals only when the cloud copy is known to be complete. An
  // empty set can mean the other device synced with styles unchecked, and a
  // missing file means the copy here is partial; keep local styles in both.
  if (!cloudStyles.size || !allAvailable) return;

  for (const name of await getCustomStyles()) {
    if (!cloudStyles.has(name)) {
      await IOUtils.remove(PathUtils.join(stylesDir, name), {
        ignoreAbsent: true,
      });
    }
  }
}

function getAddonManager() {
  return (
    ChromeUtils.importESModule
      ? ChromeUtils.importESModule(
          "resource://gre/modules/AddonManager.sys.mjs",
        )
      : ChromeUtils.import("resource://gre/modules/AddonManager.jsm")
  ).AddonManager;
}

async function getInstalledPluginPaths(): Promise<string[]> {
  const profDir = Services.dirsvc.get("ProfD", Components.interfaces.nsIFile);
  const extDir = PathUtils.join(profDir.path, "extensions");
  if (!(await IOUtils.exists(extDir))) return [];
  const selfId = addon.data.config.addonID;
  return (await IOUtils.getChildren(extDir)).filter(
    (f: string) =>
      f.endsWith(".xpi") && !PathUtils.filename(f).startsWith(selfId),
  );
}

async function syncPluginsToCloud(collection: Zotero.Collection) {
  const pluginPaths = await getInstalledPluginPaths();

  const itemIDs = collection.getChildItems(true);
  for (const id of itemIDs) {
    const item = Zotero.Items.get(id);
    if (item.isAttachment() && item.attachmentFilename?.endsWith(".xpi")) {
      await item.eraseTx();
    }
  }
  for (const pluginPath of pluginPaths) {
    await Zotero.Attachments.importFromFile({
      file: pluginPath,
      parentItemID: undefined,
      collections: [collection.id],
    });
  }
}

async function applyPluginsFromCloud(collection: Zotero.Collection) {
  const AM = getAddonManager();
  const itemIDs = collection.getChildItems(true);
  for (const id of itemIDs) {
    const item = Zotero.Items.get(id);
    if (item.isAttachment() && item.attachmentFilename?.endsWith(".xpi")) {
      const sourcePath = await item.getFilePathAsync();
      if (sourcePath) {
        // @ts-expect-error - nsIFile constructor
        const file = Components.classes[
          "@mozilla.org/file/local;1"
        ].createInstance(Components.interfaces.nsIFile);
        file.initWithPath(sourcePath);
        const install = await AM.getInstallForFile(file);
        if (install) await install.install();
      }
    }
  }
}

function collectPreferences(keys: readonly string[]): PreferenceMap {
  const prefs: PreferenceMap = {};
  for (const key of keys) {
    try {
      const val = Zotero.Prefs.get(key, true);
      if (!isDevicePath(val)) prefs[key] = val;
    } catch {
      // Skip if pref doesn't exist
    }
  }

  return prefs;
}

function isPluginPreferenceKey(key: string): boolean {
  return (
    key.startsWith("extensions.") &&
    !ZOTERO_PREF_KEY_SET.has(key) &&
    !key.startsWith(SETTINGSYNC_PREF_PREFIX)
  );
}

function getZoteroPreferences(): PreferenceMap {
  return collectPreferences(ZOTERO_PREF_KEYS);
}

function getPluginPreferences(): PreferenceMap {
  return collectPreferences(
    Zotero.Prefs.rootBranch
      .getChildList("extensions.")
      .filter((key: string) => isPluginPreferenceKey(key)),
  );
}

function filterPreferences(
  prefs: PreferenceMap,
  shouldKeep: (key: string) => boolean,
): PreferenceMap {
  return Object.fromEntries(
    Object.entries(prefs).filter(([key]) => shouldKeep(key)),
  );
}

function pickSavedPreferences(
  data: any,
  field: "zoteroPreferences" | "pluginPreferences",
  shouldKeep: (key: string) => boolean,
): PreferenceMap | undefined {
  if (data[field]) return data[field];
  if (!data.preferences) return undefined;

  return filterPreferences(data.preferences, shouldKeep);
}

function migrateLegacyPreferences(data: any) {
  if (!data.preferences) return;
  data.zoteroPreferences =
    data.zoteroPreferences ??
    filterPreferences(data.preferences, (key) => ZOTERO_PREF_KEY_SET.has(key));
  data.pluginPreferences =
    data.pluginPreferences ??
    filterPreferences(data.preferences, isPluginPreferenceKey);
  delete data.preferences;
}

function applyPreferences(prefs: PreferenceMap) {
  for (const [key, value] of Object.entries(prefs)) {
    // Also filter on apply, so paths saved by older versions are not applied
    if (value !== undefined && !isDevicePath(value)) {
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

    let data: any = { version: 2 };
    const existingAttachment = await findPreferencesAttachment(collection);
    if (existingAttachment) {
      const existingPath = await existingAttachment.getFilePathAsync();
      if (existingPath) {
        try {
          data = JSON.parse(
            (await Zotero.File.getContentsAsync(existingPath)) as string,
          );
        } catch {
          // Start fresh if existing file is corrupted
        }
      }
    }

    const syncZoteroPreferences = isCategoryEnabled("zoteroPreferences");
    const syncPluginPreferences = isCategoryEnabled("pluginPreferences");

    migrateLegacyPreferences(data);
    data.version = 2;
    data.timestamp = new Date().toISOString();
    if (syncZoteroPreferences) {
      data.zoteroPreferences = getZoteroPreferences();
    }
    if (syncPluginPreferences) {
      data.pluginPreferences = getPluginPreferences();
    }
    if (isCategoryEnabled("siteSettings")) {
      data.siteSettings = await getSiteSettings();
    }
    const jsonContent = JSON.stringify(data, null, 2);

    let attachment = existingAttachment;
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
    await IOUtils.remove(tempPath, { ignoreAbsent: true });

    if (isCategoryEnabled("citationStyles")) {
      await syncStylesToCloud(collection);
    }
    if (isCategoryEnabled("installedPlugins")) {
      await syncPluginsToCloud(collection);
    }

    await Zotero.Sync.Runner.sync();
    updateLastSyncTime();
    showToast(getString("pref-sync-success"));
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
    const collection = getCollection();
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

    if (isCategoryEnabled("citationStyles")) {
      await applyStylesFromCloud(collection);
    }
    if (isCategoryEnabled("installedPlugins")) {
      await applyPluginsFromCloud(collection);
    }
    if (isCategoryEnabled("zoteroPreferences")) {
      const prefs = pickSavedPreferences(data, "zoteroPreferences", (key) =>
        ZOTERO_PREF_KEY_SET.has(key),
      );
      if (prefs) applyPreferences(prefs);
    }
    if (isCategoryEnabled("pluginPreferences")) {
      const prefs = pickSavedPreferences(
        data,
        "pluginPreferences",
        isPluginPreferenceKey,
      );
      if (prefs) applyPreferences(prefs);
    }
    if (isCategoryEnabled("siteSettings") && data.siteSettings) {
      await applySiteSettings(data.siteSettings);
    }

    showToast(getString("pref-apply-success"));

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
