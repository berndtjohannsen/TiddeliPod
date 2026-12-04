/** The site name, used until the feed title arrives. */
export function hostOf(url) {
    try {
        return new URL(url).hostname;
    }
    catch {
        return url;
    }
}
/** A podcast row before its feed has been read. */
export function emptyPodcast(url) {
    return {
        url,
        title: hostOf(url),
        description: "",
        link: "",
        episodes: [],
        error: "",
    };
}
/** Clock time for the position line. */
export function clock(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) {
        return "0:00";
    }
    const whole = Math.floor(seconds);
    const hours = Math.floor(whole / 3600);
    const minutes = Math.floor((whole % 3600) / 60);
    const secs = whole % 60;
    const minSec = `${minutes}:${secs.toString().padStart(2, "0")}`;
    return hours > 0 ? `${hours}:${minutes.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}` : minSec;
}
/** A publication date, or nothing if the feed date cannot be read. */
export function published(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return "";
    }
    return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}
/** The publication date of the newest episode, or nothing if none can be read. */
function latestEpisodeDate(podcast) {
    let latest = Number.NEGATIVE_INFINITY;
    let label = "";
    for (const episode of podcast.episodes) {
        const time = new Date(episode.published).getTime();
        if (Number.isNaN(time) || time < latest) {
            continue;
        }
        latest = time;
        label = published(episode.published);
    }
    return label;
}
/** Count and newest date for a podcast headline, or nothing when there are no episodes. */
export function episodeSummary(podcast) {
    const count = podcast.episodes.length;
    if (count === 0) {
        return "";
    }
    const noun = count === 1 ? "episode" : "episodes";
    const when = latestEpisodeDate(podcast);
    return when ? `${count} ${noun} - ${when}` : `${count} ${noun}`;
}
/** An http or https address, or nothing when the text is not one. */
export function httpUrl(raw) {
    try {
        const url = new URL(raw.trim());
        if (url.protocol !== "http:" && url.protocol !== "https:") {
            return "";
        }
        return url.href;
    }
    catch {
        return "";
    }
}
/** Turn a feed description into readable text. Feeds often store HTML. */
export function readableDescription(value) {
    const trimmed = value.trim();
    if (!trimmed) {
        return "No description.";
    }
    if (!trimmed.includes("<")) {
        return trimmed;
    }
    const doc = new DOMParser().parseFromString(trimmed, "text/html");
    doc.querySelectorAll("br").forEach((item) => item.replaceWith("\n"));
    const blocks = [...doc.body.children].filter((item) => item.tagName === "P" || item.tagName === "LI" || item.tagName === "DIV");
    const parts = (blocks.length > 0 ? blocks : [doc.body])
        .map((item) => (item.textContent ?? "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim())
        .filter((item) => item.length > 0);
    return parts.join("\n\n") || "No description.";
}
