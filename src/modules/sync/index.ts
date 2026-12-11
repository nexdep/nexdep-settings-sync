/**
 * What the pane asks of the sync layer: how this device compares with the
 * cloud, and the two operations, planned before they run.
 *
 * An operation is planned once: the plan captures the user's choices, the
 * comparison of every kind of data, and what the operation will change. The
 * pane shows the plan for confirmation, and running it does what was shown,
 * without comparing again.
 *
 * Everything here throws on failure: a `SyncError` carries a message for the
 * user, anything else is unexpected.
 */

import {
  CATEGORY_IDS,
  type CategoryId,
  getPluginSelection,
  isCategoryEnabled,
} from "./categories";
import { markCloudSeen } from "./cloudSeen";
import {
  type Difference,
  type Direction,
  type PluginFileState,
  type SkipReason,
  compareSiteSettings,
  isSame,
  skipPluginFile,
} from "./compare";
import { SETTINGS_FILENAME, SETTINGS_VERSION } from "./constants";
import { SyncError } from "./errors";
import {
  type PluginFilter,
  type PluginInfo,
  type PluginSelection,
  createPluginFilter,
  findOwner,
  isPluginSelected,
} from "./pluginSelection";
import {
  type InstalledPlugin,
  type PluginFileStates,
  applyPlugins,
  comparePlugins,
  getInstalledPlugins,
  uploadPlugins,
} from "./plugins";
import {
  applyPluginPreferences,
  applyZoteroPreferences,
  collectPluginPreferences,
  collectZoteroPreferences,
  comparePluginPreferences,
  compareZoteroPreferences,
} from "./preferences";
import { getPreferenceNamespace } from "./prefKeys";
import {
  type SettingsData,
  createSettings,
  filterKeys,
  isCompleteSnapshot,
} from "./settingsFile";
import {
  readLocalSettings,
  readSettings,
  writeSettings,
} from "./settingsStore";
import { applySiteSettings, collectSiteSettings } from "./siteSettings";
import {
  findFile,
  getContainer,
  isUploaded,
  resolveContainer,
  resolveOrCreateContainer,
} from "./store";
import {
  type StyleComparison,
  applyStyles,
  compareStyles,
  uploadStyles,
} from "./styles";
import { isSyncReady, syncLibrary } from "./zoteroSync";

export { SyncError, isSyncReady };
export { getLastSeenCloud, markCloudSeen } from "./cloudSeen";
export type { Direction, SkipReason };

/**
 * - `same`: nothing known to differ
 * - `differs`: see the difference
 * - `not-synced`: nothing of this kind is in the cloud yet
 * - `unknown`: the cloud copy is not on this device or cannot be read
 */
export type CategoryState = "same" | "differs" | "not-synced" | "unknown";

export interface CategoryStatus {
  state: CategoryState;
  diff?: Difference;
  /** Whether the user syncs this; if not, the state is for information. */
  synced: boolean;
  /** In a plan: why the operation leaves the difference as it is. */
  skip?: SkipReason;
}

export interface PluginStatus {
  id: string;
  /** The plugin's name, or its ID if it is not installed here. */
  name: string;
  file: PluginFileState;
  /** The plugin's settings that differ, by key. */
  preferences: string[];
  /** Whether the user syncs this plugin. */
  synced: boolean;
  /** In a plan: why the operation leaves the whole plugin as it is. */
  skip?: SkipReason;
  /** In a plan: why the operation leaves the plugin's file as it is. */
  fileSkip?: SkipReason;
}

export interface SyncStatus {
  categories: Record<CategoryId, CategoryStatus>;
  plugins: PluginStatus[];
  /**
   * Settings that differ and belong to no plugin installed here, by key.
   * They follow the "All plugins" choice.
   */
  otherPluginPreferences: {
    keys: string[];
    synced: boolean;
    skip?: SkipReason;
  };
  /** When the settings in the cloud were synced, if known. */
  cloudTimestamp?: string;
}

