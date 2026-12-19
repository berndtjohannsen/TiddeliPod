/** Reading a TiddeliPod list file. Saving and the live list stay in library.ts. */
/** The list description, or nothing when the file has no usable one. */
export function readListDescription(data) {
    if (!isRecord(data) || typeof data.description !== "string") {
        return "";
    }
    return data.description.trim();
}
/** The saved play choice. A missing or broken field means nothing is chosen. */
export function readNowPlaying(data) {
    if (!isRecord(data) || !isRecord(data.nowPlaying)) {
        return null;
    }
    const kind = data.nowPlaying.kind;
    const url = data.nowPlaying.url;
    const title = data.nowPlaying.title;
    if ((kind !== "live" && kind !== "episode") || typeof url !== "string" || url === "") {
        return null;
    }
    return {
        kind,
        url,
        title: typeof title === "string" && title !== "" ? title : url,
    };
}
/** Feeds from a library file. Entries that are not a channel or a podcast are skipped. */
export function readFeeds(data) {
    if (!isRecord(data) || !Array.isArray(data.feeds)) {
        throw new Error("The library file could not be read.");
    }
    const next = [];
    for (const item of data.feeds) {
        const feed = readFeed(item);
        if (feed && !next.some((known) => known.url === feed.url)) {
            next.push(feed);
        }
    }
    return next;
}
/** One feed entry, or nothing when the entry is not usable. */
function readFeed(item) {
    if (!isRecord(item) || typeof item.url !== "string" || item.url === "") {
        return null;
    }
    if (item.type === "live") {
        const name = typeof item.name === "string" && item.name !== "" ? item.name : item.url;
        const description = typeof item.description === "string" ? item.description : "";
        return { type: "live", name, url: item.url, description };
    }
    if (item.type === "rss") {
        return {
            type: "rss",
            url: item.url,
            playedEpisodes: readUrls(item.playedEpisodes),
            playbackPositions: readPositions(item.playbackPositions),
        };
    }
    return null;
}
/** Episode addresses from a played list. */
function readUrls(value) {
    if (!Array.isArray(value)) {
        return [];
    }
    return value.filter((item) => typeof item === "string" && item !== "");
}
/** Whole-second positions from the file. */
function readPositions(value) {
    if (!isRecord(value)) {
        return {};
    }
    const positions = {};
    for (const [url, seconds] of Object.entries(value)) {
        if (url !== "" && typeof seconds === "number" && Number.isFinite(seconds) && seconds >= 0) {
            positions[url] = Math.floor(seconds);
        }
    }
    return positions;
}
export function isRss(feed) {
    return feed.type === "rss";
}
export function isLive(feed) {
    return feed.type === "live";
}
export function isRecord(value) {
    return typeof value === "object" && value !== null;
}
