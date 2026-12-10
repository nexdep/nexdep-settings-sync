/** Reads zip archives: plugin files and the application's own archive. */

/**
 * Opens an archive, runs `read` on it and closes it again, whether or not
 * `read` succeeds.
 *
 * @throws if the archive cannot be opened, or whatever `read` throws
 */
export function withZipReader<T>(
  file: nsIFile,
  read: (reader: nsIZipReader) => T,
): T {
  // @ts-expect-error - contract ID is missing from the type definitions
  const reader: nsIZipReader = Components.classes[
    "@mozilla.org/libjar/zip-reader;1"
  ].createInstance(Components.interfaces.nsIZipReader);
  reader.open(file);
  try {
    return read(reader);
  } finally {
    reader.close();
  }
}

/** The contents of an entry, decoded as UTF-8. */
export function readEntryText(reader: nsIZipReader, entry: string): string {
  const stream = reader.getInputStream(entry);
  try {
    const { NetUtil } = ChromeUtils.importESModule(
      "resource://gre/modules/NetUtil.sys.mjs",
    );
    return NetUtil.readInputStreamToString(stream, stream.available(), {
      charset: "UTF-8",
    });
  } finally {
    stream.close();
  }
}

/** The names of the entries that match a pattern, such as `styles/*.csl`. */
export function findEntries(reader: nsIZipReader, pattern: string): string[] {
  const names: string[] = [];
  const entries = reader.findEntries(pattern);
  while (entries.hasMore()) names.push(entries.getNext());
  return names;
}
