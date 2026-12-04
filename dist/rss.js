/** Read one text node, trimmed. */
function text(parent, selector) {
    return parent?.querySelector(selector)?.textContent?.trim() ?? "";
}
/** Turn an RSS document into episodes. Items without audio are skipped. */
export function parseRss(xml) {
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    if (doc.querySelector("parsererror")) {
        throw new Error("The feed is not valid RSS.");
    }
    const channel = doc.querySelector("channel");
    const episodes = [];
    for (const item of doc.querySelectorAll("item")) {
        const audioUrl = item.querySelector("enclosure")?.getAttribute("url") ?? "";
        if (!audioUrl) {
            continue;
        }
        episodes.push({
            title: text(item, "title") || "Untitled",
            audioUrl,
            published: text(item, "pubDate"),
        });
    }
    return {
        title: text(channel, "title"),
        description: text(channel, "description"),
        link: text(channel, "link"),
        episodes,
    };
}