/** Everything an operation decides with, gathered once. */
interface Snapshot {
  /** `undefined` if nothing is in the cloud yet. */
  container?: Zotero.Item;
  /**
   * The synced settings; `null` if there are none or, when uploading, if
   * they cannot be read and are about to be replaced.
   */
  settings: SettingsData | null;
  /** Whether the container holds a settings file, read or not. */
  hasSettingsFile: boolean;
  installed: InstalledPlugin[];
  /** The user's plugin choices, as planned with. */
  selection: PluginSelection;
  /**
   * The plugins settings are attributed to: those installed here and, when
   * applying, those it is about to install.
   */
  owners: PluginInfo[];
  filter: PluginFilter;
  /** The kinds of data the user syncs. */
  enabled: Record<CategoryId, boolean>;
  pluginFiles: PluginFileStates;
  styles: StyleComparison;
}

/**
 * How this device differs from what is in the cloud, for each kind of data,
 * with preferences compared as applying would change them. Changes nothing,
 * and touches the network only when asked to.
 *
 * @param refresh - sync the library first and download the settings file if
 *   needed, rather than compare with what is already on this device
 */
export async function getSyncStatus({
  refresh = false,
}: { refresh?: boolean } = {}): Promise<SyncStatus> {
  return describe(await takeSnapshot(refresh));
}

/** An operation, planned against the latest state of the cloud. */
export class SyncPlan {
  private ran = false;

  private constructor(
    readonly direction: Direction,
    /** What the operation changes, and why it leaves the rest. */
    readonly status: SyncStatus,
    private readonly snapshot: Snapshot,
  ) {}

  /**
   * Syncs the library and plans the operation. Changes nothing else.
   *
   * @throws SyncError if applying is planned and nothing is in the cloud
   */
  static async create(direction: Direction): Promise<SyncPlan> {
    const snapshot = await takeSnapshot(true, direction);
    if (direction === "apply") {
      if (!snapshot.container) throw new SyncError("pref-error-no-data");
      if (!snapshot.settings) throw new SyncError("pref-error-no-file");
    }
    return new SyncPlan(
      direction,
      await describe(snapshot, direction),
      snapshot,
    );
  }

  /** Carries out the plan; a plan runs only once. */
  async run(): Promise<void> {
    if (this.ran) throw new Error("This plan has already run");
    this.ran = true;
    let timestamp: string | undefined;
    if (this.direction === "upload") {
      timestamp = await this.upload();
    } else {
      await this.apply();
      timestamp = this.snapshot.settings?.timestamp;
    }
    // What is in the cloud now is known here: the startup check leaves it
    markCloudSeen(timestamp);
  }

  /**
   * Saves this device's settings to the library and uploads them.
   *
   * @returns the timestamp of the settings uploaded
   */
  private async upload(): Promise<string | undefined> {
    const { styles, enabled, filter, installed, pluginFiles } = this.snapshot;
    // The library was synced when planning, so this builds on what other
    // devices had synced instead of creating a second container
    const container = await resolveOrCreateContainer();
    const settings = await buildSettings(this.snapshot);
    await writeSettings(container, settings);
    if (enabled.citationStyles) await uploadStyles(container, styles);
    await uploadPlugins(
      container,
      installed.filter((plugin) => filter.includesPlugin(plugin.id)),
      pluginFiles,
      filter,
    );

    await syncLibrary();
    if (!isUploaded(container)) {
      throw new SyncError("pref-error-upload-incomplete");
    }
    return settings.timestamp;
  }

