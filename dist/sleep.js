/** Sleep timer. It fades playback out, then stops, after a chosen number of minutes. */
import { drawChannels } from "./channels.js";
import { note, paintMute, paintRange, setDisabled } from "./dom.js";
import { icons } from "./icons.js";
import { drawPodcasts, holdEpisode } from "./podcasts.js";
import { castControl, castView, fading, isMuted, player, readDeviceSettings, releaseFade, setFadeRelease, setFading, setMuted, state } from "./session.js";
import { syncTransport } from "./transport.js";
/** The running sleep timer, and the moment the sound should be gone. */
let sleepTimer = 0;
let sleepUntil = 0;
/** The last minute is a fade, so the stop is not a sudden silence. */
const fadeMs = 60 * 1000;
/** Steps the fade down. Separate from the once-a-second clock. */
let fadeTimer = 0;
/** Last level sent to Chromecast, so the fade does not write on every step. */
let castLevel = -1;
/** The minute count last drawn on the moon, so the icon is not rebuilt every second. -2 means Fade. */
let sleepMinutesShown = -1;
/** The fading-out line is shown once per sleep, not on every step. */
let fadeNoted = false;
/** Minutes still left, rounded up. Nothing when sleep is off. */
function sleepMinutesLeft() {
    if (!sleepTimer || sleepUntil <= Date.now()) {
        return 0;
    }
    return Math.max(1, Math.ceil((sleepUntil - Date.now()) / 60000));
}
/** True while the last minute is actually turning the sound down. */
function fadingNow() {
    return fadeTimer !== 0 && sleepUntil - Date.now() > 0 && soundingNow();
}
/** Draw the sleep alarm, and the minutes left while sleep is on. Fade replaces the minutes. */
function paintSleep() {
    const quieting = fadingNow();
    const became = quieting !== fading;
    setFading(quieting);
    const button = document.querySelector("#sleep");
    if (!button) {
        return;
    }
    const minutes = sleepMinutesLeft();
    const shown = quieting ? -2 : minutes;
    if (shown !== sleepMinutesShown || !button.querySelector("svg")) {
        sleepMinutesShown = shown;
        button.innerHTML = icons.sleep;
        if (quieting || minutes > 0) {
            const badge = document.createElement("span");
            badge.className = "sleep-left";
            badge.textContent = quieting ? "Fade" : `${minutes} min`;
            button.append(badge);
        }
    }
    button.setAttribute("aria-pressed", minutes > 0 || quieting ? "true" : "false");
    if (quieting) {
        button.setAttribute("aria-label", "Sleep, fading out");
    }
    else {
        button.setAttribute("aria-label", minutes > 0 ? `Sleep, ${minutes} minutes left` : "Sleep");
    }
    /* The hand reaches for this control. Show words there instead of a slider that will not move. */
    showVolumeFade(quieting);
    setDisabled("volume", quieting);
    if (quieting && !fadeNoted) {
        fadeNoted = true;
        note("Fading out.");
    }
    /* The play button and the row icons follow the fade, so a press does not look like pause. */
    if (became) {
        syncTransport();
        drawChannels();
        drawPodcasts();
    }
}
/** Swap the volume slider for the fading message, or put the slider back. */
function showVolumeFade(fading) {
    document.querySelector(".volume")?.classList.toggle("fading", fading);
    const slider = document.querySelector("#volume");
    const word = document.querySelector("#volumeFade");
    if (slider) {
        slider.hidden = fading;
    }
    if (word) {
        word.hidden = !fading;
    }
}
/** Hide the time choices. */
export function closeSleepMenu() {
    const menu = document.querySelector("#sleepMenu");
    const button = document.querySelector("#sleep");
    if (menu) {
        menu.hidden = true;
    }
    button?.setAttribute("aria-expanded", "false");
}
/** Open or close the time choices. closeSpeakers hides the speaker list. */
function toggleSleepMenu(closeSpeakers) {
    const menu = document.querySelector("#sleepMenu");
    const button = document.querySelector("#sleep");
    if (!menu || !button) {
        return;
    }
    const opening = menu.hidden;
    if (opening) {
        closeSpeakers();
    }
    menu.hidden = !opening;
    button.setAttribute("aria-expanded", opening ? "true" : "false");
}
/** True while this phone or the Chromecast is actually sounding. */
function soundingNow() {
    const remotePlaying = castView.connected && castView.url !== "" && !castView.paused;
    return remotePlaying || (state.track.kind !== "none" && !player.paused);
}
/** Set what is heard now. The volume control keeps the level the user chose. */
function hear(level) {
    if (isMuted()) {
        return;
    }
    const next = Math.min(1, Math.max(0, level));
    player.setVolume(next);
    if (Math.abs(next - castLevel) < 0.02 && next !== 0) {
        return;
    }
    castLevel = next;
    castControl()?.setVolume(next);
}
/** Put the chosen volume back. The fade must not become the saved volume. */
function restoreVolume() {
    setMuted(false);
    castLevel = -1;
    const level = readDeviceSettings().volume;
    const slider = document.querySelector("#volume");
    if (slider) {
        slider.value = String(level);
        paintRange(slider);
    }
    paintMute(false);
    hear(level);
}
/** Ease the sound down over the last minute. */
function fadeTick() {
    const left = sleepUntil - Date.now();
    if (left <= 0) {
        finishSleep();
        return;
    }
    if (soundingNow()) {
        const portion = left / fadeMs;
        hear(readDeviceSettings().volume * portion * portion);
    }
    paintSleep();
}
/** Start the fade once, when the last minute begins. */
function ensureFade() {
    if (fadeTimer) {
        return;
    }
    fadeTimer = window.setInterval(fadeTick, 250);
    fadeTick();
}
/** Stop the fade clock without touching the volume. */
function clearFade() {
    window.clearInterval(fadeTimer);
    fadeTimer = 0;
}
/** Stop whatever is playing because the sleep time ran out. */
function finishSleep() {
    if (!sleepTimer && !fadeTimer) {
        return;
    }
    const playing = soundingNow();
    window.clearInterval(sleepTimer);
    sleepTimer = 0;
    sleepUntil = 0;
    clearFade();
    if (playing && state.track.kind === "live") {
        castControl()?.stop();
        player.stopLive();
        syncTransport();
        drawChannels();
    }
    else if (playing && state.track.kind === "episode") {
        holdEpisode();
    }
    restoreVolume();
    paintSleep();
    note(playing ? "Sleep. Playback stopped." : "Sleep.");
}
/** Stop playback after this many minutes. The last minute fades out. */
function startSleep(minutes) {
    window.clearInterval(sleepTimer);
    clearFade();
    fadeNoted = false;
    restoreVolume();
    sleepUntil = Date.now() + minutes * 60 * 1000;
    sleepTimer = window.setInterval(() => {
        const left = sleepUntil - Date.now();
        if (left <= fadeMs) {
            ensureFade();
        }
        if (left <= 0) {
            finishSleep();
            return;
        }
        paintSleep();
    }, 1000);
    paintSleep();
    closeSleepMenu();
    note(`Sleep in ${minutes} minutes.`);
}
/** Cancel a running sleep timer and bring the chosen volume back. */
function cancelSleep() {
    const wasOn = sleepTimer !== 0 || fadeTimer !== 0;
    window.clearInterval(sleepTimer);
    sleepTimer = 0;
    sleepUntil = 0;
    clearFade();
    fadeNoted = false;
    restoreVolume();
    paintSleep();
    closeSleepMenu();
    if (wasOn) {
        note("Sleep is off.");
    }
}
/** Wire the moon and its time choices. */
export function wireSleep(closeSpeakers) {
    setFadeRelease(() => {
        if (!fadeTimer) {
            return;
        }
        cancelSleep();
    });
    paintSleep();
    document.querySelector("#sleep")?.addEventListener("click", () => {
        toggleSleepMenu(closeSpeakers);
    });
    document.querySelector("#sleepMenu")?.addEventListener("click", (event) => {
        const choice = event.target.closest("button");
        if (!choice) {
            return;
        }
        const minutes = Number(choice.dataset.minutes);
        if (minutes > 0) {
            startSleep(minutes);
            return;
        }
        cancelSleep();
    });
    document.addEventListener("click", (event) => {
        const menu = document.querySelector("#sleepMenu");
        const button = document.querySelector("#sleep");
        if (!menu || menu.hidden || !(event.target instanceof Node)) {
            return;
        }
        if (menu.contains(event.target) || button?.contains(event.target)) {
            return;
        }
        closeSleepMenu();
    });
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
            closeSleepMenu();
        }
    });
    /* A sleepy press can land on any button. That press only brings the volume back. */
    document.addEventListener("click", (event) => {
        if (!fadeTimer) {
            return;
        }
        const target = event.target;
        if (!(target instanceof Element) || !target.closest("button")) {
            return;
        }
        releaseFade();
        event.preventDefault();
        event.stopPropagation();
    }, true);
}
