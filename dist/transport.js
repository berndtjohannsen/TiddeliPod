import { clock } from "./format.js";
import { icons, skipIcon } from "./icons.js";
import { iconButton, paint, paintRange, setDisabled } from "./dom.js";
import { castView, fading, jumpSeconds, player, state } from "./session.js";
/** True when the current sound is a live channel. */
function liveOn() {
    return state.track.kind === "live";
}
/** Enable or disable the transport to match a podcast or a live channel. */
export function syncTransport() {
    const live = liveOn();
    const hasTrack = state.track.kind !== "none";
    const trackUrl = state.track.kind === "none" ? "" : state.track.url;
    const remote = castView.connected && castView.url !== "" && trackUrl !== "" && castView.url === trackUrl;
    const playing = remote ? !castView.paused : hasTrack && !player.paused;
    const currentTime = remote ? castView.currentTime : player.currentTime;
    const duration = remote ? castView.duration : player.duration;
    syncPlayButton(playing, hasTrack);
    setDisabled("back", live || !hasTrack);
    setDisabled("forward", live || !hasTrack);
    setDisabled("position", live || !hasTrack || duration <= 0);
    setDisabled("speed", live || !hasTrack);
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
        elapsed.textContent = live ? "0:00" : clock(currentTime);
        length.textContent = live ? "0:00" : clock(duration);
    }
    const slider = document.querySelector("#position");
    if (slider && !state.seeking && duration > 0 && !live) {
        slider.value = String((currentTime / duration) * 1000);
    }
    if (slider) {
        paintRange(slider);
    }
}
/** The one transport button shows play or pause. */
function syncPlayButton(playing, hasTrack) {
    const button = document.querySelector("#play");
    if (!button) {
        return;
    }
    button.disabled = !hasTrack;
    /* During the fade this is play, so the press brings the volume back instead of stopping. */
    const showPause = playing && !fading;
    const label = showPause ? "Pause" : "Play";
    if (button.getAttribute("aria-label") !== label) {
        button.setAttribute("aria-label", label);
        paint(button, showPause ? icons.pause : icons.play);
    }
}
/** Paint a skip button with the current jump length inside the arrow. */
export function paintSkip(id, word) {
    const button = iconButton(id, skipIcon(id, jumpSeconds));
    button.setAttribute("aria-label", `${word} ${jumpSeconds} seconds`);
}
