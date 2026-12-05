export const state = {
    channels: [],
    podcasts: [],
    track: { kind: "none" },
    positions: new Map(),
    played: new Set(),
    seeking: false,
    openPodcastUrl: "",
    downloaded: new Set(),
};
/** The audio element wrapper. Set once when the page starts. */
export let player;
/** Remember the player created at startup. */
export function setPlayer(next) {
    player = next;
}
/** Seconds for one rewind or fast-forward jump, until general settings exist. */
export const jumpSeconds = 10;
/** Playback preferences for this browser. They are not part of the shared list. */
const settingsKey = "tiddelipod-settings";
/** Speeds the control offers. Anything else is ignored. */
const speedChoices = [0.75, 1, 1.25, 1.5, 2];
let device = { volume: 1, speed: 1 };
/** Volume and speed last chosen here. The first visit uses full volume and normal speed. */
export function readDeviceSettings() {
    device = loadDeviceSettings();
    return device;
}
/** Keep the volume for the next visit. */
export function rememberVolume(level) {
    if (!Number.isFinite(level)) {
        return;
    }
    device = { volume: Math.min(1, Math.max(0, level)), speed: device.speed };
    writeDeviceSettings();
}
/** Keep a playback speed the control offers. */
export function rememberSpeed(rate) {
    if (!speedChoices.includes(rate)) {
        return;
    }
    device = { volume: device.volume, speed: rate };
    writeDeviceSettings();
}
/** Stored volume and speed, or the defaults when nothing usable is stored. */
function loadDeviceSettings() {
    try {
        const raw = localStorage.getItem(settingsKey);
        if (raw === null) {
            return { volume: 1, speed: 1 };
        }
        const data = JSON.parse(raw);
        if (typeof data !== "object" || data === null) {
            return { volume: 1, speed: 1 };
        }
        const record = data;
        const volume = typeof record.volume === "number" && Number.isFinite(record.volume)
            ? Math.min(1, Math.max(0, record.volume))
            : 1;
        const speed = typeof record.speed === "number" && speedChoices.includes(record.speed) ? record.speed : 1;
        return { volume, speed };
    }
    catch {
        return { volume: 1, speed: 1 };
    }
}
/** What the connected Chromecast device is doing. The laptop player stays separate. */
export const castView = {
    connected: false,
    url: "",
    paused: true,
    currentTime: 0,
    duration: 0,
};
/** The Chromecast code registers this when the sender is ready. */
let castCommands = null;
/** Remember the commands for a connected device. */
export function setCastControl(next) {
    castCommands = next;
}
/** Commands for the device, or nothing when no device is connected. */
export function castControl() {
    return castView.connected ? castCommands : null;
}
/** True when this address is sounding here or on the Chromecast device. */
export function sounding(url) {
    if (castView.connected && castView.url === url && !castView.paused) {
        return true;
    }
    return state.track.kind !== "none" && state.track.url === url && !player.paused;
}
/** Offers the next choice to Chromecast when a device is connected. Registered at startup. */
let castOffer = async () => false;
/** The Chromecast code registers this when the icon is available. */
export function setCastOffer(offer) {
    castOffer = offer;
}
/** True when Chromecast took this address, so the laptop should stay quiet. */
export function askCast(url) {
    return castOffer(url);
}
/** Remember the preferences. The controls still work for this visit when storage is unavailable. */
function writeDeviceSettings() {
    try {
        localStorage.setItem(settingsKey, JSON.stringify(device));
    }
    catch {
        // A full browser store should not stop playback.
    }
}
