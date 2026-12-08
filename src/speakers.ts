/** Chooses where this player's sound comes out. The headset must already be connected. */
import { note } from "./dom.js";
import { failureReason, log } from "./settings.js";
import { castView, player } from "./session.js";

/** One speaker the system already has. */
interface Speaker {
  deviceId: string;
  label: string;
}

/** Hide the speaker list. */
export function closeSpeakerMenu(): void {
  const menu = document.querySelector<HTMLElement>("#speakerMenu");
  const button = document.querySelector("#bluetooth");
  if (menu) {
    menu.hidden = true;
  }
  button?.setAttribute("aria-expanded", "false");
}

/** Named speakers. Virtual default rows are skipped unless they are all the browser will name. */
function namedSpeakers(found: MediaDeviceInfo[], includeVirtual: boolean): Speaker[] {
  return found
    .filter((device) => {
      if (device.kind !== "audiooutput" || device.deviceId === "" || device.label.trim() === "") {
        return false;
      }
      const virtual = device.deviceId === "default" || device.deviceId === "communications";
      return includeVirtual || !virtual;
    })
    .map((device) => ({ deviceId: device.deviceId, label: device.label }));
}

/**
 * Speakers this browser can name, or nothing when it cannot choose one.
 * Chrome hides every name until the microphone is allowed, and an unnamed row cannot move the sound.
 */
async function listSpeakers(): Promise<Speaker[] | null> {
  const devices = navigator.mediaDevices;
  if (!devices || typeof HTMLMediaElement.prototype.setSinkId !== "function") {
    return null;
  }
  const first = namedSpeakers(await devices.enumerateDevices(), false);
  if (first.length > 0) {
    return first;
  }
  let stream: MediaStream;
  try {
    stream = await devices.getUserMedia({ audio: true });
  } catch (error) {
    log("debug", `Microphone was not allowed. ${failureReason(error)}`);
    note("This browser hides speaker names until the microphone is allowed. Nothing is recorded.");
    return [];
  }
  stream.getTracks().forEach((track) => track.stop());
  log("debug", "Microphone allowed so speakers can be named. Nothing was recorded.");
  const found = await devices.enumerateDevices();
  const named = namedSpeakers(found, false);
  const speakers = named.length > 0 ? named : namedSpeakers(found, true);
  if (speakers.length === 0) {
    note("No speaker was found. Connect the headset in the system settings first.");
  }
  return speakers;
}

/** The browser's own picker, when this browser has one. */
function browserSpeakerPicker(): (() => Promise<MediaDeviceInfo>) | null {
  const devices = navigator.mediaDevices as (MediaDevices & { selectAudioOutput?: () => Promise<MediaDeviceInfo> }) | undefined;
  const pick = devices?.selectAudioOutput;
  if (!devices || !pick) {
    return null;
  }
  return () => pick.call(devices);
}

/** Ask for a speaker. The list can be opened before anything plays. */
async function chooseSpeaker(closeSleep: () => void): Promise<void> {
  const picker = browserSpeakerPicker();
  if (picker) {
    closeSpeakerMenu();
    try {
      const device = await picker();
      await useSpeaker(device.deviceId, device.label || "Speaker");
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      if (name === "NotAllowedError" || name === "AbortError") {
        log("debug", "Speaker list was closed.");
        return;
      }
      log("debug", `Speaker list failed. ${failureReason(error)}`);
      note("No speaker was found.");
    }
    return;
  }
  await toggleSpeakerMenu(closeSleep);
}

