import { assert } from "chai";
import { groupByName, pickCurrent } from "../src/modules/sync/duplicates";

const copy = (key: string, dateModified: string, name = "a.csl") => ({
  key,
  dateModified,
  name,
});

describe("duplicates", function () {
  describe("pickCurrent", function () {
    it("picks the most recently modified copy", function () {
      const older = copy("ZZZZZZZZ", "2026-01-01 10:00:00");
      const newer = copy("AAAAAAAA", "2026-01-02 09:00:00");
      assert.strictEqual(pickCurrent([older, newer]), newer);
      assert.strictEqual(pickCurrent([newer, older]), newer);
    });

    it("breaks ties by key, whatever the order", function () {
      const a = copy("AAAAAAAA", "2026-01-01 10:00:00");
      const b = copy("BBBBBBBB", "2026-01-01 10:00:00");
      assert.strictEqual(pickCurrent([a, b]), b);
      assert.strictEqual(pickCurrent([b, a]), b);
    });

    it("finds nothing among no copies", function () {
      assert.isUndefined(pickCurrent([]));
    });
  });

  describe("groupByName", function () {
    it("separates the current copy from those it supersedes", function () {
      const old = copy("AAAAAAAA", "2026-01-01 10:00:00");
      const current = copy("BBBBBBBB", "2026-01-03 10:00:00");
      const other = copy("CCCCCCCC", "2026-01-02 10:00:00", "b.csl");
      const groups = groupByName([old, other, current], (c) => c.name);
      assert.deepEqual([...groups.keys()].sort(), ["a.csl", "b.csl"]);
      assert.strictEqual(groups.get("a.csl")!.current, current);
      assert.deepEqual(groups.get("a.csl")!.superseded, [old]);
      assert.strictEqual(groups.get("b.csl")!.current, other);
      assert.deepEqual(groups.get("b.csl")!.superseded, []);
    });
  });
});
