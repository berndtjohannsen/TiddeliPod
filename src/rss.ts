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

/** The show's own description. Some feeds only fill the iTunes summary. */
function channelText(channel: Element | null): string {
  return text(channel, "description") || text(channel, "itunes\\:summary");
}

/** The episode text. The longer notes come first when the feed has them. */
function itemText(item: Element): string {
  return text(item, "content\\:encoded") || text(item, "description") || text(item, "itunes\\:summary");
}

/** Seconds from an itunes duration. Feeds use a number, mm:ss, or hh:mm:ss. */
function durationSeconds(raw: string): number {
  const value = raw.trim();
  if (value === "") {
    return 0;
  }
  if (/^\d+(\.\d+)?$/.test(value)) {
    return Math.floor(Number(value));
  }
  const parts = value.split(":");
  if (parts.length < 2 || parts.length > 3) {
    return 0;
  }
  const numbers = parts.map((part) => Number(part));
  if (numbers.some((part) => !Number.isFinite(part) || part < 0)) {
    return 0;
  }
  const [hours, minutes, seconds] = parts.length === 3 ? numbers : [0, numbers[0], numbers[1]];
  return Math.floor(hours * 3600 + minutes * 60 + seconds);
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
    const duration = text(item, "itunes\\:duration") || text(item, "duration");
    episodes.push({
      title: text(item, "title") || "Untitled",
      audioUrl,
      published: text(item, "pubDate"),
      duration: durationSeconds(duration),
      description: itemText(item),
      link: text(item, "link"),
    });
  }

  return {
    title: text(channel, "title"),
    description: channelText(channel),
    link: text(channel, "link"),
    episodes,
  };
}
