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

/** Playback preferences for this browser. They are not part of the shared list. */
const settingsKey = "tiddelipod-settings";

/** Speeds the control offers. Anything else is ignored. */
const speedChoices = [0.75, 1, 1.25, 1.5, 2];

/**
 * Choices kept in this browser. A new choice is a field here, a default below,
 * and one line in the loader. A save writes the whole object.
 */
interface DeviceSettings {
  volume: number;
  speed: number;
  /** When an episode ends, start the following one in that podcast. */
  continueNext: boolean;
  /** Start of a feed-proxy address. Empty means feeds are read directly. */
  feedProxy: string;
}

/** First visit: full volume, normal speed, and stop at the end of an episode. */
function defaultSettings(): DeviceSettings {
  return { volume: 1, speed: 1, continueNext: false, feedProxy: "" };
}

let device: DeviceSettings = defaultSettings();

/** Choices last saved here. A missing choice uses its default. */
export function readDeviceSettings(): DeviceSettings {
  device = loadDeviceSettings();
  return device;
}

/** Keep one or more choices. The others stay as they are. */
function remember(patch: Partial<DeviceSettings>): void {
  device = { ...device, ...patch };
  writeDeviceSettings();
}

/** Keep the volume for the next visit. */
export function rememberVolume(level: number): void {
  if (!Number.isFinite(level)) {
    return;
  }
  remember({ volume: Math.min(1, Math.max(0, level)) });
}

/** Keep a playback speed the control offers. */
export function rememberSpeed(rate: number): void {
  if (!speedChoices.includes(rate)) {
    return;
  }
  remember({ speed: rate });
}

/** Keep whether the next episode starts when this one ends. */
export function rememberContinue(next: boolean): void {
  remember({ continueNext: next });
}

/** Keep the feed proxy address. Empty is allowed. Anything else must be http or https. */
export function rememberFeedProxy(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed !== "" && !httpAddress(trimmed)) {
    return false;
  }
  remember({ feedProxy: trimmed });
  return true;
}

/** True when the text is an http or https address. */
function httpAddress(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/** Stored choices, or the defaults when nothing usable is stored. */
function loadDeviceSettings(): DeviceSettings {
  const defaults = defaultSettings();
  try {
    const raw = localStorage.getItem(settingsKey);
    if (raw === null) {
      return defaults;
    }
    const data: unknown = JSON.parse(raw);
    if (typeof data !== "object" || data === null) {
      return defaults;
    }
    const record = data as { volume?: unknown; speed?: unknown; continueNext?: unknown; feedProxy?: unknown };
    const volume = typeof record.volume === "number" && Number.isFinite(record.volume)
      ? Math.min(1, Math.max(0, record.volume))
      : defaults.volume;
    const speed = typeof record.speed === "number" && speedChoices.includes(record.speed) ? record.speed : defaults.speed;
    const continueNext = typeof record.continueNext === "boolean" ? record.continueNext : defaults.continueNext;
    const proxyText = typeof record.feedProxy === "string" ? record.feedProxy.trim() : "";
    const feedProxy = proxyText === "" || httpAddress(proxyText) ? proxyText : defaults.feedProxy;
    return { volume, speed, continueNext, feedProxy };
  } catch {
    return defaults;
  }
}

/** What the connected Chromecast device is doing. The laptop player stays separate. */
export const castView = {
  connected: false,
  url: "",
  paused: true,
  currentTime: 0,
  duration: 0,
};

/** Commands for the connected device. Absent until the Cast sender is ready. */
export interface CastControl {
  stop: () => void;
  hold: () => void;
  toggle: () => void;
  seekBy: (seconds: number) => void;
  seekTo: (seconds: number) => void;
  setVolume: (level: number) => void;
  setSpeed: (rate: number) => void;
}

/** The Chromecast code registers this when the sender is ready. */
let castCommands: CastControl | null = null;

/** Remember the commands for a connected device. */
export function setCastControl(next: CastControl): void {
  castCommands = next;
}

/** Commands for the device, or nothing when no device is connected. */
export function castControl(): CastControl | null {
  return castView.connected ? castCommands : null;
}

/** True while sleep is turning the volume down. The play control then brings it back. */
export let fading = false;

/** Sleep sets this as the fade starts and ends. */
export function setFading(next: boolean): void {
  fading = next;
}

/** Ends a sleep fade. Sleep registers this. Nothing, until then. */
let endFade: () => void = () => {};

/** Sleep uses this so play and a new channel can leave the fade. */
export function setFadeRelease(release: () => void): void {
  endFade = release;
}

/** Bring the chosen volume back when sleep is fading. Other times this does nothing. */
export function releaseFade(): void {
  endFade();
}

/** True when this address is sounding here or on the Chromecast device. */
export function sounding(url: string): boolean {
  if (castView.connected && castView.url === url && !castView.paused) {
    return true;
  }
  return state.track.kind !== "none" && state.track.url === url && !player.paused;
}

/** Offers the next choice to Chromecast when a device is connected. Registered at startup. */
let castOffer: (url: string) => Promise<boolean> = async () => false;

/** The Chromecast code registers this when the icon is available. */
export function setCastOffer(offer: (url: string) => Promise<boolean>): void {
  castOffer = offer;
}

/** True when Chromecast took this address, so the laptop should stay quiet. */
export function askCast(url: string): Promise<boolean> {
  return castOffer(url);
}

/** Remember the preferences. The controls still work for this visit when storage is unavailable. */
function writeDeviceSettings(): void {
  try {
    localStorage.setItem(settingsKey, JSON.stringify(device));
  } catch {
    // A full browser store should not stop playback.
  }
}
