/** The only place the app version is set. The header shows it as v.1.2.3. */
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
/** The version string from version.json, or nothing when the file cannot be read. */
async function readVersion() {
    try {
        const response = await fetch(versionUrl, { cache: "no-store" });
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
