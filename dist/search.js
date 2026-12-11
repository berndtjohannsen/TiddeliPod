import { showAbout } from "./dialogs.js";
import { note, paint, setLine } from "./dom.js";
import { emptyPodcast, httpUrl, published } from "./format.js";
import { icons } from "./icons.js";
import { failureReason, log } from "./log.js";
import { rememberPodcast } from "./library.js";
import { drawPodcasts, dropPodcast, refreshPodcast } from "./podcasts.js";
import { state } from "./session.js";
/** A newer search replaces an older one that is still waiting. */
let searchTicket = 0;
/** Show or clear the message under the add form. */
export function setAddError(message) {
    setLine("#addError", message);
}
/** The podcast button searches a name and adds an address. */
export function syncPodcastAction() {
    const button = document.querySelector("#addSave");
    if (!button) {
        return;
    }
    if (!podcastTabOpen()) {
        button.textContent = "Add";
        return;
    }
    const raw = document.querySelector("#addRss")?.value.trim() ?? "";
    const choice = searchChoice();
    const browse = raw === "" && (choice.country !== "" || choice.topic !== "");
    button.textContent = browse || (raw !== "" && !httpUrl(raw)) ? "Search" : "Add";
}
/** Hide the podcast search list. */
export function clearPodcastResults() {
    searchTicket += 1;
    const list = document.querySelector("#podcastResults");
    if (!list) {
        return;
    }
    list.replaceChildren();
    list.hidden = true;
}
/** The Apple store and the topic chosen for the next search. Empty means no limit. */
export function searchChoice() {
    const country = document.querySelector("#searchLanguage")?.value ?? "";
    const topic = document.querySelector("#searchTopic")?.value ?? "";
    return { country, topic };
}
/** Add one podcast address. An address already listed is kept. */
export function addPodcast(url, name = "") {
    if (state.podcasts.some((podcast) => podcast.url === url)) {
        setAddError("That podcast is already in the list.");
        return false;
    }
    state.podcasts.push(emptyPodcast(url));
    rememberPodcast(url);
    drawPodcasts();
    setAddError("");
    note(name ? `Added ${name}.` : "Added the podcast.");
    void refreshPodcast(url);
    return true;
}
/** Search again when a filter changes. An address is left as it is. */
export function researchPodcasts() {
    syncPodcastAction();
    if (!podcastTabOpen()) {
        return;
    }
    const raw = document.querySelector("#addRss")?.value.trim() ?? "";
    if (httpUrl(raw)) {
        return;
    }
    if (raw) {
        void searchPodcasts(raw);
        return;
    }
    const choice = searchChoice();
    if (choice.country !== "" || choice.topic !== "") {
        void browsePodcasts();
        return;
    }
    clearPodcastResults();
    setAddError("");
}
/** Show the waiting row and take a ticket so an older search cannot draw over a newer one. */
function beginSearch() {
    const ticket = ++searchTicket;
    setAddError("");
    const list = document.querySelector("#podcastResults");
    if (list) {
        list.replaceChildren();
        list.hidden = false;
        const waiting = document.createElement("p");
        waiting.className = "feed-error";
        waiting.textContent = "Searching…";
        list.append(waiting);
    }
    return ticket;
}
/** Search by name and list shows the user can add. */
export async function searchPodcasts(name) {
    const ticket = beginSearch();
    const choice = searchChoice();
    let hits = [];
    let found = 0;
    log("debug", `Search for ${name}. Language ${choice.country || "any"}. Topic ${choice.topic || "any"}.`);
    try {
        const params = new URLSearchParams({
            term: name,
            entity: "podcast",
            limit: choice.topic ? "100" : "25",
        });
        if (choice.country) {
            params.set("country", choice.country);
        }
        const response = await fetch(`https://itunes.apple.com/search?${params}`);
        if (!response.ok) {
            throw new Error(`The search replied ${response.status}.`);
        }
        const read = readPodcastHits(await response.json());
        found = read.length;
        hits = choice.topic ? read.filter((hit) => hit.genreIds.includes(choice.topic)) : read;
    }
    catch (error) {
        if (!searchCurrent(ticket)) {
            return;
        }
        log("information", "The search could not be completed.");
        log("debug", `Search for ${name} failed. ${failureReason(error)}`);
        clearPodcastResults();
        setAddError("The search could not be completed.");
        return;
    }
    if (!searchCurrent(ticket)) {
        return;
    }
    if (hits.length === 0) {
        log("debug", `Search for ${name} found nothing.`);
        clearPodcastResults();
        setAddError(choice.topic && found > 0 ? "No podcasts in that topic." : "No podcasts found with that name.");
        return;
    }
    log("debug", `Search for ${name} found ${hits.length}.`);
    renderPodcastHits(hits);
}
/** Popular shows for a store, and for a topic in that store. Any language uses the US store. */
export async function browsePodcasts() {
    const ticket = beginSearch();
    const choice = searchChoice();
    const store = choice.country || "us";
    log("debug", `Popular podcasts. Language ${store}. Topic ${choice.topic || "any"}.`);
    let hits = [];
    try {
        const genre = choice.topic ? `/genre=${encodeURIComponent(choice.topic)}` : "";
        const chart = await fetch(`https://itunes.apple.com/${encodeURIComponent(store)}/rss/toppodcasts/limit=25${genre}/json`);
        if (!chart.ok) {
            throw new Error(`The search replied ${chart.status}.`);
        }
        const ids = readChartIds(await chart.json());
        if (ids.length > 0) {
            const lookup = await fetch(`https://itunes.apple.com/lookup?id=${ids.join(",")}`);
            if (!lookup.ok) {
                throw new Error(`The search replied ${lookup.status}.`);
            }
            const byId = new Map(readPodcastHits(await lookup.json()).map((hit) => [hit.appleId, hit]));
            hits = ids.flatMap((id) => {
                const hit = byId.get(id);
                return hit ? [hit] : [];
            });
        }
    }
    catch (error) {
        if (!searchCurrent(ticket)) {
            return;
        }
        log("information", "The search could not be completed.");
        log("debug", `Popular podcasts failed. ${failureReason(error)}`);
        clearPodcastResults();
        setAddError("The search could not be completed.");
        return;
    }
    if (!searchCurrent(ticket)) {
        return;
    }
    if (hits.length === 0) {
        log("debug", "Popular podcasts found nothing.");
        clearPodcastResults();
        setAddError(choice.topic ? "No podcasts in that topic." : "No popular podcasts for that language.");
        return;
    }
    log("debug", `Popular podcasts found ${hits.length}.`);
    renderPodcastHits(hits);
}
/** True while this search is still the latest one and the Podcast tab is open. */
function searchCurrent(ticket) {
    return ticket === searchTicket && podcastTabOpen();
}
/** The Podcast tab is the one that shows search results. */
function podcastTabOpen() {
    return document.querySelector("#kindPodcast")?.getAttribute("aria-pressed") === "true";
}
/** Shows from an iTunes search response, keeping those that have a feed. */
function readPodcastHits(data) {
    if (typeof data !== "object" || data === null || !("results" in data)) {
        return [];
    }
    const results = data.results;
    if (!Array.isArray(results)) {
        return [];
    }
    const hits = [];
    for (const item of results) {
        if (typeof item !== "object" || item === null) {
            continue;
        }
        const record = item;
        const feedUrl = typeof record.feedUrl === "string" ? httpUrl(record.feedUrl) : "";
        const name = typeof record.collectionName === "string" ? record.collectionName.trim() : "";
        if (!feedUrl || !name || hits.some((hit) => hit.feedUrl === feedUrl)) {
            continue;
        }
        const artist = typeof record.artistName === "string" ? record.artistName.trim() : "";
        const episodes = typeof record.trackCount === "number" ? record.trackCount : 0;
        const updated = typeof record.releaseDate === "string" ? published(record.releaseDate) : "";
        const genreIds = Array.isArray(record.genreIds)
            ? record.genreIds.filter((id) => typeof id === "string")
            : [];
        const appleId = typeof record.collectionId === "number" ? String(record.collectionId) : "";
        hits.push({ name, artist, feedUrl, episodes, updated, genreIds, appleId });
    }
    return hits;
}
/** Apple ids from a top-podcasts chart, in chart order. */
function readChartIds(data) {
    if (typeof data !== "object" || data === null || !("feed" in data)) {
        return [];
    }
    const feed = data.feed;
    if (typeof feed !== "object" || feed === null || !("entry" in feed)) {
        return [];
    }
    const entry = feed.entry;
    const entries = Array.isArray(entry) ? entry : [entry];
    const ids = [];
    for (const item of entries) {
        if (typeof item !== "object" || item === null || !("id" in item)) {
            continue;
        }
        const id = item.id;
        if (typeof id !== "object" || id === null || !("attributes" in id)) {
            continue;
        }
        const attributes = id.attributes;
        if (typeof attributes !== "object" || attributes === null) {
            continue;
        }
        const appleId = attributes["im:id"];
        if (typeof appleId === "string" && appleId !== "" && !ids.includes(appleId)) {
            ids.push(appleId);
        }
    }
    return ids;
}
/** Artist, length, and date, for the row and for the information panel. */
function hitDetail(hit) {
    const count = hit.episodes === 1 ? "1 episode" : hit.episodes > 0 ? `${hit.episodes} episodes` : "";
    return [hit.artist, count, hit.updated].filter((part) => part !== "").join("\n");
}
/** Draw the search hits. A check adds the feed. Clearing it removes that show. */
function renderPodcastHits(hits) {
    const list = document.querySelector("#podcastResults");
    if (!list) {
        return;
    }
    list.replaceChildren();
    list.hidden = false;
    for (const hit of hits) {
        const listed = state.podcasts.some((podcast) => podcast.url === hit.feedUrl);
        const row = document.createElement("label");
        row.className = "catalog-row";
        const text = document.createElement("span");
        text.className = "catalog-text";
        const name = document.createElement("span");
        name.className = "name";
        name.textContent = hit.name;
        text.append(name);
        const about = hitDetail(hit);
        if (about) {
            const detail = document.createElement("span");
            detail.className = "detail";
            detail.textContent = about.replaceAll("\n", " · ");
            text.append(detail);
        }
        const info = document.createElement("button");
        info.type = "button";
        info.setAttribute("aria-label", `About ${hit.name}`);
        paint(info, icons.info);
        info.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            showAbout(hit.name, about, hit.feedUrl);
        });
        const box = document.createElement("input");
        box.type = "checkbox";
        box.checked = listed;
        box.setAttribute("aria-label", hit.name);
        box.addEventListener("change", () => {
            if (box.checked) {
                if (!addPodcast(hit.feedUrl, hit.name)) {
                    box.checked = false;
                }
                return;
            }
            dropPodcast(hit.feedUrl);
            note(`Removed ${hit.name}.`);
        });
        row.append(text, info, box);
        list.append(row);
    }
}
