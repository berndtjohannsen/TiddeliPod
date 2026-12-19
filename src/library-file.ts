/** Reading a TiddeliPod list file. Saving and the live list stay in library.ts. */

/** One saved podcast. Played marks and positions stay with its feed address. */
export interface RssFeed {
  type: "rss";
  url: string;
  playedEpisodes: string[];
  playbackPositions: Record<string, number>;
}

/** One saved channel. */
export interface LiveFeed {
  type: "live";
  name: string;
  url: string;
  description: string;
}

export type Feed = RssFeed | LiveFeed;

/** The episode or channel the player is aimed at. Saved so another device can show the same choice. */
export interface NowPlaying {
  kind: "live" | "episode";
  url: string;
  title: string;
}

/** The list description, or nothing when the file has no usable one. */
export function readListDescription(data: unknown): string {
  if (!isRecord(data) || typeof data.description !== "string") {
    return "";
  }
  return data.description.trim();
}

/** The saved play choice. A missing or broken field means nothing is chosen. */
export function readNowPlaying(data: unknown): NowPlaying | null {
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
export function readFeeds(data: unknown): Feed[] {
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

export function isRss(feed: Feed): feed is RssFeed {
  return feed.type === "rss";
}

export function isLive(feed: Feed): feed is LiveFeed {
  return feed.type === "live";
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
