/** Sleep timer. It stops playback after a chosen number of minutes. */
import { drawChannels } from "./channels.js";
import { note } from "./dom.js";
import { icons } from "./icons.js";
import { holdEpisode } from "./podcasts.js";
import { castControl, castView, player, state } from "./session.js";
import { syncTransport } from "./transport.js";
/** The running sleep timer, and the moment it should stop playback. */
let sleepTimer = 0;
let sleepUntil = 0;
/** The minute count last drawn on the moon, so the icon is not rebuilt every second. */
let sleepMinutesShown = -1;
/** Minutes still left, rounded up. Nothing when sleep is off. */
function sleepMinutesLeft() {
    if (!sleepTimer || sleepUntil <= Date.now()) {
        return 0;
    }
    return Math.max(1, Math.ceil((sleepUntil - Date.now()) / 60000));
}
/** Draw the moon, and the minutes left while sleep is on. */
function paintSleep() {
    const button = document.querySelector("#sleep");
    if (!button) {
        return;
    }
    const minutes = sleepMinutesLeft();
    if (minutes !== sleepMinutesShown || !button.querySelector("svg")) {
        sleepMinutesShown = minutes;
        button.innerHTML = icons.sleep;
        if (minutes > 0) {
            const badge = document.createElement("span");
            badge.className = "sleep-left";
            badge.textContent = `${minutes} min`;
            button.append(badge);
        }
    }
    button.setAttribute("aria-pressed", minutes > 0 ? "true" : "false");
    button.setAttribute("aria-label", minutes > 0 ? `Sleep, ${minutes} minutes left` : "Sleep");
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
/** Stop whatever is playing because the sleep time ran out. */
function finishSleep() {
    const remotePlaying = castView.connected && castView.url !== "" && !castView.paused;
    const playing = remotePlaying || (state.track.kind !== "none" && !player.paused);
    window.clearInterval(sleepTimer);
    sleepTimer = 0;
    sleepUntil = 0;
    paintSleep();
    if (playing && state.track.kind === "live") {
        castControl()?.stop();
        player.stopLive();
        syncTransport();
        drawChannels();
    }
    else if (playing && state.track.kind === "episode") {
        holdEpisode();
    }
    note(playing ? "Sleep. Playback stopped." : "Sleep.");
}
/** Stop playback after this many minutes. */
function startSleep(minutes) {
    window.clearInterval(sleepTimer);
    sleepUntil = Date.now() + minutes * 60 * 1000;
    sleepTimer = window.setInterval(() => {
        if (Date.now() >= sleepUntil) {
            finishSleep();
            return;
        }
        paintSleep();
    }, 1000);
    paintSleep();
    closeSleepMenu();
    note(`Sleep in ${minutes} minutes.`);
}
/** Cancel a running sleep timer. */
function cancelSleep() {
    const wasOn = sleepTimer !== 0;
    window.clearInterval(sleepTimer);
    sleepTimer = 0;
    sleepUntil = 0;
    paintSleep();
    closeSleepMenu();
    if (wasOn) {
        note("Sleep is off.");
    }
}
/** Wire the moon and its time choices. */
export function wireSleep(closeSpeakers) {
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
}
