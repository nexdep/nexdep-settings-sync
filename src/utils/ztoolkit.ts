import { ZoteroToolkit } from "zotero-plugin-toolkit";
import { config } from "../../package.json";

export function createZToolkit() {
  const zt = new ZoteroToolkit();
  zt.basicOptions.log.prefix = `[${config.addonName}]`;
  zt.basicOptions.log.disableConsole = __env__ === "production";
  zt.basicOptions.api.pluginID = config.addonID;
  zt.ProgressWindow.setIconURI(
    "default",
    `chrome://${config.addonRef}/content/icons/sync_icon.svg`,
  );
  return zt;
}
