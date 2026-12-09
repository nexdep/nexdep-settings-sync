/** The plugin's pane in Zotero's settings window. */

import { getString } from "../utils/locale";
import type { FluentMessageId } from "../../typings/i10n";
import { ChoiceMatrix } from "./choiceMatrix";
import { type ConfirmEntry, confirmChanges } from "./confirmDialog";
import {
  type CategoryStatus,
  type Direction,
  type PluginStatus,
  type SkipReason,
  type SyncStatus,
  SyncError,
  applyFromCloud,
  getLastSynced,
  getSyncStatus,
  isSyncReady,
  syncToCloud,
} from "./sync";
import {
  type Difference,
  type PluginFileState,
  countDifferences,
} from "./sync/compare";
import {
  CATEGORY_IDS,
  type CategoryId,
  getPluginSelection,
  isAnythingSelected,
  isCategoryEnabled,
  setCategoryEnabled,
  setPluginSelection,
} from "./sync/categories";
import {
  type PluginInfo,
  type PluginSelection,
  getUniformChoice,
  isPluginSelected,
  selectAllPlugins,
  selectPlugin,
} from "./sync/pluginSelection";
import { getInstalledPlugins } from "./sync/plugins";

const CHOICES_GRID = "prefsync-choices";
const SYNC_BUTTON = "prefsync-btn-sync";
const APPLY_BUTTON = "prefsync-btn-apply";
const STATUS_LABEL = "prefsync-status";
const LAST_SYNC_LABEL = "prefsync-last-sync";
const COMPARE_BUTTON = "prefsync-btn-compare";
const DIFF_LIST = "prefsync-diff";
const DIFFERS_COLOR = "#d9534f";
/** Entries the user does not sync, shown for information only. */
const EXCLUDED_COLOR = "#888";

const PLUGIN_FILE_LABELS: Partial<Record<PluginFileState, FluentMessageId>> = {
  "cloud-newer": "pref-diff-plugin-cloud-newer",
  "local-newer": "pref-diff-plugin-local-newer",
  differs: "pref-diff-plugin-differs",
  "local-only": "pref-diff-plugin-local-only",
  "cloud-only": "pref-diff-plugin-cloud-only",
  unknown: "pref-diff-unknown",
};

const STATUS_REFRESH_MS = 5000;
const READY_COLOR = "#5cb85c";
const NOT_READY_COLOR = "#f0ad4e";

const SKIP_LABELS: Record<SkipReason, FluentMessageId> = {
  "local-newer": "pref-skip-local-newer",
  "never-removed": "pref-skip-never-removed",
  "nothing-in-cloud": "pref-skip-nothing-in-cloud",
  "no-cloud-styles": "pref-skip-no-cloud-styles",
};

const CATEGORY_LABELS: Record<CategoryId, FluentMessageId> = {
  zoteroPreferences: "pref-cat-zotero-preferences",
  citationStyles: "pref-cat-citation-styles",
  siteSettings: "pref-cat-site-settings",
};

/** An operation started from the pane, and how to present it. */
interface Action {
  run: () => Promise<void>;
  /** Which way the action copies data. */
  direction: Direction;
  buttonId: string;
  busyLabel: FluentMessageId;
  successMessage: FluentMessageId;
  /** Message for unexpected errors; takes the error text as `$error`. */
  failureMessage: FluentMessageId;
  /** Whether the changes only take full effect after a restart. */
  needsRestart: boolean;
  /** Title of the dialog that lists the changes before running. */
  confirmTitle: FluentMessageId;
  /** What the operation does with the changes the dialog lists. */
  confirmIntro: FluentMessageId;
}

const SYNC_ACTION: Action = {
  run: syncToCloud,
  direction: "upload",
  buttonId: SYNC_BUTTON,
  busyLabel: "pref-syncing",
  successMessage: "pref-sync-success",
  failureMessage: "pref-error-sync",
  needsRestart: false,
  confirmTitle: "pref-confirm-sync-title",
  confirmIntro: "pref-confirm-sync-intro",
};

