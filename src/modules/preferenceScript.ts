/** The plugin's pane in Zotero's settings window. */

import { getString } from "../utils/locale";
import type { FluentMessageId } from "../../typings/i10n";
import { ChoiceMatrix } from "./choiceMatrix";
import {
  SyncError,
  applyFromCloud,
  getLastSynced,
  isSyncReady,
  syncToCloud,
} from "./sync";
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

const STATUS_REFRESH_MS = 5000;
const READY_COLOR = "#5cb85c";
const NOT_READY_COLOR = "#f0ad4e";

const CATEGORY_LABELS: Record<CategoryId, FluentMessageId> = {
  zoteroPreferences: "pref-cat-zotero-preferences",
  citationStyles: "pref-cat-citation-styles",
  siteSettings: "pref-cat-site-settings",
};

/** An operation started from the pane, and how to present it. */
interface Action {
  run: () => Promise<void>;
  buttonId: string;
  busyLabel: FluentMessageId;
  successMessage: FluentMessageId;
  /** Message for unexpected errors; takes the error text as `$error`. */
  failureMessage: FluentMessageId;
  /** Whether the changes only take full effect after a restart. */
  needsRestart: boolean;
}

const SYNC_ACTION: Action = {
  run: syncToCloud,
  buttonId: SYNC_BUTTON,
  busyLabel: "pref-syncing",
  successMessage: "pref-sync-success",
  failureMessage: "pref-error-sync",
  needsRestart: false,
};

const APPLY_ACTION: Action = {
  run: applyFromCloud,
  buttonId: APPLY_BUTTON,
  busyLabel: "pref-applying",
  successMessage: "pref-apply-success",
  failureMessage: "pref-error-apply",
  needsRestart: true,
};

/** Whether an action is running; the buttons stay disabled meanwhile. */
let busy = false;

export function registerPrefsScripts(window: Window): void {
  const doc = window.document;

  bindButton(doc, SYNC_ACTION);
  bindButton(doc, APPLY_ACTION);
  void renderChoices(doc);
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
  for (const id of [SYNC_BUTTON, APPLY_BUTTON]) {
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
  button?.setAttribute("label", getString(action.busyLabel));
  busy = true;
  updateButtons(doc);

  let succeeded = false;
  try {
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
  }

  if (
    succeeded &&
    action.needsRestart &&
    window?.confirm(getString("pref-confirm-restart"))
  ) {
    Zotero.Utilities.Internal.quit(true);
  }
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
