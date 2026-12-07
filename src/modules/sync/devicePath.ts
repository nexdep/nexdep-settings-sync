/**
 * Detects values that are absolute file paths on this device. Erring on the
 * side of exclusion is deliberate: skipping a setting is harmless, while
 * applying another device's path can point Zotero at a missing location.
 */
export function isDevicePath(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const v = value.trim();
  return (
    // Windows drive path, either slash style and any letter case: C:\ d:/
    /^[A-Za-z]:[\\/]/.test(v) ||
    // Windows UNC / network share: \\server\share
    /^\\\\[^\\]/.test(v) ||
    // Unix absolute path: /mnt/data, /Volumes/Ext, /usr/bin/app
    /^\/[^/]/.test(v) ||
    // Home-relative path: ~/Zotero or ~\Zotero
    /^~[\\/]/.test(v) ||
    // file: URL
    /^file:\/\//i.test(v)
  );
}
