import { log } from "./log.js";
/** Put one of the fixed icons into a button. */
export function paint(button, icon) {
    button.innerHTML = icon;
}
/** Find a button and paint it. */
export function iconButton(id, icon) {
    const button = document.querySelector(`#${id}`);
    if (!button) {
        throw new Error(`Missing #${id}`);
    }
    paint(button, icon);
    return button;
}
/** Show or clear one message line. An empty message hides it. */
export function setLine(id, message) {
    const line = document.querySelector(id);
    if (!line) {
        return;
    }
    line.hidden = message === "";
    line.textContent = message;
}
/** Show a one-line note. The same text is kept in the information log. */
export function note(message) {
    log("information", message);
    const line = document.querySelector("#note");
    if (!line) {
        return;
    }
    line.hidden = false;
    line.textContent = message;
}
/** Show whether the speaker button is silencing playback. */
export function paintMute(muted) {
    const button = document.querySelector("#mute");
    if (!button) {
        return;
    }
    button.setAttribute("aria-pressed", muted ? "true" : "false");
    button.setAttribute("aria-label", muted ? "Unmute" : "Mute");
}
/** Paint how far a volume or position slider is filled. */
export function paintRange(input) {
    const span = Number(input.max) - Number(input.min);
    const value = Number(input.value);
    const pct = span > 0 ? ((value - Number(input.min)) / span) * 100 : 0;
    input.style.setProperty("--fill", `${pct}%`);
}
/** Up and down for one row while its list is being reordered. */
export function moveButtons(name, index, count) {
    return [
        nudge(name, "up", index === 0),
        nudge(name, "down", index === count - 1),
    ];
}
/** One step button. The first row cannot move up, and the last cannot move down. */
function nudge(name, direction, disabled) {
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
export function focusMove(rootSelector, url, direction) {
    const root = document.querySelector(rootSelector);
    if (!root) {
        return;
    }
    const row = [...root.querySelectorAll("[data-url]")].find((item) => item.dataset.url === url);
    const wanted = row?.querySelector(`[data-direction="${direction}"]`);
    const target = wanted && !wanted.disabled ? wanted : row?.querySelector(".nudge:not(:disabled)");
    target?.focus();
}
/** Show Reorder, or Done while that list is being arranged. Hide it for a single row. */
export function paintReorder(id, on, count) {
    const button = document.querySelector(id);
    if (!button) {
        return;
    }
    button.hidden = count < 2;
    button.setAttribute("aria-pressed", on ? "true" : "false");
    button.textContent = on ? "Done" : "Reorder";
}
/** Enable or disable one control by its id. */
export function setDisabled(id, disabled) {
    const control = document.querySelector(`#${id}`);
    if (control) {
        control.disabled = disabled;
    }
}
