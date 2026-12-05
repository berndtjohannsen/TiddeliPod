import { log } from "./settings.js";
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
/** Enable or disable one control by its id. */
export function setDisabled(id, disabled) {
    const control = document.querySelector(`#${id}`);
    if (control) {
        control.disabled = disabled;
    }
}
