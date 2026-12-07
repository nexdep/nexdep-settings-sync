<p align="center">
  <img src="https://ik.imagekit.io/accccchk12312313dfs/zotero-settings-sync/logo.webp" alt="Zotero Settings Sync" width="480">
</p>

<p align="center">
  <a href="https://www.zotero.org"><img src="https://img.shields.io/badge/Zotero-10-green?style=flat-square&logo=zotero&logoColor=CC2936" alt="Zotero 10"></a>
  <a href="https://github.com/windingwind/zotero-plugin-template"><img src="https://img.shields.io/badge/Using-Zotero%20Plugin%20Template-blue?style=flat-square&logo=github" alt="Using Zotero Plugin Template"></a>
  <a href="https://www.gnu.org/licenses/agpl-3.0"><img src="https://img.shields.io/badge/License-AGPL%20v3-blue.svg?style=flat-square" alt="License: AGPL v3"></a>
  <br>
  <img src="https://img.shields.io/badge/Windows-0078D6?style=flat-square&logo=windows&logoColor=white" alt="Windows">
  <img src="https://img.shields.io/badge/macOS-000000?style=flat-square&logo=apple&logoColor=white" alt="macOS">
  <img src="https://img.shields.io/badge/Linux-FCC624?style=flat-square&logo=linux&logoColor=black" alt="Linux">
</p>

Synchronize your Zotero settings, plugin configurations, installed plugins, custom citation styles, and site-specific settings across devices using Zotero's built-in sync. No external accounts or services required. Supports English, Simplified Chinese, and Traditional Chinese.

<p align="center">
  <img src="https://ik.imagekit.io/accccchk12312313dfs/zotero-settings-sync/screenshot.webp?updatedAt=1777108156321" alt="Settings Sync Preferences Pane" width="700">
</p>

## What Gets Synced

| Category                   | Details                                                          |
| -------------------------- | ---------------------------------------------------------------- |
| **Zotero Settings**        | Zotero preferences (General, Sync, Export, Cite, Advanced, etc.) |
| **Plugin Configurations**  | Third-party plugin configurations                                |
| **Installed Plugins**      | Third-party `.xpi` plugin files (enabled plugins only)           |
| **Citation Styles**        | Custom `.csl` files (built-in Zotero styles are excluded)        |
| **Site-specific Settings** | Per-site Quick Copy export rules                                 |

Each category can be individually toggled on or off. All are enabled by default.

### What's NOT Synced

- **Device-specific file paths** — any file path (e.g., data directory, attachment base directory) is automatically detected and excluded
- **Zotero Account Credentials** — never included in sync data
- **Plugin credentials** — plugin settings whose name looks like a password, token or API key are excluded. This is a best-effort check on the setting's name, so review `settings.json` if a plugin stores a secret under an unusual name
- **Zotero and add-on manager internals** — "Plugin Configurations" only covers third-party plugins, not Zotero's own preferences or per-installation state

## How It Works

The plugin stores your settings in a dedicated collection (`[SettingsSync] DO NOT DELETE`) in your Zotero library. This collection syncs through Zotero's standard cloud sync, making your settings available on any device.

```
┌─────────────────────────────────────────────────────────────┐
│                    Your Zotero Library                      │
│  ┌─────────────────────────────────────────────────────┐    │
│  │  [SettingsSync] DO NOT DELETE                       │    │
│  │  ├── settings.json (~3 KB)                          │    │
│  │  ├── custom-style-1.csl                             │    │
│  │  ├── custom-style-2.csl                             │    │
│  │  ├── plugin-name@author.xpi                         │    │
│  │  └── ...                                            │    │
│  └─────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────┘
                              ▲
                              │ Zotero Sync
                              ▼
                    ┌─────────────────┐
                    │  Zotero Cloud   │
                    └─────────────────┘
                              ▲
                              │ Zotero Sync
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                   Another Device                            │
└─────────────────────────────────────────────────────────────┘
```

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

### Selective Sync

Use the checkboxes to choose which categories to include. Unchecked categories are skipped in both directions, data from previous syncs is preserved.

## Requirements

- Zotero 7 / 8 / 9 / 10
- Zotero account with sync enabled and "Sync automatically" turned on

## Important Notes

> **Warning**
> Do not delete the `[SettingsSync] DO NOT DELETE` collection — it contains your synced data.

- Some settings require restarting Zotero to take effect
- The plugin will prompt you to restart after applying settings

## Development

Built with the [Zotero Plugin Template](https://github.com/windingwind/zotero-plugin-template). This repository is a fork of [gaviiiinnnn/zotero-settings-sync](https://github.com/gaviiiinnnn/zotero-settings-sync).

The sync logic lives in `src/modules/sync/`, one module per concern: `index.ts` holds the two operations, `store.ts` the library collection and its files, and `preferences.ts`, `styles.ts`, `plugins.ts` and `siteSettings.ts` one category each. `src/modules/preferenceScript.ts` is the settings pane.

```bash
# Clone the repository
git clone https://github.com/nexdep/zotero-plugin-sync.git
cd zotero-plugin-sync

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
