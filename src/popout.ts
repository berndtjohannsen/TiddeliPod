/** Opens the one player in its own window. Windows only. The window is not attached to the tab. */
import { onChannel } from "./channels.js";
import { parkLibrary, keepPosition } from "./library.js";
import { note } from "./dom.js";
import { failureReason, log } from "./log.js";
import { onEpisode } from "./podcasts.js";
import { castControl, castView, player, state } from "./session.js";

/** Content size asked of the browser. The phone fills that window. */
const windowWidth = 430;
const windowHeight = 760;

/** Name shared by every pop-out, so a second click finds the same window. */
const windowName = "tiddelipod";

/** One-time note of what was playing, copied into the new window as it opens. */
const handoffKey = "tiddelipod-popout-play";

/** What the new window should start playing. */
interface Handoff {
  kind: "live" | "episode";
  url: string;
  title: string;
  seconds: number;
}

/** This computer is Windows. Phones and other desktops do not show the control. */
function onWindows(): boolean {
  const agent = navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = agent.userAgentData?.platform;
  if (platform) {
    return platform === "Windows";
  }
  return /Windows/i.test(navigator.userAgent);
}

/** True in the window that was opened by the pop-out control. */
function inPopout(): boolean {
  return new URL(location.href).searchParams.get("popout") === "1";
}

/** The same page, marked so the new window knows it is already popped out. */
function popoutUrl(): string {
  const url = new URL(location.href);
  url.searchParams.set("popout", "1");
  url.hash = "";
  return url.href;
}

/** A window we just created has no page yet. An existing one has the player. */
function isBlank(opened: Window): boolean {
  try {
    const href = opened.location.href;
    return href === "about:blank" || href === "";
  } catch (error) {
    log("debug", `Pop-out could not be read: ${failureReason(error)}.`);
    return false;
  }
}

/** Remember the current track before the new window is created, so it can continue. */
function stashPlaying(): void {
  if (state.track.kind === "none") {
    sessionStorage.removeItem(handoffKey);
    return;
  }
  const remote = castView.connected && castView.url === state.track.url;
  const playing = remote ? !castView.paused : !player.paused;
  if (!playing) {
    sessionStorage.removeItem(handoffKey);
    return;
  }
  const seconds = state.track.kind === "episode"
    ? (remote ? castView.currentTime : player.currentTime)
    : 0;
  if (state.track.kind === "episode") {
    keepPosition(state.track.url, seconds);
  }
  const handoff: Handoff = {
    kind: state.track.kind,
    url: state.track.url,
    title: state.track.title,
    seconds,
  };
  sessionStorage.setItem(handoffKey, JSON.stringify(handoff));
}

/** Stop sound here so only the new window is a player. */
function silenceHere(): void {
  castControl()?.stop();
  const audio = document.querySelector<HTMLAudioElement>("audio");
  if (!audio) {
    return;
  }
  audio.pause();
  audio.removeAttribute("src");
  audio.load();
}

/** Ask the browser to close this tab. If it refuses, leave a short note instead of a second player. */
function leaveThisTab(): void {
  parkLibrary();
  silenceHere();
  const phone = document.querySelector<HTMLElement>(".phone");
  if (phone) {
    phone.hidden = true;
  }
  const stay = document.getElementById("popoutStay");
  if (stay) {
    stay.hidden = false;
  }
  window.close();
}

/** Open the window, or bring the existing one forward. One player either way. */
function openPopout(): void {
  stashPlaying();
  const opened = window.open("", windowName, `popup,width=${windowWidth},height=${windowHeight}`);
  if (!opened) {
    sessionStorage.removeItem(handoffKey);
    note("The window could not be opened.");
    log("debug", "Pop-out was blocked.");
    return;
  }
  if (isBlank(opened)) {
    opened.location.href = popoutUrl();
    log("information", "Opened in its own window.");
  } else {
    opened.focus();
    log("debug", "Pop-out window brought forward.");
  }
  leaveThisTab();
}

/** Continue what was playing when this window was popped out. */
export async function resumePopout(): Promise<void> {
  if (!inPopout()) {
    return;
  }
  const raw = sessionStorage.getItem(handoffKey);
  sessionStorage.removeItem(handoffKey);
  if (!raw) {
    return;
  }
  let handoff: Handoff;
  try {
    handoff = JSON.parse(raw) as Handoff;
  } catch {
    return;
  }
  if (!handoff.url || (handoff.kind !== "live" && handoff.kind !== "episode")) {
    return;
  }
  if (handoff.kind === "live") {
    await onChannel({ name: handoff.title, url: handoff.url, description: "" });
    return;
  }
  state.positions.set(handoff.url, handoff.seconds);
  await onEpisode({ title: handoff.title, audioUrl: handoff.url, published: "", duration: 0, description: "", link: "" });
}

/** Show the control on Windows. The popped-out window itself does not show it. */
export function wirePopout(): void {
  const button = document.querySelector<HTMLButtonElement>("#popout");
  if (!button) {
    return;
  }
  if (inPopout()) {
    button.hidden = true;
    document.body.classList.add("popped");
    return;
  }
  button.hidden = !onWindows();
  button.addEventListener("click", () => {
    openPopout();
  });
}
