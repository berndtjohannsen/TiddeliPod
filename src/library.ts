import { note } from "./dom.js";
import { failureReason, log } from "./log.js";
import { emptyPodcast } from "./format.js";
import { state } from "./session.js";

/** One saved podcast. Played marks and positions stay with its feed address. */
interface RssFeed {
  type: "rss";
  url: string;
  playedEpisodes: string[];
  playbackPositions: Record<string, number>;
}

/** One saved channel. */
interface LiveFeed {
  type: "live";
  name: string;
  url: string;
  description: string;
}

type Feed = RssFeed | LiveFeed;

/** The starting list. A local server can also write this file. */
const libraryUrl = "tiddelipod.json";

/** The list this browser keeps. A refresh uses it, with or without a cloud. */
const storedKey = "tiddelipod-library";

/** Feeds last read from the file, in file order. */
let feeds: Feed[] = [];

/** Text that describes this list when the file is shared. Empty until it is set. */
let listDescription = "";

/** A later save is waiting for the one already being written. */
let writing = false;

/** The memory copy has changes the file does not have yet. */
let unsaved = false;

/** Slow position saves share one timer. */
let saveTimer = 0;

/** This tab has handed the player to another window and must not write over it. */
let parked = false;

/** Writes OneDrive or Dropbox when one is in use. Empty when that write worked or neither is connected. */
let publishShared: () => Promise<string> = async () => "";

/** The share code registers this. A page with no cloud leaves it unused. */
export function setSharedPublish(publish: () => Promise<string>): void {
  publishShared = publish;
}

/** True after this tab has given the list to the pop-out window. */
export function libraryParked(): boolean {
  return parked;
}

/** The shared file text. The same list the browser keeps, with positions and played marks. */
export function libraryFileText(): string {
  return `${JSON.stringify(libraryBody(), null, 2)}\n`;
}

/** Stop further saves. The window that was popped out owns the list now. */
export function parkLibrary(): void {
  parked = true;
  if (saveTimer) {
    window.clearTimeout(saveTimer);
    saveTimer = 0;
  }
}

/**
 * Fill the lists from this browser's saved copy.
 * The first visit reads tiddelipod.json and stores it. A refresh does not read the file again.
 */
export async function loadLibrary(): Promise<void> {
  const stored = readStoredLibrary();
  if (stored) {
    applyLibrary(stored);
    return;
  }
  const response = await fetch(libraryUrl, { cache: "no-store" });
  if (!response.ok) {
    throw new Error("The library file could not be read.");
  }
  applyLibrary(await response.json());
  storeLibrary();
}

/** Copy a library object into the lists, played marks, and positions. */
function applyLibrary(data: unknown): void {
  feeds = readFeeds(data);
  listDescription = readListDescription(data);
  state.channels = feeds.filter(isLive).map((feed) => ({
    name: feed.name,
    url: feed.url,
    description: feed.description,
  }));
  state.podcasts = feeds.filter(isRss).map((feed) => emptyPodcast(feed.url));
  state.played = new Set(feeds.filter(isRss).flatMap((feed) => feed.playedEpisodes));
  state.positions = new Map(
    feeds.filter(isRss).flatMap((feed) => Object.entries(feed.playbackPositions)),
  );
}

/** The current list for sharing: its description, podcasts, and channels, without played marks or positions. */
export function exportList(): { version: "1.0"; description: string; feeds: Array<{ type: "rss"; url: string } | { type: "live"; name: string; url: string; description: string }> } {
  return {
    version: "1.0",
    description: listDescription,
    feeds: feeds.map((feed) => {
      if (isRss(feed)) {
        return { type: "rss", url: feed.url };
      }
      return { type: "live", name: feed.name, url: feed.url, description: feed.description };
    }),
  };
}

/** Move a channel or a podcast one step among its own kind. The other kind stays where it is. */
export function moveFeed(kind: "live" | "rss", url: string, direction: -1 | 1): boolean {
  const shown = kind === "live" ? state.channels : state.podcasts;
  const index = shown.findIndex((item) => item.url === url);
  const next = index + direction;
  if (index < 0 || next < 0 || next >= shown.length) {
    return false;
  }
  const from = feeds.findIndex((feed) => feed.type === kind && feed.url === shown[index].url);
  const to = feeds.findIndex((feed) => feed.type === kind && feed.url === shown[next].url);
  if (from < 0 || to < 0) {
    return false;
  }
  swap(feeds, from, to);
  if (kind === "live") {
    swap(state.channels, index, next);
  } else {
    swap(state.podcasts, index, next);
  }
  void saveNow();
  return true;
}

/** Exchange two entries. */
function swap<T>(items: T[], index: number, next: number): void {
  const held = items[index];
  items[index] = items[next];
  items[next] = held;
}

/** Add a channel to the saved list. */
export function rememberChannel(name: string, url: string, description: string): void {
  feeds.push({ type: "live", name, url, description });
  void saveNow();
}

