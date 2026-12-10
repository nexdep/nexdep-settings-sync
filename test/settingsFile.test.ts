import { assert } from "chai";
import { SETTINGS_VERSION } from "../src/modules/sync/constants";
import { SyncError } from "../src/modules/sync/errors";
import {
  createSettings,
  isCompleteSnapshot,
  parseSettings,
  serializeSettings,
} from "../src/modules/sync/settingsFile";

const ZOTERO_KEY = "extensions.zotero.sync.autoSync";
const PLUGIN_KEY = "extensions.zotero.jasminum.autoupdate";
const SECRET_KEY = "extensions.zotero.llm.apiKey";
const CORE_KEY = "extensions.zotero.dataDir";

describe("settingsFile", function () {
  it("round-trips current data", function () {
    const data = {
      ...createSettings(),
      timestamp: "2026-01-01T00:00:00.000Z",
      zoteroPreferences: { [ZOTERO_KEY]: true },
      pluginPreferences: { [PLUGIN_KEY]: null },
      siteSettings: [{ key: "example.com", value: "bibliography=apa" }],
    };
    assert.deepEqual(parseSettings(serializeSettings(data)), data);
    assert.isTrue(isCompleteSnapshot(data));
  });

  it("splits the single preference map of version 1", function () {
    const data = parseSettings(
      JSON.stringify({ preferences: { [ZOTERO_KEY]: false, [PLUGIN_KEY]: 1 } }),
    );
    assert.deepEqual(data.zoteroPreferences, { [ZOTERO_KEY]: false });
    assert.deepEqual(data.pluginPreferences, { [PLUGIN_KEY]: 1 });
    assert.isFalse(isCompleteSnapshot(data));
  });

  it("drops keys older versions should not have stored", function () {
    const data = parseSettings(
      JSON.stringify({
        version: 2,
        zoteroPreferences: { [ZOTERO_KEY]: true, [PLUGIN_KEY]: true },
        pluginPreferences: {
          [PLUGIN_KEY]: true,
          [SECRET_KEY]: "sk-123",
          [CORE_KEY]: "D:/Zotero",
          "extensions.lastAppVersion": "7.0",
        },
      }),
    );
    assert.deepEqual(data.zoteroPreferences, { [ZOTERO_KEY]: true });
    assert.deepEqual(data.pluginPreferences, { [PLUGIN_KEY]: true });
  });

  it("rejects content that is not a settings file", function () {
    for (const text of [
      "",
      "not json",
      "[]",
      "null",
      JSON.stringify({ zoteroPreferences: [] }),
      JSON.stringify({ pluginPreferences: { [PLUGIN_KEY]: { a: 1 } } }),
      JSON.stringify({ siteSettings: {} }),
      JSON.stringify({ siteSettings: [{ key: "example.com" }] }),
    ]) {
      assert.throws(() => parseSettings(text), SyncError, undefined, text);
    }
  });

  it("refuses a file written by a newer version", function () {
    const text = JSON.stringify({
      version: SETTINGS_VERSION + 1,
      zoteroPreferences: { [ZOTERO_KEY]: true },
      futureData: { anything: 1 },
    });
    try {
      parseSettings(text);
      assert.fail("a newer file was read");
    } catch (e) {
      assert.instanceOf(e, SyncError);
      // Not the "invalid format" error, which an upload may overwrite
      assert.equal((e as SyncError).messageId, "pref-error-newer-version");
    }
  });

  it("reads a file of the current version", function () {
    const data = parseSettings(
      JSON.stringify({
        version: SETTINGS_VERSION,
        zoteroPreferences: { [ZOTERO_KEY]: true },
      }),
    );
    assert.equal(data.version, SETTINGS_VERSION);
    assert.deepEqual(data.zoteroPreferences, { [ZOTERO_KEY]: true });
  });
});
