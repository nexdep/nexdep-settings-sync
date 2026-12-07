/** Lists the installed third-party plugins and syncs their .xpi files. */

import { PLUGIN_EXTENSION } from "./constants";
import { SyncError } from "./errors";
import type { PluginFilter, PluginInfo } from "./pluginSelection";
import { getPreferenceNamespace } from "./prefKeys";
import { ensureLocalPath, getFiles, mirrorFiles } from "./store";

/** A plugin installed on this device from an .xpi file. */
export interface InstalledPlugin extends PluginInfo {
  /** Path of the plugin's .xpi file. */
  path: string;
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
    });
  }
  return plugins.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Uploads the files of the plugins that are synced. Files of the other
 * plugins are left as they are in the container.
 */
export async function uploadPlugins(
  container: Zotero.Item,
  plugins: InstalledPlugin[],
  filter: PluginFilter,
): Promise<void> {
  const paths = plugins
    .filter((plugin) => filter.includesPlugin(plugin.id))
    .map((plugin) => plugin.path);
  await mirrorFiles(
    container,
    PLUGIN_EXTENSION,
    paths,
    (filename) => !filter.includesPlugin(getPluginId(filename)),
  );
}

/**
 * Installs synced plugins that are missing here or newer than the installed
 * version. A plugin is never downgraded and none is removed.
 *
 * @throws SyncError if a synced plugin cannot be downloaded
 */
export async function applyPlugins(
  container: Zotero.Item,
  filter: PluginFilter,
): Promise<void> {
  for (const item of getFiles(container, PLUGIN_EXTENSION)) {
    const name = item.attachmentFilename;
    if (!filter.includesPlugin(getPluginId(name))) continue;
    const path = await ensureLocalPath(item);
    if (!path) throw new SyncError("pref-error-file-unavailable", { name });
    await installIfNewer(path);
  }
}

/** The add-on manager names each plugin file after the plugin's ID. */
function getPluginId(filename: string): string {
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