/** Add a podcast to the saved list. */
export function rememberPodcast(url: string): void {
  feeds.push({ type: "rss", url, playedEpisodes: [], playbackPositions: {} });
  void saveNow();
}

/** How many entries a loaded list added, and which new podcasts should be fetched. */
export interface ImportResult {
  added: number;
  addedPodcasts: number;
  addedChannels: number;
  skipped: number;
  podcasts: string[];
}

/**
 * Add podcasts and channels from a shared list.
 * An address already in the library is left as it is, including its played marks and positions.
 * Played marks and positions in the loaded list are not copied.
 * That list's own description is not copied either. This library keeps its description.
 */
export function importList(data: unknown): ImportResult {
  const incoming = readFeeds(data);
  if (incoming.length === 0) {
    throw new Error("That list has no podcasts or channels.");
  }
  const result: ImportResult = { added: 0, addedPodcasts: 0, addedChannels: 0, skipped: 0, podcasts: [] };
  for (const feed of incoming) {
    if (feeds.some((item) => item.url === feed.url)) {
      result.skipped += 1;
      continue;
    }
    if (isRss(feed)) {
      feeds.push({ type: "rss", url: feed.url, playedEpisodes: [], playbackPositions: {} });
      state.podcasts.push(emptyPodcast(feed.url));
      result.podcasts.push(feed.url);
      result.addedPodcasts += 1;
    } else {
      feeds.push({
        type: "live",
        name: feed.name,
        url: feed.url,
        description: feed.description,
      });
      state.channels.push({ name: feed.name, url: feed.url, description: feed.description });
      result.addedChannels += 1;
    }
    result.added += 1;
  }
  if (result.added > 0) {
    void saveNow();
  }
  return result;
}

/** Drop a channel or podcast, including its saved positions and played marks. */
export function forgetFeed(url: string): void {
  const feed = feeds.find((item) => item.url === url);
  if (feed && isRss(feed)) {
    for (const audioUrl of feed.playedEpisodes) {
      state.played.delete(audioUrl);
    }
    for (const audioUrl of Object.keys(feed.playbackPositions)) {
      state.positions.delete(audioUrl);
    }
  }
  feeds = feeds.filter((item) => item.url !== url);
  void saveNow();
}

/** Store or clear one episode's played mark, then save the list. */
export function rememberPlayed(feedUrl: string, audioUrl: string, played: boolean): void {
  const feed = feeds.find((item) => item.type === "rss" && item.url === feedUrl);
  if (!feed || !isRss(feed)) {
    return;
  }
  feed.playedEpisodes = feed.playedEpisodes.filter((item) => item !== audioUrl);
  if (played) {
    feed.playedEpisodes.push(audioUrl);
  }
  void saveNow();
}

/** Remember a moving playback position and write it after a short pause. */
export function notePosition(audioUrl: string, seconds: number): void {
  state.positions.set(audioUrl, seconds);
  if (!writePosition(audioUrl, seconds)) {
    return;
  }
  if (saveTimer) {
    return;
  }
  saveTimer = window.setTimeout(() => {
    saveTimer = 0;
    void saveNow();
  }, 10000);
}

/** Remember a position that should be written now, such as pause or seek. */
export function keepPosition(audioUrl: string, seconds: number): void {
  state.positions.set(audioUrl, seconds);
  writePosition(audioUrl, seconds);
  void saveNow();
}

/** Save the list if the page is closing before the slow save runs. */
export function watchLibrary(): void {
  window.addEventListener("pagehide", () => {
    if (parked) {
      return;
    }
    if (saveTimer) {
      window.clearTimeout(saveTimer);
      saveTimer = 0;
      unsaved = true;
    }
    if (!unsaved) {
      return;
    }
    unsaved = false;
    storeLibrary();
    void fetch(libraryUrl, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(libraryBody()),
      keepalive: true,
    });
    void publishShared();
  });
}

/**
 * Take a shared file as this player's list.
 * Podcasts that are still in the list keep the episodes already fetched.
 * Returns true when a podcast was added or removed, so those feeds can be read.
 */
export function adoptSharedFile(data: unknown): boolean {
  const next = readFeeds(data);
  const nextPodcasts = next.filter(isRss).map((feed) => feed.url);
  const previousPodcasts = feeds.filter(isRss).map((feed) => feed.url);
  const podcastsChanged = nextPodcasts.join("\n") !== previousPodcasts.join("\n");
  const kept = new Map(state.podcasts.map((podcast) => [podcast.url, podcast]));
  listDescription = readListDescription(data);
  feeds = next;
  state.channels = next.filter(isLive).map((feed) => ({
    name: feed.name,
    url: feed.url,
    description: feed.description,
  }));
  state.podcasts = next.filter(isRss).map((feed) => kept.get(feed.url) ?? emptyPodcast(feed.url));
  state.played = new Set(next.filter(isRss).flatMap((feed) => feed.playedEpisodes));
  state.positions = new Map(
    next.filter(isRss).flatMap((feed) => Object.entries(feed.playbackPositions)),
  );
  if (state.openPodcastUrl !== "" && !state.podcasts.some((podcast) => podcast.url === state.openPodcastUrl)) {
    state.openPodcastUrl = "";
  }
  libraryStoreDetail();
  void writeLibraryFile();
  return podcastsChanged;
}

