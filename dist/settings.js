/** Settings. Playback choices and the shared folder are kept on this device. */
import { forgetSharedFolder, pickSharedFolder, restoreSharedFolder, sharedFolderState, syncSharedFolder, } from "./folder.js";
import { log, paintLog, wireLog } from "./log.js";
import { readDeviceSettings, rememberContinue, rememberFeedProxy } from "./session.js";
/** Show the saved feed proxy address. Empty means feeds are read directly. */
function paintFeedProxy() {
    const input = document.querySelector("#feedProxy");
    if (input) {
        input.value = readDeviceSettings().feedProxy;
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
        hint.textContent = "Choose a folder that Google Drive or Dropbox already syncs. The list, positions, and played marks are kept there in tiddelipod.json.";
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
    }
    paintContinue();
    paintFeedProxy();
    paintSharedFolder();
    paintLog();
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
    paintContinue();
    paintFeedProxy();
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
        log("information", stored === "" ? "Feeds are read directly." : "A blocked feed will be read through the proxy.");
    });
    document.querySelector("#continueNext")?.addEventListener("change", (event) => {
        const input = event.target;
        rememberContinue(input.checked);
        log("information", input.checked ? "The next episode will play." : "Playback stops at the end of an episode.");
    });
    document.querySelector("#settingsBack")?.addEventListener("click", () => {
        hideSettings();
    });
    document.querySelector("#chooseFolder")?.addEventListener("click", () => {
        void chooseFolder();
    });
    document.querySelector("#forgetFolder")?.addEventListener("click", () => {
        void forgetFolder();
    });
    void restoreSharedFolder().then(() => {
        paintSharedFolder();
    });
    wireLog();
}
