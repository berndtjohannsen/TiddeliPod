/** Settings. Playback choices stay on this device. OneDrive, Dropbox, and Google Drive keep the list. */
import {
  beginDropbox,
  disconnectDropbox,
  dropboxAppKey,
  dropboxState,
  rememberDropboxAppKey,
} from "./dropbox.js";
import { beginGoogle, disconnectGoogle, googleState } from "./google.js";
import { log, paintLog, wireLog } from "./log.js";
import { beginOneDrive, disconnectOneDrive, oneDriveState } from "./onedrive.js";
import { sharedCloudKind } from "./share.js";
import { renderHelp } from "./format.js";
import { readDeviceSettings, rememberContinue, rememberDark, rememberFeedProxy, setSharedConfigApplied, shippedFeedProxy } from "./session.js";

/** Show a replacement proxy. An empty field means this copy's shipped address. */
function paintFeedProxy(): void {
  const input = document.querySelector<HTMLInputElement>("#feedProxy");
  if (!input || document.activeElement === input) {
    return;
  }
  input.placeholder = shippedFeedProxy() || "https://";
  input.value = readDeviceSettings().feedProxy;
}

/** Show whether this device uses the dark background. */
function paintDark(): void {
  const input = document.querySelector<HTMLInputElement>("#darkTheme");
  if (input) {
    input.checked = readDeviceSettings().dark;
  }
}

/** Show whether the next episode starts when this one ends. */
function paintContinue(): void {
  const input = document.querySelector<HTMLInputElement>("#continueNext");
  if (input) {
    input.checked = readDeviceSettings().continueNext;
  }
}

/** Open Microsoft's page so this device can use the OneDrive list. */
async function connectOneDrive(): Promise<void> {
  const result = await beginOneDrive();
  if (result === "unready") {
    log("information", "OneDrive is not set up in this copy of the player.");
    paintOneDrive();
    return;
  }
  if (result === "failed") {
    log("information", "OneDrive could not be opened.");
  }
}

/** Forget OneDrive on this device. The file in OneDrive is left as it is. */
function disconnectDrive(): void {
  disconnectOneDrive();
  paintOneDrive();
  paintDropbox();
  paintGoogle();
  log("information", "OneDrive is disconnected.");
}

/** The status line when this card is connected and another share is keeping the list. */
function keepingLine(): string {
  const kind = sharedCloudKind();
  if (kind === "dropbox") {
    return "Connected. Dropbox is keeping the list.";
  }
  if (kind === "google") {
    return "Connected. Google Drive is keeping the list.";
  }
  if (kind === "onedrive") {
    return "Connected. OneDrive is keeping the list.";
  }
  return "Connected.";
}

/** Mark the shared profile that is in use. None is marked until one is connected. */
function paintShareActive(): void {
  const kind = sharedCloudKind();
  markShare("#shareOneDrive", kind === "onedrive");
  markShare("#shareDropbox", kind === "dropbox");
  markShare("#shareGoogle", kind === "google");
}

/** The marked card is the option in use. */
function markShare(id: string, active: boolean): void {
  const card = document.querySelector(id);
  const badge = card?.querySelector(".share-use");
  if (card) {
    card.classList.toggle("is-active", active);
  }
  if (badge instanceof HTMLElement) {
    badge.hidden = !active;
  }
}

/** Show whether this device is using OneDrive. */
function paintOneDrive(): void {
  const status = document.querySelector("#oneDriveStatus");
  const connect = document.querySelector<HTMLButtonElement>("#connectOneDrive");
  const disconnect = document.querySelector<HTMLButtonElement>("#disconnectOneDrive");
  const view = oneDriveState();
  paintShareActive();
  if (status) {
    if (!view.ready) {
      status.textContent = "OneDrive is not set up in this copy of the player.";
    } else if (view.needsConnect) {
      status.textContent = "Connect OneDrive again to keep sharing.";
    } else if (view.connected && sharedCloudKind() !== "onedrive") {
      status.textContent = keepingLine();
    } else if (view.connected) {
      status.textContent = "The list is in OneDrive.";
    } else {
      status.textContent = "Not connected.";
    }
  }
  if (connect) {
    connect.hidden = view.connected;
    connect.textContent = view.needsConnect ? "Connect again" : "Connect OneDrive";
  }
  if (disconnect) {
    disconnect.hidden = !view.connected && !view.needsConnect;
  }
}

/** Open Dropbox's page so this device can use the Dropbox list. */
async function connectDropbox(): Promise<void> {
  const input = document.querySelector<HTMLInputElement>("#dropboxAppKey");
  if (input) {
    rememberDropboxAppKey(input.value);
    input.value = dropboxAppKey();
  }
  const result = await beginDropbox();
  if (result === "unready") {
    log("information", "Enter your Dropbox app key.");
    paintDropbox();
    return;
  }
  if (result === "failed") {
    log("information", "Dropbox could not be opened.");
  }
}

