/**
 * The library collection that carries synced data between devices, and the
 * file attachments inside it. Everything that touches Zotero's data layer on
 * behalf of this plugin goes through here.
 */

import { COLLECTION_NAME } from "./constants";

/**
 * All live collections with the plugin's name, in an order that is the same
 * on every device. More than one exists when two devices each created the
 * collection before syncing with each other.
 */
function findCollections(): Zotero.Collection[] {
  // getByLibrary() returns top-level collections and leaves out the trash
  return Zotero.Collections.getByLibrary(Zotero.Libraries.userLibraryID)
    .filter((c: Zotero.Collection) => c.name === COLLECTION_NAME)
    .sort((a: Zotero.Collection, b: Zotero.Collection) =>
      a.key < b.key ? -1 : 1,
    );
}

/** The plugin's collection, without changing anything. */
export function getCollection(): Zotero.Collection | undefined {
  return findCollections()[0];
}

/**
 * The plugin's collection, after folding any duplicates into it. For a file
 * present in several collections the most recently modified copy wins.
 */
export async function resolveCollection(): Promise<
  Zotero.Collection | undefined
> {
  const [primary, ...duplicates] = findCollections();
  for (const duplicate of duplicates) {
    for (const item of getFiles(duplicate)) {
      const existing = findFile(primary, item.attachmentFilename);
      if (existing && existing.dateModified >= item.dateModified) {
        await item.eraseTx();
        continue;
      }
      item.setCollections([primary.id]);
      await item.saveTx();
      if (existing) await existing.eraseTx();
    }
    await duplicate.eraseTx();
  }
  return primary;
}

export async function resolveOrCreateCollection(): Promise<Zotero.Collection> {
  const existing = await resolveCollection();
  if (existing) return existing;

  const collection = new Zotero.Collection({
    libraryID: Zotero.Libraries.userLibraryID,
    name: COLLECTION_NAME,
  });
  await collection.saveTx();
  return collection;
}

/**
 * Stored-file attachments in the collection, optionally only those whose
 * filename has the given extension. Items in the trash are left out.
 */
export function getFiles(
  collection: Zotero.Collection,
  extension = "",
): Zotero.Item[] {
  return collection
    .getChildItems()
    .filter(
      (item: Zotero.Item) =>
        item.isStoredFileAttachment() &&
        item.attachmentFilename.endsWith(extension),
    );
}

export function findFile(
  collection: Zotero.Collection,
  filename: string,
): Zotero.Item | undefined {
  return getFiles(collection).find(
    (item) => item.attachmentFilename === filename,
  );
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
 * Stores a file in the collection under its own filename, replacing any
 * attachment with that name. The new copy is added before the old one is
 * removed, so a failure never leaves the collection without the file.
 */
export async function putFile(
  collection: Zotero.Collection,
  path: string,
): Promise<void> {
  const filename = PathUtils.filename(path);
  const replaced = getFiles(collection).filter(
    (item) => item.attachmentFilename === filename,
  );
  await Zotero.Attachments.importFromFile({
    file: path,
    collections: [collection.id],
  });
  for (const item of replaced) await item.eraseTx();
}

/**
 * Makes the collection's files with the given extension match a set of local
 * files: uploads new and changed ones, removes those no longer present, and
 * leaves identical ones untouched.
 */
export async function mirrorFiles(
  collection: Zotero.Collection,
  extension: string,
  paths: string[],
): Promise<void> {
  const stale = new Map<string, Zotero.Item[]>();
  for (const item of getFiles(collection, extension)) {
    const name = item.attachmentFilename;
    stale.set(name, [...(stale.get(name) ?? []), item]);
  }

  for (const path of paths) {
    const name = PathUtils.filename(path);
    const [current, ...extras] = stale.get(name) ?? [];
    stale.delete(name);
    for (const item of extras) await item.eraseTx();
    if (current && (await hasSameContent(current, path))) continue;
    await putFile(collection, path);
  }

  for (const items of stale.values()) {
    for (const item of items) await item.eraseTx();
  }
}

async function hasSameContent(
  item: Zotero.Item,
  path: string,
): Promise<boolean> {
  // The hash recorded at the last sync stands in for a file that has not
  // been downloaded to this device
  const stored = (await item.attachmentHash) || item.attachmentSyncedHash;
  return (
    !!stored && stored === (await Zotero.Utilities.Internal.md5Async(path))
  );
}

/**
 * Whether the collection and every file in it have reached Zotero's servers.
 * Only meaningful right after a sync.
 */
export function isUploaded(collection: Zotero.Collection): boolean {
  const inSync = Zotero.Sync.Storage.Local.SYNC_STATE_IN_SYNC;
  return (
    collection.synced &&
    getFiles(collection).every(
      (item) => item.synced && item.attachmentSyncState === inSync,
    )
  );
}
