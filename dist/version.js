/** The only place the app version is set. Settings shows it as v.1.2.3. */
const versionUrl = "version.json";
/** The version this browser last confirmed. It stays on this device. */
const seenKey = "tiddelipod-version";
/** The version waiting for the user to confirm the update. */
let pendingVersion = "";
/** Read version.json, show it, and ask when it has changed. */
export async function checkVersion() {
    const version = await readVersion();
    const label = document.querySelector(".version");
    if (label) {
        label.textContent = version ? `v.${version}` : "";
    }
    if (!version) {
        return;
    }
    const seen = localStorage.getItem(seenKey);
    runningVersion = version;
    if (seen === null || seen === version) {
        if (seen === null) {
            localStorage.setItem(seenKey, version);
        }
        return;
    }
    pendingVersion = version;
    const panel = document.querySelector("#update");
    const text = document.querySelector("#updateText");
    if (!panel || !text) {
        return;
    }
    text.textContent = `TiddeliPod is being updated from v.${seen} to v.${version}.`;
    panel.hidden = false;
}
/** Remember the new version. The notice stays until this is confirmed. */
export function confirmUpdate() {
    if (pendingVersion) {
        localStorage.setItem(seenKey, pendingVersion);
        pendingVersion = "";
    }
    const panel = document.querySelector("#update");
    if (panel) {
        panel.hidden = true;
    }
}
/** The version this page loaded with. A later published version reloads the page. */
let runningVersion = "";
/** True after a reload has been asked for. A second check must not ask again. */
let reloading = false;
/** This version was already reloaded once. The same one must not reload again. */
const reloadKey = "tiddelipod-reload";
/** Look again while the page is open, and reload when a new version is published and nothing is playing. */
export function watchAppUpdate(sounding) {
    const run = () => {
        void catchUp(sounding);
    };
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
            run();
        }
    });
    window.setInterval(() => {
        if (document.visibilityState === "visible") {
            run();
        }
    }, 60000);
}
/** Reload onto a published version once sound has stopped. */
export function catchUpAppUpdate(sounding) {
    void catchUp(sounding);
}
/** Reload when version.json is newer than the copy this page loaded. */
async function catchUp(sounding) {
    if (reloading || !runningVersion) {
        return;
    }
    const version = await readVersion();
    if (!version || version === runningVersion) {
        return;
    }
    if (sounding()) {
        return;
    }
    if (sessionStorage.getItem(reloadKey) === version) {
        return;
    }
    reloading = true;
    sessionStorage.setItem(reloadKey, version);
    location.reload();
}
/** The version string from version.json, or nothing when the file cannot be read. */
async function readVersion() {
    try {
        const response = await fetch(`${versionUrl}?t=${Date.now()}`, { cache: "no-store" });
        if (!response.ok) {
            return "";
        }
        const data = await response.json();
        if (typeof data !== "object" || data === null || !("version" in data)) {
            return "";
        }
        const version = data.version;
        if (typeof version !== "string") {
            return "";
        }
        const trimmed = version.trim();
        if (trimmed === "" || trimmed.length > 32 || /\s/.test(trimmed)) {
            return "";
        }
        return trimmed;
    }
    catch {
        return "";
    }
}
