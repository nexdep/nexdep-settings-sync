pref-description = Synchronize your Zotero settings, plugin configurations, installed plugins, custom citation styles, and site-specific settings across devices using Zotero's built-in sync infrastructure.
pref-note = Note: Device-specific paths (Data Directory, Linked Attachment Base Directory) and plugin settings that look like passwords or API keys are excluded. A "[SettingsSync] DO NOT DELETE" item will be created in My Library upon first sync.
pref-btn-sync = 
    .label = Sync to Cloud
pref-btn-apply = 
    .label = Apply from Cloud
pref-status-ready = ✓ Ready to sync
pref-status-not-ready = ⚠ Please set up Zotero sync and enable "Sync automatically" in Sync pane first.
pref-last-synced-never = Last synced: Never
pref-last-synced-unknown = Last synced: Unknown
pref-last-synced = Last synced: { $time }
pref-syncing = Syncing...
pref-applying = Applying...
pref-sync-success = Settings synced to cloud successfully!
pref-apply-success = Settings applied from cloud successfully!
pref-error-sync = Error syncing: { $error }
pref-error-apply = Error applying: { $error }
pref-error-no-data = No setting data found. Sync from another device first.
pref-error-no-file = No setting file found. Sync from another device first.
pref-error-access = Could not access setting file. Try again.
pref-error-format = Invalid setting data format.
pref-error-newer-version = The synced settings were saved by a newer version of Settings Sync. Update the plugin on this device, then try again.
pref-error-zotero-sync = Zotero sync did not complete. Check your connection and the sync error icon in the toolbar, then try again.
pref-error-upload-incomplete = Some files were not uploaded. Check that file syncing is enabled for My Library and that you have free Zotero storage, then try again.
pref-error-file-unavailable = Could not download "{ $name }" from Zotero storage. Try again once file syncing has finished.
pref-alert-not-ready = Please log in to Zotero and enable "Sync automatically" in the Sync pane first.
pref-confirm-restart = Some settings require restarting Zotero.

    Restart now?
pref-toast-title = Settings Sync
pref-cat-zotero-preferences = Zotero settings
pref-cat-citation-styles = Custom citation styles (.csl)
pref-cat-site-settings = Site-specific export settings
pref-choice-yes = Yes
pref-choice-no = No
pref-plugins-heading = Plugins
pref-plugins-hint = Each row covers both the plugin file (.xpi) and the plugin's settings. "All plugins" also applies to plugins that are not installed on this device.
pref-plugins-all = All plugins
pref-plugins-empty = No other plugins are installed.
pref-btn-compare = 
    .label = Compare with Cloud
pref-comparing = Comparing...
pref-diff-heading = Compared with the cloud
pref-diff-same = In sync
pref-diff-differs = { $count ->
    [one] 1 difference
   *[other] { $count } differences
}
pref-diff-not-synced = Not synced yet
pref-diff-unknown = Not checked: click "Compare with Cloud"
pref-diff-plugin-cloud-newer = Cloud has a newer version
pref-diff-plugin-local-newer = This device has a newer version
pref-diff-plugin-differs = Plugin file differs
pref-diff-plugin-local-only = Only on this device
pref-diff-plugin-cloud-only = Only in the cloud
pref-diff-plugin-settings = { $count ->
    [one] 1 setting differs
   *[other] { $count } settings differ
}
pref-diff-other-plugins = Settings of plugins not installed here
pref-diff-local-only = Only on this device: { $items }
pref-diff-cloud-only = Only in the cloud: { $items }
pref-diff-changed = Different: { $items }
pref-diff-unreadable = Not checked: { $items }
pref-diff-error = Could not compare: { $error }
pref-diff-excluded = (not synced)
pref-diff-excluded-hint = Set to "No": this is not synced, so a difference here has no effect.
pref-checking = Checking for changes...
pref-confirm-sync-title = Sync to Cloud
pref-confirm-sync-intro = These will be uploaded from this device, replacing what is in the cloud:
pref-confirm-apply-title = Apply from Cloud
pref-confirm-apply-intro = These will be applied from the cloud, replacing what is on this device:
pref-confirm-ok = Confirm
pref-confirm-cancel = Cancel
pref-confirm-nothing = Nothing will change.
pref-confirm-kept = Will not change:
pref-skip-excluded = Set to "No"
pref-skip-disabled = Disabled on this device
pref-skip-local-newer = The newer version here is kept
pref-skip-never-removed = Plugins are never removed
pref-skip-nothing-in-cloud = Nothing in the cloud to apply
pref-skip-no-cloud-styles = No styles in the cloud, so none are removed
pref-check-on-startup =
    .label = Check the cloud for new settings when Zotero starts
pref-startup-update = { $count ->
    [one] Another device synced settings on { $time }: 1 change can be applied here.
   *[other] Another device synced settings on { $time }: { $count } changes can be applied here.
} Open Zotero Settings → Settings Sync to review them.