  /** Applies the synced settings to this device. */
  private async apply(): Promise<void> {
    const { settings, enabled, filter, selection, pluginFiles, styles } =
      this.snapshot;
    const container = await resolveContainer();
    if (!container) throw new SyncError("pref-error-no-data");
    if (!settings) throw new SyncError("pref-error-no-file");
    const complete = isCompleteSnapshot(settings);

    // Plugins go first: installing one registers its default preferences,
    // which the synced configuration then overrides
    if (enabled.citationStyles) await applyStyles(container, styles);
    await applyPlugins(container, pluginFiles, filter);
    // Plugins just installed are known by what they declare only now: their
    // settings would otherwise follow "All plugins" instead of their choice
    const preferenceFilter = createPluginFilter(
      selection,
      await getInstalledPlugins(),
    );
    if (enabled.zoteroPreferences && settings.zoteroPreferences) {
      applyZoteroPreferences(settings.zoteroPreferences, complete);
    }
    if (settings.pluginPreferences) {
      applyPluginPreferences(
        settings.pluginPreferences,
        complete,
        preferenceFilter.includesPreference,
      );
    }
    if (enabled.siteSettings && settings.siteSettings) {
      await applySiteSettings(settings.siteSettings);
    }
  }
}

/**
 * How many entries applying would change: the differences an apply plan
 * does not skip. Entries that could not be compared are not counted.
 */
export function countPlannedChanges(status: SyncStatus): number {
  const categories = Object.values(status.categories).filter(
    (category) => category.state === "differs" && !category.skip,
  ).length;
  const { keys, skip } = status.otherPluginPreferences;
  const other = keys.length && !skip ? 1 : 0;
  const plugins = status.plugins.filter(
    (plugin) =>
      !plugin.skip &&
      ((plugin.file !== "same" &&
        plugin.file !== "unknown" &&
        !plugin.fileSkip) ||
        plugin.preferences.length > 0),
  ).length;
  return categories + other + plugins;
}

/**
 * What applying from the cloud would change here, after syncing the library.
 * Changes nothing else.
 *
 * @returns `null` if nothing has been synced to the cloud yet
 */
export async function findCloudUpdate(): Promise<{
  timestamp?: string;
  changes: number;
} | null> {
  let plan: SyncPlan;
  try {
    plan = await SyncPlan.create("apply");
  } catch (e) {
    const nothingSynced =
      e instanceof SyncError &&
      (e.messageId === "pref-error-no-data" ||
        e.messageId === "pref-error-no-file");
    if (nothingSynced) return null;
    throw e;
  }
  return {
    timestamp: plan.status.cloudTimestamp,
    changes: countPlannedChanges(plan.status),
  };
}

/**
 * When settings were last synced to the cloud, as far as this device knows:
 * a date, `"unknown"` if the file carries none, or `"never"`.
 */
export async function getLastSynced(): Promise<Date | "unknown" | "never"> {
  const container = await getContainer();
  const settings = container && (await readLocalSettings(container));
  if (!settings) return "never";
  return settings.timestamp ? new Date(settings.timestamp) : "unknown";
}

/**
 * Gathers what comparing and running an operation need. Changes nothing but
 * the library sync it may start.
 *
 * @param refresh - see `getSyncStatus`
 * @param direction - the operation planned, if any
 */
async function takeSnapshot(
  refresh: boolean,
  direction?: Direction,
): Promise<Snapshot> {
  if (refresh) await syncLibrary();
  const container = await getContainer();
  const installed = await getInstalledPlugins();
  const selection = getPluginSelection();
  const pluginFiles = await comparePlugins(container, installed);
  const owners =
    direction === "apply"
      ? [...installed, ...pluginsToInstall(pluginFiles, selection)]
      : installed;
  return {
    container,
    settings: container
      ? await readCloudSettings(container, refresh, direction)
      : null,
    hasSettingsFile: !!container && !!findFile(container, SETTINGS_FILENAME),
    installed,
    selection,
    owners,
    filter: createPluginFilter(selection, owners),
    enabled: Object.fromEntries(
      CATEGORY_IDS.map((id) => [id, isCategoryEnabled(id)]),
    ) as Record<CategoryId, boolean>,
    pluginFiles,
    styles: await compareStyles(container),
  };
}

/**
 * The synced plugins that applying will install, before they are: known by
 * ID only, so their settings are matched to them by name. Their files are
 * not downloaded for this.
 */
