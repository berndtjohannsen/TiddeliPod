import { log } from "./log.js";

/** Put one of the fixed icons into a button. */
export function paint(button: HTMLButtonElement, icon: string): void {
  button.innerHTML = icon;
}

/** Find a button and paint it. */
export function iconButton(id: string, icon: string): HTMLButtonElement {
  const button = document.querySelector<HTMLButtonElement>(`#${id}`);
  if (!button) {
    throw new Error(`Missing #${id}`);
  }
  paint(button, icon);
  return button;
}

/** Show or clear one message line. An empty message hides it. */
export function setLine(id: string, message: string): void {
  const line = document.querySelector<HTMLElement>(id);
  if (!line) {
    return;
  }
  line.hidden = message === "";
  line.textContent = message;
}

/** Show a one-line note. The same text is kept in the information log. */
export function note(message: string): void {
  log("information", message);
  const line = document.querySelector<HTMLElement>("#note");
  if (!line) {
    return;
  }
  line.hidden = false;
  line.textContent = message;
}

/** Show whether the speaker button is silencing playback. */
export function paintMute(muted: boolean): void {
  const button = document.querySelector<HTMLButtonElement>("#mute");
  if (!button) {
    return;
  }
  button.setAttribute("aria-pressed", muted ? "true" : "false");
  button.setAttribute("aria-label", muted ? "Unmute" : "Mute");
}

/** Paint how far a volume or position slider is filled. */
export function paintRange(input: HTMLInputElement): void {
  const span = Number(input.max) - Number(input.min);
  const value = Number(input.value);
  const pct = span > 0 ? ((value - Number(input.min)) / span) * 100 : 0;
  input.style.setProperty("--fill", `${pct}%`);
}

/** Up and down for one row while its list is being reordered. */
export function moveButtons(name: string, index: number, count: number): HTMLButtonElement[] {
  return [
    nudge(name, "up", index === 0),
    nudge(name, "down", index === count - 1),
  ];
}

/** One step button. The first row cannot move up, and the last cannot move down. */
function nudge(name: string, direction: "up" | "down", disabled: boolean): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "nudge";
  button.dataset.direction = direction;
  button.setAttribute("aria-label", `Move ${name} ${direction}`);
  button.textContent = direction === "up" ? "↑" : "↓";
  button.disabled = disabled;
  return button;
}

/** Put the keyboard back on the step that was just used. */
export function focusMove(rootSelector: string, url: string, direction: "up" | "down"): void {
  const root = document.querySelector(rootSelector);
  if (!root) {
    return;
  }
  const row = [...root.querySelectorAll<HTMLElement>("[data-url]")].find((item) => item.dataset.url === url);
  const wanted = row?.querySelector<HTMLButtonElement>(`[data-direction="${direction}"]`);
  const target = wanted && !wanted.disabled ? wanted : row?.querySelector<HTMLButtonElement>(".nudge:not(:disabled)");
  target?.focus();
}

/** Show Reorder, or Done while that list is being arranged. Hide it for a single row. */
export function paintReorder(id: string, on: boolean, count: number): void {
  const button = document.querySelector<HTMLButtonElement>(id);
  if (!button) {
    return;
  }
  button.hidden = count < 2;
  button.setAttribute("aria-pressed", on ? "true" : "false");
  button.textContent = on ? "Done" : "Reorder";
}

/** Enable or disable one control by its id. */
export function setDisabled(id: string, disabled: boolean): void {
  const control = document.querySelector<HTMLInputElement | HTMLButtonElement | HTMLSelectElement>(`#${id}`);
  if (control) {
    control.disabled = disabled;
  }
}
