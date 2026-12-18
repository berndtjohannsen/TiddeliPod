/** OneDrive, Dropbox, or Google Drive keeps the list. The one connected last is the one that is read and written. */
import { dropboxChosen, dropboxFollowsLibrary, publishDropbox, publishDropboxConfig, syncDropbox } from "./dropbox.js";
import { googleChosen, googleFollowsLibrary, publishGoogle, publishGoogleConfig, syncGoogle } from "./google.js";
import { setSharedPublish } from "./library.js";
import { oneDriveChosen, oneDriveFollowsLibrary, publishOneDrive, publishOneDriveConfig, syncOneDrive } from "./onedrive.js";
import { setSharedConfigPublish } from "./session.js";
/** Which connected cloud keeps the list. Empty means this browser keeps it. */
const cloudKey = "tiddelipod-shared-cloud";
/** The cloud that keeps the list, or nothing when this browser does. */
export function sharedCloudKind() {
    const prefer = localStorage.getItem(cloudKey);
    const dropbox = dropboxChosen();
    const onedrive = oneDriveChosen();
    const google = googleChosen();
    if (prefer === "dropbox" && dropbox) {
        return "dropbox";
    }
    if (prefer === "onedrive" && onedrive) {
        return "onedrive";
    }
    if (prefer === "google" && google) {
        return "google";
    }
    if (onedrive) {
        return "onedrive";
    }
    if (dropbox) {
        return "dropbox";
    }
    if (google) {
        return "google";
    }
    return "";
}
/** How long startup waits for the shared file before the list on this device is used. */
const startReplyMs = 8000;
/** Called when a late answer arrives after startup already gave up. */
let sharedArrived = () => { };
/** Look at the shared file. The connected cloud is that file, and the latest one wins. True when that read finished. */
export function syncSharedList(force = false) {
    const cloud = sharedCloudKind();
    if (cloud === "dropbox") {
        return syncDropbox(force);
    }
    if (cloud === "onedrive") {
        return syncOneDrive(force);
    }
    if (cloud === "google") {
        return syncGoogle(force);
    }
    return Promise.resolve(true);
}
/** Startup waits for the shared file, then gives up. A later answer can still update the list. */
export function syncSharedListAtStart() {
    if (sharedCloudKind() === "") {
        return Promise.resolve("local");
    }
    const pending = syncSharedList();
    let settled = false;
    return new Promise((resolve) => {
        const timer = window.setTimeout(() => {
            if (settled) {
                return;
            }
            settled = true;
            resolve("quiet");
        }, startReplyMs);
        pending.then((ok) => {
            window.clearTimeout(timer);
            if (!settled) {
                settled = true;
                resolve(ok ? "ready" : "quiet");
                return;
            }
            if (ok) {
                sharedArrived();
            }
        }, () => {
            window.clearTimeout(timer);
            if (!settled) {
                settled = true;
                resolve("quiet");
            }
        });
    });
}
/** Notice a shared file that answers after startup has already shown the local list. */
export function setSharedArrived(handler) {
    sharedArrived = handler;
}
/** The clouds may read and write once the list in this browser has been loaded. */
export function sharedListFollowsLibrary() {
    oneDriveFollowsLibrary();
    dropboxFollowsLibrary();
    googleFollowsLibrary();
    forgetSavedFolder();
}
/** Notice a newer file when the player is shown again. */
export function watchSharedList() {
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
            void syncSharedList();
        }
    });
}
/** Drop a folder chosen by an older copy. The file in that folder is left as it is. */
function forgetSavedFolder() {
    try {
        indexedDB.deleteDatabase("tiddelipod");
        localStorage.removeItem("tiddelipod-folder-seen");
        localStorage.removeItem("tiddelipod-folder-config-seen");
    }
    catch {
        // An old folder choice that stays unused does not change the list.
    }
}
/** Write the choices file to the cloud that is keeping the list. */
async function publishSharedConfig() {
    const cloud = sharedCloudKind();
    if (cloud === "dropbox") {
        await publishDropboxConfig();
        return;
    }
    if (cloud === "onedrive") {
        await publishOneDriveConfig();
        return;
    }
    if (cloud === "google") {
        await publishGoogleConfig();
    }
}
/** Saves publish the list here. The connected cloud is the shared file. */
async function publishSharedList() {
    const cloud = sharedCloudKind();
    if (cloud === "dropbox") {
        return publishDropbox();
    }
    if (cloud === "onedrive") {
        return publishOneDrive();
    }
    if (cloud === "google") {
        return publishGoogle();
    }
    return "";
}
setSharedPublish(publishSharedList);
setSharedConfigPublish(publishSharedConfig);
