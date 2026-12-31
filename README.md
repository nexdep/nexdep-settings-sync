<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.png">
    <img src="docs/logo-light.png" alt="Zotero Settings Sync" width="480">
  </picture>
</p>

<p align="center">
  <a href="https://www.zotero.org"><img src="https://img.shields.io/badge/Zotero-11-green?style=flat-square&logo=zotero&logoColor=5EC27A" alt="Zotero 11"></a>
  <a href="https://github.com/windingwind/zotero-plugin-template"><img src="https://img.shields.io/badge/Using-Zotero%20Plugin%20Template-blue?style=flat-square&logo=github" alt="Using Zotero Plugin Template"></a>
  <a href="https://www.gnu.org/licenses/agpl-3.0"><img src="https://img.shields.io/badge/License-AGPL%20v3-blue.svg?style=flat-square" alt="License: AGPL v3"></a>
  <br>
  <img src="https://img.shields.io/badge/Windows-0078D6?style=flat-square&logo=windows&logoColor=white" alt="Windows">
  <img src="https://img.shields.io/badge/macOS-000000?style=flat-square&logo=apple&logoColor=white" alt="macOS">
  <img src="https://img.shields.io/badge/Linux-FCC624?style=flat-square&logo=linux&logoColor=black" alt="Linux">
</p>

Synchronize your Zotero settings, plugin configurations, installed plugins, custom citation styles, and site-specific settings across devices using Zotero's built-in sync. No external accounts or services required. Supports English, Simplified Chinese, and Traditional Chinese.

<p align="center">
  <img src="docs/screenshot.png" alt="Settings Sync Preferences Pane" width="700">
</p>

## What Gets Synced

| Category                   | Details                                                                               |
| -------------------------- | ------------------------------------------------------------------------------------- |
| **Zotero Settings**        | Zotero preferences (General, Sync, Export, Cite, Advanced, etc.)                      |
| **Plugins**                | Third-party plugins: the `.xpi` file and the plugin's settings (enabled plugins only) |
| **Citation Styles**        | Custom `.csl` files (built-in Zotero styles are excluded)                             |
| **Site-specific Settings** | Per-site Quick Copy export rules                                                      |

Each category, and each plugin, can be individually set to Yes or No. Everything is set to Yes by default.

### What's NOT Synced

- **Device-specific file paths** — any file path (e.g., data directory, attachment base directory) is automatically detected and excluded
- **Zotero Account Credentials** — never included in sync data
- **Plugin credentials** — plugin settings whose name looks like a password, token or API key are excluded. This is a best-effort check on the setting's name, so review `settings.json` if a plugin stores a secret under an unusual name
- **Zotero and add-on manager internals** — plugin settings only cover third-party plugins, not Zotero's own preferences or per-installation state
- **Plugins' working data** — some plugins keep caches, history, one-time flags or local item IDs in their preferences. Those of known plugins (Citation Tally, LLM for Zotero, Better Notes, Actions and Tags) are left out, since they change as the plugin runs and would point at the wrong items on another device. The list is in [`src/modules/sync/prefKeys.ts`](src/modules/sync/prefKeys.ts)

## How It Works

The plugin stores your settings as files attached to a single item (`[SettingsSync] DO NOT DELETE`) in My Library. The item syncs through Zotero's standard cloud sync, making your settings available on any device. It is not in any collection, so it adds one row to My Library and nothing to the collection tree.

```
My Library
└── [SettingsSync] DO NOT DELETE
    ├── settings.json (~3 KB)
    ├── custom-style-1.csl
    ├── custom-style-2.csl
    ├── plugin-name@author.xpi
    └── ...
          ▲
          │ Zotero Sync
          ▼
    Zotero Cloud
          ▲
          │ Zotero Sync
          ▼
    Another device
```

Earlier versions kept the files in a collection of the same name. The first sync or apply moves them under the item and removes the collection.

## Installation

1. Download the latest `.xpi` from [Releases](../../releases)
2. In Zotero: **Tools → Plugins → ⚙ → Install Plugin From File**
3. Select the `.xpi` file and click open

## Usage

### Setup

1. Go to **Edit → Settings → Sync** and log in with your Zotero account
2. Enable **"Sync automatically"**
3. Go to **Edit → Settings → Settings Sync** and confirm the status shows **"Ready"**

### Sync to Cloud

Click **"Sync to Cloud"** to save your current settings to Zotero's cloud.

### Apply from Cloud

On another device, click **"Apply from Cloud"** to restore settings. Restart Zotero when prompted.

Applying is conservative about anything it would remove or replace:

- Plugins are installed or updated, never downgraded or removed
- Custom citation styles missing from the cloud are removed only when the cloud holds at least one style and all of them could be downloaded
- A setting you reset on the source device is reset here too, but settings of plugins that exist only on this device are left alone

### Check at Startup

Turn on **"Check the cloud for new settings when Zotero starts"** to be told when another device has synced settings that would change something on this one. After Zotero's own startup sync, the plugin compares this device with the cloud and shows a notification if there is anything to apply. It never applies anything on its own: click the notification to open the Settings Sync pane, where you can review the changes and apply them. The notification comes back at every start until you apply the changes or sync this device's settings to the cloud. Uploads made from this device are never reported. Off by default.

### Selective Sync

Choose Yes or No for each category. Plugins are listed at the bottom: "All plugins" sets every plugin at once and also decides for plugins that are not installed on this device, and each plugin has a row of its own that covers both its `.xpi` file and its settings. Anything set to No is skipped in both directions, data from previous syncs is preserved.

Settings are attributed to a plugin through the defaults it declares or, failing that, its name. Settings that cannot be attributed to an installed plugin follow "All plugins".

## Requirements

- Zotero 7 / 8 / 9 / 10 / 11
- Zotero account with sync enabled and "Sync automatically" turned on

## Important Notes

> **Warning**
> Do not delete or rename the `[SettingsSync] DO NOT DELETE` item — it contains your synced data, and the plugin finds it by its title.

- Some settings require restarting Zotero to take effect
- The plugin will prompt you to restart after applying settings

## Development

Built with the [Zotero Plugin Template](https://github.com/windingwind/zotero-plugin-template). This repository is a fork of [gaviiiinnnn/zotero-settings-sync](https://github.com/gaviiiinnnn/zotero-settings-sync).

The sync logic lives in `src/modules/sync/`, one module per concern: `index.ts` holds the two operations, `store.ts` the library item and its files, and `preferences.ts`, `styles.ts`, `plugins.ts` and `siteSettings.ts` one category each. `src/modules/preferenceScript.ts` is the settings pane.

```bash
# Clone the repository
git clone https://github.com/nexdep/nexdep-settings-sync.git
cd nexdep-settings-sync

# Install dependencies
npm install

# Copy .env.example to .env and fill in your local Zotero paths
cp .env.example .env   # Windows: copy .env.example .env

# Start development server (with hot reload)
npm start

# Build for production
npm run build
```

## License

[AGPL-3.0](LICENSE)

## Acknowledgments

- [Zotero Plugin Template](https://github.com/windingwind/zotero-plugin-template) by windingwind
- [Zotero](https://www.zotero.org/) team
