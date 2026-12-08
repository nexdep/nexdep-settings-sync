/**
 * Which plugins the user chose to sync. A plugin is synced as a whole: its
 * file and its settings follow the same choice.
 *
 * This module is pure (no Zotero globals), so it can be tested without Zotero.
 */

import { getPreferenceNamespace } from "./prefKeys";

/** The user's choices, as made in the settings pane. */
export interface PluginSelection {
  /**
   * The "All plugins" choice. Applies to every plugin without a choice of
   * its own, including ones not installed on this device.
   */
  fallback: boolean;
  /** Choices that differ from the fallback, by plugin ID. */
  choices: Record<string, boolean>;
}

/** What is known about a plugin installed on this device. */
export interface PluginInfo {
  id: string;
  name: string;
  /** Plugins the user has disabled stay on this device only. */
  enabled: boolean;
  /** Preference namespaces the plugin declares default settings in. */
  namespaces: string[];
}

/** Decides what a sync operation covers. */
export interface PluginFilter {
  includesPlugin(id: string): boolean;
  /** Whether a plugin setting belongs to a plugin that is synced. */
  includesPreference(key: string): boolean;
}

export function isPluginSelected(
  selection: PluginSelection,
  id: string,
): boolean {
  return selection.choices[id] ?? selection.fallback;
}

/** Whether the selection lets any plugin through. */
export function isAnyPluginSelected(selection: PluginSelection): boolean {
  return selection.fallback || Object.values(selection.choices).includes(true);
}

/** The selection after choosing a value on the "All plugins" row. */
export function selectAllPlugins(value: boolean): PluginSelection {
  return { fallback: value, choices: {} };
}

/** The selection after choosing a value for one plugin. */
export function selectPlugin(
  selection: PluginSelection,
  id: string,
  value: boolean,
): PluginSelection {
  const choices = { ...selection.choices };
  if (value === selection.fallback) delete choices[id];
  else choices[id] = value;
  return { fallback: selection.fallback, choices };
}

/**
 * The value shared by all the given plugins when it is also the fallback,
 * or `null` if any of them has a different choice.
 */
export function getUniformChoice(
  selection: PluginSelection,
  ids: string[],
): boolean | null {
  const uniform = ids.every(
    (id) => isPluginSelected(selection, id) === selection.fallback,
  );
  return uniform ? selection.fallback : null;
}

/** Reads stored choices, ignoring anything that is not a yes/no choice. */
export function parsePluginChoices(text: string): Record<string, boolean> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return {};
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw).filter(
      (entry): entry is [string, boolean] => typeof entry[1] === "boolean",
    ),
  );
}

/**
 * @param plugins - the plugins installed on this device; settings are
 *   attributed to them, and anything else follows the selection's fallback
 */
export function createPluginFilter(
  selection: PluginSelection,
  plugins: PluginInfo[],
): PluginFilter {
  const byId = new Map(plugins.map((plugin) => [plugin.id, plugin]));
  const owners = new Map<string, PluginInfo | undefined>();

  const includesPlugin = (id: string) =>
    byId.get(id)?.enabled !== false && isPluginSelected(selection, id);

  const includesPreference = (key: string) => {
    const namespace = getPreferenceNamespace(key);
    if (!owners.has(namespace)) {
      owners.set(namespace, findOwner(namespace, plugins));
    }
    const owner = owners.get(namespace);
    return owner ? includesPlugin(owner.id) : selection.fallback;
  };

  return { includesPlugin, includesPreference };
}

/**
 * The plugin a preference namespace belongs to. Plugins are not required to
 * declare their settings, so a plugin that declares none is matched by name.
 */
export function findOwner(
  namespace: string,
  plugins: PluginInfo[],
): PluginInfo | undefined {
  return (
    plugins.find((plugin) => plugin.namespaces.includes(namespace)) ??
    plugins.find((plugin) => isNamedAfter(namespace, plugin))
  );
}

/** Shortest namespace name that is distinctive enough to match on. */
const MIN_MATCH_LENGTH = 4;

/**
 * Whether a namespace's last segment appears in the plugin's ID or name,
 * e.g. `extensions.zotero.ntags` in `zotero-ntags@example.com`.
 */
function isNamedAfter(namespace: string, plugin: PluginInfo): boolean {
  const segment = normalize(namespace.slice(namespace.lastIndexOf(".") + 1));
  if (segment.length < MIN_MATCH_LENGTH) return false;
  return [plugin.id.split("@")[0], plugin.name].some((name) =>
    normalize(name).includes(segment),
  );
}

function normalize(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}