const APPLY_ACTION: Action = {
  run: applyFromCloud,
  direction: "apply",
  buttonId: APPLY_BUTTON,
  busyLabel: "pref-applying",
  successMessage: "pref-apply-success",
  failureMessage: "pref-error-apply",
  needsRestart: true,
  confirmTitle: "pref-confirm-apply-title",
  confirmIntro: "pref-confirm-apply-intro",
};

/** Whether an action is running; the buttons stay disabled meanwhile. */
let busy = false;

export function registerPrefsScripts(window: Window): void {
  const doc = window.document;

  bindButton(doc, SYNC_ACTION);
  bindButton(doc, APPLY_ACTION);
  doc
    .getElementById(COMPARE_BUTTON)
    ?.addEventListener("command", () => void compareWithCloud(doc));
  void renderChoices(doc);
  void refreshDiff(doc);
  updateButtons(doc);

  // The timer belongs to the settings window, so it ends with it
  const refresh = () => void refreshStatus(doc);
  refresh();
  const timer = window.setInterval(refresh, STATUS_REFRESH_MS);
  window.addEventListener("unload", () => window.clearInterval(timer), {
    once: true,
  });
}

function bindButton(doc: Document, action: Action): void {
  doc
    .getElementById(action.buttonId)
    ?.addEventListener("command", () => void runAction(doc, action));
}

/** Fills the matrix of things to sync: the categories, then the plugins. */
async function renderChoices(doc: Document): Promise<void> {
  const grid = doc.getElementById(CHOICES_GRID) as HTMLElement | null;
  if (!grid) return;
  const matrix = new ChoiceMatrix(grid, {
    yes: getString("pref-choice-yes"),
    no: getString("pref-choice-no"),
  });

  for (const id of CATEGORY_IDS) {
    const row = matrix.addRow({
      name: `prefsync-cat-${id}`,
      label: getString(CATEGORY_LABELS[id]),
      onChange: (value) => {
        setCategoryEnabled(id, value);
        updateButtons(doc);
        void refreshDiff(doc);
      },
    });
    row.setValue(isCategoryEnabled(id));
  }

  try {
    const plugins = await getInstalledPlugins();
    // Disabled plugins are never synced, so there is nothing to choose
    addPluginRows(
      doc,
      matrix,
      plugins.filter((plugin) => plugin.enabled),
    );
  } catch (e) {
    ztoolkit.log(e);
  }
}

/** Adds the plugin section: a row for all plugins and one for each. */
function addPluginRows(
  doc: Document,
  matrix: ChoiceMatrix,
  plugins: PluginInfo[],
): void {
  let selection = getPluginSelection();
  const choose = (next: PluginSelection) => {
    selection = next;
    setPluginSelection(next);
    showSelection();
    updateButtons(doc);
    void refreshDiff(doc);
  };

  matrix.addHeading(getString("pref-plugins-heading"));
  matrix.addNote(getString("pref-plugins-hint"));
  const allRow = matrix.addRow({
    name: "prefsync-plugins-all",
    label: getString("pref-plugins-all"),
    onChange: (value) => choose(selectAllPlugins(value)),
  });
  const pluginRows = plugins.map((plugin) =>
    matrix.addRow({
      name: `prefsync-plugin-${plugin.id}`,
      label: plugin.name,
      indented: true,
      onChange: (value) => choose(selectPlugin(selection, plugin.id, value)),
    }),
  );
  if (!plugins.length) matrix.addNote(getString("pref-plugins-empty"));

  const showSelection = () => {
    const ids = plugins.map((plugin) => plugin.id);
    allRow.setValue(getUniformChoice(selection, ids));
    pluginRows.forEach((row, i) =>
      row.setValue(isPluginSelected(selection, ids[i])),
    );
  };
  showSelection();
}

/** Enables the action buttons when there is something to sync. */
function updateButtons(doc: Document): void {
  const disabled = busy || !isAnythingSelected();
  for (const id of [SYNC_BUTTON, APPLY_BUTTON, COMPARE_BUTTON]) {
    const button = doc.getElementById(id) as XULButtonElement | null;
    if (button) button.disabled = disabled;
  }
}

