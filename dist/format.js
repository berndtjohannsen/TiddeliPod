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
/** Played time and, when the feed gives one, the episode length. 1:03/30:00. */
export function playedOf(at, total) {
    const played = clock(at);
    return total > 0 ? `${played}/${clock(total)}` : played;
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
/** The description as text with its http and https addresses kept as links. */
export function descriptionFragment(value) {
    const fragment = document.createDocumentFragment();
    const trimmed = value.trim();
    if (!trimmed) {
        return fragment;
    }
    if (!trimmed.includes("<")) {
        fragment.append(linkedText(trimmed));
        return fragment;
    }
    const doc = new DOMParser().parseFromString(trimmed, "text/html");
    const blocks = [...doc.body.children].filter((item) => item.tagName === "P" || item.tagName === "LI" || item.tagName === "DIV");
    const sources = blocks.length > 0 ? blocks : [doc.body];
    let started = false;
    for (const block of sources) {
        const piece = document.createDocumentFragment();
        appendLinked(piece, block);
        if (!(piece.textContent ?? "").trim()) {
            continue;
        }
        if (started) {
            fragment.append("\n\n");
        }
        started = true;
        fragment.append(piece);
    }
    return fragment;
}
/** One http or https address. Anything else stays ordinary text. */
function textLink(href, label) {
    const link = document.createElement("a");
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = label;
    return link;
}
/** Copy text and turn bare addresses into links. */
function linkedText(text) {
    const fragment = document.createDocumentFragment();
    const pattern = /https?:\/\/[^\s<>"']+/g;
    let last = 0;
    for (const match of text.matchAll(pattern)) {
        const start = match.index ?? 0;
        const raw = match[0];
        const href = raw.replace(/[),.;:!?]+$/u, "");
        if (start > last) {
            fragment.append(text.slice(last, start));
        }
        const address = httpUrl(href);
        if (address) {
            fragment.append(textLink(address, href));
            fragment.append(raw.slice(href.length));
        }
        else {
            fragment.append(raw);
        }
        last = start + raw.length;
    }
    if (last < text.length) {
        fragment.append(text.slice(last));
    }
    return fragment;
}
/** Copy one HTML node. A real link stays a link. Other markup becomes text. */
function appendLinked(fragment, node) {
    if (node.nodeType === Node.TEXT_NODE) {
        fragment.append(linkedText(node.textContent ?? ""));
        return;
    }
    if (!(node instanceof HTMLElement)) {
        return;
    }
    if (node.tagName === "BR") {
        fragment.append("\n");
        return;
    }
    if (node.tagName === "A") {
        const href = httpUrl(node.getAttribute("href") ?? "");
        const label = (node.textContent ?? "").replace(/\s+/g, " ").trim();
        if (href) {
            fragment.append(textLink(href, label || href));
            return;
        }
    }
    for (const child of node.childNodes) {
        appendLinked(fragment, child);
    }
}
/** The feed description as readable text, or nothing when the feed has none. */
export function aboutText(value) {
    const text = readableDescription(value);
    return text === "No description." ? "" : text;
}
/** An address the help page may open. Other schemes stay ordinary text. */
function helpHref(raw) {
    const value = raw.trim();
    if (value.startsWith("http://") || value.startsWith("https://")) {
        return httpUrl(value);
    }
    if (value === "" || value.startsWith("//") || /^[a-z][a-z0-9+.-]*:/i.test(value)) {
        return "";
    }
    return value;
}
/** Copy help text. Bold and links become marks. Everything else stays text. */
function appendHelpText(parent, text) {
    const pattern = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)]+)\)/g;
    let last = 0;
    for (const match of text.matchAll(pattern)) {
        const start = match.index ?? 0;
        if (start > last) {
            parent.append(text.slice(last, start));
        }
        if (match[1]) {
            const strong = document.createElement("strong");
            strong.textContent = match[1];
            parent.append(strong);
        }
        else {
            const href = helpHref(match[3] ?? "");
            const label = match[2] ?? "";
            if (href) {
                parent.append(textLink(href, label || href));
            }
            else {
                parent.append(match[0]);
            }
        }
        last = start + match[0].length;
    }
    if (last < text.length) {
        parent.append(text.slice(last));
    }
}
/** Turn the help file into headings, paragraphs, and lists. */
export function renderHelp(markdown) {
    const fragment = document.createDocumentFragment();
    const lines = markdown.replace(/\r\n/g, "\n").split("\n");
    let paragraph = [];
    let list = null;
    const flushParagraph = () => {
        if (paragraph.length === 0) {
            return;
        }
        const block = document.createElement("p");
        appendHelpText(block, paragraph.join(" "));
        fragment.append(block);
        paragraph = [];
    };
    const flushList = () => {
        list = null;
    };
    for (const raw of lines) {
        const line = raw.trim();
        if (line === "") {
            flushParagraph();
            flushList();
            continue;
        }
        const heading = /^(#{1,3})\s+(.+)$/.exec(line);
        if (heading) {
            flushParagraph();
            flushList();
            const level = heading[1].length === 1 ? "h3" : "h4";
            const title = document.createElement(level);
            appendHelpText(title, heading[2]);
            fragment.append(title);
            continue;
        }
        const bullet = /^[-*]\s+(.+)$/.exec(line);
        const numbered = /^\d+\.\s+(.+)$/.exec(line);
        if (bullet || numbered) {
            flushParagraph();
            const tag = bullet ? "ul" : "ol";
            if (!list || list.tagName.toLowerCase() !== tag) {
                list = document.createElement(tag);
                fragment.append(list);
            }
            const item = document.createElement("li");
            appendHelpText(item, (bullet ?? numbered)?.[1] ?? "");
            list.append(item);
            continue;
        }
        flushList();
        paragraph.push(line);
    }
    flushParagraph();
    return fragment;
}
/** The opening of a long description. Empty when the whole text already fits. */
export function descriptionPreview(value, limit = 160) {
    const flat = value.replace(/\s+/g, " ").trim();
    if (flat.length <= limit) {
        return "";
    }
    let cut = flat.lastIndexOf(" ", limit);
    if (cut < Math.floor(limit * 0.6)) {
        cut = limit;
    }
    return `${flat.slice(0, cut).trimEnd()}…`;
}
