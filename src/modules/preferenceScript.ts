/** The plugin's pane in Zotero's settings window. */

import { getString } from "../utils/locale";
import type { FluentMessageId } from "../../typings/i10n";
import {
  SyncError,
  applyFromCloud,
  getLastSynced,
  isSyncReady,
  syncToCloud,
} from "./sync";
import {
  CATEGORY_IDS,
  isAnyCategoryEnabled,
  isCategoryEnabled,
  setCategoryEnabled,
} from "./sync/categories";

const SYNC_BUTTON = "prefsync-btn-sync";
const APPLY_BUTTON = "prefsync-btn-apply";
const STATUS_LABEL = "prefsync-status";
const LAST_SYNC_LABEL = "prefsync-last-sync";

const STATUS_REFRESH_MS = 5000;
const READY_COLOR = "#5cb85c";
const NOT_READY_COLOR = "#f0ad4e";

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
  bindCategoryCheckboxes(doc);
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

function bindCategoryCheckboxes(doc: Document): void {
  for (const id of CATEGORY_IDS) {
    const checkbox = doc.getElementById(
      `prefsync-cat-${id}`,
    ) as XULCheckboxElement | null;
    if (!checkbox) continue;
    checkbox.checked = isCategoryEnabled(id);
    checkbox.addEventListener("command", () => {
      setCategoryEnabled(id, checkbox.checked);
      updateButtons(doc);
    });
  }
}

/** Enables the action buttons when there is something to sync. */
function updateButtons(doc: Document): void {
  const disabled = busy || !isAnyCategoryEnabled();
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
