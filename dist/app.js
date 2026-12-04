/** Starts the phone and connects the player controls. The lists, popups, and add screen live in their own files. */
import { hideAdd, wireAdd } from "./add.js";
import { drawChannels } from "./channels.js";
import { closeConfirm, closeInfo, wireDialogs } from "./dialogs.js";
import { iconButton, note } from "./dom.js";
import { clock } from "./format.js";
import { icons } from "./icons.js";
import { keepPosition, loadLibrary, notePosition, rememberPlayed, watchLibrary } from "./library.js";
import { Player } from "./player.js";
import { drawPodcasts, holdEpisode, onEpisode, refreshAll } from "./podcasts.js";
import { jumpSeconds, player, readDeviceSettings, rememberSpeed, rememberVolume, setPlayer, state } from "./session.js";
import { paintSkip, syncTransport } from "./transport.js";
import { checkVersion, confirmUpdate } from "./version.js";
/** Put the saved volume and speed on the player and its controls. */
function applyDeviceSettings() {
    const settings = readDeviceSettings();
    player.setVolume(settings.volume);
    player.setSpeed(settings.speed);
    const volume = document.querySelector("#volume");
    if (volume) {
        volume.value = String(settings.volume);
    }
    const speed = document.querySelector("#speed");
    if (speed) {
        speed.value = String(settings.speed);
    }
}
/** Wire the transport and load the known feeds. */
export async function start() {
    document.querySelector("#updateOk")?.addEventListener("click", () => {
        confirmUpdate();
    });
    await checkVersion();
    const audio = document.createElement("audio");
    audio.preload = "none";
    setPlayer(new Player(audio));
    applyDeviceSettings();
    iconButton("refreshAll", icons.refresh);
    iconButton("add", icons.add);
    iconButton("addBack", icons.chevron);
    iconButton("settings", icons.settings);
    iconButton("bluetooth", icons.bluetooth);
    iconButton("chromecast", icons.chromecast);
    iconButton("play", icons.play);
    paintSkip("back", "Back");
    paintSkip("forward", "Forward");
    iconButton("infoClose", icons.close);
    document.querySelector("#play")?.addEventListener("click", () => {
        const playing = state.track.kind !== "none" && !player.paused;
        if (playing && state.track.kind === "live") {
            player.stopLive();
            syncTransport();
            drawChannels();
            return;
        }
        if (playing) {
            holdEpisode();
            return;
        }
        if (state.track.kind === "episode") {
            void onEpisode({ title: state.track.title, audioUrl: state.track.url, published: "" });
        }
        else if (state.track.kind === "live") {
            const title = state.track.title;
            void player.startLive(state.track.url).then(() => {
                syncTransport();
                drawChannels();
            }).catch(() => {
                note(`Could not start ${title}.`);
            });
        }
    });
    document.querySelector("#back")?.addEventListener("click", () => {
        player.skip(-jumpSeconds);
        if (state.track.kind === "episode") {
            keepPosition(state.track.url, player.currentTime);
        }
        syncTransport();
    });
    document.querySelector("#forward")?.addEventListener("click", () => {
        player.skip(jumpSeconds);
        if (state.track.kind === "episode") {
            keepPosition(state.track.url, player.currentTime);
        }
        syncTransport();
    });
    const position = document.querySelector("#position");
    position?.addEventListener("pointerdown", () => {
        state.seeking = true;
    });
    position?.addEventListener("input", () => {
        if (player.duration > 0 && position) {
            const seconds = (Number(position.value) / 1000) * player.duration;
            const elapsed = document.querySelector("#elapsed");
            if (elapsed) {
                elapsed.textContent = clock(seconds);
            }
        }
    });
    position?.addEventListener("change", () => {
        if (player.duration > 0 && position && state.track.kind === "episode") {
            const seconds = (Number(position.value) / 1000) * player.duration;
            player.seek(seconds);
            keepPosition(state.track.url, seconds);
        }
        state.seeking = false;
    });
    document.querySelector("#volume")?.addEventListener("input", (event) => {
        const input = event.target;
        const level = Number(input.value);
        player.setVolume(level);
        rememberVolume(level);
    });
    document.querySelector("#speed")?.addEventListener("change", (event) => {
        const input = event.target;
        const rate = Number(input.value);
        player.setSpeed(rate);
        rememberSpeed(rate);
    });
    document.querySelector("#refreshAll")?.addEventListener("click", () => {
        void refreshAll();
    });
    document.querySelector("#home")?.addEventListener("click", () => {
        hideAdd();
        closeInfo();
        closeConfirm();
    });
    wireAdd();
    document.querySelector("#settings")?.addEventListener("click", () => {
        note("Settings are not part of this first step.");
    });
    document.querySelector("#bluetooth")?.addEventListener("click", () => {
        note("Bluetooth is not part of this first step.");
    });
    document.querySelector("#chromecast")?.addEventListener("click", () => {
        note("Chromecast is not part of this first step.");
    });
    wireDialogs();
    player.on("timeupdate", () => {
        if (state.track.kind === "episode") {
            notePosition(state.track.url, player.currentTime);
        }
        syncTransport();
    });
    player.on("play", () => {
        syncTransport();
        drawChannels();
        drawPodcasts();
    });
    player.on("pause", () => {
        syncTransport();
        drawChannels();
        drawPodcasts();
    });
    player.on("ended", () => {
        if (state.track.kind === "episode") {
            const audioUrl = state.track.url;
            state.played.add(audioUrl);
            const owner = state.podcasts.find((podcast) => podcast.episodes.some((episode) => episode.audioUrl === audioUrl));
            if (owner) {
                rememberPlayed(owner.url, audioUrl, true);
            }
            keepPosition(audioUrl, player.duration);
            state.track = { kind: "none" };
            drawPodcasts();
        }
        syncTransport();
    });
    watchLibrary();
    try {
        await loadLibrary();
    }
    catch {
        note("The library file could not be read.");
    }
    syncTransport();
    drawChannels();
    drawPodcasts();
    await refreshAll();
}
