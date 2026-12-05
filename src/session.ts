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

interface DeviceSettings {
  volume: number;
  speed: number;
}

let device: DeviceSettings = { volume: 1, speed: 1 };

/** Volume and speed last chosen here. The first visit uses full volume and normal speed. */
export function readDeviceSettings(): DeviceSettings {
  device = loadDeviceSettings();
  return device;
}

/** Keep the volume for the next visit. */
export function rememberVolume(level: number): void {
  if (!Number.isFinite(level)) {
    return;
  }
  device = { volume: Math.min(1, Math.max(0, level)), speed: device.speed };
  writeDeviceSettings();
}

/** Keep a playback speed the control offers. */
export function rememberSpeed(rate: number): void {
  if (!speedChoices.includes(rate)) {
    return;
  }
  device = { volume: device.volume, speed: rate };
  writeDeviceSettings();
}

/** Stored volume and speed, or the defaults when nothing usable is stored. */
function loadDeviceSettings(): DeviceSettings {
  try {
    const raw = localStorage.getItem(settingsKey);
    if (raw === null) {
      return { volume: 1, speed: 1 };
    }
    const data: unknown = JSON.parse(raw);
    if (typeof data !== "object" || data === null) {
      return { volume: 1, speed: 1 };
    }
    const record = data as { volume?: unknown; speed?: unknown };
    const volume = typeof record.volume === "number" && Number.isFinite(record.volume)
      ? Math.min(1, Math.max(0, record.volume))
      : 1;
    const speed = typeof record.speed === "number" && speedChoices.includes(record.speed) ? record.speed : 1;
    return { volume, speed };
  } catch {
    return { volume: 1, speed: 1 };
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