function pluginsToInstall(
  states: PluginFileStates,
  selection: PluginSelection,
): PluginInfo[] {
  return [...states]
    .filter(
      ([id, state]) =>
        state === "cloud-only" && isPluginSelected(selection, id),
    )
    .map(([id]) => ({ id, name: id, enabled: true, namespaces: [] }));
}

async function readCloudSettings(
  container: Zotero.Item,
  refresh: boolean,
  direction?: Direction,
): Promise<SettingsData | null> {
  try {
    return await (refresh
      ? readSettings(container)
      : readLocalSettings(container));
  } catch (e) {
    // A corrupt file holds nothing to keep, so uploading may replace it. A
    // file that could not be obtained still holds what other devices synced:
    // starting from empty would drop the kinds and plugins this one excludes.
    const corrupt =
      e instanceof SyncError && e.messageId === "pref-error-format";
    if (direction !== "upload" || !corrupt) throw e;
    ztoolkit.log("Replacing a corrupt settings file", e);
    return null;
  }
}

/**
 * The status of each kind of data and each plugin. For a planned operation,
 * preferences are compared by what it would change, and each difference it
 * leaves as it is says why.
 */
async function describe(
  snapshot: Snapshot,
  direction?: Direction,
): Promise<SyncStatus> {
  const preferences = groupPreferencesByOwner(snapshot, direction);
  const otherSynced = preferences.other.some(
    snapshot.filter.includesPreference,
  );
  return {
    categories: await describeCategories(snapshot, direction),
    plugins: describePlugins(snapshot, preferences.byPlugin, direction),
    otherPluginPreferences: {
      keys: preferences.other,
      synced: otherSynced,
      skip: direction && !otherSynced ? "excluded" : undefined,
    },
    cloudTimestamp: snapshot.settings?.timestamp,
  };
}

/** The status of each kind of data synced as a whole. */
async function describeCategories(
  { settings, hasSettingsFile, enabled, styles }: Snapshot,
  direction?: Direction,
): Promise<Record<CategoryId, CategoryStatus>> {
  const complete = !!settings && isCompleteSnapshot(settings);

  // A settings file in the cloud that is not on this device cannot be
  // compared; one without data of a kind means that kind was never synced
  const missingState: CategoryState =
    !settings && hasSettingsFile ? "unknown" : "not-synced";

  // Kinds the user does not sync are compared too, for information
  const categories: Record<CategoryId, CategoryStatus> = {
    zoteroPreferences: {
      ...(settings?.zoteroPreferences
        ? fromDiff(
            compareZoteroPreferences(
              settings.zoteroPreferences,
              complete,
              direction,
            ),
          )
        : { state: missingState }),
      synced: enabled.zoteroPreferences,
    },
    siteSettings: {
      ...(settings?.siteSettings
        ? fromDiff(
            compareSiteSettings(
              await collectSiteSettings(),
              settings.siteSettings,
            ),
          )
        : { state: missingState }),
      synced: enabled.siteSettings,
    },
    citationStyles: {
      // Every sync writes the settings file, so styles have been synced too
      ...(hasSettingsFile
        ? fromDiff(styles.diff)
        : { state: "not-synced" as const }),
      synced: enabled.citationStyles,
    },
  };

  if (direction) {
    for (const category of Object.values(categories)) {
      category.skip = skipCategory(category, direction);
    }
    // Applying an empty set of styles removes none
    const status = categories.citationStyles;
    if (
      direction === "apply" &&
      !status.skip &&
      status.state === "differs" &&
      !styles.cloud.length
    ) {
      status.skip = "no-cloud-styles";
    }
  }
  return categories;
}

/**
 * The plugin settings that differ, attributed to the plugin they belong to.
 * Those of plugins the user does not sync are compared too, for information.
 */
