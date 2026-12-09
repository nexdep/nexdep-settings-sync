/**
 * A dialog that lists what an operation will change, and what it will leave
 * as it is, and asks to go on.
 */

import type { DialogData, TagElementProps } from "zotero-plugin-toolkit";
import { getString } from "../utils/locale";

/** One entry of the lists. */
export interface ConfirmEntry {
  label: string;
  state: string;
  color: string;
  /** The keys or files that differ. */
  details?: string;
}

export interface ConfirmOptions {
  title: string;
  /** What the operation does with the entries it changes. */
  intro: string;
  /** Entries the operation will change. */
  changes: ConfirmEntry[];
  /** Entries that differ but that the operation leaves as they are. */
  kept: ConfirmEntry[];
  /** Shown instead of the entries when they could not be found out. */
  error?: string;
}

const CONFIRM_BUTTON = "confirm";
const CANCEL_BUTTON = "cancel";
const NOTE_COLOR = "#888";
const ERROR_COLOR = "#d9534f";

/** Opens the dialog; resolves to whether the user confirmed. */
export async function confirmChanges(
  options: ConfirmOptions,
): Promise<boolean> {
  const dialogData: DialogData = {};
  new ztoolkit.Dialog(1, 1)
    .addCell(0, 0, {
      tag: "div",
      namespace: "html",
      styles: {
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        width: "520px",
        maxHeight: "440px",
        overflowY: "auto",
        padding: "4px",
      },
      children: describe(options),
    })
    .addButton(getString("pref-confirm-ok"), CONFIRM_BUTTON)
    .addButton(getString("pref-confirm-cancel"), CANCEL_BUTTON)
    .setDialogData(dialogData)
    .open(options.title, {
      centerscreen: true,
      resizable: true,
      fitContent: true,
    });
  await dialogData.unloadLock?.promise;
  // Closing the window counts as cancelling
  return dialogData._lastButtonId === CONFIRM_BUTTON;
}

function describe({
  intro,
  changes,
  kept,
  error,
}: ConfirmOptions): TagElementProps[] {
  if (error !== undefined) {
    return [
      paragraph(getString("pref-confirm-unchecked")),
      paragraph(error, { color: ERROR_COLOR }),
    ];
  }

  const elements: TagElementProps[] = changes.length
    ? [paragraph(intro), ...changes.map((entry) => describeEntry(entry))]
    : [paragraph(getString("pref-confirm-nothing"))];
  if (kept.length) {
    elements.push(
      paragraph(getString("pref-confirm-kept"), { marginTop: "8px" }),
      ...kept.map((entry) => describeEntry(entry, true)),
    );
  }
  return elements;
}

/** @param muted - grey the entry out, as one that will not change */
function describeEntry(
  { label, state, color, details }: ConfirmEntry,
  muted = false,
): TagElementProps {
  const children: TagElementProps[] = [
    {
      tag: "div",
      namespace: "html",
      styles: { display: "flex", gap: "16px" },
      children: [
        {
          tag: "span",
          namespace: "html",
          styles: { flex: "1", fontWeight: "bold" },
          properties: { textContent: label },
        },
        {
          tag: "span",
          namespace: "html",
          styles: color && !muted ? { color } : {},
          properties: { textContent: state },
        },
      ],
    },
  ];
  if (details) {
    children.push(
      paragraph(details, {
        color: NOTE_COLOR,
        fontSize: "0.9em",
        whiteSpace: "pre-line",
        overflowWrap: "anywhere",
      }),
    );
  }
  return {
    tag: "div",
    namespace: "html",
    styles: muted ? { color: NOTE_COLOR, opacity: "0.8" } : {},
    children,
  };
}

function paragraph(
  text: string,
  styles: Partial<CSSStyleDeclaration> = {},
): TagElementProps {
  return {
    tag: "p",
    namespace: "html",
    styles: { margin: "0", ...styles },
    properties: { textContent: text },
  };
}
