# Zotero Settings Sync

[![Zotero 8](https://img.shields.io/badge/Zotero-8-green?style=flat-square&logo=zotero&logoColor=CC2936)](https://www.zotero.org)
[![Using Zotero Plugin Template](https://img.shields.io/badge/Using-Zotero%20Plugin%20Template-blue?style=flat-square&logo=github)](https://github.com/windingwind/zotero-plugin-template)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL%20v3-blue.svg?style=flat-square)](https://www.gnu.org/licenses/agpl-3.0)

Seamlessly synchronize your Zotero settings, installed plugins, custom citation styles, and site-specific settings across multiple devices using Zotero's built-in sync infrastructure.

## Why This Plugin?

Switching between computers shouldn't mean reconfiguring Zotero every time. **Zotero Settings Sync** allows you to save your carefully tuned settings to the cloud and restore them on any device with a single click, no external accounts or services required, just your existing Zotero account.

## Features

- **Settings Sync** — Dynamically syncs all Zotero preferences across General, Sync, Export, Cite, and Advanced panes, plus third-party plugin preferences
- **Plugin Sync** — Syncs installed third-party plugins (`.xpi` files) via AddonManager API
- **Citation Styles Sync** — Syncs your custom `.csl` citation style files (default Zotero styles are excluded)
- **Site-Specific Settings Sync** — Syncs Quick Copy settings configured for specific websites
- **Native Integration** — Uses Zotero's built-in sync, no external services needed
- **Multi-language Support** — English, Simplified Chinese (简体中文), Traditional Chinese (繁體中文)
- **Simple UI** — Two-button interface in Zotero Settings

## What Gets Synced

### Settings

All Zotero preferences are dynamically collected and synced, organized by pane:

| Pane                  | Examples                                                         |
| --------------------- | ---------------------------------------------------------------- |
| **General**           | Language, color scheme, file handling, auto-rename, groups, etc. |
| **Sync**              | Auto-sync, storage protocol, download mode, etc.                 |
| **Export**            | Quick Copy format, site-specific settings, etc.                  |
| **Cite**              | Citation dialog mode, custom `.csl` styles, etc.                 |
| **Advanced**          | Keyboard shortcuts, feeds, full-text indexing, etc.              |
| **Installed Plugins** | Third-party `.xpi` files and their preferences                   |

### What's NOT Synced

The following device-specific settings are intentionally excluded:

- **Data Directory** — Different on each computer
- **Linked Attachment Base Directory** — Device-specific path
- **Zotero Account Credentials** — Your sync username and API key are never included in the sync data

## How It Works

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

The plugin creates a dedicated collection in your library containing:

- `settings.json` — All setting values, third-party plugin preferences, and site-specific settings
- Individual `.csl` files — Your custom citation styles
- Individual `.xpi` files — Your installed third-party plugins

Data syncs through Zotero's standard sync mechanism.

## Installation

1. Download the latest `.xpi` file from [Releases](../../releases)
2. In Zotero, go to **Tools → Plugins**
3. Click the top right corner gear icon → **Install Plugin From File**
4. Select the downloaded `.xpi` file
5. Restart Zotero

## Usage

### Initial Setup

1. Ensure Zotero sync is configured: **Edit → Settings → Sync** (Windows/Linux) or **Zotero → Preferences → Sync** (macOS)
2. Login using Zotero account
3. Enable **"Sync automatically"**
4. Go to **Edit → Settings → Settings Sync** (Windows/Linux) or **Zotero → Preferences → Settings Sync** (macOS)

### Sync to Cloud (Save Settings)

1. Click **"Sync to Cloud"**
2. Wait for the sync to complete
3. Your settings are now saved to Zotero's cloud

### Apply from Cloud (Restore Settings)

1. On a new device, install the plugin
2. Go to **Edit → Settings → Settings Sync** (Windows/Linux) or **Zotero → Preferences → Settings Sync** (macOS)
3. Click **"Apply from Cloud"**
4. Restart Zotero when prompted

## Requirements

- Zotero 8
- Zotero account with sync enabled
- "Sync automatically" option enabled

## Important Notes

> **Warning**  
> Do not delete the `[SettingsSync] DO NOT DELETE` collection in your library—it contains your synced data.

- Some settings require restarting Zotero to take effect
- The plugin will prompt you to restart after applying settings
- Device-specific paths are intentionally excluded to prevent conflicts

## Development

This plugin is built using the [Zotero Plugin Template](https://github.com/windingwind/zotero-plugin-template).

### Build from Source

```bash
# Clone the repository
git clone https://github.com/gaviiiinnnn/zotero-settings-sync.git
cd zotero-settings-sync

# Install dependencies
npm install

# Start development server (with hot reload)
npm start

# Build for production
npm run build
```

### Project Structure

```
src/
├── index.ts              # Main entry point
├── addon.ts              # Addon class definition
├── hooks.ts              # Lifecycle hooks
├── modules/
│   └── preferenceScript.ts # Core sync logic
└── utils/
    ├── locale.ts         # Localization utilities
    └── ztoolkit.ts       # Toolkit configuration

addon/
├── content/
│   ├── preferences.xhtml # Setting pane UI
│   └── icons/            # Plugin icons
├── locale/               # Translations (en-US, zh-CN, zh-TW)
├── manifest.json         # Plugin manifest
└── bootstrap.js          # Bootstrap loader
```

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## License

This project is licensed under the AGPL-3.0 License - see the [LICENSE](LICENSE) file for details.

## Acknowledgments

- [Zotero Plugin Template](https://github.com/windingwind/zotero-plugin-template) by windingwind
- [Zotero](https://www.zotero.org/) team for the excellent reference manager
