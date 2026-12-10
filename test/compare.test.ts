import { assert } from "chai";
import {
  compareFiles,
  comparePluginFile,
  compareSiteSettings,
  compareSnapshots,
  countDifferences,
  isSame,
  needsDownload,
  skipPluginFile,
} from "../src/modules/sync/compare";
import { normalizeHash } from "../src/modules/sync/store";

const A = "extensions.zotero.sync.autoSync";
const B = "extensions.zotero.export.quickCopy.setting";
const C = "extensions.zotero.recursiveCollections";

const never = () => false;
const always = () => true;
const byNumber = (a: string, b: string) => Number(a) - Number(b);

describe("compare", function () {
  describe("compareSnapshots", function () {
    it("finds nothing between equal snapshots", function () {
      const snapshot = { [A]: true, [B]: "bibliography=apa" };
      const diff = compareSnapshots(snapshot, { ...snapshot }, always);
      assert.isTrue(isSame(diff));
    });

    it("reports changed values and values only in the cloud", function () {
      const diff = compareSnapshots(
        { [A]: true },
        { [A]: false, [B]: 1 },
        never,
      );
      assert.deepEqual(diff.changed, [A]);
      assert.deepEqual(diff.cloudOnly, [B]);
      assert.equal(countDifferences(diff), 2);
    });

    it("does not compare device-specific values on either side", function () {
      const diff = compareSnapshots(
        { [A]: null, [B]: "/home/me/Zotero", [C]: true },
        { [A]: "x", [B]: "y", [C]: "/Users/me/Zotero" },
        always,
      );
      assert.isTrue(isSame(diff));
    });

    it("reports local-only values only if applying would reset them", function () {
      const local = { [A]: true, [B]: "x" };
      assert.isTrue(isSame(compareSnapshots(local, {}, never)));
      assert.deepEqual(
        compareSnapshots(local, {}, (key) => key === B).localOnly,
        [B],
      );
    });

    it("does not count a value missing from the cloud as only local when it is device-specific", function () {
      const diff = compareSnapshots({ [A]: null }, {}, always);
      assert.isTrue(isSame(diff));
    });
  });

  describe("compareSiteSettings", function () {
    it("ignores order", function () {
      const one = { key: "a.com", value: "1" };
      const two = { key: "b.com", value: "2" };
      assert.isTrue(isSame(compareSiteSettings([one, two], [two, one])));
    });

    it("reports added, removed and changed rules", function () {
      const diff = compareSiteSettings(
        [
          { key: "a.com", value: "1" },
          { key: "b.com", value: "2" },
        ],
        [
          { key: "a.com", value: "9" },
          { key: "c.com", value: "3" },
        ],
      );
      assert.deepEqual(diff.changed, ["a.com"]);
      assert.deepEqual(diff.localOnly, ["b.com"]);
      assert.deepEqual(diff.cloudOnly, ["c.com"]);
    });
  });

  describe("compareFiles", function () {
    it("matches hashes that differ only in case once normalized", function () {
      const diff = compareFiles(
        new Map([["apa-x.csl", normalizeHash("ABCDEF")]]),
        new Map([["apa-x.csl", normalizeHash(" abcdef\n")]]),
      );
      assert.isTrue(isSame(diff));
    });

    it("keeps files with an unknown cloud hash apart from differences", function () {
      const diff = compareFiles(
        new Map([
          ["a.csl", "1"],
          ["b.csl", "2"],
        ]),
        new Map<string, string | null>([
          ["a.csl", null],
          ["b.csl", "3"],
          ["c.csl", null],
        ]),
      );
      assert.deepEqual(diff.unknown, ["a.csl"]);
      assert.deepEqual(diff.changed, ["b.csl"]);
      assert.deepEqual(diff.cloudOnly, ["c.csl"]);
    });
  });

  describe("comparePluginFile", function () {
    it("treats identical files as the same", function () {
      const file = { hash: "aa", version: null };
      assert.equal(comparePluginFile(file, file, byNumber), "same");
    });

    it("lets versions decide when the files differ", function () {
      const local = { hash: "aa", version: "1" };
      assert.equal(
        comparePluginFile(local, { hash: "bb", version: "2" }, byNumber),
        "cloud-newer",
      );
      assert.equal(
        comparePluginFile(local, { hash: "bb", version: "0" }, byNumber),
        "local-newer",
      );
      assert.equal(
        comparePluginFile(local, { hash: "bb", version: "1" }, byNumber),
        "same",
      );
    });

    it("falls back to hashes when a version is unknown", function () {
      const local = { hash: "aa", version: "1" };
      assert.equal(
        comparePluginFile(local, { hash: "bb", version: null }, byNumber),
        "differs",
      );
      assert.equal(
        comparePluginFile(local, { hash: null, version: null }, byNumber),
        "unknown",
      );
    });

    it("reports a file on one side only", function () {
      const file = { hash: "aa", version: "1" };
      assert.equal(comparePluginFile(file, undefined, byNumber), "local-only");
      assert.equal(comparePluginFile(undefined, file, byNumber), "cloud-only");
    });
  });

  describe("skipPluginFile", function () {
    it("uploads every file that differs", function () {
      for (const state of [
        "cloud-newer",
        "local-newer",
        "differs",
        "local-only",
        "cloud-only",
        "unknown",
      ] as const) {
        assert.isUndefined(skipPluginFile(state, "upload"), state);
      }
    });

    it("never downgrades or removes a plugin when applying", function () {
      assert.equal(skipPluginFile("local-newer", "apply"), "local-newer");
      assert.equal(skipPluginFile("local-only", "apply"), "never-removed");
      assert.isUndefined(skipPluginFile("cloud-newer", "apply"));
      assert.isUndefined(skipPluginFile("cloud-only", "apply"));
    });
  });

  describe("needsDownload", function () {
    it("fetches only files that applying may install", function () {
      assert.isTrue(needsDownload("cloud-newer"));
      assert.isTrue(needsDownload("cloud-only"));
      assert.isTrue(needsDownload("differs"));
      assert.isTrue(needsDownload("unknown"));
      assert.isFalse(needsDownload("same"));
      assert.isFalse(needsDownload("local-newer"));
      assert.isFalse(needsDownload("local-only"));
    });
  });
});
