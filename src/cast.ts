/** Chromecast through Google's sender. The device is chosen first. TiddeliPod stays the control. */
import { drawChannels } from "./channels.js";
import { note } from "./dom.js";
import { failureReason, log } from "./log.js";
import { keepPosition, notePosition } from "./library.js";
import { drawPodcasts, paintEpisodeProgress } from "./podcasts.js";
import { heardLevel, player, readDeviceSettings, setCastControl, setCastOffer, state, castView } from "./session.js";
import { syncTransport } from "./transport.js";

/** The sender framework, narrowed to the calls this player uses. */
interface CastContext {
  setOptions: (options: { receiverApplicationId: string; autoJoinPolicy: string }) => void;
  getCurrentSession: () => CastSession | null;
  requestSession: () => Promise<unknown>;
  addEventListener: (type: string, handler: (event: { sessionState: string }) => void) => void;
}

/** One connected device. */
interface CastSession {
  loadMedia: (request: CastLoadRequest) => Promise<unknown>;
  getMediaSession: () => { media?: { contentId?: string } } | null;
  getCastDevice: () => { friendlyName?: string } | null;
  endSession: (stopCasting: boolean) => void;
}

/** A load sent to Google's player on the device. */
interface CastLoadRequest {
  autoplay: boolean;
  currentTime: number;
  playbackRate: number;
}

/** The media description Google's player accepts. */
interface CastMediaInfo {
  streamType: string;
  metadata: { title: string };
}

/** The remote player mirror. */
interface RemotePlayer {
  isConnected: boolean;
  isMediaLoaded: boolean;
  isPaused: boolean;
  currentTime: number;
  duration: number;
  volumeLevel: number;
  playbackRate: number;
  mediaInfo: { contentId?: string } | null;
}

/** Commands on that mirror. setPlaybackRate exists on current senders. */
interface RemoteController {
  playOrPause: () => void;
  seek: () => void;
  stop: () => void;
  setVolumeLevel: () => void;
  setPlaybackRate?: () => void;
  addEventListener: (type: string, handler: () => void) => void;
}

/** Pieces of the loaded sender this file touches. */
interface Sender {
  framework: {
    CastContext: { getInstance: () => CastContext };
    CastContextEventType: { SESSION_STATE_CHANGED: string };
    SessionState: { SESSION_STARTED: string; SESSION_RESUMED: string; SESSION_ENDED: string };
    RemotePlayer: new () => RemotePlayer;
    RemotePlayerController: new (player: RemotePlayer) => RemoteController;
    RemotePlayerEventType: { ANY_CHANGE: string };
  };
  chrome: {
    media: {
      DEFAULT_MEDIA_RECEIVER_APP_ID: string;
      MediaInfo: new (url: string, contentType: string) => CastMediaInfo;
      LoadRequest: new (info: CastMediaInfo) => CastLoadRequest;
      StreamType: { LIVE: string; BUFFERED: string };
      MusicTrackMediaMetadata: new () => { title: string };
    };
    AutoJoinPolicy: { PAGE_SCOPED: string };
  };
}

/** Set once the sender has started. */
let remotePlayer: RemotePlayer | null = null;
let remoteController: RemoteController | null = null;
let senderReady = false;

/** The sender objects, once the page script has loaded them. */
function sender(): Sender | null {
  const host = window as unknown as {
    cast?: Sender["framework"] extends infer F ? { framework: F } : never;
    chrome?: { cast?: Sender["chrome"] };
  };
  const framework = host.cast?.framework;
  const chromeCast = host.chrome?.cast;
  if (!framework?.CastContext || !chromeCast?.media) {
    return null;
  }
  return { framework: framework as Sender["framework"], chrome: chromeCast };
}

/** A content type the device can play, guessed from the address. */
function contentType(url: string): string {
  const path = url.split("?")[0].toLowerCase();
  if (path.endsWith(".m3u8")) {
    return "application/vnd.apple.mpegurl";
  }
  if (path.endsWith(".mp4") || path.endsWith(".m4a")) {
    return "audio/mp4";
  }
  if (path.endsWith(".ogg") || path.endsWith(".oga")) {
    return "audio/ogg";
  }
  if (path.endsWith(".aac") || path.includes("-aac") || path.includes("/aac/")) {
    return "audio/aac";
  }
  return "audio/mpeg";
}

