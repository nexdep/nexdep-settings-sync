/**
 * Decides which preference keys belong to which sync category.
 *
 * This module is pure (no Zotero globals), so the same rules are applied when
 * collecting, when applying, and when cleaning data written by older versions.
 */

/** Curated Zotero-owned preferences synced by the "Zotero settings" category. */
export const ZOTERO_PREF_KEYS: readonly string[] = [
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
];

const ZOTERO_PREF_KEY_SET = new Set(ZOTERO_PREF_KEYS);

const ZOTERO_BRANCH = "extensions.zotero.";
const EXTENSIONS_BRANCH = "extensions.";
const OWN_BRANCH = "extensions.zotero.settingsync.";

/**
 * First segment after `extensions.zotero.` of every preference Zotero itself
 * owns. Taken from Zotero's default preferences and from the names its own
 * code reads and writes. Third-party plugins conventionally use
 * `extensions.zotero.<pluginName>.*`, so anything outside this list is
 * treated as a plugin's.
 */
const ZOTERO_CORE_ROOTS = new Set([
  "annotations",
  "api",
  "architecture",
  "attachmentRenameTemplate",
  "automaticScraperUpdates",
  "automaticSnapshots",
  "automaticTags",
  "autoRecognizeFiles",
  "autoRenameFiles",
  "backup",
  "baseAttachmentPath",
  "browserRequest",
  "buildMismatch",
  "capitalizeTitles",
  "certRevocations",
  "cite",
  "dataDir",
  "debug",
  "documentCitations",
  "downloadAssociatedFiles",
  "export",
  "fallbackLauncher",
  "fallbackSort",
  "feeds",
  "fileHandler",
  "findPDFs",
  "firstRun",
  "firstRun2",
  "firstRunGuidance",
  "firstRunGuidanceShown",
  "fontSize",
  "fulltext",
  "groups",
  "hiddenNotices",
  "hideContextAnnotationRows",
  "httpServer",
  "import",
  "integration",
  "itemPaneHeader",
  "keys",
  "lastAbstractExpand",
  "lastCreatorFieldMode",
  "lastDataDir",
  "lastLongTagDelimiter",
  "lastLongTagMode",
  "lastRenameAssociatedFile",
  "lastSelectedPrefPane",
  "lastViewedFolder",
  "lastWebDAVOrphanPurge",
  "launchNonNativeFiles",
  "layout",
  "naturalSorting",
  "newItemTypeMRU",
  "newLibraryTabTarget",
  "nextConnectorVersionWarning",
  "note",
  "openNoteInNewWindow",
  "openReaderInNewWindow",
  "openURL",
  "pane",
  "postUpgradeBannerVersionShown",
  "prefVersion",
  "proxies",
  "proxyAuthenticationURLs",
  "purge",
  "reader",
  "recentSaveTargets",
  "recognize",
  "recursiveCollections",
  "reopenAccountPrefsOnRestart",
  "report",
  "reportTranslationFailure",
  "retractions",
  "rtfScan",
  "saveRelativeAttachmentPath",
  "scaffold",
  "search",
  "secondarySort",
  "services",
  "showAttachmentFilenames",
  "showAttachmentPreview",
  "showConnectorVersionWarning",
  "showPostUpgradeBanner",
  "showTrashWhenEmpty",
  "sidebarState",
  "sortAttachmentsChronologically",
  "sortCreatorAsString",
  "sortNotesChronologically",
  "sourceList",
  "streaming",
  "sync",
  "tabs",
  "tagSelector",
  "tempStackedMode",
  "translators",
  "trashAutoEmptyDays",
  "triggerProxyAuthentication",
  "uiDensity",
  "undoHistory",
  "useDataDir",
  "vacuum",
  "viewOnDoubleClick",
  "warnOnUnsafeDataDir",
  "zeroconf",
]);

/** Plugin namespaces that live inside a branch Zotero itself owns. */
const PLUGIN_BRANCHES_IN_CORE_ROOTS = [
  "extensions.zotero.translators.better-bibtex.",
];

/**
 * First segment after `extensions.` of the add-on manager's and the
 * application's own state. It describes one installation and must never be
 * copied to another.
 */
const PLATFORM_ROOTS = new Set([
  "abuseReport",
  "addonAbuseReport",
  "background",
  "backgroundServiceWorker",
  "blocklist",
  "content_web_accessible",
  "dataCollectionPermissions",
  "dnr",
  "eventPages",
  "experiments",
  "formautofill",
  "geckoProfiler",
  "getAddons",
  "hotfix",
  "htmlaboutaddons",
  "incognito",
  "install",
  "InstallTrigger",
  "InstallTriggerImpl",
  "langpacks",
  "legacy",
  "logging",
  "manifestV2",
  "manifestV3",
  "ml",
  "pictureinpicture",
  "pocket",
  "quarantinedDomains",
  "quarantineIgnoredByUser",
  "recommendations",
  "remoteSettings",
  "screenshots",
  "sdk",
  "spellcheck",
  "systemAddon",
  "ui",
  "unifiedExtensions",
  "update",
  "userScripts",
  "webapi",
  "webcompat",
  "webcompat-reporter",
  "webextensions",
  "webservice",
  "wpt",
  // Zotero's bundled word-processor integrations: per-install state
  "zoteroMacWordIntegration",
  "zoteroOpenOfficeIntegration",
  "zoteroWinWordIntegration",
]);

