import type { Episode } from "./types.js";

/** A podcast feed reduced to what the main screen shows. */
export interface ParsedFeed {
  title: string;
  description: string;
  link: string;
  episodes: Episode[];
}

/** Read one text node, trimmed. */
function text(parent: Element | null, selector: string): string {
  return parent?.querySelector(selector)?.textContent?.trim() ?? "";
}

/** Turn an RSS document into episodes. Items without audio are skipped. */
export function parseRss(xml: string): ParsedFeed {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) {
    throw new Error("The feed is not valid RSS.");
  }

  const channel = doc.querySelector("channel");
  const episodes: Episode[] = [];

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