function groupPreferencesByOwner(
  { settings, owners }: Snapshot,
  direction?: Direction,
): {
  /** Keys by plugin ID. */
  byPlugin: Map<string, string[]>;
  /** Keys that belong to no plugin known here. */
  other: string[];
} {
  const byPlugin = new Map<string, string[]>();
  const other: string[] = [];
  if (!settings?.pluginPreferences) return { byPlugin, other };

  const diff = comparePluginPreferences(
    settings.pluginPreferences,
    isCompleteSnapshot(settings),
    () => true,
    direction,
  );
  for (const key of [
    ...diff.localOnly,
    ...diff.cloudOnly,
    ...diff.changed,
  ].sort()) {
    const owner = findOwner(getPreferenceNamespace(key), owners);
    if (!owner) {
      other.push(key);
      continue;
    }
    const keys = byPlugin.get(owner.id) ?? [];
    keys.push(key);
    byPlugin.set(owner.id, keys);
  }
  return { byPlugin, other };
}

/**
 * The status of each plugin whose file or settings are here or in the
 * cloud, those the user does not sync last.
 *
 * @param preferencesByPlugin - see `groupPreferencesByOwner`
 */
function describePlugins(
  { installed, filter, pluginFiles }: Snapshot,
  preferencesByPlugin: Map<string, string[]>,
  direction?: Direction,
): PluginStatus[] {
  const ids = new Set([...pluginFiles.keys(), ...preferencesByPlugin.keys()]);
  const byId = new Map(installed.map((plugin) => [plugin.id, plugin]));
  return [...ids]
    .map((id): PluginStatus => {
      const file = pluginFiles.get(id) ?? "same";
      const synced = filter.includesPlugin(id);
      const disabled = byId.get(id)?.enabled === false;
      return {
        id,
        name: byId.get(id)?.name ?? id,
        file,
        preferences: preferencesByPlugin.get(id) ?? [],
        synced,
        ...(direction && {
          skip: disabled ? "disabled" : synced ? undefined : "excluded",
          fileSkip:
            file === "same" ? undefined : skipPluginFile(file, direction),
        }),
      };
    })
    .sort(
      (a, b) =>
        Number(b.synced) - Number(a.synced) || a.name.localeCompare(b.name),
    );
}

function fromDiff(diff: Difference): Omit<CategoryStatus, "synced"> {
  const state = !isSame(diff)
    ? "differs"
    : diff.unknown.length
      ? "unknown"
      : "same";
  return { state, diff };
}

/** Why the operation leaves a kind of data as it is, if it does. */
function skipCategory(
  { state, synced }: CategoryStatus,
  direction: Direction,
): SkipReason | undefined {
  if (!synced) return "excluded";
  if (direction === "apply" && state === "not-synced") {
    return "nothing-in-cloud";
  }
  return undefined;
}

/**
 * The settings to upload: this device's data for the kinds and plugins the
 * user syncs, on top of whatever was synced before for the rest.
 */
async function buildSettings({
  settings: previous,
  filter,
  enabled,
}: Snapshot): Promise<SettingsData> {
  const settings: SettingsData = previous ? { ...previous } : createSettings();
  const wasComplete = isCompleteSnapshot(settings);

  settings.timestamp = new Date().toISOString();
  if (enabled.zoteroPreferences) {
    settings.zoteroPreferences = collectZoteroPreferences();
  }
  const keptPluginPreferences = filterKeys(
    settings.pluginPreferences ?? {},
    (key) => !filter.includesPreference(key),
  );
  settings.pluginPreferences = {
    ...keptPluginPreferences,
    ...collectPluginPreferences(filter.includesPreference),
  };
  if (enabled.siteSettings) {
    settings.siteSettings = await collectSiteSettings();
  }

  // The file is only as complete as its oldest part: preferences carried
  // over from an older format must keep being treated as partial
  const carriesOldPreferences =
    (!enabled.zoteroPreferences && settings.zoteroPreferences) ||
    Object.keys(keptPluginPreferences).length > 0;
  if (wasComplete || !carriesOldPreferences) {
    settings.version = SETTINGS_VERSION;
  }
  return settings;
}
