import { assert } from "chai";
import {
  type PluginInfo,
  createPluginFilter,
  getUniformChoice,
  isAnyPluginSelected,
  isPluginSelected,
  parsePluginChoices,
  selectAllPlugins,
  selectPlugin,
} from "../src/modules/sync/pluginSelection";

function plugin(id: string, overrides: Partial<PluginInfo> = {}): PluginInfo {
  return { id, name: id, enabled: true, namespaces: [], ...overrides };
}

describe("pluginSelection", function () {
  it("falls back to the choice for all plugins", function () {
    const selection = selectPlugin(selectAllPlugins(true), "a@x", false);
    assert.isFalse(isPluginSelected(selection, "a@x"));
    assert.isTrue(isPluginSelected(selection, "b@x"));
  });

  it("only stores choices that differ from the fallback", function () {
    const off = selectPlugin(selectAllPlugins(true), "a@x", false);
    assert.deepEqual(off.choices, { "a@x": false });
    assert.deepEqual(selectPlugin(off, "a@x", true).choices, {});
  });

  it("drops individual choices when all plugins are chosen", function () {
    assert.deepEqual(selectAllPlugins(false), { fallback: false, choices: {} });
  });

  it("reports a uniform choice only when every plugin follows it", function () {
    const selection = selectPlugin(selectAllPlugins(true), "a@x", false);
    assert.isNull(getUniformChoice(selection, ["a@x", "b@x"]));
    assert.isTrue(getUniformChoice(selection, ["b@x"]));
    assert.isNull(getUniformChoice(selection, ["a@x"]));
  });

  it("knows whether anything is selected", function () {
    assert.isFalse(isAnyPluginSelected(selectAllPlugins(false)));
    assert.isTrue(
      isAnyPluginSelected(selectPlugin(selectAllPlugins(false), "a@x", true)),
    );
  });

  it("ignores stored choices that are not valid", function () {
    assert.deepEqual(parsePluginChoices('{"a@x":false,"b@x":"no"}'), {
      "a@x": false,
    });
    assert.deepEqual(parsePluginChoices("not json"), {});
    assert.deepEqual(parsePluginChoices("[true]"), {});
  });

  it("attributes settings to the plugin that declares them", function () {
    const plugins = [
      plugin("dev@daeh.info", { namespaces: ["extensions.zotero.tally"] }),
    ];
    const filter = createPluginFilter(
      selectPlugin(selectAllPlugins(true), "dev@daeh.info", false),
      plugins,
    );
    assert.isFalse(filter.includesPlugin("dev@daeh.info"));
    assert.isFalse(filter.includesPreference("extensions.zotero.tally.a.b"));
    assert.isTrue(filter.includesPreference("extensions.zotero.other.a"));
  });

  it("attributes undeclared settings by plugin name", function () {
    const plugins = [
      plugin("zotero-ntags@nexdep.com"),
      plugin("better-bibtex@iris-advies.com"),
    ];
    let selection = selectAllPlugins(true);
    selection = selectPlugin(selection, "zotero-ntags@nexdep.com", false);
    selection = selectPlugin(selection, "better-bibtex@iris-advies.com", false);
    const filter = createPluginFilter(selection, plugins);
    assert.isFalse(filter.includesPreference("extensions.zotero.ntags.x"));
    assert.isFalse(
      filter.includesPreference(
        "extensions.zotero.translators.better-bibtex.citekeyFormat",
      ),
    );
    assert.isTrue(filter.includesPreference("extensions.zotero.pdf.x"));
  });

  it("lets unattributed settings and plugins follow the fallback", function () {
    const filter = createPluginFilter(selectAllPlugins(false), []);
    assert.isFalse(filter.includesPlugin("unknown@x"));
    assert.isFalse(filter.includesPreference("extensions.zotero.unknown.x"));
  });

  it("never includes a disabled plugin or its settings", function () {
    const filter = createPluginFilter(selectAllPlugins(true), [
      plugin("a@x", { enabled: false, namespaces: ["extensions.zotero.aaa"] }),
    ]);
    assert.isFalse(filter.includesPlugin("a@x"));
    assert.isFalse(filter.includesPreference("extensions.zotero.aaa.x"));
  });
});
