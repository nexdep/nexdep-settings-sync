/** Lists the installed third-party plugins and syncs their .xpi files. */

import {
  type PluginFile,
  type PluginFileState,
  comparePluginFile,
  needsDownload,
} from "./compare";
import { PLUGIN_EXTENSION } from "./constants";
import { SyncError } from "./errors";
import type { PluginFilter, PluginInfo } from "./pluginSelection";
import { getPreferenceNamespace } from "./prefKeys";
import {
  ensureLocalPath,
  getFiles,
  getLocalPath,
  getStoredHash,
  hashFile,
  mirrorFiles,
} from "./store";

/** A plugin installed on this device from an .xpi file. */
export interface InstalledPlugin extends PluginInfo {
  /** Path of the plugin's .xpi file. */
  path: string;
  /** Installed version. */
  version: string;
}

function getAddonManager() {
  return ChromeUtils.importESModule(
    "resource://gre/modules/AddonManager.sys.mjs",
  ).AddonManager;
}

/** The installed plugins other than this one, sorted by name. */
export async function getInstalledPlugins(): Promise<InstalledPlugin[]> {
  const directory = PathUtils.join(PathUtils.profileDir, "extensions");
  if (!(await IOUtils.exists(directory))) return [];

  const AddonManager = getAddonManager();
  const plugins: InstalledPlugin[] = [];
  for (const path of await IOUtils.getChildren(directory)) {
    if (!path.endsWith(PLUGIN_EXTENSION)) continue;
    const id = getPluginId(PathUtils.filename(path));
    if (id === addon.data.config.addonID) continue;
    const plugin = await AddonManager.getAddonByID(id);
    if (!plugin) continue;
    plugins.push({
      id,
      name: plugin.name || id,
      enabled: !plugin.userDisabled,
      namespaces: getDeclaredNamespaces(plugin),
      path,
      version: String(plugin.version ?? ""),
    });
  }
  return plugins.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Uploads the files of the synced plugins that differ from the cloud copy,
 * by the comparison the status list shows: a file of the same version is
 * not uploaded again. Files of the other plugins are left as they are in the
 * container.
 */
export async function uploadPlugins(
  container: Zotero.Item,
  plugins: InstalledPlugin[],
  filter: PluginFilter,
): Promise<void> {
  const synced = plugins.filter((plugin) => filter.includesPlugin(plugin.id));
  const states = new Map(
    (await comparePlugins(container, synced)).map((file) => [
      file.id,
      file.state,
    ]),
  );
  await mirrorFiles(
    container,
    PLUGIN_EXTENSION,
    synced.map((plugin) => plugin.path),
    {
      needsUpload: (filename) => states.get(getPluginId(filename)) !== "same",
      isOutOfScope: (filename) => !filter.includesPlugin(getPluginId(filename)),
    },
  );
}

/**
 * Installs synced plugins that are missing here or newer than the installed
 * version. A plugin is never downgraded and none is removed. Files the
 * comparison calls the same are not downloaded.
 *
 * @throws SyncError if a synced plugin cannot be downloaded
 */
export async function applyPlugins(
  container: Zotero.Item,
  plugins: InstalledPlugin[],
  filter: PluginFilter,
): Promise<void> {
  const states = new Map(
    (await comparePlugins(container, plugins)).map((file) => [
      file.id,
      file.state,
    ]),
  );
  for (const item of getFiles(container, PLUGIN_EXTENSION)) {
    const name = item.attachmentFilename;
    const id = getPluginId(name);
    if (!filter.includesPlugin(id)) continue;
    if (!needsDownload(states.get(id) ?? "unknown")) continue;
    const path = await ensureLocalPath(item);
    if (!path) throw new SyncError("pref-error-file-unavailable", { name });
    await installIfNewer(path);
  }
}

/** How a synced plugin's file here compares with the one in the cloud. */
export interface PluginFileStatus {
  id: string;
  state: PluginFileState;
}

/**
 * Compares plugin files here and in the cloud, whether or not the user syncs
 * them. A cloud file is never downloaded for this: its version is only read
 * if it is already on this device, and its recorded hash stands in otherwise.
 */
export async function comparePlugins(
  container: Zotero.Item,
  plugins: InstalledPlugin[],
): Promise<PluginFileStatus[]> {
  const local = new Map<string, PluginFile>();
  for (const plugin of plugins) {
    local.set(plugin.id, {
      hash: await hashFile(plugin.path),
      version: plugin.version || null,
    });
  }

  const cloud = new Map<string, PluginFile>();
  for (const item of getFiles(container, PLUGIN_EXTENSION)) {
    const id = getPluginId(item.attachmentFilename);
    const path = await getLocalPath(item);
    cloud.set(id, {
      hash: await getStoredHash(item),
      version: path ? readXpiVersion(path) : null,
    });
  }

  const compareVersions = (a: string, b: string) => Services.vc.compare(a, b);
  return [...new Set([...local.keys(), ...cloud.keys()])].sort().map((id) => ({
    id,
    state: comparePluginFile(local.get(id), cloud.get(id), compareVersions),
  }));
}

/** The version a plugin file declares in its manifest, if it can be read. */
function readXpiVersion(path: string): string | null {
  // @ts-expect-error - contract ID is missing from the type definitions
  const reader: nsIZipReader = Components.classes[
    "@mozilla.org/libjar/zip-reader;1"
  ].createInstance(Components.interfaces.nsIZipReader);
  try {
    reader.open(Zotero.File.pathToFile(path));
    const stream = reader.getInputStream("manifest.json");
    const { NetUtil } = ChromeUtils.importESModule(
      "resource://gre/modules/NetUtil.sys.mjs",
    );
    const text: string = NetUtil.readInputStreamToString(
      stream,
      stream.available(),
      { charset: "UTF-8" },
    );
    stream.close();
    const version = JSON.parse(text)?.version;
    return typeof version === "string" && version ? version : null;
  } catch (e) {
    ztoolkit.log(`Could not read the version of ${path}`, e);
    return null;
  } finally {
    try {
      reader.close();
    } catch {
      // Never opened
    }
  }
}

/** The add-on manager names each plugin file after the plugin's ID. */
export function getPluginId(filename: string): string {
  return filename.slice(0, -PLUGIN_EXTENSION.length);
}

/**
 * The preference namespaces a plugin declares defaults in, read from its
 * `prefs.js` the way Zotero does. Empty for a plugin without that file.
 */
function getDeclaredNamespaces(plugin: {
  getResourceURI(path: string): { spec: string };
}): string[] {
  const namespaces = new Set<string>();
  const target = {
    pref: (key: unknown) => {
      if (typeof key === "string") namespaces.add(getPreferenceNamespace(key));
    },
  };
  try {
    Services.scriptloader.loadSubScriptWithOptions(
      plugin.getResourceURI("prefs.js").spec,
      { target, ignoreCache: true, allowUnsafeURL: true },
    );
  } catch {
    // The file is optional
  }
  return [...namespaces];
}

async function installIfNewer(path: string): Promise<void> {
  const AddonManager = getAddonManager();
  const install = await AddonManager.getInstallForFile(
    Zotero.File.pathToFile(path),
  );
  const candidate = install?.addon;
  if (!candidate) {
    ztoolkit.log(`Not an installable plugin: ${path}`);
    return;
  }

  const installed = await AddonManager.getAddonByID(candidate.id);
  const isUpToDate =
    installed && Services.vc.compare(installed.version, candidate.version) >= 0;
  if (isUpToDate || candidate.id === addon.data.config.addonID) {
    install.cancel();
    return;
  }
  await install.install();
}
