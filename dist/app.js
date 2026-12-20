/** Starts the phone and connects the player controls. Sleep, speakers, lists, popups, pop-out, and Chromecast live in their own files. */
import { hideAdd, wireAdd } from "./add.js";
import { wireChromecast } from "./cast.js";
import { drawChannels, onChannel, wireChannelReorder } from "./channels.js";
import { closeConfirm, closeInfo, wireDialogs } from "./dialogs.js";
import { iconButton, note, paintMute, paintRange, setLine } from "./dom.js";
import { clock } from "./format.js";
import { icons } from "./icons.js";
import { setSharedArrived, sharedListFollowsLibrary, syncSharedList, syncSharedListAtStart, watchSharedList } from "./share.js";
import { prepareDropbox, setDropboxAdopted } from "./dropbox.js";
import { prepareGoogle, setGoogleAdopted } from "./google.js";
import { prepareOneDrive, setOneDriveAdopted } from "./onedrive.js";
import { applySavedNowPlaying, keepPosition, loadLibrary, notePosition, rememberPlayed, showSavedEpisode, watchLibrary } from "./library.js";
import { Player } from "./player.js";
import { beginPodcastWait, drawPodcasts, endPodcastWait, episodeAfter, holdEpisode, onEpisode, paintEpisodeProgress, refreshAll, wirePodcastReorder } from "./podcasts.js";
import { hideHelp, hideSettings, wireHelp, wireSettings } from "./settings.js";
import { applyDarkTheme, askCast, audibleLevel, castControl, castView, fading, heardLevel, isMuted, jumpSeconds, noteAudible, player, readDefaultConfig, readDeviceSettings, readShippedProxy, releaseFade, rememberSpeed, rememberVolume, setMuted, setPlayer, state } from "./session.js";
import { closeSleepMenu, wireSleep } from "./sleep.js";
import { closeSpeakerMenu, wireSpeakers } from "./speakers.js";
import { resumePopout, wirePopout } from "./popout.js";
import { paintSkip, setListRedraw, syncTransport } from "./transport.js";
import { catchUpAppUpdate, checkVersion, confirmUpdate, watchAppUpdate } from "./version.js";
/** Put the saved volume and speed on the player and its controls. */
function applyDeviceSettings() {
    const settings = readDeviceSettings();
    noteAudible(settings.volume);
    setMuted(settings.volume === 0);
    player.setVolume(heardLevel());
    player.setSpeed(settings.speed);
    applyDarkTheme(settings.dark);
    const volume = document.querySelector("#volume");
    if (volume) {
        volume.value = String(heardLevel());
        paintRange(volume);
    }
    paintMute(isMuted());
    const speed = document.querySelector("#speed");
    if (speed) {
        speed.value = String(settings.speed);
    }
}
/** True while this player or Chromecast is actually sounding. A new version waits until it is quiet. */
function soundingNow() {
    if (castView.connected && castView.url !== "" && !castView.paused) {
        return true;
    }
    return state.track.kind !== "none" && !player.paused;
}
/** Wire the transport and load the known feeds. */
export async function start() {
    setListRedraw(() => {
        drawChannels();
        drawPodcasts();
    });
    document.querySelector("#updateOk")?.addEventListener("click", () => {
        confirmUpdate();
    });
    await checkVersion();
    const audio = document.createElement("audio");
    audio.preload = "none";
    audio.className = "cast-audio";
    document.body.append(audio);
    setPlayer(new Player(audio));
    await readDefaultConfig();
    applyDeviceSettings();
    iconButton("refreshAll", icons.refresh);
    const podcastWait = document.querySelector("#podcastWait");
    if (podcastWait) {
        podcastWait.innerHTML = icons.wait;
    }
    wireSleep(closeSpeakerMenu);
    iconButton("add", icons.add);
    iconButton("addBack", icons.chevron);
    iconButton("settingsBack", icons.chevron);
    iconButton("helpBack", icons.chevron);
    iconButton("help", icons.help);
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
        if (state.waitingUrl !== "") {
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
            void onEpisode({ title: state.track.title, audioUrl: state.track.url, published: "", duration: 0, description: "", link: "" });
        }
        else if (state.track.kind === "live") {
            void onChannel({ name: state.track.title, url: state.track.url, description: "" });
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
        if (position) {
            paintRange(position);
        }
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
    document.querySelector("#mute")?.addEventListener("click", () => {
        const input = document.querySelector("#volume");
        if (isMuted()) {
            const level = audibleLevel();
            setMuted(false);
            if (input) {
                input.value = String(level);
                paintRange(input);
            }
            castControl()?.setVolume(level);
            player.setVolume(level);
            rememberVolume(level);
            paintMute(false);
            return;
        }
        noteAudible(readDeviceSettings().volume);
        setMuted(true);
        if (input) {
            input.value = "0";
            paintRange(input);
        }
        castControl()?.setVolume(0);
        player.setVolume(0);
        paintMute(true);
    });
    document.querySelector("#volume")?.addEventListener("input", (event) => {
        const input = event.target;
        const level = Number(input.value);
        paintRange(input);
        if (level > 0) {
            noteAudible(level);
            setMuted(false);
        }
        else {
            setMuted(true);
        }
        paintMute(isMuted());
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
        hideHelp();
        closeInfo();
        closeConfirm();
        closeSpeakerMenu();
    });
    wireAdd();
    wireChannelReorder();
    wirePodcastReorder();
    await prepareOneDrive();
    await prepareDropbox();
    await prepareGoogle();
    await readShippedProxy();
    wireSettings();
    wireHelp();
    wireSpeakers(closeSleepMenu);
    wireChromecast();
    wireDialogs();
    player.on("timeupdate", () => {
        /* The element can still hold the previous episode while a new one is starting. */
        if (state.track.kind === "episode" && state.waitingUrl !== state.track.url && player.mediaUrl() === state.track.url) {
            notePosition(state.track.url, player.currentTime);
        }
        syncTransport();
        paintEpisodeProgress();
    });
    player.on("play", () => {
        if (state.waitingUrl !== "" && player.mediaUrl() === state.waitingUrl) {
            state.waitingUrl = "";
        }
        syncTransport();
        drawChannels();
        drawPodcasts();
    });
    player.on("pause", () => {
        syncTransport();
        drawChannels();
        drawPodcasts();
        void syncSharedList();
        catchUpAppUpdate(soundingNow);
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
        catchUpAppUpdate(soundingNow);
    });
    watchLibrary();
    watchSharedList();
    watchAppUpdate(soundingNow);
    /* Coming back to the player reads the feeds again, so a new episode can show. */
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
            void refreshAll();
        }
    });
    /* The lists can take a few seconds. The mark waits a moment, then shows beside Podcasts. */
    beginPodcastWait();
    try {
        const onSharedList = async (podcastsChanged) => {
            const quiet = player.paused || state.track.kind === "none";
            /* A newer list also carries the play choice. Sound that is already going is left alone. */
            if (quiet) {
                applySavedNowPlaying();
            }
            const track = state.track;
            if (quiet && track.kind === "live" && !state.channels.some((channel) => channel.url === track.url)) {
                player.stopLive();
                state.track = { kind: "none" };
            }
            if (quiet && track.kind === "episode") {
                const listed = state.podcasts.some((podcast) => podcast.episodes.some((episode) => episode.audioUrl === track.url));
                const marked = state.positions.has(track.url) || state.played.has(track.url);
                const feedsRead = state.podcasts.some((podcast) => podcast.episodes.length > 0 || podcast.error !== "");
                if (feedsRead && !listed && !marked) {
                    player.stopLive();
                    state.track = { kind: "none" };
                }
                else if (player.duration > 0 && player.mediaUrl() === track.url && state.waitingUrl !== track.url) {
                    const at = state.positions.get(track.url) ?? 0;
                    if (Math.abs(player.currentTime - at) > 0.5) {
                        player.seek(at);
                    }
                }
            }
            if (podcastsChanged) {
                await refreshAll();
            }
            if (quiet) {
                showSavedEpisode();
            }
            drawChannels();
            drawPodcasts();
            syncTransport();
        };
        setOneDriveAdopted(onSharedList);
        setDropboxAdopted(onSharedList);
        setGoogleAdopted(onSharedList);
        try {
            await loadLibrary();
        }
        catch {
            note("The library file could not be read.");
        }
        sharedListFollowsLibrary();
        const checkingNote = "Checking the shared profile.";
        const quietNote = "The shared profile did not answer. The list on this device is in use.";
        setSharedArrived(() => {
            const line = document.querySelector("#note");
            if (line?.textContent === quietNote) {
                setLine("#note", "");
            }
        });
        const checking = window.setTimeout(() => {
            setLine("#note", checkingNote);
        }, 400);
        const heard = await syncSharedListAtStart();
        window.clearTimeout(checking);
        if (heard === "quiet") {
            note(quietNote);
        }
        else if (document.querySelector("#note")?.textContent === checkingNote) {
            setLine("#note", "");
        }
        applySavedNowPlaying();
        syncTransport();
        drawChannels();
        drawPodcasts();
        await resumePopout();
        await refreshAll();
        showSavedEpisode();
        syncTransport();
        drawPodcasts();
    }
    finally {
        endPodcastWait();
    }
}
