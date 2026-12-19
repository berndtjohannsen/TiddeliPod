import { askRemove, showAbout } from "./dialogs.js";
import { focusMove, moveButtons, note, paint, paintReorder } from "./dom.js";
import { log } from "./log.js";
import { icons } from "./icons.js";
import { syncSharedList } from "./share.js";
import { forgetFeed, moveFeed } from "./library.js";
import { askCast, castControl, clearWaiting, fading, player, releaseFade, sounding, state } from "./session.js";
import { keptStart, showStarting, syncTransport } from "./transport.js";
/** True while the channel rows show up and down instead of play and remove. */
let reordering = false;
/** Wire the heading control that arranges the channels. */
export function wireChannelReorder() {
    document.querySelector("#reorderChannels")?.addEventListener("click", () => {
        reordering = !reordering;
        drawChannels();
    });
}
/** Draw the channel list. */
export function drawChannels() {
    const root = document.querySelector("#channels");
    if (!root) {
        return;
    }
    if (state.channels.length < 2) {
        reordering = false;
    }
    root.replaceChildren();
    state.channels.forEach((channel, index) => {
        const row = document.createElement("div");
        row.className = "row";
        row.dataset.url = channel.url;
        if (reordering) {
            const text = document.createElement("div");
            text.className = "row-text";
            const name = document.createElement("div");
            name.className = "name";
            name.textContent = channel.name;
            text.append(name);
            const [up, down] = moveButtons(channel.name, index, state.channels.length);
            up.addEventListener("click", () => shiftChannel(channel.url, -1));
            down.addEventListener("click", () => shiftChannel(channel.url, 1));
            row.append(text, up, down);
            const entry = document.createElement("div");
            entry.className = "entry";
            entry.append(row);
            root.append(entry);
            return;
        }
        const play = document.createElement("button");
        play.type = "button";
        const starting = state.waitingUrl === channel.url;
        play.setAttribute("aria-label", starting ? `Starting ${channel.name}` : `Play ${channel.name}`);
        play.setAttribute("aria-busy", starting ? "true" : "false");
        const playingThis = state.track.kind === "live" && state.track.url === channel.url && sounding(channel.url);
        if (playingThis) {
            row.classList.add("playing");
        }
        paint(play, starting ? icons.wait : playingThis && !fading ? icons.stop : icons.play);
        play.addEventListener("click", () => {
            void onChannel(channel);
        });
        const text = document.createElement("div");
        text.className = "row-text";
        const name = document.createElement("div");
        name.className = "name";
        name.textContent = channel.name;
        text.append(name);
        const info = document.createElement("button");
        info.type = "button";
        info.setAttribute("aria-label", `About ${channel.name}`);
        paint(info, icons.info);
        info.hidden = channel.description.trim() === "";
        info.addEventListener("click", () => {
            showAbout(channel.name, channel.description);
        });
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "remove";
        remove.setAttribute("aria-label", `Remove ${channel.name}`);
        remove.textContent = "×";
        remove.addEventListener("click", () => {
            askRemove(channel.name, () => {
                dropChannel(channel.url);
            });
        });
        row.append(play, text, info, remove);
        const entry = document.createElement("div");
        entry.className = "entry";
        entry.append(row);
        root.append(entry);
    });
    paintReorder("#reorderChannels", reordering, state.channels.length);
}
/** Move one channel and keep the keyboard on that step. */
function shiftChannel(url, direction) {
    if (!moveFeed("live", url, direction)) {
        return;
    }
    drawChannels();
    focusMove("#channels", url, direction < 0 ? "up" : "down");
}
/** Take a channel off the list. Stops it when it is the one playing. */
export function dropChannel(url) {
    if (state.track.kind === "live" && state.track.url === url) {
        player.stopLive();
        state.track = { kind: "none" };
        syncTransport();
    }
    state.channels = state.channels.filter((item) => item.url !== url);
    forgetFeed(url);
    drawChannels();
}
/** Start or stop a live channel. There is no buffered pause. */
export async function onChannel(channel) {
    const leavingFade = fading;
    releaseFade();
    const already = state.track.kind === "live" && state.track.url === channel.url && sounding(channel.url);
    if (already && leavingFade) {
        return;
    }
    if (already) {
        castControl()?.stop();
        player.stopLive();
        log("information", `Stopped ${channel.name}.`);
    }
    else if (state.waitingUrl !== channel.url) {
        const serial = showStarting({ kind: "live", url: channel.url, title: channel.name });
        try {
            await syncSharedList(true);
            if (!keptStart(serial, channel.url)) {
                return;
            }
            if (!(await askCast(channel.url))) {
                if (!keptStart(serial, channel.url)) {
                    return;
                }
                await player.startLive(channel.url);
            }
            if (!keptStart(serial, channel.url)) {
                return;
            }
            clearWaiting(serial);
            log("information", `Playing ${channel.name}.`);
            log("debug", channel.url);
        }
        catch {
            if (!keptStart(serial, channel.url)) {
                return;
            }
            clearWaiting(serial);
            state.track = { kind: "none" };
            note(`Could not start ${channel.name}.`);
        }
    }
    syncTransport();
    drawChannels();
}
