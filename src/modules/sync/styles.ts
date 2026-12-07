/** Syncs the user's custom citation styles (.csl files). */

import { STYLE_EXTENSION } from "./constants";
import { SyncError } from "./errors";
import { ensureLocalPath, getFiles, mirrorFiles } from "./store";

/**
 * Styles Zotero has shipped with. Used when the running application's own
 * list cannot be read, and added to it so that a style bundled by a newer
 * Zotero on another device is not mistaken for a custom one.
 */
const KNOWN_BUNDLED_STYLES = [
  "american-chemical-society.csl",
  "american-medical-association.csl",
  "american-political-science-association.csl",
  "american-sociological-association.csl",
  "apa.csl",
  "chicago-author-date.csl",
  "chicago-notes-bibliography.csl",
  "chicago-shortened-notes-bibliography.csl",
  "elsevier-harvard.csl",
  "harvard-cite-them-right.csl",
  "ieee.csl",
  "mhra-notes.csl",
  "modern-language-association.csl",
  "nature.csl",
  "nlm-citation-sequence.csl",
];

let bundledStyles: Set<string> | undefined;

export async function uploadStyles(
  collection: Zotero.Collection,
): Promise<void> {
  const names = await getCustomStyleNames();
  await mirrorFiles(collection, STYLE_EXTENSION, names.map(getStylePath));
}

/**
 * Installs the synced styles and removes custom styles that are not among
 * them. Nothing is removed unless every synced style could be installed, and
 * an empty synced set removes nothing: it more likely means styles were never
 * synced than that the user has none.
 *
 * @throws SyncError if a synced style cannot be downloaded
 */
export async function applyStyles(
  collection: Zotero.Collection,
): Promise<void> {
  const synced = new Map<string, string>();
  for (const item of getFiles(collection, STYLE_EXTENSION)) {
    const name = item.attachmentFilename;
    const path = await ensureLocalPath(item);
    if (!path) throw new SyncError("pref-error-file-unavailable", { name });
    synced.set(name, path);
  }
  if (!synced.size) return;

  for (const [name, path] of synced) {
    await IOUtils.copy(path, getStylePath(name));
  }
  for (const name of await getCustomStyleNames()) {
    if (!synced.has(name)) {
      await IOUtils.remove(getStylePath(name), { ignoreAbsent: true });
    }
  }
}

function getStylePath(name: string): string {
  return PathUtils.join(Zotero.getStylesDirectory().path, name);
}

async function getCustomStyleNames(): Promise<string[]> {
  const bundled = getBundledStyles();
  const paths = await IOUtils.getChildren(Zotero.getStylesDirectory().path);
  return paths
    .map((path: string) => PathUtils.filename(path))
    .filter(
      (name: string) => name.endsWith(STYLE_EXTENSION) && !bundled.has(name),
    );
}

function getBundledStyles(): Set<string> {
  bundledStyles ??= new Set([
    ...KNOWN_BUNDLED_STYLES,
    ...readBundledStyleNames(),
  ]);
  return bundledStyles;
}

/**
 * The styles packaged with the running Zotero, read from the application
 * archive Zotero itself installs them from. Empty if that archive cannot be
 * read, as when Zotero runs from source.
 */
function readBundledStyleNames(): string[] {
  // @ts-expect-error - contract ID is missing from the type definitions
  const reader: nsIZipReader = Components.classes[
    "@mozilla.org/libjar/zip-reader;1"
  ].createInstance(Components.interfaces.nsIZipReader);
  try {
    const archive = Services.dirsvc.get(
      "AChrom",
      Components.interfaces.nsIFile,
    ).parent;
    archive.append("omni.ja");
    reader.open(archive);

    const names: string[] = [];
    const entries = reader.findEntries(`styles/*${STYLE_EXTENSION}`);
    while (entries.hasMore()) {
      const entry = entries.getNext();
      names.push(entry.slice(entry.lastIndexOf("/") + 1));
    }
    return names;
  } catch (e) {
    ztoolkit.log("Could not list bundled styles", e);
    return [];
  } finally {
    try {
      reader.close();
    } catch {
      // Never opened
    }
  }
}