/** Forget Dropbox on this device. The file in Dropbox is left as it is. */
function disconnectBox(): void {
  disconnectDropbox();
  paintDropbox();
  paintOneDrive();
  paintGoogle();
  log("information", "Dropbox is disconnected.");
}

/** Show the saved app key and whether this device is using Dropbox. */
function paintDropbox(): void {
  const input = document.querySelector<HTMLInputElement>("#dropboxAppKey");
  const status = document.querySelector("#dropboxStatus");
  const connect = document.querySelector<HTMLButtonElement>("#connectDropbox");
  const disconnect = document.querySelector<HTMLButtonElement>("#disconnectDropbox");
  const view = dropboxState();
  if (input && document.activeElement !== input) {
    input.value = dropboxAppKey();
  }
  paintShareActive();
  if (status) {
    if (view.needsConnect) {
      status.textContent = "Connect Dropbox again to keep sharing.";
    } else if (view.connected && sharedCloudKind() !== "dropbox") {
      status.textContent = keepingLine();
    } else if (view.connected) {
      status.textContent = "The list is in Dropbox.";
    } else {
      status.textContent = "Not connected.";
    }
  }
  if (connect) {
    connect.hidden = view.connected;
    connect.textContent = view.needsConnect ? "Connect again" : "Connect Dropbox";
  }
  if (disconnect) {
    disconnect.hidden = !view.connected && !view.needsConnect;
  }
}

/** Open Google's page so this device can use the Google Drive list. */
async function connectGoogle(): Promise<void> {
  const result = await beginGoogle();
  if (result === "unready") {
    log("information", "Google Drive is not set up in this copy of the player.");
    paintGoogle();
    return;
  }
  if (result === "failed") {
    log("information", "Google Drive could not be opened.");
  }
}

/** Forget Google Drive on this device. The file in Google Drive is left as it is. */
function disconnectGoogleDrive(): void {
  disconnectGoogle();
  paintGoogle();
  paintOneDrive();
  paintDropbox();
  log("information", "Google Drive is disconnected.");
}

/** Show whether this device is using Google Drive. */
function paintGoogle(): void {
  const status = document.querySelector("#googleStatus");
  const connect = document.querySelector<HTMLButtonElement>("#connectGoogle");
  const disconnect = document.querySelector<HTMLButtonElement>("#disconnectGoogle");
  const view = googleState();
  paintShareActive();
  if (status) {
    if (!view.ready) {
      status.textContent = "Google Drive is not set up in this copy of the player.";
    } else if (view.needsConnect) {
      status.textContent = "Connect Google Drive again to keep sharing.";
    } else if (view.connected && sharedCloudKind() !== "google") {
      status.textContent = keepingLine();
    } else if (view.connected) {
      status.textContent = "The list is in Google Drive.";
    } else {
      status.textContent = "Not connected.";
    }
  }
  if (connect) {
    connect.hidden = view.connected;
    connect.textContent = view.needsConnect ? "Connect again" : "Connect Google Drive";
  }
  if (disconnect) {
    disconnect.hidden = !view.connected && !view.needsConnect;
  }
}

/** Show the player and the lists when no other screen is open. */
function showMain(): void {
  const add = document.querySelector<HTMLElement>("#addScreen");
  const settings = document.querySelector<HTMLElement>("#settingsScreen");
  const help = document.querySelector<HTMLElement>("#helpScreen");
  if ((add && !add.hidden) || (settings && !settings.hidden) || (help && !help.hidden)) {
    return;
  }
  const now = document.querySelector<HTMLElement>(".now");
  const lists = document.querySelector<HTMLElement>(".lists");
  if (now) {
    now.hidden = false;
  }
  if (lists) {
    lists.hidden = false;
  }
}

/** Open settings in place of the player and the lists. */
export function showSettings(): void {
  const add = document.querySelector<HTMLElement>("#addScreen");
  const help = document.querySelector<HTMLElement>("#helpScreen");
  const now = document.querySelector<HTMLElement>(".now");
  const lists = document.querySelector<HTMLElement>(".lists");
  const screen = document.querySelector<HTMLElement>("#settingsScreen");
  if (add) {
    add.hidden = true;
  }
  if (help) {
    help.hidden = true;
  }
  if (now) {
    now.hidden = true;
  }
  if (lists) {
    lists.hidden = true;
  }
  if (screen) {
    screen.hidden = false;
    screen.scrollTop = 0;
  }
  setCreditsOpen(false);
  paintDark();
  paintContinue();
  paintFeedProxy();
  paintOneDrive();
  paintDropbox();
  paintGoogle();
  paintLog();
}

/** Open or close the credits list under its button. */
function setCreditsOpen(open: boolean): void {
  const button = document.querySelector("#creditsToggle");
  const panel = document.querySelector<HTMLElement>("#creditsPanel");
  if (button) {
    button.setAttribute("aria-pressed", open ? "true" : "false");
    button.setAttribute("aria-expanded", open ? "true" : "false");
  }
  if (panel) {
    panel.hidden = !open;
  }
}

