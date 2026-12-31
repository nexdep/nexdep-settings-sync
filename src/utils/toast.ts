import { getString } from "./locale";

interface ToastOptions {
  /**
   * How long it stays, in milliseconds; when given, it also stays until the
   * mouse has been over it.
   */
  closeTime?: number;
  /** Runs when the popup is clicked, which also closes it. */
  onClick?: () => void;
}

/** Shows a message in Zotero's popup at the bottom of the main window. */
export function showToast(
  message: string,
  type: "success" | "fail" | "default",
  { closeTime, onClick }: ToastOptions = {},
): void {
  const toast = new ztoolkit.ProgressWindow(getString("pref-toast-title"), {
    closeOnClick: true,
  }).createLine({ text: message, type, progress: 100 });
  const show = () => {
    if (closeTime === undefined) {
      toast.show();
    } else {
      // A negative time keeps it open until the close timer takes over
      toast.show(-1);
      toast.startCloseTimer(closeTime, true);
    }
  };
  if (!onClick) {
    show();
    return;
  }
  const popup = catchOpenedWindow(show);
  if (popup) listenForClick(popup, onClick);
  else ztoolkit.log("The popup's window was not found, so it ignores clicks");
}

/**
 * Runs `open` and returns the window it opened. Zotero's popup does not give
 * access to its window, but Mozilla's window watcher announces it.
 */
function catchOpenedWindow(open: () => void): Window | undefined {
  let opened: Window | undefined;
  const observer = {
    observe(subject: unknown, topic: string) {
      if (topic === "domwindowopened") opened ??= subject as Window;
    },
  };
  Services.ww.registerNotification(observer as any);
  try {
    open();
  } finally {
    Services.ww.unregisterNotification(observer as any);
  }
  return opened;
}

/** Runs `onClick` when a popup that has just been opened is clicked. */
function listenForClick(popup: Window, onClick: () => void): void {
  popup.addEventListener(
    "load",
    () => {
      const root = popup.document.documentElement as HTMLElement | null;
      if (root) root.style.cursor = "pointer";
    },
    { once: true },
  );
  // Not "click": the popup closes itself on "mouseup", before that event
  popup.addEventListener("mouseup", (event) => {
    if ((event as MouseEvent).button !== 0) return;
    // Once the popup is gone, so that closing it does not take the focus
    // from what `onClick` opens
    ztoolkit.getGlobal("setTimeout")(onClick, 0);
  });
}
