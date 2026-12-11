/** Settings. Playback choices and the shared folder are kept on this device. */
import { beginDropbox, disconnectDropbox, dropboxAppKey, dropboxState, rememberDropboxAppKey, } from "./dropbox.js";
import { forgetSharedFolder, pickSharedFolder, restoreSharedFolder, sharedCloudKind, sharedFolderState, syncSharedFolder, } from "./folder.js";
import { log, paintLog, wireLog } from "./log.js";
import { beginOneDrive, disconnectOneDrive, oneDriveState } from "./onedrive.js";
import { readDeviceSettings, rememberContinue, rememberDark, rememberFeedProxy, setSharedConfigApplied, shippedFeedProxy } from "./session.js";
/** Show a replacement proxy. An empty field means this copy's shipped address. */
function paintFeedProxy() {
    const input = document.querySelector("#feedProxy");
    if (!input || document.activeElement === input) {
        return;
    }
    input.placeholder = shippedFeedProxy() || "https://";
    input.value = readDeviceSettings().feedProxy;
}
/** Show whether this device uses the dark background. */
function paintDark() {
    const input = document.querySelector("#darkTheme");
    if (input) {
        input.checked = readDeviceSettings().dark;
    }
}
/** Show whether the next episode starts when this one ends. */
function paintContinue() {
    const input = document.querySelector("#continueNext");
    if (input) {
        input.checked = readDeviceSettings().continueNext;
    }
}
/** Ask for a folder, then read or write its list. Closing the question leaves the current choice. */
async function chooseFolder() {
    const result = await pickSharedFolder();
    paintSharedFolder();
    const name = sharedFolderState().name;
    if (result === "closed") {
        log("debug", "Folder choice was closed.");
        return;
    }
    if (result === "denied") {
        log("information", "The folder was not allowed.");
        return;
    }
    if (result === "failed") {
        log("information", "The folder could not be chosen.");
        return;
    }
    log("information", result === "allowed" ? `Folder ${name} is allowed.` : `Folder ${name} will hold the list.`);
    await syncSharedFolder();
    paintSharedFolder();
}
/** Forget the folder. The list in this browser, and the file in the folder, are left as they are. */
async function forgetFolder() {
    const view = sharedFolderState();
    const name = view.chosen ? view.name : "";
    if (!(await forgetSharedFolder())) {
        log("information", "The folder could not be forgotten.");
        return;
    }
    paintSharedFolder();
    log("information", name === "" ? "The folder is forgotten." : `Folder ${name} is forgotten.`);
}
/** Show the remembered folder, or that the list still stays in this browser. */
function paintSharedFolder() {
    const group = document.querySelector("#sharedFolderGroup");
    if (!group) {
        return;
    }
    const view = sharedFolderState();
    group.hidden = false;
    const status = document.querySelector("#sharedFolderStatus");
    const choose = document.querySelector("#chooseFolder");
    const forget = document.querySelector("#forgetFolder");
    const hint = document.querySelector("#sharedFolderHint");
    if (!view.offered) {
        if (status) {
            status.textContent = "This browser keeps the list on this device.";
        }
        if (choose) {
            choose.hidden = true;
        }
        if (forget) {
            forget.hidden = true;
        }
        if (hint) {
            hint.textContent = "Chrome and Edge can choose a shared folder. This browser keeps its own list.";
        }
        return;
    }
    if (choose) {
        choose.hidden = false;
    }
    if (hint) {
        const cloud = sharedCloudKind();
        hint.textContent = cloud === "dropbox"
            ? "Dropbox is keeping the list. This folder is not used while Dropbox is connected."
            : cloud === "onedrive"
                ? "OneDrive is keeping the list. This folder is not used while OneDrive is connected."
                : "Choose a folder that Google Drive or Dropbox already syncs. The list, positions, and played marks are kept there in tiddelipod.json.";
    }
    if (status) {
        if (!view.chosen) {
            status.textContent = "The list stays in this browser.";
        }
        else if (view.allowed) {
            status.textContent = view.name;
        }
        else {
            status.textContent = `${view.name}. Allow this folder again to use it.`;
        }
    }
    if (choose) {
        choose.textContent = !view.chosen ? "Choose folder" : view.allowed ? "Change folder" : "Allow folder";
    }
    if (forget) {
        forget.hidden = !view.chosen;
    }
}
/** Open Microsoft's page so this device can use the OneDrive list. */
async function connectOneDrive() {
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
function disconnectDrive() {
    disconnectOneDrive();
    paintOneDrive();
    paintDropbox();
    paintSharedFolder();
    log("information", "OneDrive is disconnected.");
}
/** Show whether this device is using OneDrive. */
function paintOneDrive() {
    const status = document.querySelector("#oneDriveStatus");
    const connect = document.querySelector("#connectOneDrive");
    const disconnect = document.querySelector("#disconnectOneDrive");
    const view = oneDriveState();
    if (status) {
        if (!view.ready) {
            status.textContent = "OneDrive is not set up in this copy of the player.";
        }
        else if (view.needsConnect) {
            status.textContent = "Connect OneDrive again to keep sharing.";
        }
        else if (view.connected && sharedCloudKind() !== "onedrive") {
            status.textContent = "Dropbox is keeping the list.";
        }
        else if (view.connected) {
            status.textContent = "The list is in OneDrive.";
        }
        else {
            status.textContent = "The list stays in this browser.";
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
async function connectDropbox() {
    const input = document.querySelector("#dropboxAppKey");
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
function disconnectBox() {
    disconnectDropbox();
    paintDropbox();
    paintOneDrive();
    paintSharedFolder();
    log("information", "Dropbox is disconnected.");
}
/** Show the saved app key and whether this device is using Dropbox. */
function paintDropbox() {
    const input = document.querySelector("#dropboxAppKey");
    const status = document.querySelector("#dropboxStatus");
    const connect = document.querySelector("#connectDropbox");
    const disconnect = document.querySelector("#disconnectDropbox");
    const view = dropboxState();
    if (input && document.activeElement !== input) {
        input.value = dropboxAppKey();
    }
    if (status) {
        if (!view.ready) {
            status.textContent = "Enter your Dropbox app key.";
        }
        else if (view.needsConnect) {
            status.textContent = "Connect Dropbox again to keep sharing.";
        }
        else if (view.connected && sharedCloudKind() !== "dropbox") {
            status.textContent = "OneDrive is keeping the list.";
        }
        else if (view.connected) {
            status.textContent = "The list is in Dropbox.";
        }
        else {
            status.textContent = "The list stays in this browser.";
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
/** Show the player and the lists when no other screen is open. */
function showMain() {
    const add = document.querySelector("#addScreen");
    const settings = document.querySelector("#settingsScreen");
    if ((add && !add.hidden) || (settings && !settings.hidden)) {
        return;
    }
    const now = document.querySelector(".now");
    const lists = document.querySelector(".lists");
    if (now) {
        now.hidden = false;
    }
    if (lists) {
        lists.hidden = false;
    }
}
/** Open settings in place of the player and the lists. */
export function showSettings() {
    const add = document.querySelector("#addScreen");
    const now = document.querySelector(".now");
    const lists = document.querySelector(".lists");
    const screen = document.querySelector("#settingsScreen");
    if (add) {
        add.hidden = true;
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
    paintSharedFolder();
    paintOneDrive();
    paintDropbox();
    paintLog();
}
/** Open or close the credits list under its button. */
function setCreditsOpen(open) {
    const button = document.querySelector("#creditsToggle");
    const panel = document.querySelector("#creditsPanel");
    if (button) {
        button.setAttribute("aria-pressed", open ? "true" : "false");
        button.setAttribute("aria-expanded", open ? "true" : "false");
    }
    if (panel) {
        panel.hidden = !open;
    }
}
/** Close settings. The player returns when the add screen is not open. */
export function hideSettings() {
    const screen = document.querySelector("#settingsScreen");
    if (screen) {
        screen.hidden = true;
    }
    showMain();
}
/** Wire the settings screen. */
export function wireSettings() {
    paintDark();
    paintContinue();
    paintFeedProxy();
    paintOneDrive();
    paintDropbox();
    setSharedConfigApplied(() => {
        paintContinue();
        paintFeedProxy();
    });
    document.querySelector("#settings")?.addEventListener("click", () => {
        showSettings();
    });
    document.querySelector("#feedProxy")?.addEventListener("change", (event) => {
        const input = event.target;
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
        const input = event.target;
        rememberDark(input.checked);
        log("information", input.checked ? "Dark theme is on." : "Dark theme is off.");
    });
    document.querySelector("#continueNext")?.addEventListener("change", (event) => {
        const input = event.target;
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
    document.querySelector("#chooseFolder")?.addEventListener("click", () => {
        void chooseFolder();
    });
    document.querySelector("#forgetFolder")?.addEventListener("click", () => {
        void forgetFolder();
    });
    document.querySelector("#connectOneDrive")?.addEventListener("click", () => {
        void connectOneDrive();
    });
    document.querySelector("#disconnectOneDrive")?.addEventListener("click", () => {
        disconnectDrive();
    });
    document.querySelector("#dropboxAppKey")?.addEventListener("change", (event) => {
        const input = event.target;
        const previous = dropboxAppKey();
        rememberDropboxAppKey(input.value);
        input.value = dropboxAppKey();
        if (dropboxAppKey() === previous) {
            return;
        }
        paintDropbox();
        paintOneDrive();
        paintSharedFolder();
        log("information", dropboxAppKey() === "" ? "Dropbox needs an app key." : "The Dropbox app key is saved on this device.");
    });
    document.querySelector("#connectDropbox")?.addEventListener("click", () => {
        void connectDropbox();
    });
    document.querySelector("#disconnectDropbox")?.addEventListener("click", () => {
        disconnectBox();
    });
    void restoreSharedFolder().then(() => {
        paintSharedFolder();
        paintOneDrive();
        paintDropbox();
    });
    wireLog();
}