/**
 * Preferences in which known plugins keep working data rather than settings,
 * by plugin namespace. None of them is synced or compared: most hold local
 * item, library or conversation IDs, which differ from device to device, and
 * the rest are one-time flags, caches or history that change as the plugin
 * runs. Names are relative to the namespace; a trailing `*` matches every
 * name that starts with what precedes it.
 */
const PLUGIN_STATE_KEYS: Readonly<Record<string, readonly string[]>> = {
  // Citation Tally: lookup history and skip list, keyed by local item ID
  "extensions.zotero.citationtally": [
    "ignoredItems",
    "semanticScholarTitleHistory",
  ],
  // LLM for Zotero: conversations, pinned papers and modes keyed by local
  // item and library IDs; migration and notice flags; cache telemetry
  "extensions.zotero.llmforzotero": [
    "antigravityConversationModeMap",
    "antigravityGlobalConversationMap",
    "antigravityLastAllocated*",
    "claudeCodeConversationModeMap",
    "claudeCodeGlobalConversationMap",
    "claudeCodeLastAllocated*",
    "claudeCodeLegacyDaemonNoticeShown",
    "claudeCodePaperConversationMap",
    "claudeCodePermissionModeMigrationDone",
    "codexAppServerConversationModeMap",
    "codexAppServerGlobalConversationMap",
    "codexAppServerLastAllocated*",
    "codexAppServerPaperConversationMap",
    "codexAppServerPermissionStateMigrationDone",
    "contextCacheTelemetry",
    "lastSeenVersion",
    "lastUsedConversationModeMap",
    "lastUsedGlobalConversationMap",
    "lastUsedPaperConversationMap",
    "modelProviderGroupsMigrationVersion",
    "originalAgentPermissionModeMigrationDone",
    "shortcutDefaultsMigrationVersion",
    "standalonePinnedPapers",
  ],
  // Better Notes: which notes are synced to which local Markdown files
  "extensions.zotero.Knowledge4Zotero": ["syncNoteIds", "syncDetail-*"],
  // Actions and Tags: libraries turned off, by local library ID
  "extensions.actionsTags": ["disabledLibraries"],
};

/** Whether a key is a known plugin's working data rather than a setting. */
export function isPluginStateKey(key: string): boolean {
  const namespace = getPreferenceNamespace(key);
  const names = PLUGIN_STATE_KEYS[namespace];
  if (!names || !key.startsWith(`${namespace}.`)) return false;
  const name = key.slice(namespace.length + 1);
  return names.some((pattern) =>
    pattern.endsWith("*")
      ? name.startsWith(pattern.slice(0, -1))
      : name === pattern,
  );
}

/**
 * Key names that suggest a credential. A heuristic by necessity: plugins
 * choose their own names. `token` only matches as a whole word, so settings
 * such as `maxTokens` or `tokenLimit` still sync.
 */
const SECRET_KEY_PATTERN =
  /api[-_.]?key|private[-_.]?key|secret|passw(?:or)?d|passphrase|credential|(?:access|auth|bearer|refresh)[-_.]?token|token(?![a-z])/i;

export function isZoteroPreferenceKey(key: string): boolean {
  return ZOTERO_PREF_KEY_SET.has(key);
}

/** Whether a key looks like it stores a credential. */
export function isSecretKey(key: string): boolean {
  return SECRET_KEY_PATTERN.test(key);
}

function isZoteroCoreKey(key: string): boolean {
  if (!key.startsWith(ZOTERO_BRANCH)) return false;
  if (PLUGIN_BRANCHES_IN_CORE_ROOTS.some((b) => key.startsWith(b))) {
    return false;
  }
  const root = key.slice(ZOTERO_BRANCH.length).split(".")[0];
  return ZOTERO_CORE_ROOTS.has(root);
}

function isPlatformKey(key: string): boolean {
  if (key.startsWith(ZOTERO_BRANCH)) return false;
  const rest = key.slice(EXTENSIONS_BRANCH.length);
  // Plugins always use a namespace; flat keys such as
  // `extensions.lastAppVersion` are add-on manager state.
  if (!rest.includes(".")) return true;
  return PLATFORM_ROOTS.has(rest.split(".")[0]);
}

/**
 * Whether a key is a third-party plugin's setting, synced by the "Plugin
 * configurations" category. Zotero's own preferences, application state,
 * this plugin's preferences, likely credentials and known plugins' working
 * data are all excluded.
 */
export function isPluginPreferenceKey(key: string): boolean {
  return (
    key.startsWith(EXTENSIONS_BRANCH) &&
    !key.startsWith(OWN_BRANCH) &&
    !isZoteroCoreKey(key) &&
    !isPlatformKey(key) &&
    !isSecretKey(key) &&
    !isPluginStateKey(key)
  );
}

/**
 * The namespace a preference belongs to, which for plugin preferences
 * identifies the plugin: `extensions.zotero.<name>` or `extensions.<name>`.
 */
export function getPreferenceNamespace(key: string): string {
  const branch = key.startsWith(ZOTERO_BRANCH)
    ? ZOTERO_BRANCH
    : key.startsWith(EXTENSIONS_BRANCH)
      ? EXTENSIONS_BRANCH
      : "";
  const pluginBranch = PLUGIN_BRANCHES_IN_CORE_ROOTS.find((b) =>
    key.startsWith(b),
  );
  if (pluginBranch) return pluginBranch.slice(0, -1);
  return branch + key.slice(branch.length).split(".")[0];
}
