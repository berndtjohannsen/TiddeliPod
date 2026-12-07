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
/** First visit: full volume, normal speed, and stop at the end of an episode. */
function defaultSettings() {
    return { volume: 1, speed: 1, continueNext: false, feedProxy: "" };
}
let device = defaultSettings();
/** Choices last saved here. A missing choice uses its default. */
export function readDeviceSettings() {
    device = loadDeviceSettings();
    return device;
}
/** Keep one or more choices. The others stay as they are. */
function remember(patch) {
    device = { ...device, ...patch };
    writeDeviceSettings();
}
/** Keep the volume for the next visit. */
export function rememberVolume(level) {
    if (!Number.isFinite(level)) {
        return;
    }
    remember({ volume: Math.min(1, Math.max(0, level)) });
}
/** Keep a playback speed the control offers. */
export function rememberSpeed(rate) {
    if (!speedChoices.includes(rate)) {
        return;
    }
    remember({ speed: rate });
}
/** Keep whether the next episode starts when this one ends. */
export function rememberContinue(next) {
    remember({ continueNext: next });
}
/** Keep the feed proxy address. Empty is allowed. Anything else must be http or https. */
export function rememberFeedProxy(value) {
    const trimmed = value.trim();
    if (trimmed !== "" && !httpAddress(trimmed)) {
        return false;
    }
    remember({ feedProxy: trimmed });
    return true;
}
/** True when the text is an http or https address. */
function httpAddress(value) {
    try {
        const url = new URL(value);
        return url.protocol === "http:" || url.protocol === "https:";
    }
    catch {
        return false;
    }
}
/** Stored choices, or the defaults when nothing usable is stored. */
function loadDeviceSettings() {
    const defaults = defaultSettings();
    try {
        const raw = localStorage.getItem(settingsKey);
        if (raw === null) {
            return defaults;
        }
        const data = JSON.parse(raw);
        if (typeof data !== "object" || data === null) {
            return defaults;
        }
        const record = data;
        const volume = typeof record.volume === "number" && Number.isFinite(record.volume)
            ? Math.min(1, Math.max(0, record.volume))
            : defaults.volume;
        const speed = typeof record.speed === "number" && speedChoices.includes(record.speed) ? record.speed : defaults.speed;
        const continueNext = typeof record.continueNext === "boolean" ? record.continueNext : defaults.continueNext;
        const proxyText = typeof record.feedProxy === "string" ? record.feedProxy.trim() : "";
        const feedProxy = proxyText === "" || httpAddress(proxyText) ? proxyText : defaults.feedProxy;
        return { volume, speed, continueNext, feedProxy };
    }
    catch {
        return defaults;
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
/** True while sleep is turning the volume down. The play control then brings it back. */
export let fading = false;
/** Sleep sets this as the fade starts and ends. */
export function setFading(next) {
    fading = next;
}
/** Ends a sleep fade. Sleep registers this. Nothing, until then. */
let endFade = () => { };
/** Sleep uses this so play and a new channel can leave the fade. */
export function setFadeRelease(release) {
    endFade = release;
}
/** Bring the chosen volume back when sleep is fading. Other times this does nothing. */
export function releaseFade() {
    endFade();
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
