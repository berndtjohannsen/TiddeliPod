import { clock } from "./format.js";
import { icons, skipIcon } from "./icons.js";
import { keepPosition } from "./library.js";
import { iconButton, paint, paintRange, setDisabled } from "./dom.js";
import { armWaiting, castControl, castView, fading, jumpSeconds, player, sounding, state, waitingStill } from "./session.js";
import type { Track } from "./types.js";

/** Redraws the channel and podcast rows. The app sets this at startup. */
let redrawLists: () => void = () => {};

/** Remember how to redraw both lists after a play choice. */
export function setListRedraw(redraw: () => void): void {
  redrawLists = redraw;
}

/** True when the current sound is a live channel. */
function liveOn(): boolean {
  return state.track.kind === "live";
}

/** Enable or disable the transport to match a podcast or a live channel. */
export function syncTransport(): void {
  const live = liveOn();
  const hasTrack = state.track.kind !== "none";
  const trackUrl = state.track.kind === "none" ? "" : state.track.url;
  const starting = state.waitingUrl !== "" && trackUrl === state.waitingUrl;
  const remote = castView.connected && castView.url !== "" && trackUrl !== "" && castView.url === trackUrl;
  const playing = remote ? !castView.paused : hasTrack && !player.paused;
  const currentTime = remote ? castView.currentTime : player.currentTime;
  const duration = remote ? castView.duration : player.duration;

  syncPlayButton(playing, hasTrack, starting);
  setDisabled("back", live || !hasTrack || starting);
  setDisabled("forward", live || !hasTrack || starting);
  setDisabled("position", live || !hasTrack || starting || duration <= 0);
  setDisabled("speed", live || !hasTrack || starting);

  const title = document.querySelector("#nowPlaying");
  if (title) {
    if (state.track.kind === "none") {
      title.textContent = "Nothing playing";
    } else if (state.track.kind === "live") {
      title.textContent = `${state.track.title} (LIVE)`;
    } else {
      title.textContent = state.track.title;
    }
  }

  const elapsed = document.querySelector("#elapsed");
  const length = document.querySelector("#length");
  if (elapsed && length) {
    elapsed.textContent = live || starting ? "0:00" : clock(currentTime);
    length.textContent = live || starting ? "0:00" : clock(duration);
  }

  const slider = document.querySelector<HTMLInputElement>("#position");
  if (slider && starting) {
    slider.value = "0";
  } else if (slider && !state.seeking && duration > 0 && !live) {
    slider.value = String((currentTime / duration) * 1000);
  }
  if (slider) {
    paintRange(slider);
  }
}

/** The one transport button shows play, pause, or a waiting mark. */
function syncPlayButton(playing: boolean, hasTrack: boolean, starting: boolean): void {
  const button = document.querySelector<HTMLButtonElement>("#play");
  if (!button) {
    return;
  }
  button.disabled = !hasTrack;
  button.setAttribute("aria-busy", starting ? "true" : "false");
  /* During the fade this is play, so the press brings the volume back instead of stopping. */
  const showPause = playing && !fading;
  const label = starting ? "Starting" : showPause ? "Pause" : "Play";
  if (button.getAttribute("aria-label") !== label) {
    button.setAttribute("aria-label", label);
    paint(button, starting ? icons.wait : showPause ? icons.pause : icons.play);
  }
}

/** Show this episode or channel at once, and a waiting mark until the sound starts. */
export function showStarting(track: Exclude<Track, { kind: "none" }>): number {
  const previous = state.track;
  const previousSounding = previous.kind !== "none" && sounding(previous.url);
  if (previous.kind === "episode" && previousSounding) {
    const seconds = castView.connected && castView.url === previous.url ? castView.currentTime : player.currentTime;
    keepPosition(previous.url, seconds);
  }
  if (previousSounding && previous.kind === "live") {
    castControl()?.stop();
    player.stopLive();
  } else if (previousSounding) {
    castControl()?.hold();
    player.pause();
  }
  const serial = armWaiting(track.url);
  state.track = track;
  syncTransport();
  redrawLists();
  return serial;
}

/** True when this start is still the one on screen. A replaced start is silenced. */
export function keptStart(serial: number, url: string): boolean {
  if (waitingStill(serial)) {
    return true;
  }
  if (player.mediaUrl() === url && !player.paused) {
    player.pause();
  }
  if (castView.connected && castView.url === url && !castView.paused) {
    castControl()?.stop();
  }
  return false;
}

/** Paint a skip button with the current jump length inside the arrow. */
export function paintSkip(id: "back" | "forward", word: string): void {
  const button = iconButton(id, skipIcon(id, jumpSeconds));
  button.setAttribute("aria-label", `${word} ${jumpSeconds} seconds`);
}
