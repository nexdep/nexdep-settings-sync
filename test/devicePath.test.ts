import { assert } from "chai";
import { isDevicePath } from "../src/modules/sync/devicePath";

describe("isDevicePath", function () {
  it("recognizes absolute paths on every platform", function () {
    for (const value of [
      "/home/user/Zotero",
      "/mnt/data/Zotero",
      "/Volumes/External/Zotero",
      "/usr/bin/okular",
      "C:\\Users\\user\\Zotero",
      "d:\\Zotero",
      "D:/Zotero",
      "\\\\nas\\share\\Zotero",
      "~/Zotero",
      "file:///home/user/paper.pdf",
    ]) {
      assert.isTrue(isDevicePath(value), value);
    }
  });

  it("leaves ordinary values alone", function () {
    for (const value of [
      "",
      "system",
      "apa",
      "en-US",
      "bibliography=http://www.zotero.org/styles/apa",
      "https://example.com/dav",
      "//cdn.example.com/x",
      "{{ firstCreator }} - {{ title }}",
      true,
      42,
      null,
      undefined,
    ]) {
      assert.isFalse(isDevicePath(value), String(value));
    }
  });
});
