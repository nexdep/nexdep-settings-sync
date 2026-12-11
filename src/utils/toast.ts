import { getString } from "./locale";

/**
 * Shows a message in Zotero's popup at the bottom of the main window.
 *
 * @param closeTime - how long it stays, in milliseconds; when given, it also
 *   stays until the mouse has been over it
 */
export function showToast(
  message: string,
  type: "success" | "fail" | "default",
  closeTime?: number,
): void {
  const toast = new ztoolkit.ProgressWindow(getString("pref-toast-title"), {
    closeOnClick: true,
  }).createLine({ text: message, type, progress: 100 });
  if (closeTime === undefined) {
    toast.show();
  } else {
    // A negative time keeps it open until the close timer takes over
    toast.show(-1);
    toast.startCloseTimer(closeTime, true);
  }
}