async function runAction(doc: Document, action: Action): Promise<void> {
  const window = doc.defaultView;
  if (!(await isSyncReady())) {
    window?.alert(getString("pref-alert-not-ready"));
    return;
  }

  const button = doc.getElementById(action.buttonId);
  const idleLabel = button?.getAttribute("label") ?? "";
  busy = true;
  updateButtons(doc);

  let succeeded = false;
  try {
    button?.setAttribute("label", getString("pref-checking"));
    if (!(await confirmAction(doc, action))) return;
    button?.setAttribute("label", getString(action.busyLabel));
    await action.run();
    succeeded = true;
    showToast(getString(action.successMessage), "success");
  } catch (e) {
    ztoolkit.log(e);
    showToast(describeError(e, action.failureMessage), "fail");
  } finally {
    button?.setAttribute("label", idleLabel);
    busy = false;
    updateButtons(doc);
    void refreshStatus(doc);
    void refreshDiff(doc);
  }

  if (
    succeeded &&
    action.needsRestart &&
    window?.confirm(getString("pref-confirm-restart"))
  ) {
    Zotero.Utilities.Internal.quit(true);
  }
}

/**
 * Fetches the latest state of the cloud, lists what the action will change
 * and what it will leave as it is, and asks the user to confirm. Entries
 * already in sync are left out.
 */
async function confirmAction(doc: Document, action: Action): Promise<boolean> {
  // The pane's list is updated too, without a direction; comparing by the
  // action's direction then only reads what was just fetched
  const fetched = await refreshDiff(doc, true);
  let error = fetched.error;
  let plan: Plan | undefined;
  if (fetched.status) {
    try {
      plan = planAction(await getSyncStatus({ direction: action.direction }));
    } catch (e) {
      ztoolkit.log(e);
      error = e;
    }
  }
  return confirmChanges({
    title: getString(action.confirmTitle),
    intro: getString(action.confirmIntro),
    changes: plan?.changes ?? [],
    kept: plan?.kept ?? [],
    error: plan ? undefined : describeError(error, "pref-diff-error"),
  });
}

interface Plan {
  changes: ConfirmEntry[];
  kept: ConfirmEntry[];
}

/**
 * Sorts the differences of a status compared by an action's direction into
 * those the action changes and those it leaves as they are, with why.
 */
function planAction(status: SyncStatus): Plan {
  const plan: Plan = { changes: [], kept: [] };
  const keep = (line: DiffLine, reason: FluentMessageId) =>
    plan.kept.push({
      label: line.label,
      state: getString(reason),
      color: "",
      details: [line.state, line.details].filter(Boolean).join("\n"),
    });

  const other = describeOtherPlugins(status);
  for (const [label, category] of [
    ...listCategories(status),
    ...(other ? [other] : []),
  ]) {
    const line = describeCategory(label, category);
    if (line.same) continue;
    if (!category.synced) keep(line, "pref-skip-excluded");
    else if (category.skip) keep(line, SKIP_LABELS[category.skip]);
    else plan.changes.push(line);
  }

  for (const plugin of status.plugins) {
    const line = describePlugin(plugin);
    if (line.same) continue;
    if (!plugin.synced) {
      keep(line, plugin.disabled ? "pref-skip-disabled" : "pref-skip-excluded");
    } else if (plugin.fileSkip) {
      // The plugin's settings may change even though its file does not
      keep(
        describePlugin({ ...plugin, preferences: [] }),
        SKIP_LABELS[plugin.fileSkip],
      );
      if (plugin.preferences.length) {
        plan.changes.push(describePlugin({ ...plugin, file: "same" }));
      }
    } else {
      plan.changes.push(line);
    }
  }
  return plan;
}

function describeError(e: unknown, fallback: FluentMessageId): string {
  return e instanceof SyncError
    ? getString(e.messageId, { args: e.args })
    : getString(fallback, { args: { error: String(e) } });
}

function showToast(message: string, type: "success" | "fail"): void {
  new ztoolkit.ProgressWindow(getString("pref-toast-title"), {
    closeOnClick: true,
  })
    .createLine({ text: message, type, progress: 100 })
    .show();
}

