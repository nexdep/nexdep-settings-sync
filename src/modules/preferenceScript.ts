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
  "modern-humanities-research-association-notes.csl",
  "modern-language-association.csl",
  "nature.csl",
  "vancouver.csl",
];

const EXCLUDED_PREF_PATTERNS = [
  "extensions.zotero.dataDir",
  "extensions.zotero.firstRun",
  "extensions.zotero.prefVersion",
];

// Non-extension prefs to sync (extension.* prefs are collected dynamically)
const PREF_KEYS = [
  "browser.theme.toolbar-theme",
  "intl.locale.requested",
  "bidi.browser.ui",
];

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
  const itemIDs = collection.getChildItems(true);
  for (const id of itemIDs) {
    const item = Zotero.Items.get(id);
    if (item.isAttachment() && item.attachmentFilename?.endsWith(".csl")) {
      const sourcePath = await item.getFilePathAsync();
      if (sourcePath) {
        await IOUtils.copy(
          sourcePath,
          PathUtils.join(stylesDir, item.attachmentFilename),
        );
      }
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

function getAllPreferences(): Record<string, any> {
  const prefs: Record<string, any> = {};
  const rootBranch = Zotero.Prefs.rootBranch;

  for (const key of PREF_KEYS) {
    try {
      prefs[key] = Zotero.Prefs.get(key, true);
    } catch {
      // Skip if pref doesn't exist
    }
  }

  const dynamicKeys = rootBranch
    .getChildList("extensions.")
    .filter(
      (k: string) =>
        !EXCLUDED_PREF_PATTERNS.some((p) => k.startsWith(p)) && !(k in prefs),
    );
  for (const key of dynamicKeys) {
    try {
      prefs[key] = Zotero.Prefs.get(key, true);
    } catch {
      // Skip if pref can't be read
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
    await IOUtils.remove(tempPath, { ignoreAbsent: true });

    await syncStylesToCloud(collection);
    await syncPluginsToCloud(collection);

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

    if (!data.preferences) {
      showToast(getString("pref-error-format"), "fail");
      return;
    }

    await applyStylesFromCloud(collection);
    await applyPluginsFromCloud(collection);

    applyPreferences(data.preferences);
    if (data.siteSettings) await applySiteSettings(data.siteSettings);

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
