/** Drawing the podcast list, and playing an episode. Feed reading lives in feeds.ts. */
import { drawChannels } from "./channels.js";
import { log } from "./log.js";
import { askRemove, showEpisode, showInfo } from "./dialogs.js";
import { focusMove, moveButtons, note, paint, paintReorder } from "./dom.js";
import { beginPodcastWait, clearFresh, endPodcastWait, episodeIsFresh, forgetSeen, loadPodcast, noteFresh, podcastIsFresh, pruneSeen } from "./feeds.js";
import { episodeSummary, playedOf, published } from "./format.js";
import { icons } from "./icons.js";
import { syncSharedList } from "./share.js";
import { forgetFeed, keepPosition, moveFeed, rememberPlayed } from "./library.js";
import { askCast, castControl, castView, clearWaiting, fading, player, releaseFade, sounding, state } from "./session.js";
import { keptStart, showStarting, syncTransport } from "./transport.js";
export { beginPodcastWait, endPodcastWait };
/** The refresh already running. A second request joins it and asks for one more pass. */
let refreshAllWait = null;
/** A refresh asked for while one was already running. */
let refreshAllAgain = false;
/** Replace one podcast in the list and draw it again. */
export async function refreshPodcast(url) {
    beginPodcastWait();
    try {
        const next = await loadPodcast(url);
        /* A failed read must not replace the remembered episodes with an empty list. */
        if (next.error === "") {
            noteFresh(next);
        }
        state.podcasts = state.podcasts.map((podcast) => (podcast.url === url ? next : podcast));
        drawPodcasts();
    }
    finally {
        endPodcastWait();
    }
}
/** Read every podcast that is currently in the list. */
export function refreshAll() {
    if (refreshAllWait) {
        refreshAllAgain = true;
        return refreshAllWait;
    }
    refreshAllWait = readEveryPodcast().finally(() => {
        refreshAllWait = null;
    });
    return refreshAllWait;
}
/** Read the feeds, and read them once more if another refresh arrived meanwhile. */
async function readEveryPodcast() {
    try {
        do {
            refreshAllAgain = false;
            pruneSeen();
            await Promise.all(state.podcasts.map((podcast) => refreshPodcast(podcast.url)));
        } while (refreshAllAgain);
    }
    finally {
        refreshAllWait = null;
    }
    /* A request that arrived as this pass ended still gets its own read. */
    if (refreshAllAgain) {
        await refreshAll();
    }
}
/** True while the podcast rows show up and down instead of information, refresh, and remove. */
let reordering = false;
/** Wire the heading control that arranges the podcasts. */
export function wirePodcastReorder() {
    document.querySelector("#reorderPodcasts")?.addEventListener("click", () => {
        reordering = !reordering;
        if (reordering) {
            /* Folding the open podcast counts as having seen its new episodes. */
            if (state.openPodcastUrl !== "") {
                clearFresh(state.openPodcastUrl);
            }
            state.openPodcastUrl = "";
        }
        drawPodcasts();
    });
}
/** Draw podcasts and the episodes already known. */
export function drawPodcasts() {
    const root = document.querySelector("#podcasts");
    if (!root) {
        return;
    }
    if (state.podcasts.length < 2) {
        reordering = false;
    }
    root.replaceChildren();
    state.podcasts.forEach((podcast, index) => {
        const row = document.createElement("div");
        row.className = "row";
        row.dataset.url = podcast.url;
        /* The podcast name turns blue while one of its episodes is sounding. */
        if (podcastSounding(podcast)) {
            row.classList.add("playing");
        }
        if (reordering) {
            const text = document.createElement("div");
            text.className = "row-text";
            const name = document.createElement("div");
            name.className = "name";
            name.textContent = podcast.title;
            const heading = document.createElement("div");
            heading.className = "name-block";
            heading.append(name);
            const summary = episodeSummary(podcast);
            if (summary) {
                const when = document.createElement("div");
                when.className = "detail";
                fillSummary(when, podcast);
                heading.append(when);
            }
            text.append(heading);
            const [up, down] = moveButtons(podcast.title, index, state.podcasts.length);
            up.addEventListener("click", () => shiftPodcast(podcast.url, -1));
            down.addEventListener("click", () => shiftPodcast(podcast.url, 1));
            row.append(text, up, down);
            const entry = document.createElement("div");
            entry.className = "entry";
            entry.append(row);
            root.append(entry);
            return;
        }
        const open = state.openPodcastUrl === podcast.url;
        const text = document.createElement("div");
        text.className = "row-text";
        text.tabIndex = 0;
        text.setAttribute("role", "button");
        text.setAttribute("aria-expanded", open ? "true" : "false");
        const mark = document.createElement("span");
        mark.className = "chevron";
        mark.innerHTML = icons.chevron;
        const name = document.createElement("div");
        name.className = "name";
        name.textContent = podcast.title;
        const heading = document.createElement("div");
        heading.className = "name-block";
        heading.append(name);
        const summary = episodeSummary(podcast);
        if (summary) {
            const when = document.createElement("div");
            when.className = "detail";
            fillSummary(when, podcast);
            heading.append(when);
        }
        text.append(mark, heading);
        const action = open ? "Fold" : "Open";
        const fresh = podcastIsFresh(podcast.url) ? "New, " : "";
        text.setAttribute("aria-label", summary ? `${action} ${podcast.title}, ${fresh}${summary}` : `${action} ${podcast.title}`);
        text.addEventListener("click", () => togglePodcast(podcast.url));
        text.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                togglePodcast(podcast.url);
            }
        });
        const info = document.createElement("button");
        info.type = "button";
        info.setAttribute("aria-label", `About ${podcast.title}`);
        paint(info, icons.info);
        info.addEventListener("click", () => showInfo(podcast));
        const refresh = document.createElement("button");
        refresh.type = "button";
        refresh.setAttribute("aria-label", `Refresh ${podcast.title}`);
        paint(refresh, icons.refresh);
        refresh.addEventListener("click", () => {
            void refreshPodcast(podcast.url);
        });
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "remove";
        remove.setAttribute("aria-label", `Remove ${podcast.title}`);
        remove.textContent = "×";
        remove.addEventListener("click", () => {
            askRemove(podcast.title, () => {
                dropPodcast(podcast.url);
            });
        });
        row.append(text, info, refresh, remove);
        const entry = document.createElement("div");
        entry.className = "entry";
        entry.append(row);
        if (podcast.error) {
            const error = document.createElement("p");
            error.className = "feed-error";
            error.textContent = podcast.error;
            entry.append(error);
        }
        if (open && podcast.episodes.length > 0) {
            const scroller = document.createElement("div");
            scroller.className = "episodes";
            for (const episode of podcast.episodes) {
                scroller.append(episodeRow(podcast.url, episode));
            }
            entry.append(scroller);
            root.append(entry);
            showThree(scroller);
        }
        else {
            root.append(entry);
        }
    });
    paintReorder("#reorderPodcasts", reordering, state.podcasts.length);
    drawSubscribed();
}
/** Move one podcast and keep the keyboard on that step. */
function shiftPodcast(url, direction) {
    if (!moveFeed("rss", url, direction)) {
        return;
    }
    drawPodcasts();
    focusMove("#podcasts", url, direction < 0 ? "up" : "down");
}
/** Take a podcast off the list, including its saved positions and played marks. */
export function dropPodcast(url) {
    if (state.openPodcastUrl === url) {
        state.openPodcastUrl = "";
    }
    state.podcasts = state.podcasts.filter((item) => item.url !== url);
    forgetFeed(url);
    forgetSeen(url);
    drawPodcasts();
}
/** The Podcast tab lists the shows already subscribed, in the same row as a search hit. */
function drawSubscribed() {
    const list = document.querySelector("#subscribedList");
    if (!list) {
        return;
    }
    list.replaceChildren();
    if (state.podcasts.length === 0) {
        const empty = document.createElement("p");
        empty.className = "subscribed-empty";
        empty.textContent = "No podcasts yet.";
        list.append(empty);
        return;
    }
    for (const podcast of state.podcasts) {
        const row = document.createElement("label");
        row.className = "catalog-row";
        const text = document.createElement("span");
        text.className = "catalog-text";
        const name = document.createElement("span");
        name.className = "name";
        name.textContent = podcast.title;
        const detail = document.createElement("span");
        detail.className = "detail";
        const summary = podcast.error || episodeSummary(podcast) || podcast.url;
        detail.textContent = !podcast.error && podcastIsFresh(podcast.url) ? `New · ${summary}` : summary;
        text.append(name, detail);
        const info = document.createElement("button");
        info.type = "button";
        info.setAttribute("aria-label", `About ${podcast.title}`);
        paint(info, icons.info);
        info.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            showInfo(podcast);
        });
        const box = document.createElement("input");
        box.type = "checkbox";
        box.checked = true;
        box.setAttribute("aria-label", podcast.title);
        box.addEventListener("change", () => {
            if (box.checked) {
                return;
            }
            dropPodcast(podcast.url);
            note(`Removed ${podcast.title}.`);
        });
        row.append(text, info, box);
        list.append(row);
    }
}
/** Keep the first three episode rows in view. The rest scroll. */
function showThree(scroller) {
    const rows = [...scroller.children];
    if (rows.length <= 3) {
        return;
    }
    const height = rows.slice(0, 3).reduce((sum, row) => sum + row.offsetHeight, 0);
    scroller.style.maxHeight = `${height}px`;
}
/** Open one podcast's episodes, or fold it if it is already open. */
function togglePodcast(url) {
    if (state.openPodcastUrl === url) {
        /* Folding means the new episodes have been seen. */
        clearFresh(url);
        state.openPodcastUrl = "";
    }
    else {
        if (state.openPodcastUrl !== "") {
            clearFresh(state.openPodcastUrl);
        }
        state.openPodcastUrl = url;
    }
    drawPodcasts();
}
/** Count and date under a podcast name. The date stays together if the line wraps. */
function fillSummary(detail, podcast) {
    if (podcastIsFresh(podcast.url)) {
        const mark = document.createElement("span");
        mark.className = "fresh";
        mark.textContent = "New · ";
        detail.append(mark);
    }
    const summary = episodeSummary(podcast);
    const split = summary.lastIndexOf(" - ");
    if (split < 0) {
        detail.append(summary);
        return;
    }
    detail.append(summary.slice(0, split + 3));
    const when = document.createElement("span");
    when.className = "detail-when";
    when.textContent = summary.slice(split + 3);
    detail.append(when);
}
/** True when an episode of this podcast is sounding here or on Chromecast. */
function podcastSounding(podcast) {
    return state.track.kind === "episode" && podcast.episodes.some((episode) => sounding(episode.audioUrl));
}
/** One episode line: play, title, date, played mark, and the episode text. */
function episodeRow(feedUrl, episode) {
    const row = document.createElement("div");
    row.className = "episode";
    if (state.played.has(episode.audioUrl)) {
        row.classList.add("played");
    }
    const play = document.createElement("button");
    play.type = "button";
    const starting = state.waitingUrl === episode.audioUrl;
    play.setAttribute("aria-label", starting ? `Starting ${episode.title}` : `Play ${episode.title}`);
    play.setAttribute("aria-busy", starting ? "true" : "false");
    const playingThis = state.track.kind === "episode" && state.track.url === episode.audioUrl && sounding(episode.audioUrl);
    if (playingThis) {
        row.classList.add("playing");
    }
    paint(play, starting ? icons.wait : playingThis && !fading ? icons.pause : icons.play);
    play.addEventListener("click", () => {
        void onEpisode(episode);
    });
    const text = document.createElement("div");
    text.className = "episode-text";
    const title = document.createElement("div");
    title.className = "episode-title";
    title.textContent = episode.title;
    const meta = document.createElement("div");
    meta.className = "episode-meta";
    const at = state.positions.get(episode.audioUrl) ?? 0;
    const when = published(episode.published);
    meta.dataset.audio = episode.audioUrl;
    meta.dataset.duration = String(episode.duration);
    meta.dataset.when = when;
    /* A later read found this episode. The mark stays until the podcast is folded. */
    if (episodeIsFresh(feedUrl, episode.audioUrl)) {
        meta.dataset.fresh = "1";
        meta.classList.add("fresh");
    }
    meta.textContent = episodeProgress(at, episode.duration, when, meta.dataset.fresh === "1");
    text.append(title, meta);
    const actions = document.createElement("div");
    actions.className = "episode-actions";
    const heard = state.played.has(episode.audioUrl);
    const played = document.createElement("button");
    played.type = "button";
    played.className = "played-mark";
    played.setAttribute("aria-label", heard ? "Mark as not played" : "Mark as played");
    paint(played, heard ? icons.played : icons.unplayed);
    played.addEventListener("click", () => {
        const heardNow = !state.played.has(episode.audioUrl);
        if (heardNow) {
            state.played.add(episode.audioUrl);
        }
        else {
            state.played.delete(episode.audioUrl);
        }
        rememberPlayed(feedUrl, episode.audioUrl, heardNow);
        drawPodcasts();
    });
    const info = document.createElement("button");
    info.type = "button";
    info.setAttribute("aria-label", `About ${episode.title}`);
    paint(info, icons.info);
    info.addEventListener("click", () => {
        showEpisode(episode);
    });
    actions.append(played, info);
    row.append(play, text, actions);
    return row;
}
/** Played time, the length, and the date, for one episode line. */
function episodeProgress(at, total, when, fresh = false) {
    const length = playedOf(at, total);
    const line = when ? `${length} · ${when}` : length;
    return fresh ? `New · ${line}` : line;
}
/** Refresh the played and total time on episodes already drawn. */
export function paintEpisodeProgress() {
    const rows = document.querySelectorAll(".episode-meta[data-audio]");
    rows.forEach((meta) => {
        const url = meta.dataset.audio ?? "";
        let total = Number(meta.dataset.duration) || 0;
        if (total <= 0) {
            const fromCast = castView.connected && castView.url === url ? castView.duration : 0;
            const fromPlayer = player.mediaUrl() === url ? player.duration : 0;
            total = fromCast > 0 ? fromCast : fromPlayer;
            if (total > 0) {
                const whole = Math.floor(total);
                meta.dataset.duration = String(whole);
                rememberDuration(url, whole);
                total = whole;
            }
        }
        const at = state.positions.get(url) ?? 0;
        const next = episodeProgress(at, total, meta.dataset.when ?? "", meta.dataset.fresh === "1");
        if (meta.textContent !== next) {
            meta.textContent = next;
        }
    });
}
/** Keep a length learned from playback, so a redraw still shows it. */
function rememberDuration(audioUrl, seconds) {
    for (const podcast of state.podcasts) {
        const episode = podcast.episodes.find((item) => item.audioUrl === audioUrl);
        if (episode && episode.duration <= 0) {
            episode.duration = seconds;
        }
    }
}
/** The episode after this one in the same podcast, in the order the list shows. */
export function episodeAfter(audioUrl) {
    for (const podcast of state.podcasts) {
        const index = podcast.episodes.findIndex((episode) => episode.audioUrl === audioUrl);
        if (index < 0) {
            continue;
        }
        return podcast.episodes[index + 1] ?? null;
    }
    return null;
}
/** Play or pause a podcast episode. Pause keeps the place. */
export async function onEpisode(episode) {
    const leavingFade = fading;
    releaseFade();
    const already = state.track.kind === "episode" && state.track.url === episode.audioUrl && sounding(episode.audioUrl);
    if (already) {
        if (leavingFade) {
            return;
        }
        holdEpisode();
        log("information", `Paused ${episode.title}.`);
        return;
    }
    if (state.waitingUrl === episode.audioUrl) {
        return;
    }
    const serial = showStarting({ kind: "episode", url: episode.audioUrl, title: episode.title });
    try {
        await syncSharedList(true);
        if (!keptStart(serial, episode.audioUrl)) {
            return;
        }
        const at = state.positions.get(episode.audioUrl) ?? 0;
        if (castView.connected && castView.url === episode.audioUrl && Math.abs(castView.currentTime - at) > 0.5) {
            castControl()?.seekTo(at);
        }
        else if (!castView.connected && player.duration > 0 && player.mediaUrl() === episode.audioUrl && Math.abs(player.currentTime - at) > 0.5) {
            player.seek(at);
        }
        if (!(await askCast(episode.audioUrl))) {
            if (!keptStart(serial, episode.audioUrl)) {
                return;
            }
            await player.playEpisode(episode.audioUrl, state.positions.get(episode.audioUrl) ?? 0);
        }
        if (!keptStart(serial, episode.audioUrl)) {
            return;
        }
        clearWaiting(serial);
        log("information", `Playing ${episode.title}.`);
        log("debug", episode.audioUrl);
    }
    catch {
        if (!keptStart(serial, episode.audioUrl)) {
            return;
        }
        clearWaiting(serial);
        state.track = { kind: "none" };
        note("Could not play this episode.");
    }
    syncTransport();
    drawPodcasts();
    drawChannels();
}
/** Pause a podcast without losing its place. */
export function holdEpisode() {
    if (state.track.kind !== "episode") {
        return;
    }
    const seconds = castView.connected && castView.url === state.track.url ? castView.currentTime : player.currentTime;
    keepPosition(state.track.url, seconds);
    castControl()?.hold();
    player.pause();
    syncTransport();
    drawPodcasts();
}
