/**
 * The one rule for attachments that share a filename. They appear when a
 * replacement fails halfway or two devices upload the same file before
 * syncing with each other. Reads, comparisons, retries and the merging of
 * containers all use this rule, so they agree on which copy counts. Pure, so
 * it can be tested without Zotero.
 */

/** What the rule looks at in an attachment. */
export interface StoredCopy {
  /** Last modification, as Zotero stores it: `YYYY-MM-DD HH:MM:SS` in UTC. */
  dateModified: string;
  /** The item key, the same on every device. */
  key: string;
}

/**
 * The copy that counts: the most recently modified, and of copies modified
 * at the same time the one with the greatest key, so that every device picks
 * the same one.
 */
export function pickCurrent<T extends StoredCopy>(copies: T[]): T | undefined {
  let current: T | undefined;
  for (const copy of copies) {
    if (!current || isNewer(copy, current)) current = copy;
  }
  return current;
}

function isNewer(a: StoredCopy, b: StoredCopy): boolean {
  if (a.dateModified !== b.dateModified) return a.dateModified > b.dateModified;
  return a.key > b.key;
}

/** Copies grouped by filename: the current one and those it supersedes. */
export interface CopyGroup<T> {
  current: T;
  superseded: T[];
}

export function groupByName<T extends StoredCopy>(
  copies: T[],
  nameOf: (copy: T) => string,
): Map<string, CopyGroup<T>> {
  const byName = new Map<string, T[]>();
  for (const copy of copies) {
    const name = nameOf(copy);
    byName.set(name, [...(byName.get(name) ?? []), copy]);
  }
  const groups = new Map<string, CopyGroup<T>>();
  for (const [name, list] of byName) {
    const current = pickCurrent(list)!;
    groups.set(name, {
      current,
      superseded: list.filter((copy) => copy !== current),
    });
  }
  return groups;
}