/** Show or hide the speakers already connected to this device. */
async function toggleSpeakerMenu(closeSleep: () => void): Promise<void> {
  const menu = document.querySelector<HTMLElement>("#speakerMenu");
  const button = document.querySelector("#bluetooth");
  if (!menu || !button) {
    return;
  }
  if (!menu.hidden) {
    closeSpeakerMenu();
    return;
  }
  let speakers: Speaker[] | null = null;
  try {
    speakers = await listSpeakers();
  } catch (error) {
    log("debug", `Speakers could not be listed. ${failureReason(error)}`);
    note("On this device, manage Bluetooth in the system Bluetooth settings. Playback uses the headset already connected there.");
    return;
  }
  if (!speakers) {
    log("debug", "Audio output picker is missing.");
    note("On this device, manage Bluetooth in the system Bluetooth settings. Playback uses the headset already connected there.");
    return;
  }
  if (speakers.length === 0) {
    log("debug", "No speakers were listed.");
    return;
  }
  closeSleep();
  menu.replaceChildren();
  const current = player.sinkId();
  menu.append(speakerChoice("", "This device", current === ""));
  for (const speaker of speakers) {
    menu.append(speakerChoice(speaker.deviceId, speaker.label, speaker.deviceId === current));
  }
  menu.hidden = false;
  button.setAttribute("aria-expanded", "true");
  log("debug", `Found ${speakers.map((speaker) => speaker.label).join(", ")}.`);
}

/** One row in the speaker list. An empty id means this device. */
function speakerChoice(deviceId: string, label: string, chosen: boolean): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.sink = deviceId;
  button.textContent = label;
  button.title = label;
  button.setAttribute("aria-pressed", chosen ? "true" : "false");
  return button;
}

/** Route this player, then say where the sound will come from. */
async function useSpeaker(deviceId: string, label: string): Promise<void> {
  try {
    await player.useSpeaker(deviceId);
  } catch (error) {
    log("debug", `Speaker refused ${label}. ${failureReason(error)}`);
    note("That speaker could not be used.");
    return;
  }
  const button = document.querySelector("#bluetooth");
  const chosen = deviceId !== "";
  button?.setAttribute("aria-pressed", chosen ? "true" : "false");
  button?.setAttribute("aria-label", chosen ? `Play through ${label}` : "Play through Bluetooth");
  if (chosen && castView.connected) {
    note(`${label} is used when sound stays on this device.`);
  } else if (chosen) {
    note(`Sound will play through ${label}.`);
  } else {
    note("Sound is on this device.");
  }
  log("debug", chosen ? `Speaker ${label}.` : "Speaker is this device.");
  closeSpeakerMenu();
}

/** True when this page can send sound to a chosen speaker. A phone cannot. */
function canChooseSpeaker(): boolean {
  const devices = navigator.mediaDevices as (MediaDevices & { selectAudioOutput?: () => Promise<MediaDeviceInfo> }) | undefined;
  return typeof HTMLMediaElement.prototype.setSinkId === "function" || typeof devices?.selectAudioOutput === "function";
}

/** Open the browser picker where it exists, otherwise TiddeliPod's list. */
export function wireSpeakers(closeSleep: () => void): void {
  const button = document.querySelector<HTMLButtonElement>("#bluetooth");
  if (button && !canChooseSpeaker()) {
    button.hidden = true;
    log("debug", "This browser cannot choose a speaker.");
    return;
  }
  document.querySelector("#bluetooth")?.addEventListener("click", () => {
    void chooseSpeaker(closeSleep);
  });
  document.querySelector("#speakerMenu")?.addEventListener("click", (event) => {
    const choice = (event.target as HTMLElement).closest("button");
    if (!choice) {
      return;
    }
    void useSpeaker(choice.dataset.sink ?? "", choice.textContent?.trim() || "Speaker");
  });
  document.addEventListener("click", (event) => {
    const menu = document.querySelector<HTMLElement>("#speakerMenu");
    const button = document.querySelector("#bluetooth");
    if (!menu || menu.hidden || !(event.target instanceof Node)) {
      return;
    }
    if (menu.contains(event.target) || button?.contains(event.target)) {
      return;
    }
    closeSpeakerMenu();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeSpeakerMenu();
    }
  });
}
