/** Reading podcast feeds, and remembering which episodes are new. Drawing stays in podcasts.ts. */
import { failureReason, log } from "./log.js";
import { emptyPodcast, hostOf } from "./format.js";
import { parseRss } from "./rss.js";
import { feedProxyPrefix, state } from "./session.js";
import type { Podcast } from "./types.js";

/** The publisher answered with an error, so the proxy is not asked. */
function publisherRefused(status: number): Error {
  const error = new Error(`The publisher replied ${status}.`);
  error.name = "PublisherStatus";
  return error;
}

/** Feed text from the publisher, or from the proxy when the browser blocks the publisher. */
async function readFeed(url: string): Promise<{ xml: string; throughProxy: boolean }> {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw publisherRefused(response.status);
    }
    return { xml: await response.text(), throughProxy: false };
  } catch (error) {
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
export async function loadPodcast(url: string): Promise<Podcast> {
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
  } catch (error) {
    log("information", `Could not read ${url}.`);
    const publisher = error instanceof Error && error.name === "PublisherStatus" ? error.message : "";
    log("debug", publisher !== "" ? publisher : `The browser could not read ${url}. ${failureReason(error)}`);
    return {
      ...emptyPodcast(url),
      error: "This browser cannot read this feed yet.",
    };
  }
}

/** How many podcast waits are open. The mark stays while any of them is open. */
let podcastWaits = 0;
/** Shows the mark only when a wait lasts longer than a moment. */
let podcastWaitTimer = 0;

/** Put the waiting ring beside Podcasts, or take it away. */
function showPodcastWait(show: boolean): void {
  const mark = document.querySelector<HTMLElement>("#podcastWait");
  const section = document.querySelector<HTMLElement>(".list-section[aria-label='Podcasts']");
  if (mark) {
    mark.hidden = !show;
  }
  if (section) {
    section.setAttribute("aria-busy", show ? "true" : "false");
  }
}

/** Start a podcast wait. A short wait never shows the mark. */
export function beginPodcastWait(): void {
  podcastWaits += 1;
  if (podcastWaits !== 1) {
    return;
  }
  podcastWaitTimer = window.setTimeout(() => {
    showPodcastWait(true);
  }, 400);
}

/** End one podcast wait. The mark leaves when none remain. */
export function endPodcastWait(): void {
  podcastWaits = Math.max(0, podcastWaits - 1);
  if (podcastWaits > 0) {
    return;
  }
  window.clearTimeout(podcastWaitTimer);
  showPodcastWait(false);
}

/** Episode addresses from the last successful read, and those that arrived later. Kept on this device. */
const seenKey = "tiddelipod-seen";

/** What this device remembers about each podcast feed. */
interface SeenStore {
  known: Record<string, string[]>;
  fresh: Record<string, string[]>;
}

/** Read once, then kept in memory and written back after each change. */
let seen: SeenStore = readSeen();

/** Load the remembered episode addresses. A bad value starts empty. */
function readSeen(): SeenStore {
  try {
    const raw = localStorage.getItem(seenKey);
    if (!raw) {
      return { known: {}, fresh: {} };
    }
    const data: unknown = JSON.parse(raw);
    if (typeof data !== "object" || data === null) {
      return { known: {}, fresh: {} };
    }
    const record = data as { known?: unknown; fresh?: unknown };
    return { known: readUrlMap(record.known), fresh: readUrlMap(record.fresh) };
  } catch {
    return { known: {}, fresh: {} };
  }
}

/** Keep only a map of podcast address to episode addresses. */
function readUrlMap(value: unknown): Record<string, string[]> {
  if (typeof value !== "object" || value === null) {
    return {};
  }
  const next: Record<string, string[]> = {};
  for (const [url, list] of Object.entries(value)) {
    if (!Array.isArray(list) || list.some((item) => typeof item !== "string")) {
      continue;
    }
    next[url] = list;
  }
  return next;
}

/** Write the remembered addresses. A full store leaves the marks for this visit only. */
function writeSeen(): void {
  try {
    localStorage.setItem(seenKey, JSON.stringify(seen));
  } catch {
    log("information", "The new-episode marks could not be kept on this device.");
  }
}

/** Drop remembered addresses for podcasts that are no longer in the list. */
export function pruneSeen(): void {
  const live = new Set(state.podcasts.map((podcast) => podcast.url));
  let changed = false;
  for (const url of Object.keys(seen.known)) {
    if (!live.has(url)) {
      delete seen.known[url];
      changed = true;
    }
  }
  for (const url of Object.keys(seen.fresh)) {
    if (!live.has(url)) {
      delete seen.fresh[url];
      changed = true;
    }
  }
  if (changed) {
    writeSeen();
  }
}

/**
 * Remember this read.
 * The first successful read only stores the addresses. A later read marks addresses that were not there.
 */
export function noteFresh(podcast: Podcast): void {
  const urls = podcast.episodes.map((episode) => episode.audioUrl);
  const previous = seen.known[podcast.url];
  if (!previous) {
    seen.known[podcast.url] = urls;
    writeSeen();
    return;
  }
  const known = new Set(previous);
  const present = new Set(urls);
  const fresh = new Set((seen.fresh[podcast.url] ?? []).filter((url) => present.has(url)));
  for (const url of urls) {
    if (!known.has(url)) {
      fresh.add(url);
    }
  }
  if (fresh.size === 0) {
    delete seen.fresh[podcast.url];
  } else {
    seen.fresh[podcast.url] = [...fresh];
  }
  seen.known[podcast.url] = urls;
  writeSeen();
}

/** True when this episode arrived after the previous read and has not been opened yet. */
export function episodeIsFresh(feedUrl: string, audioUrl: string): boolean {
  return (seen.fresh[feedUrl] ?? []).includes(audioUrl);
}

/** True when this podcast has an episode that has not been opened yet. */
export function podcastIsFresh(feedUrl: string): boolean {
  return (seen.fresh[feedUrl] ?? []).length > 0;
}

/** The user has opened the podcast, so its new marks can leave. */
export function clearFresh(feedUrl: string): void {
  if (!seen.fresh[feedUrl]) {
    return;
  }
  delete seen.fresh[feedUrl];
  writeSeen();
}

/** Forget the remembered episodes when the podcast leaves the list. */
export function forgetSeen(feedUrl: string): void {
  if (!seen.known[feedUrl] && !seen.fresh[feedUrl]) {
    return;
  }
  delete seen.known[feedUrl];
  delete seen.fresh[feedUrl];
  writeSeen();
}
