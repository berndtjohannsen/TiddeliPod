import { clock } from "./format.js";
import { icons, skipIcon } from "./icons.js";
import { keepPosition, rememberNowPlaying } from "./library.js";
import { iconButton, paint, paintRange, setDisabled } from "./dom.js";
import { armWaiting, castControl, castView, fading, jumpSeconds, player, readDeviceSettings, sounding, state, waitingStill } from "./session.js";
/** Last title sent to the phone, so a time update does not rewrite it. */
let shownTitle = "";
let shownArtist = "";
let shownAlbum = "";
/** Last playing or paused state sent to the phone. */
let shownPlayback = "";
/** Redraws the channel and podcast rows. The app sets this at startup. */
let redrawLists = () => { };
/** Remember how to redraw both lists after a play choice. */
export function setListRedraw(redraw) {
    redrawLists = redraw;
}
/** True when the current sound is a live channel. */
function liveOn() {
    return state.track.kind === "live";
}
/** Enable or disable the transport to match a podcast or a live channel. */
export function syncTransport() {
    const live = liveOn();
    const hasTrack = state.track.kind !== "none";
    const trackUrl = state.track.kind === "none" ? "" : state.track.url;
    const starting = state.waitingUrl !== "" && trackUrl === state.waitingUrl;
    const remote = castView.connected && castView.url !== "" && trackUrl !== "" && castView.url === trackUrl;
    const playing = remote ? !castView.paused : hasTrack && !player.paused;
    const currentTime = remote ? castView.currentTime : player.currentTime;
    const duration = remote ? castView.duration : player.duration;
    syncPlayButton(playing, hasTrack, starting);
    syncPlayingBars(playing, hasTrack, starting);
    setDisabled("back", live || !hasTrack || starting);
    setDisabled("forward", live || !hasTrack || starting);
    setDisabled("position", live || !hasTrack || starting || duration <= 0);
    setDisabled("speed", live || !hasTrack || starting);
    const title = document.querySelector("#nowPlaying");
    if (title) {
        if (state.track.kind === "none") {
            title.textContent = "Nothing playing";
        }
        else if (state.track.kind === "live") {
            title.textContent = `${state.track.title} (LIVE)`;
        }
        else {
            title.textContent = state.track.title;
        }
    }
    const elapsed = document.querySelector("#elapsed");
    const length = document.querySelector("#length");
    if (elapsed && length) {
        elapsed.textContent = live || starting ? "0:00" : clock(currentTime);
        length.textContent = live || starting ? "0:00" : clock(duration);
    }
    const slider = document.querySelector("#position");
    if (slider && starting) {
        slider.value = "0";
    }
    else if (slider && !state.seeking && duration > 0 && !live) {
        slider.value = String((currentTime / duration) * 1000);
    }
    if (slider) {
        paintRange(slider);
    }
    syncMediaSession(playing, currentTime, duration, live, starting);
    rememberNowPlaying();
}
/** Tell the phone what is playing, so a lock screen or a car can show it. */
function syncMediaSession(playing, currentTime, duration, live, starting) {
    if (!("mediaSession" in navigator) || typeof MediaMetadata !== "function") {
        return;
    }
    const session = navigator.mediaSession;
    if (state.track.kind === "none") {
        if (shownTitle !== "" || shownPlayback !== "none") {
            session.metadata = null;
            session.playbackState = "none";
            clearMediaPosition();
            shownTitle = "";
            shownArtist = "";
            shownAlbum = "";
            shownPlayback = "none";
        }
        return;
    }
    const title = state.track.title;
    const artist = state.track.kind === "live" ? "Live" : podcastName(state.track.url) || "TiddeliPod";
    const album = "TiddeliPod";
    if (title !== shownTitle || artist !== shownArtist || album !== shownAlbum) {
        session.metadata = new MediaMetadata({ title, artist, album });
        shownTitle = title;
        shownArtist = artist;
        shownAlbum = album;
    }
    const playback = playing ? "playing" : "paused";
    if (playback !== shownPlayback) {
        session.playbackState = playback;
        shownPlayback = playback;
    }
    /* A live channel, and an episode that has not started, have no place to show. */
    if (live || starting || duration <= 0 || !Number.isFinite(currentTime)) {
        clearMediaPosition();
        return;
    }
    if (typeof session.setPositionState !== "function") {
        return;
    }
    const position = Math.min(duration, Math.max(0, currentTime));
    try {
        session.setPositionState({
            duration,
            playbackRate: readDeviceSettings().speed,
            position,
        });
    }
    catch {
        /* A browser that rejects the place still keeps the title. */
    }
}
/** Drop the place shown on the phone. A browser without that call is left alone. */
function clearMediaPosition() {
    if (!("mediaSession" in navigator) || typeof navigator.mediaSession.setPositionState !== "function") {
        return;
    }
    try {
        navigator.mediaSession.setPositionState();
    }
    catch {
        /* Nothing to clear. */
    }
}
/** The podcast that holds this episode. Empty when the feed has not named it. */
function podcastName(audioUrl) {
    const owner = state.podcasts.find((podcast) => podcast.episodes.some((episode) => episode.audioUrl === audioUrl));
    return owner?.title ?? "";
}
/** Bars beside the title move while sound is playing, and stop while it is paused. */
function syncPlayingBars(playing, hasTrack, starting) {
    const bars = document.querySelector("#playingBars");
    if (!bars) {
        return;
    }
    const show = hasTrack && !starting;
    bars.hidden = !show;
    bars.classList.toggle("is-still", show && !playing);
}
/** The one transport button shows play, pause, or a waiting mark. */
function syncPlayButton(playing, hasTrack, starting) {
    const button = document.querySelector("#play");
    if (!button) {
        return;
    }
    button.disabled = !hasTrack;
    button.setAttribute("aria-busy", starting ? "true" : "false");
    /* During the fade this is play, so the press brings the volume back instead of stopping. */
    const showPause = playing && !fading;
    const label = starting ? "Starting" : showPause ? "Pause" : "Play";
    if (button.getAttribute("aria-label") !== label) {
        button.setAttribute("aria-label", label);
        paint(button, starting ? icons.wait : showPause ? icons.pause : icons.play);
    }
}
/** Show this episode or channel at once, and a waiting mark until the sound starts. */
export function showStarting(track) {
    const previous = state.track;
    const previousSounding = previous.kind !== "none" && sounding(previous.url);
    if (previous.kind === "episode" && previousSounding) {
        const seconds = castView.connected && castView.url === previous.url ? castView.currentTime : player.currentTime;
        keepPosition(previous.url, seconds);
    }
    if (previousSounding && previous.kind === "live") {
        castControl()?.stop();
        player.stopLive();
    }
    else if (previousSounding) {
        castControl()?.hold();
        player.pause();
    }
    const serial = armWaiting(track.url);
    state.track = track;
    syncTransport();
    redrawLists();
    return serial;
}
/** True when this start is still the one on screen. A replaced start is silenced. */
export function keptStart(serial, url) {
    if (waitingStill(serial)) {
        return true;
    }
    if (player.mediaUrl() === url && !player.paused) {
        player.pause();
    }
    if (castView.connected && castView.url === url && !castView.paused) {
        castControl()?.stop();
    }
    return false;
}
/** Paint a skip button with the current jump length inside the arrow. */
export function paintSkip(id, word) {
    const button = iconButton(id, skipIcon(id, jumpSeconds));
    button.setAttribute("aria-label", `${word} ${jumpSeconds} seconds`);
}
