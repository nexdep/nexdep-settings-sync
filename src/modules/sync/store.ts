/**
 * The library item that carries synced data between devices, and the file
 * attachments under it. Everything that touches Zotero's data layer on
 * behalf of this plugin goes through here.
 *
 * All files hang under one parent item, the container, which is not in any
 * collection. That keeps the footprint in the user's library to a single row
 * in "My Library" and nothing in the collection tree.
 */

import {
  CONTAINER_NOTE,
  CONTAINER_TITLE,
  LEGACY_COLLECTION_NAME,
} from "./constants";
import { groupByName, pickCurrent } from "./duplicates";

const CONTAINER_ITEM_TYPE = "document";

/**
 * All live containers, in an order that is the same on every device. More
 * than one exists when two devices each created one before syncing with
 * each other.
 */
async function findContainers(): Promise<Zotero.Item[]> {
  // Searches leave out items in the trash
  const search = new Zotero.Search();
  search.addCondition("libraryID", "is", Zotero.Libraries.userLibraryID);
  search.addCondition("itemType", "is", CONTAINER_ITEM_TYPE);
  search.addCondition("title", "is", CONTAINER_TITLE);
  search.addCondition("noChildren", "true");
  const items: Zotero.Item[] = await Zotero.Items.getAsync(
    await search.search(),
  );
  return items.sort((a, b) => (a.key < b.key ? -1 : 1));
}

/** Collections in which earlier versions of the plugin kept the files. */
function findLegacyCollections(): Zotero.Collection[] {
  // getByLibrary() returns top-level collections and leaves out the trash
  return Zotero.Collections.getByLibrary(Zotero.Libraries.userLibraryID).filter(
    (c: Zotero.Collection) => c.name === LEGACY_COLLECTION_NAME,
  );
}

async function createContainer(): Promise<Zotero.Item> {
  const item = new Zotero.Item(CONTAINER_ITEM_TYPE);
  item.libraryID = Zotero.Libraries.userLibraryID;
  item.setField("title", CONTAINER_TITLE);
  item.setField("abstractNote", CONTAINER_NOTE);
  await item.saveTx();
  return item;
}

/** The container, without changing anything. */
export async function getContainer(): Promise<Zotero.Item | undefined> {
  return (await findContainers())[0];
}

/**
 * The container, after folding into it any duplicates and any collection
 * left by an earlier version. For a file present in several places the copy
 * `pickCurrent` chooses wins. `undefined` if nothing has been synced yet.
 */
export async function resolveContainer(): Promise<Zotero.Item | undefined> {
  const [existing, ...duplicates] = await findContainers();
  const legacyCollections = findLegacyCollections();

  // Data left by an earlier version needs a container to move into
  const container =
    existing ??
    (legacyCollections.length ? await createContainer() : undefined);
  if (!container) return undefined;

  for (const duplicate of duplicates) {
    await adoptFiles(container, listFiles(duplicate));
    await duplicate.eraseTx();
  }
  for (const collection of legacyCollections) {
    await adoptFiles(
      container,
      collection.getChildItems().filter(isStoredFile),
    );
    await collection.eraseTx();
  }
  return container;
}

export async function resolveOrCreateContainer(): Promise<Zotero.Item> {
  return (await resolveContainer()) ?? createContainer();
}

/** Moves files under the container, keeping the current of same-named. */
async function adoptFiles(
  container: Zotero.Item,
  files: Zotero.Item[],
): Promise<void> {
  for (const file of files) {
    const existing = findFile(container, file.attachmentFilename);
    if (existing && pickCurrent([existing, file]) === existing) {
      await file.eraseTx();
      continue;
    }
    // A child item cannot be in a collection
    file.setCollections([]);
    file.parentID = container.id;
    await file.saveTx();
    if (existing) await existing.eraseTx();
  }
}

function isStoredFile(item: Zotero.Item): boolean {
  return item.isStoredFileAttachment();
}

/**
 * Every stored-file attachment under the container, same-named copies
 * included, optionally only those whose filename has the given extension.
 * Items in the trash are left out.
 */
function listFiles(container: Zotero.Item, extension = ""): Zotero.Item[] {
  const children: Zotero.Item[] = Zotero.Items.get(container.getAttachments());
  return children.filter(
    (item) => isStoredFile(item) && item.attachmentFilename.endsWith(extension),
  );
}

function groupFiles(container: Zotero.Item, extension = "") {
  return groupByName(
    listFiles(container, extension),
    (item) => item.attachmentFilename,
  );
}