async function refreshStatus(doc: Document): Promise<void> {
  try {
    const [ready, lastSynced] = await Promise.all([
      isSyncReady(),
      getLastSynced().catch(() => "unknown" as const),
    ]);

    const status = doc.getElementById(STATUS_LABEL) as HTMLElement | null;
    if (status) {
      status.textContent = getString(
        ready ? "pref-status-ready" : "pref-status-not-ready",
      );
      status.style.color = ready ? READY_COLOR : NOT_READY_COLOR;
    }

    const lastSync = doc.getElementById(LAST_SYNC_LABEL);
    if (lastSync) lastSync.textContent = describeLastSynced(lastSynced);
  } catch (e) {
    // The settings window may have closed while this was running
    ztoolkit.log(e);
  }
}

function describeLastSynced(lastSynced: Date | "unknown" | "never"): string {
  if (lastSynced === "never") return getString("pref-last-synced-never");
  if (lastSynced === "unknown") return getString("pref-last-synced-unknown");
  return getString("pref-last-synced", {
    args: { time: lastSynced.toLocaleString() },
  });
}

/**
 * Compares with the cloud after fetching its latest state. Slower than
 * `refreshDiff`, which only looks at what is already on this device.
 */
async function compareWithCloud(doc: Document): Promise<void> {
  if (!(await isSyncReady())) {
    doc.defaultView?.alert(getString("pref-alert-not-ready"));
    return;
  }
  const button = doc.getElementById(COMPARE_BUTTON);
  const idleLabel = button?.getAttribute("label") ?? "";
  button?.setAttribute("label", getString("pref-comparing"));
  busy = true;
  updateButtons(doc);
  try {
    await refreshDiff(doc, true);
  } finally {
    button?.setAttribute("label", idleLabel);
    busy = false;
    updateButtons(doc);
  }
}

/** Requests in flight; only the latest one may update the list. */
let diffRequest = 0;

interface StatusResult {
  status?: SyncStatus;
  /** Why the status could not be found out. */
  error?: unknown;
}

/**
 * Shows, for each kind of data, how this device differs from the cloud.
 * Resolves to what it found, whether or not a newer request replaced it.
 */
async function refreshDiff(
  doc: Document,
  refresh = false,
): Promise<StatusResult> {
  const request = ++diffRequest;
  let result: StatusResult;
  try {
    result = { status: await getSyncStatus({ refresh }) };
  } catch (e) {
    ztoolkit.log(e);
    result = { error: e };
  }
  if (request === diffRequest) renderDiff(doc, result);
  return result;
}

function renderDiff(doc: Document, { status, error }: StatusResult): void {
  const list = doc.getElementById(DIFF_LIST) as HTMLElement | null;
  if (!list) return;
  list.replaceChildren();
  if (!status) {
    addDiffLine(list, {
      label: describeError(error, "pref-diff-error"),
      state: "",
      color: DIFFERS_COLOR,
    });
    return;
  }

  addDiffHeading(list, getString("pref-diff-heading"));
  for (const line of describeStatus(status)) addDiffLine(list, line);
}

/** A line for each kind of data and each plugin, those set to No last. */
function describeStatus(status: SyncStatus): DiffLine[] {
  const describe = ([label, category]: [string, CategoryStatus]) =>
    describeCategory(label, category);
  const other = describeOtherPlugins(status);
  return [
    ...listCategories(status).map(describe),
    ...status.plugins.map(describePlugin),
    ...(other ? [describe(other)] : []),
  ];
}

/** Each kind of data with its label, those set to No last. */
function listCategories(status: SyncStatus): [string, CategoryStatus][] {
  const ids = [...CATEGORY_IDS].sort(
    (a, b) =>
      Number(status.categories[b].synced) - Number(status.categories[a].synced),
  );
  return ids.map((id) => [
    getString(CATEGORY_LABELS[id]),
    status.categories[id],
  ]);
}

