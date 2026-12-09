/** Starts the phone and connects the player controls. Sleep, speakers, lists, popups, pop-out, and Chromecast live in their own files. */
import { hideAdd, wireAdd } from "./add.js";
import { wireChromecast } from "./cast.js";
import { drawChannels } from "./channels.js";
import { closeConfirm, closeInfo, wireDialogs } from "./dialogs.js";
import { iconButton, note } from "./dom.js";
import { clock } from "./format.js";
import { icons } from "./icons.js";
import { setSharedAdopted, sharedFolderFollowsLibrary, syncSharedFolder, watchSharedFolder } from "./folder.js";
import { prepareOneDrive, setOneDriveAdopted } from "./onedrive.js";
import { keepPosition, loadLibrary, notePosition, rememberPlayed, watchLibrary } from "./library.js";
import { Player } from "./player.js";
import { drawPodcasts, episodeAfter, holdEpisode, onEpisode, refreshAll } from "./podcasts.js";
import { hideSettings, wireSettings } from "./settings.js";
import { askCast, castControl, castView, fading, jumpSeconds, player, readDeviceSettings, releaseFade, rememberSpeed, rememberVolume, setPlayer, state } from "./session.js";
import { closeSleepMenu, wireSleep } from "./sleep.js";
import { closeSpeakerMenu, wireSpeakers } from "./speakers.js";
import { resumePopout, wirePopout } from "./popout.js";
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
    audio.className = "cast-audio";
    document.body.append(audio);
    setPlayer(new Player(audio));
    applyDeviceSettings();
    iconButton("refreshAll", icons.refresh);
    wireSleep(closeSpeakerMenu);
    iconButton("add", icons.add);
    iconButton("addBack", icons.chevron);
    iconButton("settingsBack", icons.chevron);
    iconButton("settings", icons.settings);
    iconButton("popout", icons.popout);
    wirePopout();
    iconButton("bluetooth", icons.bluetooth);
    iconButton("chromecast", icons.chromecast);
    iconButton("play", icons.play);
    paintSkip("back", "Back");
    paintSkip("forward", "Forward");
    iconButton("infoClose", icons.close);
    document.querySelector("#play")?.addEventListener("click", () => {
        /* A press during the fade restores the volume and leaves the audio playing. */
        if (fading) {
            releaseFade();
            return;
        }
        if (castView.connected && state.track.kind !== "none") {
            const remote = castControl();
            const same = castView.url === state.track.url;
            if (same && !castView.paused && state.track.kind === "live") {
                remote?.stop();
                player.stopLive();
                syncTransport();
                drawChannels();
                return;
            }
            if (same && castView.url !== "") {
                remote?.toggle();
                return;
            }
            void askCast(state.track.url).then(() => {
                syncTransport();
                drawChannels();
                drawPodcasts();
            });
            return;
        }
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
            const url = state.track.url;
            void syncSharedFolder(true).then(() => askCast(url)).then((sent) => {
                if (sent) {
                    syncTransport();
                    drawChannels();
                    return;
                }
                return player.startLive(url).then(() => {
                    syncTransport();
                    drawChannels();
                });
            }).catch(() => {
                note(`Could not start ${title}.`);
            });
        }
    });
    document.querySelector("#back")?.addEventListener("click", () => {
        if (castControl() && state.track.kind === "episode") {
            castControl()?.seekBy(-jumpSeconds);
            syncTransport();
            return;
        }
        player.skip(-jumpSeconds);
        if (state.track.kind === "episode") {
            keepPosition(state.track.url, player.currentTime);
        }
        syncTransport();
    });
    document.querySelector("#forward")?.addEventListener("click", () => {
        if (castControl() && state.track.kind === "episode") {
            castControl()?.seekBy(jumpSeconds);
            syncTransport();
            return;
        }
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
        const duration = castView.connected && castView.duration > 0 ? castView.duration : player.duration;
        if (duration > 0 && position) {
            const seconds = (Number(position.value) / 1000) * duration;
            const elapsed = document.querySelector("#elapsed");
            if (elapsed) {
                elapsed.textContent = clock(seconds);
            }
        }
    });
    position?.addEventListener("change", () => {
        const duration = castView.connected && castView.duration > 0 ? castView.duration : player.duration;
        if (duration > 0 && position && state.track.kind === "episode") {
            const seconds = (Number(position.value) / 1000) * duration;
            if (castControl()) {
                castControl()?.seekTo(seconds);
            }
            else {
                player.seek(seconds);
                keepPosition(state.track.url, seconds);
            }
        }
        state.seeking = false;
    });
    document.querySelector("#volume")?.addEventListener("input", (event) => {
        const input = event.target;
        const level = Number(input.value);
        castControl()?.setVolume(level);
        player.setVolume(level);
        rememberVolume(level);
    });
    document.querySelector("#speed")?.addEventListener("change", (event) => {
        const input = event.target;
        const rate = Number(input.value);
        castControl()?.setSpeed(rate);
        player.setSpeed(rate);
        rememberSpeed(rate);
    });
    document.querySelector("#refreshAll")?.addEventListener("click", () => {
        void refreshAll();
    });
    document.querySelector("#home")?.addEventListener("click", () => {
        hideAdd();
        hideSettings();
        closeInfo();
        closeConfirm();
        closeSpeakerMenu();
    });
    wireAdd();
    await prepareOneDrive();
    wireSettings();
    wireSpeakers(closeSleepMenu);
    wireChromecast();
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
        void syncSharedFolder();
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
            const upcoming = readDeviceSettings().continueNext ? episodeAfter(audioUrl) : null;
            if (upcoming) {
                void onEpisode(upcoming);
                return;
            }
            state.track = { kind: "none" };
            drawPodcasts();
        }
        syncTransport();
    });
    watchLibrary();
    watchSharedFolder();
    const onSharedList = async (podcastsChanged) => {
        const track = state.track;
        const quiet = player.paused || track.kind === "none";
        if (quiet && track.kind === "live" && !state.channels.some((channel) => channel.url === track.url)) {
            player.stopLive();
            state.track = { kind: "none" };
        }
        if (quiet && track.kind === "episode") {
            const listed = state.podcasts.some((podcast) => podcast.episodes.some((episode) => episode.audioUrl === track.url));
            const marked = state.positions.has(track.url) || state.played.has(track.url);
            if (!listed && !marked) {
                player.stopLive();
                state.track = { kind: "none" };
            }
            else if (player.duration > 0) {
                const at = state.positions.get(track.url) ?? 0;
                if (Math.abs(player.currentTime - at) > 0.5) {
                    player.seek(at);
                }
            }
        }
        if (podcastsChanged) {
            await refreshAll();
        }
        drawChannels();
        drawPodcasts();
        syncTransport();
    };
    setSharedAdopted(onSharedList);
    setOneDriveAdopted(onSharedList);
    try {
        await loadLibrary();
    }
    catch {
        note("The library file could not be read.");
    }
    sharedFolderFollowsLibrary();
    await syncSharedFolder();
    syncTransport();
    drawChannels();
    drawPodcasts();
    await resumePopout();
    await refreshAll();
}
