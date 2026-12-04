import { askRemove } from "./dialogs.js";
import { note, paint } from "./dom.js";
import { icons } from "./icons.js";
import { forgetFeed } from "./library.js";
import { player, state } from "./session.js";
import { syncTransport } from "./transport.js";
/** Draw the channel list. */
export function drawChannels() {
    const root = document.querySelector("#channels");
    if (!root) {
        return;
    }
    root.replaceChildren();
    for (const channel of state.channels) {
        const row = document.createElement("div");
        row.className = "row";
        const play = document.createElement("button");
        play.type = "button";
        play.setAttribute("aria-label", `Play ${channel.name}`);
        const playingThis = state.track.kind === "live" && state.track.url === channel.url && !player.paused;
        paint(play, playingThis ? icons.stop : icons.play);
        play.addEventListener("click", () => {
            void onChannel(channel);
        });
        const text = document.createElement("div");
        text.className = "row-text";
        const name = document.createElement("div");
        name.className = "name";
        name.textContent = channel.name;
        const detail = document.createElement("div");
        detail.className = "detail";
        detail.textContent = channel.description;
        text.append(name, detail);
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
        row.append(play, text, remove);
        const entry = document.createElement("div");
        entry.className = "entry";
        entry.append(row);
        root.append(entry);
    }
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
    const already = state.track.kind === "live" && state.track.url === channel.url && !player.paused;
    if (already) {
        player.stopLive();
    }
    else {
        state.track = { kind: "live", url: channel.url, title: channel.name };
        try {
            await player.startLive(channel.url);
        }
        catch {
            state.track = { kind: "none" };
            note(`Could not start ${channel.name}.`);
        }
    }
    syncTransport();
    drawChannels();
}
