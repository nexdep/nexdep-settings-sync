/** Syncs the installed third-party plugins (.xpi files). */

import { PLUGIN_EXTENSION } from "./constants";
import { SyncError } from "./errors";
import { ensureLocalPath, getFiles, mirrorFiles } from "./store";

function getAddonManager() {
  return ChromeUtils.importESModule(
    "resource://gre/modules/AddonManager.sys.mjs",
  ).AddonManager;
}

export async function uploadPlugins(
  collection: Zotero.Collection,
): Promise<void> {
  await mirrorFiles(collection, PLUGIN_EXTENSION, await getEnabledPlugins());
}

/**
 * Installs synced plugins that are missing here or newer than the installed
 * version. A plugin is never downgraded and none is removed.
 *
 * @throws SyncError if a synced plugin cannot be downloaded
 */
export async function applyPlugins(
  collection: Zotero.Collection,
): Promise<void> {
  for (const item of getFiles(collection, PLUGIN_EXTENSION)) {
    const name = item.attachmentFilename;
    const path = await ensureLocalPath(item);
    if (!path) throw new SyncError("pref-error-file-unavailable", { name });
    await installIfNewer(path);
  }
}

/**
 * Paths of the plugin files to sync: those of enabled plugins, other than
 * this one. Plugins the user has disabled stay on this device only.
 */
async function getEnabledPlugins(): Promise<string[]> {
  const directory = PathUtils.join(PathUtils.profileDir, "extensions");
  if (!(await IOUtils.exists(directory))) return [];

  const AddonManager = getAddonManager();
  const paths: string[] = [];
  for (const path of await IOUtils.getChildren(directory)) {
    if (!path.endsWith(PLUGIN_EXTENSION)) continue;
    // The add-on manager names each file after the plugin's ID
    const id = PathUtils.filename(path).slice(0, -PLUGIN_EXTENSION.length);
    if (id === addon.data.config.addonID) continue;
    const plugin = await AddonManager.getAddonByID(id);
    if (plugin && !plugin.userDisabled) paths.push(path);
  }
  return paths;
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
