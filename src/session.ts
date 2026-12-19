import { log } from "./log.js";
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
  /** Episode or channel just chosen, until its sound starts. Empty when nothing is starting. */
  waitingUrl: string;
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
  waitingUrl: "",
};

/** Counts play requests so a newer choice replaces one that has not started. */
let playSerial = 0;

/** The chosen address shows a waiting mark until this start is replaced or finishes. */
export function armWaiting(url: string): number {
  playSerial += 1;
  state.waitingUrl = url;
  return playSerial;
}

/** True when no later play has been chosen. */
export function waitingStill(serial: number): boolean {
  return serial === playSerial;
}

/** Remove the waiting mark for the start that is still current. */
export function clearWaiting(serial: number): void {
  if (serial === playSerial) {
    state.waitingUrl = "";
  }
}

/** The audio element wrapper. Set once when the page starts. */
export let player: Player;

/** Remember the player created at startup. */
export function setPlayer(next: Player): void {
  player = next;
}

/** Seconds for one rewind or fast-forward jump, until general settings exist. */
export const jumpSeconds = 10;

/** Playback preferences for this browser. Volume and speed stay here. */
const settingsKey = "tiddelipod-settings";

/** The shared choices file, kept beside tiddelipod.json. The list file does not contain it. */
export const configFileName = "tiddelipod-config.json";

/** This copy's proxy address. Empty until proxy.json has been read. */
const proxyConfigUrl = "proxy.json";

/** The temporary proxy shipped with this copy. A saved address replaces it. */
let shippedProxy = "";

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
  /** Dark background for this device. It is not shared. */
  dark: boolean;
}

/** First-visit volume, used when defaults.json cannot be read. */
const defaultVolume = 0.5;

/** The starting choices for a new browser. defaults.json replaces these when it can be read. */
const defaultsUrl = "defaults.json";

/** Built-in start. A readable defaults.json replaces the fields it contains. */
let shippedDefaults: DeviceSettings = {
  volume: defaultVolume,
  speed: 1,
  continueNext: false,
  feedProxy: "",
  dark: false,
};

/** First visit: the shipped choices. A saved choice on this device replaces them. */
function defaultSettings(): DeviceSettings {
  return { ...shippedDefaults };
}

/** Read the starting choices shipped with this copy. A missing or bad file keeps the built-in start. */
export async function readDefaultConfig(): Promise<void> {
  try {
    const response = await fetch(defaultsUrl, { cache: "no-store" });
    if (!response.ok) {
      return;
    }
    const data: unknown = await response.json();
    if (typeof data !== "object" || data === null) {
      return;
    }
    const record = data as { volume?: unknown; speed?: unknown; continueNext?: unknown; dark?: unknown };
    if (typeof record.volume === "number" && Number.isFinite(record.volume)) {
      shippedDefaults.volume = Math.min(1, Math.max(0, record.volume));
    }
    if (typeof record.speed === "number" && speedChoices.includes(record.speed)) {
      shippedDefaults.speed = record.speed;
    }
    if (typeof record.continueNext === "boolean") {
      shippedDefaults.continueNext = record.continueNext;
    }
    if (typeof record.dark === "boolean") {
      shippedDefaults.dark = record.dark;
    }
  } catch {
    /* The built-in start remains. */
  }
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

/** True while the speaker button has silenced playback. A refresh clears it. */
let muted = false;

/** The level mute puts back. A drag down to zero keeps the level from before that drag. */
let audible = defaultVolume;

/** Whether the speaker button is silencing playback. */
export function isMuted(): boolean {
  return muted;
}

/** The level a second press of the speaker restores. */
export function audibleLevel(): number {
  return audible > 0 ? audible : defaultVolume;
}

/** Remember a level that can be heard, so mute can bring that level back. */
export function noteAudible(level: number): void {
  if (level > 0) {
    audible = Math.min(1, level);
  }
}

/** Silence or restore. This does not change the saved volume by itself. */
export function setMuted(on: boolean): void {
  muted = on;
}

/** The level to send to the speakers. Mute is zero and leaves the saved volume alone. */
export function heardLevel(): number {
  return muted ? 0 : device.volume;
}

/** Keep a playback speed the control offers. */
export function rememberSpeed(rate: number): void {
  if (!speedChoices.includes(rate)) {
    return;
  }
  remember({ speed: rate });
}

/** Keep whether the next episode starts when this one ends, and share that choice. */
export function rememberContinue(next: boolean): void {
  if (device.continueNext === next) {
    return;
  }
  remember({ continueNext: next });
  void publishSharedConfig();
}

/** Use the dark background, or the light one. Kept on this device only. */
export function applyDarkTheme(on: boolean): void {
  document.documentElement.classList.toggle("dark", on);
}

/** Keep the dark theme for the next visit. */
export function rememberDark(on: boolean): void {
  if (device.dark === on) {
    return;
  }
  remember({ dark: on });
  applyDarkTheme(on);
}

/** Read the proxy address shipped with this copy. A missing file leaves it unset. */
export async function readShippedProxy(): Promise<void> {
  try {
    const response = await fetch(proxyConfigUrl, { cache: "no-store" });
    if (!response.ok) {
      return;
    }
    const data: unknown = await response.json();
    if (typeof data !== "object" || data === null || !("url" in data)) {
      return;
    }
    const url = (data as { url: unknown }).url;
    if (typeof url !== "string") {
      return;
    }
    const trimmed = url.trim();
    shippedProxy = trimmed === "" || httpAddress(trimmed) ? trimmed : "";
  } catch {
    shippedProxy = "";
  }
}

/** The address a blocked feed is sent to. A saved address wins. Otherwise this copy's proxy. */
export function feedProxyPrefix(): string {
  const chosen = device.feedProxy.trim();
  return chosen || shippedProxy;
}

/** The proxy address shipped with this copy, shown when no replacement is saved. */
export function shippedFeedProxy(): string {
  return shippedProxy;
}

/** Keep the feed proxy address. Empty is allowed. Anything else must be http or https. */
export function rememberFeedProxy(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed !== "" && !httpAddress(trimmed)) {
    return false;
  }
  if (device.feedProxy === trimmed) {
    return true;
  }
  remember({ feedProxy: trimmed });
  void publishSharedConfig();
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
    const record = data as { volume?: unknown; speed?: unknown; continueNext?: unknown; feedProxy?: unknown; dark?: unknown };
    const volume = typeof record.volume === "number" && Number.isFinite(record.volume)
      ? Math.min(1, Math.max(0, record.volume))
      : defaults.volume;
    const speed = typeof record.speed === "number" && speedChoices.includes(record.speed) ? record.speed : defaults.speed;
    const continueNext = typeof record.continueNext === "boolean" ? record.continueNext : defaults.continueNext;
    const proxyText = typeof record.feedProxy === "string" ? record.feedProxy.trim() : "";
    const feedProxy = proxyText === "" || httpAddress(proxyText) ? proxyText : defaults.feedProxy;
    const dark = typeof record.dark === "boolean" ? record.dark : defaults.dark;
    return { volume, speed, continueNext, feedProxy, dark };
  } catch {
    return defaults;
  }
}

