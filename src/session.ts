import type { Player } from "./player.js";
import type { Channel, Podcast, Track } from "./types.js";

/** Session state for the browser main screen. The lists are filled from tiddelipod.json. */
export interface State {
  channels: Channel[];
  podcasts: Podcast[];
  track: Track;
  positions: Map<string, number>;
  played: Set<string>;
  seeking: boolean;
  /** Podcast whose episodes are open. Empty when every list is folded. */
  openPodcastUrl: string;
  /** Episode audio URLs stored on this device. This step never fills the set. */
  downloaded: Set<string>;
}

export const state: State = {
  channels: [],
  podcasts: [],
  track: { kind: "none" },
  positions: new Map(),
  played: new Set(),
  seeking: false,
  openPodcastUrl: "",
  downloaded: new Set(),
};

/** The audio element wrapper. Set once when the page starts. */
export let player: Player;

/** Remember the player created at startup. */
export function setPlayer(next: Player): void {
  player = next;
}

/** Seconds for one rewind or fast-forward jump, until general settings exist. */
export const jumpSeconds = 10;
