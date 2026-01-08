import { config } from "../../package.json";
import { FluentMessageId } from "../../typings/i10n";

export { initLocale, getString };

function initLocale() {
  addon.data.locale = {
    current: new (typeof Localization === "undefined"
      ? ztoolkit.getGlobal("Localization")
      : Localization)(
      [`${config.addonRef}-addon.ftl`, `${config.addonRef}-preferences.ftl`],
      true,
    ),
  };
}

function getString(
  id: FluentMessageId,
  options?: { args?: Record<string, unknown> },
): string {
  const fullId = `${config.addonRef}-${id}`;
  const pattern = addon.data.locale?.current.formatMessagesSync([
    { id: fullId, args: options?.args },
  ])[0] as { value: string | null } | undefined;
  return pattern?.value || fullId;
}