/** What the connected Chromecast device is doing. The laptop player stays separate. */
export const castView = {
  connected: false,
  /** The name the user gave the device. Empty when none is connected. */
  device: "",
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

/** Writes the shared choices when a cloud is in use. */
let publishSharedConfig: () => Promise<void> = async () => {};

/** Told when a newer choices file has been taken into this player. */
let configApplied: () => void = () => {};

/** True after an unreadable choices file has been reported. */
let configNoted = false;

/** The share code registers this. A page with no cloud leaves it unused. */
export function setSharedConfigPublish(publish: () => Promise<void>): void {
  publishSharedConfig = publish;
}

/** Redraw the choices after a shared file replaces them. */
export function setSharedConfigApplied(handler: () => void): void {
  configApplied = handler;
}

/** The choices file text. Volume and speed are not in it. */
export function configFileText(): string {
  return `${JSON.stringify({
    version: "1.0",
    continueNext: device.continueNext,
    feedProxy: device.feedProxy,
  }, null, 2)}\n`;
}

/**
 * Take the choices file when it is newer, or write this player's choices when it is missing or older.
 * A user change passes forceWrite, so that save is the last one.
 * Playback does not delay this file.
 */
export async function reconcileSharedConfig(
  read: () => Promise<{ text: string; modified: number } | null>,
  write: () => Promise<number>,
  seenKey: string,
  forceWrite = false,
): Promise<void> {
  if (forceWrite) {
    const modified = await write();
    rememberConfigSeen(seenKey, modified);
    log("debug", "Wrote the shared choices.");
    return;
  }
  const found = await read();
  const seen = configSeen(seenKey);
  if (!found) {
    const modified = await write();
    rememberConfigSeen(seenKey, modified);
    log("information", "The shared choices were written.");
    return;
  }
  if (seen === 0 || found.modified > seen) {
    if (!applySharedConfig(found.text)) {
      if (!configNoted) {
        configNoted = true;
        log("information", "The shared choices could not be read.");
      }
      return;
    }
    rememberConfigSeen(seenKey, found.modified);
    log("information", "The shared choices were updated.");
    return;
  }
  if (found.modified < seen || !configMatches(found.text)) {
    const modified = await write();
    rememberConfigSeen(seenKey, modified);
    log("debug", "Wrote the shared choices.");
  }
}

/** Copy continue-next and the feed proxy from the choices file. Volume and speed stay. */
function applySharedConfig(text: string): boolean {
  const parsed = parseSharedConfig(text);
  if (!parsed) {
    return false;
  }
  device = { ...device, continueNext: parsed.continueNext, feedProxy: parsed.feedProxy };
  writeDeviceSettings();
  configApplied();
  return true;
}

/** True when the file already has the choices this player would write. */
function configMatches(text: string): boolean {
  const parsed = parseSharedConfig(text);
  return parsed !== null && parsed.continueNext === device.continueNext && parsed.feedProxy === device.feedProxy;
}

/** The shared choices in a file, or nothing when it is not that file. A missing field keeps the local choice. */
function parseSharedConfig(text: string): { continueNext: boolean; feedProxy: string } | null {
  try {
    const data: unknown = JSON.parse(text);
    if (typeof data !== "object" || data === null) {
      return null;
    }
    const record = data as { continueNext?: unknown; feedProxy?: unknown };
    const hasContinue = typeof record.continueNext === "boolean";
    const hasProxy = typeof record.feedProxy === "string";
    if (!hasContinue && !hasProxy) {
      return null;
    }
    let feedProxy = device.feedProxy;
    if (hasProxy) {
      const proxy = (record.feedProxy as string).trim();
      if (proxy !== "" && !httpAddress(proxy)) {
        return null;
      }
      feedProxy = proxy;
    }
    return {
      continueNext: hasContinue ? record.continueNext as boolean : device.continueNext,
      feedProxy,
    };
  } catch {
    return null;
  }
}

/** The date of the choices file last accepted or written for this store. */
function configSeen(seenKey: string): number {
  const raw = localStorage.getItem(seenKey);
  const parsed = raw === null ? 0 : Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/** Remember the choices file's own date. */
function rememberConfigSeen(seenKey: string, modified: number): void {
  if (modified > 0) {
    localStorage.setItem(seenKey, String(modified));
    return;
  }
  localStorage.removeItem(seenKey);
}