/** Store a whole-second position on the podcast that owns the episode. */
function writePosition(audioUrl: string, seconds: number): boolean {
  const feed = feedForEpisode(audioUrl);
  if (!feed) {
    return false;
  }
  const whole = Math.max(0, Math.floor(seconds));
  if (feed.playbackPositions[audioUrl] === whole) {
    return false;
  }
  feed.playbackPositions[audioUrl] = whole;
  unsaved = true;
  return true;
}

/** The podcast feed whose episodes, positions, or played marks include this audio. */
function feedForEpisode(audioUrl: string): RssFeed | undefined {
  const owner = state.podcasts.find((podcast) =>
    podcast.episodes.some((episode) => episode.audioUrl === audioUrl)
  );
  const found = feeds.find((feed) => {
    if (!isRss(feed)) {
      return false;
    }
    if (owner) {
      return feed.url === owner.url;
    }
    return Object.prototype.hasOwnProperty.call(feed.playbackPositions, audioUrl)
      || feed.playedEpisodes.includes(audioUrl);
  });
  return found && isRss(found) ? found : undefined;
}

/** Write the memory copy. A save that starts while one is running waits for it. */
async function saveNow(): Promise<void> {
  if (parked) {
    return;
  }
  unsaved = true;
  if (saveTimer) {
    window.clearTimeout(saveTimer);
    saveTimer = 0;
  }
  if (writing) {
    return;
  }
  writing = true;
  try {
    while (unsaved) {
      unsaved = false;
      const stored = libraryStoreDetail();
      const written = await writeLibraryFile();
      const shared = await publishShared();
      if (stored && written && shared) {
        log("debug", stored);
        log("debug", written);
        log("debug", shared);
        note("Could not save the list.");
        break;
      }
    }
  } finally {
    writing = false;
    if (unsaved && !parked) {
      void saveNow();
    }
  }
}

/** The saved list from this browser, or nothing when there is no usable copy. */
function readStoredLibrary(): unknown | null {
  try {
    const raw = localStorage.getItem(storedKey);
    if (raw === null) {
      return null;
    }
    const data: unknown = JSON.parse(raw);
    readFeeds(data);
    return data;
  } catch {
    return null;
  }
}

/** Remember the list in this browser. An empty list is kept, so a refresh does not restore the file. */
function storeLibrary(): boolean {
  return libraryStoreDetail() === "";
}

/** Empty when the browser kept the list. Otherwise the reason, for the debug log. */
function libraryStoreDetail(): string {
  try {
    localStorage.setItem(storedKey, JSON.stringify(libraryBody()));
    return "";
  } catch (error) {
    return `The browser store refused the list. ${failureReason(error)}`;
  }
}

/**
 * Empty when a server accepted the file. Otherwise the reason.
 * A public page has no such server. That is quiet unless the browser copy also failed.
 */
async function writeLibraryFile(): Promise<string> {
  try {
    const response = await fetch(libraryUrl, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(libraryBody()),
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      return `The list file replied ${response.status}.`;
    }
    if (!isRecord(body) || body.ok !== true) {
      return "The list file did not accept the list.";
    }
    return "";
  } catch (error) {
    return `The list file was not reached. ${failureReason(error)}`;
  }
}

/** The file body: list version, its description, and the feeds. */
function libraryBody(): { version: "1.0"; description: string; feeds: Feed[] } {
  return { version: "1.0", description: listDescription, feeds };
}

/** The list description, or nothing when the file has no usable one. */
function readListDescription(data: unknown): string {
  if (!isRecord(data) || typeof data.description !== "string") {
    return "";
  }
  return data.description.trim();
}

/** Feeds from a library file. Entries that are not a channel or a podcast are skipped. */
function readFeeds(data: unknown): Feed[] {
  if (!isRecord(data) || !Array.isArray(data.feeds)) {
    throw new Error("The library file could not be read.");
  }
  const next: Feed[] = [];
  for (const item of data.feeds) {
    const feed = readFeed(item);
    if (feed && !next.some((known) => known.url === feed.url)) {
      next.push(feed);
    }
  }
  return next;
}

/** One feed entry, or nothing when the entry is not usable. */
function readFeed(item: unknown): Feed | null {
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
function readUrls(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string" && item !== "");
}

/** Whole-second positions from the file. */
function readPositions(value: unknown): Record<string, number> {
  if (!isRecord(value)) {
    return {};
  }
  const positions: Record<string, number> = {};
  for (const [url, seconds] of Object.entries(value)) {
    if (url !== "" && typeof seconds === "number" && Number.isFinite(seconds) && seconds >= 0) {
      positions[url] = Math.floor(seconds);
    }
  }
  return positions;
}

function isRss(feed: Feed): feed is RssFeed {
  return feed.type === "rss";
}

function isLive(feed: Feed): feed is LiveFeed {
  return feed.type === "live";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