/** Copy the device's player into the transport. Lists redraw only when play or the item changes. */
function mirrorRemote(): void {
  const remote = remotePlayer;
  if (!remote) {
    return;
  }
  const wasPaused = castView.paused;
  const wasUrl = castView.url;
  castView.connected = remote.isConnected;
  castView.paused = !remote.isMediaLoaded || remote.isPaused;
  castView.currentTime = remote.currentTime || 0;
  castView.duration = Number.isFinite(remote.duration) ? remote.duration : 0;
  castView.url = remote.isMediaLoaded ? remote.mediaInfo?.contentId ?? "" : "";
  if (state.track.kind === "episode" && castView.url === state.track.url) {
    notePosition(state.track.url, castView.currentTime);
  }
  syncTransport();
  paintEpisodeProgress();
  if (wasPaused !== castView.paused || wasUrl !== castView.url) {
    drawChannels();
    drawPodcasts();
  }
}

/** Quiet the phone or computer so only the Chromecast device is heard. */
function holdLocal(): void {
  if (state.track.kind === "episode") {
    keepPosition(state.track.url, player.currentTime);
    player.pause();
    syncTransport();
    drawPodcasts();
    return;
  }
  if (state.track.kind === "live") {
    player.pause();
    syncTransport();
    drawChannels();
  }
}

/** Send one address to the connected device. */
async function loadOnCast(url: string, title: string, live: boolean, offset: number): Promise<boolean> {
  const api = sender();
  const session = api?.framework.CastContext.getInstance().getCurrentSession();
  if (!api || !session) {
    return false;
  }
  const info = new api.chrome.media.MediaInfo(url, contentType(url));
  info.streamType = live ? api.chrome.media.StreamType.LIVE : api.chrome.media.StreamType.BUFFERED;
  const metadata = new api.chrome.media.MusicTrackMediaMetadata();
  metadata.title = title;
  info.metadata = metadata;
  const request = new api.chrome.media.LoadRequest(info);
  request.autoplay = true;
  request.currentTime = live ? 0 : offset;
  request.playbackRate = live ? 1 : readDeviceSettings().speed;
  log("debug", `Sending ${url} to Chromecast.`);
  try {
    await session.loadMedia(request);
  } catch (error) {
    log("debug", `Chromecast refused ${url}. ${failureReason(error)}`);
    note("Could not play this on Chromecast.");
    return true;
  }
  holdLocal();
  note(playingThrough());
  mirrorRemote();
  return true;
}

/** The device name, or Chromecast when the session did not give one. */
function castLabel(): string {
  return castView.device === "" ? "Chromecast" : castView.device;
}

/** The line that names the device the sound is coming from. */
function playingThrough(): string {
  return `Playing through ${castLabel()}.`;
}

/** The name the user gave the connected device. Empty when the session has none. */
function readCastDevice(): string {
  const api = sender();
  const device = api?.framework.CastContext.getInstance().getCurrentSession()?.getCastDevice();
  const raw = typeof device?.friendlyName === "string" ? device.friendlyName : "";
  if (raw === "") {
    return "";
  }
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return raw.trim();
  }
}

/** Send the chosen item when a device is already connected. */
async function offerCast(url: string): Promise<boolean> {
  if (!castView.connected || !url) {
    return false;
  }
  if (castView.url === url) {
    if (castView.paused) {
      remoteController?.playOrPause();
    }
    holdLocal();
    return true;
  }
  const title = state.track.kind === "none" ? "" : state.track.title;
  const live = state.track.kind === "live";
  const offset = live ? 0 : state.positions.get(url) ?? 0;
  return loadOnCast(url, title, live, offset);
}

/** Mark the icon while a device is connected. The icon itself stays on screen. */
function paintChromecast(): void {
  const button = document.querySelector<HTMLButtonElement>("#chromecast");
  if (!button) {
    return;
  }
  const on = castView.connected;
  const line = document.querySelector<HTMLElement>("#castDevice");
  button.setAttribute("aria-pressed", on ? "true" : "false");
  button.setAttribute("aria-label", on ? `Playing through ${castLabel()}` : "Play through Chromecast");
  if (line) {
    line.hidden = !on;
    line.textContent = on ? playingThrough() : "";
  }
}

/** A device was chosen. Move sound that is already playing, otherwise wait for a choice. */
function onConnected(): void {
  castView.connected = true;
  castView.device = readCastDevice();
  const level = heardLevel();
  if (remotePlayer && remoteController) {
    remotePlayer.volumeLevel = level;
    try {
      remoteController.setVolumeLevel();
    } catch {
      // The device can connect before it accepts a volume change.
    }
  }
  paintChromecast();
  if ((state.track.kind === "live" || state.track.kind === "episode") && !player.paused) {
    void offerCast(state.track.url);
    return;
  }
  note(castView.device === ""
    ? "Chromecast is ready. Choose a channel or an episode."
    : `${castView.device} is ready. Choose a channel or an episode.`);
  syncTransport();
}