/** The settings of plugins not installed here, as a kind of data. */
function describeOtherPlugins(
  status: SyncStatus,
): [string, CategoryStatus] | undefined {
  const other = status.otherPluginPreferences;
  if (!other.keys.length) return undefined;
  return [
    getString("pref-diff-other-plugins"),
    {
      state: "differs",
      diff: { localOnly: [], cloudOnly: [], changed: other.keys, unknown: [] },
      synced: other.synced,
    },
  ];
}

function describeCategory(
  label: string,
  { state, diff, synced }: CategoryStatus,
): DiffLine {
  const count = diff ? countDifferences(diff) : 0;
  const text =
    state === "differs"
      ? getString("pref-diff-differs", { args: { count } })
      : getString(
          state === "same"
            ? "pref-diff-same"
            : state === "not-synced"
              ? "pref-diff-not-synced"
              : "pref-diff-unknown",
        );
  return {
    label,
    state: text,
    color:
      state === "differs" ? DIFFERS_COLOR : state === "same" ? READY_COLOR : "",
    details: diff && describeDifference(diff),
    synced,
    same: state === "same",
  };
}

function describePlugin(plugin: PluginStatus): DiffLine {
  const parts: string[] = [];
  const fileLabel = PLUGIN_FILE_LABELS[plugin.file];
  if (fileLabel) parts.push(getString(fileLabel));
  if (plugin.preferences.length) {
    parts.push(
      getString("pref-diff-plugin-settings", {
        args: { count: plugin.preferences.length },
      }),
    );
  }
  const same = !parts.length;
  const onlyUnknown = plugin.file === "unknown" && !plugin.preferences.length;
  return {
    label: plugin.name,
    state: same ? getString("pref-diff-same") : parts.join(" · "),
    color: same ? READY_COLOR : onlyUnknown ? "" : DIFFERS_COLOR,
    details: plugin.preferences.length
      ? getString("pref-diff-changed", {
          args: { items: plugin.preferences.join(", ") },
        })
      : undefined,
    synced: plugin.synced,
    same,
  };
}

/** The keys or files that differ, one kind per line, for a tooltip. */
function describeDifference(diff: Difference): string | undefined {
  const lines: [FluentMessageId, string[]][] = [
    ["pref-diff-changed", diff.changed],
    ["pref-diff-cloud-only", diff.cloudOnly],
    ["pref-diff-local-only", diff.localOnly],
    ["pref-diff-unreadable", diff.unknown],
  ];
  const text = lines
    .filter(([, items]) => items.length)
    .map(([id, items]) => getString(id, { args: { items: items.join(", ") } }))
    .join("\n");
  return text || undefined;
}

function addDiffHeading(list: HTMLElement, text: string): void {
  const heading = createHTML(list, "div");
  heading.textContent = text;
  heading.style.gridColumn = "1 / -1";
  heading.style.fontWeight = "bold";
}

interface DiffLine {
  label: string;
  state: string;
  color: string;
  /** The keys or files that differ, shown on hover. */
  details?: string;
  /** `false` for an entry set to No: it is greyed out. */
  synced?: boolean;
  /** Whether nothing differs. */
  same?: boolean;
}

function addDiffLine(
  list: HTMLElement,
  { label, state, color, details, synced = true }: DiffLine,
): void {
  const name = createHTML(list, "span");
  name.textContent = label;
  const value = createHTML(list, "span");
  value.textContent = state;
  if (color) value.style.color = color;
  if (!synced) {
    value.textContent = `${state} ${getString("pref-diff-excluded")}`;
    for (const element of [name, value]) {
      element.style.color = EXCLUDED_COLOR;
      element.style.opacity = "0.7";
    }
    details = [getString("pref-diff-excluded-hint"), details]
      .filter(Boolean)
      .join("\n");
  }
  if (details) {
    name.title = details;
    value.title = details;
    value.style.cursor = "help";
  }
}

function createHTML(parent: HTMLElement, tag: string): HTMLElement {
  const element = parent.ownerDocument!.createElementNS(
    "http://www.w3.org/1999/xhtml",
    tag,
  ) as HTMLElement;
  parent.append(element);
  return element;
}
