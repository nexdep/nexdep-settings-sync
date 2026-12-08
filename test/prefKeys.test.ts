import { assert } from "chai";
import {
  ZOTERO_PREF_KEYS,
  getPreferenceNamespace,
  isPluginPreferenceKey,
  isPluginStateKey,
  isSecretKey,
  isZoteroPreferenceKey,
} from "../src/modules/sync/prefKeys";

describe("prefKeys", function () {
  it("treats third-party plugin settings as plugin preferences", function () {
    for (const key of [
      "extensions.zotero.ZoteroPDFTranslate.sourceLanguage",
      "extensions.zotero.translators.better-bibtex.citekeyFormat",
      "extensions.zotero.jasminum.autoupdate",
      "extensions.shortdoi.autoretrieve",
    ]) {
      assert.isTrue(isPluginPreferenceKey(key), key);
    }
  });

  it("keeps Zotero's own preferences out of plugin preferences", function () {
    for (const key of [
      "extensions.zotero.dataDir",
      "extensions.zotero.useDataDir",
      "extensions.zotero.baseAttachmentPath",
      "extensions.zotero.sync.server.username",
      "extensions.zotero.translators.RIS.import.ignoreUnknown",
      "extensions.zotero.firstRun2",
      ...ZOTERO_PREF_KEYS,
    ]) {
      assert.isFalse(isPluginPreferenceKey(key), key);
    }
  });

  it("keeps application state out of plugin preferences", function () {
    for (const key of [
      "extensions.lastAppVersion",
      "extensions.databaseSchema",
      "extensions.webextensions.uuids",
      "extensions.getAddons.cache.enabled",
      "extensions.zoteroMacWordIntegration.version",
      "browser.theme.toolbar-theme",
    ]) {
      assert.isFalse(isPluginPreferenceKey(key), key);
    }
  });

  it("keeps this plugin's preferences out of plugin preferences", function () {
    assert.isFalse(
      isPluginPreferenceKey("extensions.zotero.settingsync.sync.siteSettings"),
    );
  });

  it("recognizes keys that hold credentials", function () {
    for (const key of [
      "extensions.zotero.llm.apiKey",
      "extensions.zotero.llm.openai_api_key",
      "extensions.zotero.ZoteroPDFTranslate.secretObj",
      "extensions.zotero.notion.token",
      "extensions.zotero.notion.accessToken",
      "extensions.zotero.webdavx.password",
    ]) {
      assert.isTrue(isSecretKey(key), key);
      assert.isFalse(isPluginPreferenceKey(key), key);
    }
  });

  it("does not mistake ordinary settings for credentials", function () {
    for (const key of [
      "extensions.zotero.llm.maxTokens",
      "extensions.zotero.llm.tokenLimit",
      "extensions.zotero.llm.keyboardShortcut",
    ]) {
      assert.isFalse(isSecretKey(key), key);
    }
  });

  it("only accepts curated keys as Zotero preferences", function () {
    assert.isTrue(isZoteroPreferenceKey("extensions.zotero.sync.autoSync"));
    assert.isFalse(isZoteroPreferenceKey("extensions.zotero.dataDir"));
  });

  it("groups plugin preferences by plugin", function () {
    assert.equal(
      getPreferenceNamespace("extensions.zotero.jasminum.pdf.rename"),
      "extensions.zotero.jasminum",
    );
    assert.equal(
      getPreferenceNamespace("extensions.shortdoi.autoretrieve"),
      "extensions.shortdoi",
    );
    assert.equal(
      getPreferenceNamespace("extensions.zotero.translators.better-bibtex.x"),
      "extensions.zotero.translators.better-bibtex",
    );
  });

  it("keeps known plugins' working data out of plugin preferences", function () {
    for (const key of [
      "extensions.zotero.citationtally.ignoredItems",
      "extensions.zotero.citationtally.semanticScholarTitleHistory",
      "extensions.zotero.llmforzotero.claudeCodePaperConversationMap",
      "extensions.zotero.llmforzotero.claudeCodeLastAllocatedGlobalConversationKey",
      "extensions.zotero.llmforzotero.modelProviderGroupsMigrationVersion",
      "extensions.zotero.llmforzotero.standalonePinnedPapers",
      "extensions.zotero.Knowledge4Zotero.syncNoteIds",
      "extensions.zotero.Knowledge4Zotero.syncDetail-1234",
      "extensions.actionsTags.disabledLibraries",
    ]) {
      assert.isTrue(isPluginStateKey(key), key);
      assert.isFalse(isPluginPreferenceKey(key), key);
    }
  });

  it("still syncs the settings of plugins with known working data", function () {
    for (const key of [
      "extensions.zotero.citationtally.databaseOrder",
      "extensions.zotero.citationtally.autoUpdate",
      "extensions.zotero.citationtally.ignoredItemsRetryDays",
      "extensions.zotero.llmforzotero.model",
      "extensions.zotero.llmforzotero.codexAppServerPermissionState",
      "extensions.zotero.Knowledge4Zotero.syncPeriodSeconds",
      "extensions.actionsTags.showPopup",
      // The same name under another plugin is that plugin's own business
      "extensions.zotero.otherplugin.ignoredItems",
    ]) {
      assert.isFalse(isPluginStateKey(key), key);
      assert.isTrue(isPluginPreferenceKey(key), key);
    }
  });
});
