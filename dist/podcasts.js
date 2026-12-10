import { drawChannels } from "./channels.js";
import { failureReason, log } from "./log.js";
import { askRemove, showInfo } from "./dialogs.js";
import { focusMove, moveButtons, note, paint, paintReorder } from "./dom.js";
import { aboutText, descriptionFragment, descriptionPreview, episodeSummary, emptyPodcast, hostOf, playedOf, published } from "./format.js";
import { icons } from "./icons.js";
import { syncSharedFolder } from "./folder.js";
import { forgetFeed, keepPosition, moveFeed, rememberPlayed } from "./library.js";
import { parseRss } from "./rss.js";
import { askCast, castControl, castView, fading, feedProxyPrefix, player, releaseFade, sounding, state } from "./session.js";
import { syncTransport } from "./transport.js";
/** The publisher answered with an error, so the proxy is not asked. */
function publisherRefused(status) {
    const error = new Error(`The publisher replied ${status}.`);
    error.name = "PublisherStatus";
    return error;
}
/** Feed text from the publisher, or from the proxy when the browser blocks the publisher. */
async function readFeed(url) {
    try {
        const response = await fetch(url);
        if (!response.ok) {
            throw publisherRefused(response.status);
        }
        return { xml: await response.text(), throughProxy: false };
    }
    catch (error) {
        if (error instanceof Error && error.name === "PublisherStatus") {
            throw error;
        }
        const prefix = feedProxyPrefix();
        if (prefix === "") {
            throw error;
        }
        log("debug", `The browser could not read ${url}. Asking the feed proxy.`);
        const response = await fetch(prefix + encodeURIComponent(url), { credentials: "omit" });
        if (!response.ok) {
            throw new Error(`The feed proxy replied ${response.status}.`);
        }
        return { xml: await response.text(), throughProxy: true };
    }
}
/** Fetch one feed. A blocked feed stays on screen with an explanation. */
async function loadPodcast(url) {
    try {
        const feed = await readFeed(url);
        const parsed = parseRss(feed.xml);
        log("debug", feed.throughProxy ? `Read ${url} through the feed proxy.` : `Read ${url}.`);
        if (parsed.episodes.length === 0) {
            log("information", `No audio episodes in ${url}.`);
        }
        return {
            url,
            title: parsed.title || hostOf(url),
            description: parsed.description,
            link: parsed.link,
            episodes: parsed.episodes,
            error: parsed.episodes.length === 0 ? "This feed has no audio episodes." : "",
        };
    }
    catch (error) {
        log("information", `Could not read ${url}.`);
        const publisher = error instanceof Error && error.name === "PublisherStatus" ? error.message : "";
        log("debug", publisher !== "" ? publisher : `The browser could not read ${url}. ${failureReason(error)}`);
        return {
            ...emptyPodcast(url),
            error: "This browser cannot read this feed yet.",
        };
    }
}
/** Replace one podcast in the list and draw it again. */
export async function refreshPodcast(url) {
    const next = await loadPodcast(url);
    state.podcasts = state.podcasts.map((podcast) => (podcast.url === url ? next : podcast));
    drawPodcasts();
}
/** Read every podcast that is currently in the list. */
export function refreshAll() {
    return Promise.all(state.podcasts.map((podcast) => refreshPodcast(podcast.url))).then(() => undefined);
}
/** True while the podcast rows show up and down instead of information, refresh, and remove. */
let reordering = false;
/** Wire the heading control that arranges the podcasts. */
export function wirePodcastReorder() {
    document.querySelector("#reorderPodcasts")?.addEventListener("click", () => {
        reordering = !reordering;
        if (reordering) {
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
                when.textContent = summary;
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
            when.textContent = summary;
            heading.append(when);
        }
        text.append(mark, heading);
        const action = open ? "Fold" : "Open";
        text.setAttribute("aria-label", summary ? `${action} ${podcast.title}, ${summary}` : `${action} ${podcast.title}`);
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
function dropPodcast(url) {
    if (state.openPodcastUrl === url) {
        state.openPodcastUrl = "";
    }
    state.podcasts = state.podcasts.filter((item) => item.url !== url);
    forgetFeed(url);
    drawPodcasts();
}
/** The show's description under its name. A long one starts short, and more opens the rest. */
function appendAbout(text, description) {
    const about = aboutText(description);
    if (!about) {
        return;
    }
    const blurb = document.createElement("p");
    blurb.className = "subscribed-about";
    const preview = descriptionPreview(about);
    fillAbout(blurb, preview || description);
    text.append(blurb);
    if (!preview) {
        return;
    }
    const more = document.createElement("button");
    more.type = "button";
    more.className = "text-more";
    more.textContent = "more";
    more.setAttribute("aria-expanded", "false");
    more.addEventListener("click", () => {
        const open = more.getAttribute("aria-expanded") === "true";
        more.setAttribute("aria-expanded", open ? "false" : "true");
        more.textContent = open ? "more" : "less";
        fillAbout(blurb, open ? preview : description);
    });
    text.append(more);
}
/** Put a description into a row, with its addresses left as links. */
function fillAbout(blurb, value) {
    blurb.replaceChildren(descriptionFragment(value));
}
/** The Podcast tab lists the shows already subscribed. */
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
        const row = document.createElement("div");
        row.className = "subscribed-row";
        const text = document.createElement("div");
        text.className = "catalog-text";
        const name = document.createElement("span");
        name.className = "name";
        name.textContent = podcast.title;
        const detail = document.createElement("span");
        detail.className = "detail";
        detail.textContent = podcast.error || episodeSummary(podcast) || podcast.url;
        text.append(name, detail);
        appendAbout(text, podcast.description);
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
        row.append(text, refresh, remove);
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
    state.openPodcastUrl = state.openPodcastUrl === url ? "" : url;
    drawPodcasts();
}
/** One episode line: play, title, date, played mark, download box. */
function episodeRow(feedUrl, episode) {
    const row = document.createElement("div");
    row.className = "episode";
    if (state.played.has(episode.audioUrl)) {
        row.classList.add("played");
    }
    const play = document.createElement("button");
    play.type = "button";
    play.setAttribute("aria-label", `Play ${episode.title}`);
    const playingThis = state.track.kind === "episode" && state.track.url === episode.audioUrl && sounding(episode.audioUrl);
    paint(play, playingThis && !fading ? icons.pause : icons.play);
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
    meta.textContent = episodeProgress(at, episode.duration, when);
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
    const stored = state.downloaded.has(episode.audioUrl);
    const download = document.createElement("button");
    download.type = "button";
    download.className = stored ? "download stored" : "download";
    download.setAttribute("aria-label", stored ? `Remove download of ${episode.title}` : `Download ${episode.title}`);
    paint(download, stored ? icons.downloaded : icons.download);
    download.addEventListener("click", () => {
        note("Download is not part of this first step.");
    });
    actions.append(played, download);
    row.append(play, text, actions);
    return row;
}
/** Played time, the length, and the date, for one episode line. */
function episodeProgress(at, total, when) {
    const length = playedOf(at, total);
    return when ? `${length} · ${when}` : length;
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
        const next = episodeProgress(at, total, meta.dataset.when ?? "");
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
    await syncSharedFolder(true);
    const at = state.positions.get(episode.audioUrl) ?? 0;
    if (castView.connected && castView.url === episode.audioUrl && Math.abs(castView.currentTime - at) > 0.5) {
        castControl()?.seekTo(at);
    }
    else if (!castView.connected && player.duration > 0 && player.mediaUrl() === episode.audioUrl && Math.abs(player.currentTime - at) > 0.5) {
        player.seek(at);
    }
    state.track = { kind: "episode", url: episode.audioUrl, title: episode.title };
    try {
        if (!(await askCast(episode.audioUrl))) {
            await player.playEpisode(episode.audioUrl, state.positions.get(episode.audioUrl) ?? 0);
        }
        log("information", `Playing ${episode.title}.`);
        log("debug", episode.audioUrl);
    }
    catch {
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
