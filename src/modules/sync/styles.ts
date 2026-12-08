/** Syncs the user's custom citation styles (.csl files). */

import { type Difference, compareFiles } from "./compare";
import { STYLE_EXTENSION } from "./constants";
import { SyncError } from "./errors";
import {
  ensureLocalPath,
  getFiles,
  getStoredHash,
  hashFile,
  mirrorFiles,
} from "./store";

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

export async function uploadStyles(container: Zotero.Item): Promise<void> {
  const names = await getCustomStyleNames();
  await mirrorFiles(container, STYLE_EXTENSION, names.map(getStylePath));
}

/**
 * Installs the synced styles and removes custom styles that are not among
 * them. Nothing is removed unless every synced style could be installed, and
 * an empty synced set removes nothing: it more likely means styles were never
 * synced than that the user has none.
 *
 * @throws SyncError if a synced style cannot be downloaded
 */
export async function applyStyles(container: Zotero.Item): Promise<void> {
  const synced = new Map<string, string>();
  for (const item of getFiles(container, STYLE_EXTENSION)) {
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

/**
 * How the custom styles here differ from the synced ones, by filename.
 * `undefined` when no style has been synced: applying would change nothing.
 */
export async function compareStyles(
  container: Zotero.Item,
): Promise<Difference | undefined> {
  const synced = getFiles(container, STYLE_EXTENSION);
  if (!synced.length) return undefined;

  const cloud = new Map<string, string | null>();
  for (const item of synced) {
    cloud.set(item.attachmentFilename, await getStoredHash(item));
  }
  const local = new Map<string, string>();
  for (const name of await getCustomStyleNames()) {
    local.set(name, await hashFile(getStylePath(name)));
  }
  return compareFiles(local, cloud);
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
