import { clock } from "./format.js";
import { icons, skipIcon } from "./icons.js";
import { iconButton, paint, setDisabled } from "./dom.js";
import { jumpSeconds, player, state } from "./session.js";
/** True when the current sound is a live channel. */
function liveOn() {
    return state.track.kind === "live";
}
/** Enable or disable the transport to match a podcast or a live channel. */
export function syncTransport() {
    const live = liveOn();
    const hasTrack = state.track.kind !== "none";
    const playing = hasTrack && !player.paused;
    syncPlayButton(playing, hasTrack);
    setDisabled("back", live || !hasTrack);
    setDisabled("forward", live || !hasTrack);
    setDisabled("position", live || !hasTrack || player.duration <= 0);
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
        elapsed.textContent = live ? "0:00" : clock(player.currentTime);
        length.textContent = live ? "0:00" : clock(player.duration);
    }
    const slider = document.querySelector("#position");
    if (slider && !state.seeking && player.duration > 0 && !live) {
        slider.value = String((player.currentTime / player.duration) * 1000);
    }
}
/** The one transport button shows play or pause. */
function syncPlayButton(playing, hasTrack) {
    const button = document.querySelector("#play");
    if (!button) {
        return;
    }
    button.disabled = !hasTrack;
    const label = playing ? "Pause" : "Play";
    if (button.getAttribute("aria-label") !== label) {
        button.setAttribute("aria-label", label);
        paint(button, playing ? icons.pause : icons.play);
    }
}
/** Paint a skip button with the current jump length inside the arrow. */
export function paintSkip(id, word) {
    const button = iconButton(id, skipIcon(id, jumpSeconds));
    button.setAttribute("aria-label", `${word} ${jumpSeconds} seconds`);
}
