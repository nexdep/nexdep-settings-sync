import { assert } from "chai";
import {
  type CategoryStatus,
  type PluginStatus,
  type SyncStatus,
  countPlannedChanges,
} from "../src/modules/sync";

const same: CategoryStatus = { state: "same", synced: true };

function status(overrides: Partial<SyncStatus> = {}): SyncStatus {
  return {
    categories: {
      zoteroPreferences: same,
      citationStyles: same,
      siteSettings: same,
    },
    plugins: [],
    otherPluginPreferences: { keys: [], synced: true },
    ...overrides,
  };
}

function plugin(overrides: Partial<PluginStatus> = {}): PluginStatus {
  return {
    id: "a@example.com",
    name: "A",
    file: "same",
    preferences: [],
    synced: true,
    ...overrides,
  };
}

describe("countPlannedChanges", function () {
  it("finds nothing when everything is in sync", function () {
    assert.equal(countPlannedChanges(status()), 0);
  });

  it("counts categories that differ, unless skipped", function () {
    const result = countPlannedChanges(
      status({
        categories: {
          zoteroPreferences: { state: "differs", synced: true },
          citationStyles: {
            state: "differs",
            synced: false,
            skip: "excluded",
          },
          siteSettings: { state: "unknown", synced: true },
        },
      }),
    );
    assert.equal(result, 1);
  });

  it("counts settings of plugins not installed here, unless skipped", function () {
    const keys = ["extensions.other.key"];
    assert.equal(
      countPlannedChanges(
        status({ otherPluginPreferences: { keys, synced: true } }),
      ),
      1,
    );
    assert.equal(
      countPlannedChanges(
        status({
          otherPluginPreferences: { keys, synced: false, skip: "excluded" },
        }),
      ),
      0,
    );
  });

  it("counts plugins whose file or settings would change", function () {
    const result = countPlannedChanges(
      status({
        plugins: [
          plugin({ id: "new", file: "cloud-only" }),
          plugin({ id: "unknown", file: "unknown" }),
          plugin({ id: "kept", file: "local-newer", fileSkip: "local-newer" }),
          plugin({
            id: "settings-only",
            file: "local-newer",
            fileSkip: "local-newer",
            preferences: ["extensions.a.key"],
          }),
          plugin({ id: "excluded", file: "cloud-newer", skip: "excluded" }),
        ],
      }),
    );
    assert.equal(result, 2);
  });
});
