/** Chromecast through Google's sender. The device is chosen first. TiddeliPod stays the control. */
import { drawChannels } from "./channels.js";
import { note } from "./dom.js";
import { failureReason, log } from "./log.js";
import { keepPosition, notePosition } from "./library.js";
import { drawPodcasts, paintEpisodeProgress } from "./podcasts.js";
import { heardLevel, player, readDeviceSettings, setCastControl, setCastOffer, state, castView } from "./session.js";
import { syncTransport } from "./transport.js";
/** Set once the sender has started. */
let remotePlayer = null;
let remoteController = null;
let senderReady = false;
/** The sender objects, once the page script has loaded them. */
function sender() {
    const host = window;
    const framework = host.cast?.framework;
    const chromeCast = host.chrome?.cast;
    if (!framework?.CastContext || !chromeCast?.media) {
        return null;
    }
    return { framework: framework, chrome: chromeCast };
}
/** A content type the device can play, guessed from the address. */
function contentType(url) {
    const path = url.split("?")[0].toLowerCase();
    if (path.endsWith(".m3u8")) {
        return "application/vnd.apple.mpegurl";
    }
    if (path.endsWith(".mp4") || path.endsWith(".m4a")) {
        return "audio/mp4";
    }
    if (path.endsWith(".ogg") || path.endsWith(".oga")) {
        return "audio/ogg";
    }
    if (path.endsWith(".aac") || path.includes("-aac") || path.includes("/aac/")) {
        return "audio/aac";
    }
    return "audio/mpeg";
}
/** Copy the device's player into the transport. Lists redraw only when play or the item changes. */
function mirrorRemote() {
    const remote = remotePlayer;
    if (!remote) {
        return;
    }
    const wasPaused = castView.paused;
    const wasUrl = castView.url;
    castView.connected = remote.isConnected;
    castView.paused = !remote.isMediaLoaded || remote.isPaused;
    castView.currentTime = remote.currentTime || 0;
    castView.duration = Number.isFinite(remote.duration) ? remote.duration : 0;
    castView.url = remote.isMediaLoaded ? remote.mediaInfo?.contentId ?? "" : "";
    if (state.track.kind === "episode" && castView.url === state.track.url) {
        notePosition(state.track.url, castView.currentTime);
    }
    syncTransport();
    paintEpisodeProgress();
    if (wasPaused !== castView.paused || wasUrl !== castView.url) {
        drawChannels();
        drawPodcasts();
    }
}
/** Quiet the phone or computer so only the Chromecast device is heard. */
function holdLocal() {
    if (state.track.kind === "episode") {
        keepPosition(state.track.url, player.currentTime);
        player.pause();
        syncTransport();
        drawPodcasts();
        return;
    }
    if (state.track.kind === "live") {
        player.pause();
        syncTransport();
        drawChannels();
    }
}
/** Send one address to the connected device. */
async function loadOnCast(url, title, live, offset) {
    const api = sender();
    const session = api?.framework.CastContext.getInstance().getCurrentSession();
    if (!api || !session) {
        return false;
    }
    const info = new api.chrome.media.MediaInfo(url, contentType(url));
    info.streamType = live ? api.chrome.media.StreamType.LIVE : api.chrome.media.StreamType.BUFFERED;
    const metadata = new api.chrome.media.MusicTrackMediaMetadata();
    metadata.title = title;
    info.metadata = metadata;
    const request = new api.chrome.media.LoadRequest(info);
    request.autoplay = true;
    request.currentTime = live ? 0 : offset;
    request.playbackRate = live ? 1 : readDeviceSettings().speed;
    log("debug", `Sending ${url} to Chromecast.`);
    try {
        await session.loadMedia(request);
    }
    catch (error) {
        log("debug", `Chromecast refused ${url}. ${failureReason(error)}`);
        note("Could not play this on Chromecast.");
        return true;
    }
    holdLocal();
    note(playingThrough());
    mirrorRemote();
    return true;
}
/** The device name, or Chromecast when the session did not give one. */
function castLabel() {
    return castView.device === "" ? "Chromecast" : castView.device;
}
/** The line that names the device the sound is coming from. */
function playingThrough() {
    return `Playing through ${castLabel()}.`;
}
/** The name the user gave the connected device. Empty when the session has none. */
function readCastDevice() {
    const api = sender();
    const device = api?.framework.CastContext.getInstance().getCurrentSession()?.getCastDevice();
    const raw = typeof device?.friendlyName === "string" ? device.friendlyName : "";
    if (raw === "") {
        return "";
    }
    try {
        return decodeURIComponent(raw).trim();
    }
    catch {
        return raw.trim();
    }
}
/** Send the chosen item when a device is already connected. */
async function offerCast(url) {
    if (!castView.connected || !url) {
        return false;
    }
    if (castView.url === url) {
        if (castView.paused) {
            remoteController?.playOrPause();
        }
        holdLocal();
        return true;
    }
    const title = state.track.kind === "none" ? "" : state.track.title;
    const live = state.track.kind === "live";
    const offset = live ? 0 : state.positions.get(url) ?? 0;
    return loadOnCast(url, title, live, offset);
}
/** Mark the icon while a device is connected. The icon itself stays on screen. */
function paintChromecast() {
    const button = document.querySelector("#chromecast");
    if (!button) {
        return;
    }
    const on = castView.connected;
    const line = document.querySelector("#castDevice");
    button.setAttribute("aria-pressed", on ? "true" : "false");
    button.setAttribute("aria-label", on ? `Playing through ${castLabel()}` : "Play through Chromecast");
    if (line) {
        line.hidden = !on;
        line.textContent = on ? playingThrough() : "";
    }
}
/** A device was chosen. Move sound that is already playing, otherwise wait for a choice. */
function onConnected() {
    castView.connected = true;
    castView.device = readCastDevice();
    const level = heardLevel();
    if (remotePlayer && remoteController) {
        remotePlayer.volumeLevel = level;
        try {
            remoteController.setVolumeLevel();
        }
        catch {
            // The device can connect before it accepts a volume change.
        }
    }
    paintChromecast();
    if ((state.track.kind === "live" || state.track.kind === "episode") && !player.paused) {
        void offerCast(state.track.url);
        return;
    }
    note(castView.device === ""
        ? "Chromecast is ready. Choose a channel or an episode."
        : `${castView.device} is ready. Choose a channel or an episode.`);
    syncTransport();
}
/** The device dropped. Playback here does not resume by itself. */
function onDisconnected() {
    castView.connected = false;
    castView.device = "";
    castView.url = "";
    castView.paused = true;
    castView.currentTime = 0;
    castView.duration = 0;
    note("Chromecast disconnected.");
    paintChromecast();
    syncTransport();
    drawChannels();
    drawPodcasts();
}
/** Start the sender once, then follow the device from TiddeliPod's controls. */
function startFramework() {
    if (senderReady) {
        return;
    }
    const api = sender();
    if (!api) {
        return;
    }
    senderReady = true;
    const context = api.framework.CastContext.getInstance();
    context.setOptions({
        receiverApplicationId: api.chrome.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
        autoJoinPolicy: api.chrome.AutoJoinPolicy.PAGE_SCOPED,
    });
    remotePlayer = new api.framework.RemotePlayer();
    remoteController = new api.framework.RemotePlayerController(remotePlayer);
    const remote = remotePlayer;
    const controller = remoteController;
    controller.addEventListener(api.framework.RemotePlayerEventType.ANY_CHANGE, mirrorRemote);
    context.addEventListener(api.framework.CastContextEventType.SESSION_STATE_CHANGED, (event) => {
        const states = api.framework.SessionState;
        if (event.sessionState === states.SESSION_STARTED || event.sessionState === states.SESSION_RESUMED) {
            onConnected();
            return;
        }
        if (event.sessionState === states.SESSION_ENDED) {
            onDisconnected();
        }
    });
    setCastControl({
        stop: () => {
            if (remote.isMediaLoaded) {
                controller.stop();
            }
            castView.url = "";
            castView.paused = true;
        },
        hold: () => {
            if (remote.isMediaLoaded && !remote.isPaused) {
                controller.playOrPause();
            }
        },
        toggle: () => {
            if (remote.isMediaLoaded) {
                controller.playOrPause();
            }
        },
        seekBy: (seconds) => {
            const duration = Number.isFinite(remote.duration) ? remote.duration : 0;
            const next = Math.max(0, remote.currentTime + seconds);
            remote.currentTime = duration > 0 ? Math.min(duration, next) : next;
            controller.seek();
            if (state.track.kind === "episode") {
                keepPosition(state.track.url, remote.currentTime);
            }
        },
        seekTo: (seconds) => {
            remote.currentTime = Math.max(0, seconds);
            controller.seek();
            if (state.track.kind === "episode") {
                keepPosition(state.track.url, remote.currentTime);
            }
        },
        setVolume: (level) => {
            remote.volumeLevel = level;
            controller.setVolumeLevel();
        },
        setSpeed: (rate) => {
            remote.playbackRate = rate;
            controller.setPlaybackRate?.();
        },
    });
    setCastOffer(offerCast);
}
/** Open the device list, or disconnect when a device is already chosen. */
async function castNow() {
    const api = sender();
    if (!api) {
        log("debug", "Cast sender is missing.");
        note("Chromecast is not available in this browser.");
        return;
    }
    startFramework();
    const context = api.framework.CastContext.getInstance();
    const session = context.getCurrentSession();
    if (session) {
        session.endSession(true);
        return;
    }
    try {
        await context.requestSession();
    }
    catch (error) {
        const reason = failureReason(error);
        if (reason.toLowerCase() === "cancel") {
            log("debug", "Chromecast list was closed.");
            return;
        }
        log("debug", `Chromecast list failed. ${reason}`);
        note("No Chromecast was found.");
    }
}
/** Keep the Chromecast icon visible. Google's own button hides until a device is already found. */
export function wireChromecast() {
    const button = document.querySelector("#chromecast");
    if (!button) {
        return;
    }
    button.addEventListener("click", () => {
        void castNow();
    });
    const ready = () => {
        const available = window.__castApiAvailable;
        if (available === false) {
            button.hidden = true;
            return;
        }
        if (available === true) {
            startFramework();
            button.hidden = false;
            paintChromecast();
        }
    };
    document.addEventListener("tiddelipod-cast", ready);
    if (typeof window.__castApiAvailable === "boolean") {
        ready();
    }
}
