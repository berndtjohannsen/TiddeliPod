/** A live audio channel shown on the main screen. */
export interface Channel {
  name: string;
  url: string;
  description: string;
}

/** One episode parsed from a podcast feed. */
export interface Episode {
  title: string;
  audioUrl: string;
  published: string;
  /** Length in seconds. Zero when the feed does not say. */
  duration: number;
  /** The episode text from the feed. Empty when the feed has none. */
  description: string;
  /** The episode page. Empty when the feed has none. */
  link: string;
}

/** A podcast after a fetch attempt. */
export interface Podcast {
  url: string;
  title: string;
  description: string;
  link: string;
  episodes: Episode[];
  error: string;
}

/** What the transport controls are currently aimed at. */
export type Track =
  | { kind: "none" }
  | { kind: "live"; url: string; title: string }
  | { kind: "episode"; url: string; title: string };