/** The device dropped. Playback here does not resume by itself. */
function onDisconnected(): void {
  castView.connected = false;
  castView.device = "";
  castView.url = "";
  castView.paused = true;
  castView.currentTime = 0;
  castView.duration = 0;
  note("Chromecast disconnected.");
  paintChromecast();
  syncTransport();
  drawChannels();
  drawPodcasts();
}

/** Start the sender once, then follow the device from TiddeliPod's controls. */
function startFramework(): void {
  if (senderReady) {
    return;
  }
  const api = sender();
  if (!api) {
    return;
  }
  senderReady = true;
  const context = api.framework.CastContext.getInstance();
  context.setOptions({
    receiverApplicationId: api.chrome.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
    autoJoinPolicy: api.chrome.AutoJoinPolicy.PAGE_SCOPED,
  });
  remotePlayer = new api.framework.RemotePlayer();
  remoteController = new api.framework.RemotePlayerController(remotePlayer);
  const remote = remotePlayer;
  const controller = remoteController;
  controller.addEventListener(api.framework.RemotePlayerEventType.ANY_CHANGE, mirrorRemote);
  context.addEventListener(api.framework.CastContextEventType.SESSION_STATE_CHANGED, (event) => {
    const states = api.framework.SessionState;
    if (event.sessionState === states.SESSION_STARTED || event.sessionState === states.SESSION_RESUMED) {
      onConnected();
      return;
    }
    if (event.sessionState === states.SESSION_ENDED) {
      onDisconnected();
    }
  });
  setCastControl({
    stop: () => {
      if (remote.isMediaLoaded) {
        controller.stop();
      }
      castView.url = "";
      castView.paused = true;
    },
    hold: () => {
      if (remote.isMediaLoaded && !remote.isPaused) {
        controller.playOrPause();
      }
    },
    toggle: () => {
      if (remote.isMediaLoaded) {
        controller.playOrPause();
      }
    },
    seekBy: (seconds) => {
      const duration = Number.isFinite(remote.duration) ? remote.duration : 0;
      const next = Math.max(0, remote.currentTime + seconds);
      remote.currentTime = duration > 0 ? Math.min(duration, next) : next;
      controller.seek();
      if (state.track.kind === "episode") {
        keepPosition(state.track.url, remote.currentTime);
      }
    },
    seekTo: (seconds) => {
      remote.currentTime = Math.max(0, seconds);
      controller.seek();
      if (state.track.kind === "episode") {
        keepPosition(state.track.url, remote.currentTime);
      }
    },
    setVolume: (level) => {
      remote.volumeLevel = level;
      controller.setVolumeLevel();
    },
    setSpeed: (rate) => {
      remote.playbackRate = rate;
      controller.setPlaybackRate?.();
    },
  });
  setCastOffer(offerCast);
}

/** Open the device list, or disconnect when a device is already chosen. */
async function castNow(): Promise<void> {
  const api = sender();
  if (!api) {
    log("debug", "Cast sender is missing.");
    note("Chromecast is not available in this browser.");
    return;
  }
  startFramework();
  const context = api.framework.CastContext.getInstance();
  const session = context.getCurrentSession();
  if (session) {
    session.endSession(true);
    return;
  }
  try {
    await context.requestSession();
  } catch (error) {
    const reason = failureReason(error);
    if (reason.toLowerCase() === "cancel") {
      log("debug", "Chromecast list was closed.");
      return;
    }
    log("debug", `Chromecast list failed. ${reason}`);
    note("No Chromecast was found.");
  }
}

/** Keep the Chromecast icon visible. Google's own button hides until a device is already found. */
export function wireChromecast(): void {
  const button = document.querySelector<HTMLButtonElement>("#chromecast");
  if (!button) {
    return;
  }
  button.addEventListener("click", () => {
    void castNow();
  });
  const ready = (): void => {
    const available = (window as unknown as { __castApiAvailable?: boolean }).__castApiAvailable;
    if (available === false) {
      button.hidden = true;
      return;
    }
    if (available === true) {
      startFramework();
      button.hidden = false;
      paintChromecast();
    }
  };
  document.addEventListener("tiddelipod-cast", ready);
  if (typeof (window as unknown as { __castApiAvailable?: boolean }).__castApiAvailable === "boolean") {
    ready();
  }
}
