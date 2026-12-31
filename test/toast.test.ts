import { assert } from "chai";
import { config } from "../package.json";
import { showToast } from "../src/utils/toast";

const POPUP_URL = "chrome://zotero/content/progressWindow.xhtml";
const plugin = (Zotero as any)[config.addonInstance];

function findPopup(): Window | undefined {
  for (const win of Services.wm.getEnumerator(null) as Iterable<any>) {
    if (win.location.href === POPUP_URL && !win.closed) return win;
  }
  return undefined;
}

async function waitFor<T>(find: () => T | undefined | false): Promise<T> {
  for (let i = 0; i < 100; i++) {
    const found = find();
    if (found) return found;
    await Zotero.Promise.delay(50);
  }
  throw new Error("Timed out");
}

/** Clicks the text of the popup once it reacts to clicks. */
async function clickPopup(button = 0): Promise<void> {
  const popup = await waitFor(() => {
    const win = findPopup();
    const root = win?.document.documentElement as HTMLElement | undefined;
    return root?.style.cursor === "pointer" && win;
  });
  const text = popup.document.querySelector(".zotero-progress-item-label")!;
  text.dispatchEvent(
    new (popup as any).MouseEvent("mouseup", { bubbles: true, button }),
  );
}

describe("showToast", function () {
  this.timeout(20000);

  before(function () {
    // Globals of the plugin's own sandbox, which the module relies on
    (globalThis as any).addon = plugin;
    (globalThis as any).ztoolkit = plugin.data.ztoolkit;
  });

  afterEach(function () {
    Zotero.ProgressWindowSet.closeAll();
  });

  it("runs onClick once and closes when clicked", async function () {
    let clicks = 0;
    showToast("Test", "default", { closeTime: 15000, onClick: () => clicks++ });
    await clickPopup();
    await waitFor(() => clicks > 0);
    await waitFor(() => !findPopup());
    assert.equal(clicks, 1);
  });

  it("only closes on other mouse buttons", async function () {
    let clicks = 0;
    showToast("Test", "default", { closeTime: 15000, onClick: () => clicks++ });
    await clickPopup(2);
    await waitFor(() => !findPopup());
    await Zotero.Promise.delay(100);
    assert.equal(clicks, 0);
  });

  it("can open the plugin's settings pane", async function () {
    const paneID = plugin.data.prefsPaneID;
    assert.isString(paneID);
    showToast("Test", "default", {
      closeTime: 15000,
      onClick: () => Zotero.Utilities.Internal.openPreferences(paneID),
    });
    await clickPopup();
    const settings = await waitFor(() => {
      const win = Services.wm.getMostRecentWindow("zotero:pref") as any;
      return win?.document.getElementById("prefsync-btn-apply") && win;
    });
    settings.close();
  });
});