/** Close settings. The player returns when the add screen is not open. */
export function hideSettings(): void {
  const screen = document.querySelector<HTMLElement>("#settingsScreen");
  if (screen) {
    screen.hidden = true;
  }
  showMain();
}

/** A later help read replaces an earlier one that is still on its way. */
let helpSerial = 0;

/** Read help.md and show it. A failed read says so on the help screen. */
async function loadHelp(): Promise<void> {
  const body = document.querySelector<HTMLElement>("#helpBody");
  if (!body) {
    return;
  }
  const serial = ++helpSerial;
  try {
    const response = await fetch("help.md", { cache: "no-store" });
    if (!response.ok) {
      throw new Error("Help is missing.");
    }
    const text = await response.text();
    if (serial !== helpSerial) {
      return;
    }
    body.replaceChildren(renderHelp(text));
  } catch {
    if (serial !== helpSerial) {
      return;
    }
    body.textContent = "Help could not be read.";
  }
}

/** Open help in place of the player and the lists. */
export function showHelp(): void {
  const add = document.querySelector<HTMLElement>("#addScreen");
  const settings = document.querySelector<HTMLElement>("#settingsScreen");
  const now = document.querySelector<HTMLElement>(".now");
  const lists = document.querySelector<HTMLElement>(".lists");
  const screen = document.querySelector<HTMLElement>("#helpScreen");
  if (add) {
    add.hidden = true;
  }
  if (settings) {
    settings.hidden = true;
  }
  if (now) {
    now.hidden = true;
  }
  if (lists) {
    lists.hidden = true;
  }
  if (screen) {
    screen.hidden = false;
    screen.scrollTop = 0;
  }
  void loadHelp();
}

/** Close help. The player returns when no other screen is open. */
export function hideHelp(): void {
  const screen = document.querySelector<HTMLElement>("#helpScreen");
  if (screen) {
    screen.hidden = true;
  }
  showMain();
}

/** Wire the help screen. The text comes from help.md each time it opens. */
export function wireHelp(): void {
  document.querySelector("#help")?.addEventListener("click", () => {
    showHelp();
  });
  document.querySelector("#helpBack")?.addEventListener("click", () => {
    hideHelp();
  });
}

/** Wire the settings screen. */
export function wireSettings(): void {
  paintDark();
  paintContinue();
  paintFeedProxy();
  paintOneDrive();
  paintDropbox();
  paintGoogle();
  setSharedConfigApplied(() => {
    paintContinue();
    paintFeedProxy();
  });
  document.querySelector("#settings")?.addEventListener("click", () => {
    showSettings();
  });
  document.querySelector("#feedProxy")?.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement;
    if (!rememberFeedProxy(input.value)) {
      input.value = readDeviceSettings().feedProxy;
      log("information", "The feed proxy needs an http or https address.");
      return;
    }
    const stored = readDeviceSettings().feedProxy;
    input.value = stored;
    log("information", stored === "" ? "A blocked feed uses this copy's proxy." : "A blocked feed will be read through the replacement proxy.");
  });
  document.querySelector("#darkTheme")?.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement;
    rememberDark(input.checked);
    log("information", input.checked ? "Dark theme is on." : "Dark theme is off.");
  });
  document.querySelector("#continueNext")?.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement;
    rememberContinue(input.checked);
    log("information", input.checked ? "The next episode will play." : "Playback stops at the end of an episode.");
  });
  document.querySelector("#settingsBack")?.addEventListener("click", () => {
    hideSettings();
  });
  document.querySelector("#creditsToggle")?.addEventListener("click", () => {
    const open = document.querySelector("#creditsToggle")?.getAttribute("aria-pressed") === "true";
    setCreditsOpen(!open);
  });
  document.querySelector("#connectOneDrive")?.addEventListener("click", () => {
    void connectOneDrive();
  });
  document.querySelector("#disconnectOneDrive")?.addEventListener("click", () => {
    disconnectDrive();
  });
  document.querySelector("#dropboxAppKey")?.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement;
    const previous = dropboxAppKey();
    rememberDropboxAppKey(input.value);
    input.value = dropboxAppKey();
    if (dropboxAppKey() === previous) {
      return;
    }
    paintDropbox();
    paintOneDrive();
    paintGoogle();
    log("information", dropboxAppKey() === "" ? "Dropbox needs an app key." : "The Dropbox app key is saved on this device.");
  });
  document.querySelector("#connectDropbox")?.addEventListener("click", () => {
    void connectDropbox();
  });
  document.querySelector("#disconnectDropbox")?.addEventListener("click", () => {
    disconnectBox();
  });
  document.querySelector("#connectGoogle")?.addEventListener("click", () => {
    void connectGoogle();
  });
  document.querySelector("#disconnectGoogle")?.addEventListener("click", () => {
    disconnectGoogleDrive();
  });
  wireLog();
}
