import { app, Menu, nativeImage, Tray } from "electron";
import { t } from "../i18n.js";

// Held here so the icon is not garbage collected and removed from the tray.
let tray: Tray | null = null;

/**
 * Closing the app window on Windows only hides it, so the bots that use this computer keep
 * working. The tray icon brings the window back, and its menu is how the app quits.
 */
export async function installTray(reveal: () => void, developmentIconPath: string | undefined) {
  if (tray !== null) return;
  const icon =
    developmentIconPath === undefined
      ? await app.getFileIcon(process.execPath, { size: "small" })
      : nativeImage.createFromPath(developmentIconPath);
  tray = new Tray(icon);
  tray.setToolTip(app.name);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: t("Open {name}", { name: app.name }), click: reveal },
      { type: "separator" },
      { label: t("Quit {name}", { name: app.name }), click: () => app.quit() },
    ]),
  );
  tray.on("click", reveal);
}
