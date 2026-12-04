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

/** Show a one-line note. */
export function note(message: string): void {
  const line = document.querySelector<HTMLElement>("#note");
  if (!line) {
    return;
  }
  line.hidden = false;
  line.textContent = message;
}

/** Enable or disable one control by its id. */
export function setDisabled(id: string, disabled: boolean): void {
  const control = document.querySelector<HTMLInputElement | HTMLButtonElement | HTMLSelectElement>(`#${id}`);
  if (control) {
    control.disabled = disabled;
  }
}
