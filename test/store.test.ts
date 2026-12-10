import { assert } from "chai";
import { normalizeHash } from "../src/modules/sync/store";

describe("store", function () {
  describe("normalizeHash", function () {
    it("lowercases a hash and strips surrounding whitespace", function () {
      assert.equal(normalizeHash(" ABCdef0123\n"), "abcdef0123");
    });

    it("leaves a normalized hash as it is", function () {
      assert.equal(normalizeHash("abcdef0123"), "abcdef0123");
    });
  });
});
