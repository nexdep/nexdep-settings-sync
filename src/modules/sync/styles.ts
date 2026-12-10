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

/** How the custom styles here compare with the synced ones. */
export interface StyleComparison {
  /** What differs, by filename. */
  diff: Difference;
  /** The custom styles here, by filename. */
  local: string[];
  /** The synced styles, by filename. */
  cloud: string[];
  /** Whether a style was known to be the same on both sides. */
  isSame(name: string): boolean;
}

/**
 * Uploads the custom styles the comparison calls different and removes
 * synced styles no longer here.
 *
 * @param comparison - the comparison the operation was planned with
 */
export async function uploadStyles(
  container: Zotero.Item,
  comparison: StyleComparison,
): Promise<void> {
  await mirrorFiles(
    container,
    STYLE_EXTENSION,
    comparison.local.map(getStylePath),
    { needsUpload: (name) => !comparison.isSame(name) },
  );
}

/**
 * Installs the synced styles the comparison calls different, or that it did
 * not see, and removes custom styles that are not synced. Nothing is removed
 * unless every synced style could be installed, and an empty synced set
 * removes nothing: it more likely means styles were never synced than that
 * the user has none.
 *
 * @param comparison - the comparison the operation was planned with
 * @throws SyncError if a synced style cannot be downloaded
 */
export async function applyStyles(
  container: Zotero.Item,
  comparison: StyleComparison,
): Promise<void> {
  const synced = getFiles(container, STYLE_EXTENSION);
  if (!synced.size) return;
  const downloaded = new Map<string, string>();
  for (const [name, item] of synced) {
    if (comparison.isSame(name)) continue;
    const path = await ensureLocalPath(item);
    if (!path) throw new SyncError("pref-error-file-unavailable", { name });
    downloaded.set(name, path);
  }

  for (const [name, path] of downloaded) {
    await IOUtils.copy(path, getStylePath(name));
  }
  for (const name of comparison.local) {
    if (!synced.has(name)) {
      await IOUtils.remove(getStylePath(name), { ignoreAbsent: true });
    }
  }
}

/**
 * How the custom styles here differ from the synced ones. No styles on
 * either side is a match, not a lack of data: a device without custom
 * styles uploads none.
 *
 * @param container - `undefined` if nothing is in the cloud yet
 */
export async function compareStyles(
  container: Zotero.Item | undefined,
): Promise<StyleComparison> {
  const cloud = new Map<string, string | null>();
  const synced = container ? getFiles(container, STYLE_EXTENSION) : new Map();
  for (const [name, item] of synced) {
    cloud.set(name, await getStoredHash(item));
  }
  const local = await getCustomStyleNames();
  const hashes = new Map<string, string>();
  for (const name of local) {
    hashes.set(name, await hashFile(getStylePath(name)));
  }
  const diff = compareFiles(hashes, cloud);
  const different = new Set([...diff.changed, ...diff.unknown]);
  return {
    diff,
    local,
    cloud: [...cloud.keys()],
    isSame: (name) =>
      hashes.has(name) && cloud.has(name) && !different.has(name),
  };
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