/**
 * The files under the container by filename, optionally only those with the
 * given extension. Of same-named copies only the one `pickCurrent` chooses is
 * listed: it is the one everything reads, compares and replaces.
 */
export function getFiles(
  container: Zotero.Item,
  extension = "",
): Map<string, Zotero.Item> {
  const files = new Map<string, Zotero.Item>();
  for (const [name, { current }] of groupFiles(container, extension)) {
    files.set(name, current);
  }
  return files;
}

export function findFile(
  container: Zotero.Item,
  filename: string,
): Zotero.Item | undefined {
  return getFiles(container).get(filename);
}

/** The path of the attachment's file if it is on this device. */
export async function getLocalPath(item: Zotero.Item): Promise<string | null> {
  return (await item.getFilePathAsync()) || null;
}

/**
 * The path of the attachment's file, downloading it first if Zotero has not
 * (file syncing set to "as needed"). `null` if it cannot be obtained.
 */
export async function ensureLocalPath(
  item: Zotero.Item,
): Promise<string | null> {
  const path = await getLocalPath(item);
  if (path) return path;
  try {
    await Zotero.Sync.Runner.downloadFile(item);
  } catch (e) {
    ztoolkit.log(`Could not download ${item.attachmentFilename}`, e);
  }
  return getLocalPath(item);
}

/**
 * Stores a file under the container with its own filename, replacing every
 * attachment with that name. The new copy is added before the old ones are
 * removed, so a failure never leaves the container without the file, and the
 * new copy, being the most recently modified, is the current one meanwhile.
 */
export async function putFile(
  container: Zotero.Item,
  path: string,
): Promise<void> {
  const filename = PathUtils.filename(path);
  const replaced = listFiles(container).filter(
    (item) => item.attachmentFilename === filename,
  );
  await Zotero.Attachments.importFromFile({
    file: path,
    parentItemID: container.id,
  });
  for (const item of replaced) await item.eraseTx();
}

/**
 * Makes the container's files with the given extension match a set of local
 * files: uploads those the caller says need it, removes those no longer
 * present and copies superseded by a same-named one, and leaves the others
 * untouched.
 *
 * @param needsUpload - tells, by filename, whether a local file must replace
 *   the container's copy; callers decide with the comparison the status list
 *   shows, so that what it calls the same is not uploaded
 * @param isOutOfScope - tells, by filename, which files in the container the
 *   set does not speak for; those are kept even though they are not in it
 */
export async function mirrorFiles(
  container: Zotero.Item,
  extension: string,
  paths: string[],
  {
    needsUpload,
    isOutOfScope = () => false,
  }: {
    needsUpload: (filename: string) => boolean;
    isOutOfScope?: (filename: string) => boolean;
  },
): Promise<void> {
  const local = new Map(paths.map((path) => [PathUtils.filename(path), path]));
  const stored = groupFiles(container, extension);

  for (const [name, { current, superseded }] of stored) {
    if (isOutOfScope(name)) continue;
    for (const item of superseded) await item.eraseTx();
    if (!local.has(name)) await current.eraseTx();
  }
  for (const [name, path] of local) {
    if (stored.has(name) && !needsUpload(name)) continue;
    await putFile(container, path);
  }
}

/**
 * The one form hashes are compared in: lowercase hex, without surrounding
 * whitespace. Every hash this module hands out is in it, so comparisons can
 * use plain equality.
 */
export function normalizeHash(hash: string): string {
  return hash.trim().toLowerCase();
}

/** MD5 of a file on this device, normalized. */
export async function hashFile(path: string): Promise<string> {
  return normalizeHash(String(await Zotero.Utilities.Internal.md5Async(path)));
}

/**
 * MD5 of an attachment's file, normalized, without downloading it: the
 * file's own hash if it is on this device, else the hash recorded at the
 * last sync. `null` if neither is known.
 */
export async function getStoredHash(item: Zotero.Item): Promise<string | null> {
  let hash: string | false | undefined;
  try {
    hash = await item.attachmentHash;
  } catch {
    // The file is missing or unreadable here
  }
  hash ||= item.attachmentSyncedHash;
  return hash ? normalizeHash(hash) : null;
}

/**
 * Whether the container and every file under it have reached Zotero's
 * servers. Only meaningful right after a sync.
 */
export function isUploaded(container: Zotero.Item): boolean {
  const inSync = Zotero.Sync.Storage.Local.SYNC_STATE_IN_SYNC;
  return (
    container.synced &&
    listFiles(container).every(
      (item) => item.synced && item.attachmentSyncState === inSync,
    )
  );
}
