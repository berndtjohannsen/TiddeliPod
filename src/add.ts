import { drawChannels } from "./channels.js";
import { note } from "./dom.js";
import { emptyPodcast, httpUrl } from "./format.js";
import { exportList, importList, rememberChannel, rememberPodcast } from "./library.js";
import type { ImportResult } from "./library.js";
import { drawPodcasts, refreshPodcast } from "./podcasts.js";
import { state } from "./session.js";
import { showStations } from "./stations.js";

/** Which tab of the add screen is open. */
let addKind: "podcast" | "channel" | "file" = "podcast";

/** The Channel tab keeps the station list up. Other stream opens the address form. */
let otherStreamOpen = false;

/** Open the add screen in place of the player and the lists. */
export function showAdd(): void {
  addKind = "podcast";
  otherStreamOpen = false;
  syncAddKind();
  clearAddForm();
  setAddError("");
  resetLoadChoice();
  const line = document.querySelector<HTMLElement>("#note");
  if (line) {
    line.hidden = true;
  }
  const now = document.querySelector<HTMLElement>(".now");
  const lists = document.querySelector<HTMLElement>(".lists");
  const screen = document.querySelector<HTMLElement>("#addScreen");
  if (now) {
    now.hidden = true;
  }
  if (lists) {
    lists.hidden = true;
  }
  if (screen) {
    screen.hidden = false;
  }
}

/** Return from the add screen to the player and the lists. */
export function hideAdd(): void {
  const now = document.querySelector<HTMLElement>(".now");
  const lists = document.querySelector<HTMLElement>(".lists");
  const screen = document.querySelector<HTMLElement>("#addScreen");
  if (now) {
    now.hidden = false;
  }
  if (lists) {
    lists.hidden = false;
  }
  if (screen) {
    screen.hidden = true;
  }
}

/** Show the fields for the selected tab. List replaces the single-entry form. */
function syncAddKind(): void {
  document.querySelector("#kindPodcast")?.setAttribute("aria-pressed", addKind === "podcast" ? "true" : "false");
  document.querySelector("#kindChannel")?.setAttribute("aria-pressed", addKind === "channel" ? "true" : "false");
  document.querySelector("#kindFile")?.setAttribute("aria-pressed", addKind === "file" ? "true" : "false");
  const list = document.querySelector<HTMLElement>(".load-list");
  const catalog = document.querySelector<HTMLElement>("#channelCatalog");
  if (addKind !== "channel") {
    otherStreamOpen = false;
  }
  placeForm();
  if (list) {
    list.hidden = addKind !== "file";
  }
  if (catalog) {
    catalog.hidden = addKind !== "channel";
  }
  if (addKind === "channel") {
    void showStations();
  }
  for (const field of document.querySelectorAll<HTMLElement>(".field[data-kind]")) {
    field.hidden = field.dataset.kind !== addKind;
  }
}

/** Keep the address form with the open tab. On Channel it sits under Other stream. */
function placeForm(): void {
  const form = document.querySelector<HTMLElement>("#addForm");
  const slot = document.querySelector<HTMLElement>("#otherFields");
  const load = document.querySelector<HTMLElement>(".load-list");
  const toggle = document.querySelector<HTMLButtonElement>("#otherStream");
  if (!form || !slot || !load) {
    return;
  }
  const showManual = addKind === "channel" && otherStreamOpen;
  if (showManual) {
    slot.append(form);
    slot.hidden = false;
    form.hidden = false;
  } else {
    load.before(form);
    slot.hidden = true;
    form.hidden = addKind !== "podcast";
  }
  if (toggle) {
    toggle.setAttribute("aria-expanded", otherStreamOpen ? "true" : "false");
  }
}

/** Empty the add form. */
function clearAddForm(): void {
  for (const id of ["addRss", "addName", "addAudio", "addAbout", "listUrl"]) {
    const input = document.querySelector<HTMLInputElement>(`#${id}`);
    if (input) {
      input.value = "";
    }
  }
}

/** Show or clear the add form's own message. */
function setAddError(message: string): void {
  setLine("#addError", message);
}

/** The File tab starts at Download and Load. The file or address choice stays closed. */
function resetLoadChoice(): void {
  const load = document.querySelector<HTMLElement>("#listLoad");
  const choice = document.querySelector<HTMLElement>("#loadChoice");
  if (load) {
    load.hidden = false;
  }
  if (choice) {
    choice.hidden = true;
  }
  setListError("");
}

/** Open the file or address choice. Load itself does not read anything yet. */
function openLoadChoice(): void {
  const load = document.querySelector<HTMLElement>("#listLoad");
  const choice = document.querySelector<HTMLElement>("#loadChoice");
  if (load) {
    load.hidden = true;
  }
  if (choice) {
    choice.hidden = false;
  }
  setListError("");
}

/** Show or clear the list loader's own message. */
function setListError(message: string): void {
  setLine("#listError", message);
}

/** Show or clear one message line. */
function setLine(id: string, message: string): void {
  const line = document.querySelector<HTMLElement>(id);
  if (!line) {
    return;
  }
  line.hidden = message === "";
  line.textContent = message;
}

/** Add the podcast or channel from the form. An address already listed is kept. */
function submitAdd(event: Event): void {
  event.preventDefault();
  if (addKind === "podcast") {
    const url = httpUrl(document.querySelector<HTMLInputElement>("#addRss")?.value ?? "");
    if (!url) {
      setAddError("Enter an http or https address.");
      return;
    }
    if (state.podcasts.some((podcast) => podcast.url === url)) {
      setAddError("That podcast is already in the list.");
      return;
    }
    state.podcasts.push(emptyPodcast(url));
    rememberPodcast(url);
    drawPodcasts();
    hideAdd();
    note("Added the podcast.");
    void refreshPodcast(url);
    return;
  }
  const name = document.querySelector<HTMLInputElement>("#addName")?.value.trim() ?? "";
  const url = httpUrl(document.querySelector<HTMLInputElement>("#addAudio")?.value ?? "");
  const description = document.querySelector<HTMLInputElement>("#addAbout")?.value.trim() ?? "";
  if (!name) {
    setAddError("Enter a name.");
    return;
  }
  if (!url) {
    setAddError("Enter an http or https address.");
    return;
  }
  if (state.channels.some((channel) => channel.url === url)) {
    setAddError("That channel is already in the list.");
    return;
  }
  state.channels.push({ name, url, description });
  rememberChannel(name, url, description);
  drawChannels();
  hideAdd();
  note(`Added ${name}.`);
}

/** Save the current podcasts and channels as tiddelipod.json. Played marks and positions stay out. */
function downloadConfig(): void {
  const blob = new Blob([`${JSON.stringify(exportList(), null, 2)}\n`], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "tiddelipod.json";
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** Read a list file and add the podcasts and channels it contains. */
async function loadFile(file: File): Promise<void> {
  setListError("");
  try {
    const data: unknown = JSON.parse(await file.text());
    await finishImport(importList(data));
  } catch {
    setListError("That list has no podcasts or channels.");
  }
}

/** Read a list from an http or https address. The page tries first, then the local server. */
async function loadLink(): Promise<void> {
  const url = httpUrl(document.querySelector<HTMLInputElement>("#listUrl")?.value ?? "");
  if (!url) {
    setListError("Enter an http or https address.");
    return;
  }
  setListError("");
  const data = await fetchList(url);
  if (!data) {
    setListError("That address did not have a list.");
    return;
  }
  try {
    await finishImport(importList(data));
  } catch {
    setListError("That list has no podcasts or channels.");
  }
}

/** The list at an address, or nothing when it cannot be read. */
async function fetchList(url: string): Promise<unknown | null> {
  const direct = await readList(url);
  if (direct) {
    return direct;
  }
  try {
    const response = await fetch(`/load-list?url=${encodeURIComponent(url)}`);
    if (!response.ok) {
      return null;
    }
    return await response.json();
  } catch {
    return null;
  }
}

/** Read one address from the page. A blocked address returns nothing. */
async function readList(url: string): Promise<unknown | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      return null;
    }
    const data: unknown = await response.json();
    if (typeof data !== "object" || data === null || !("feeds" in data)) {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

/** Show the result of a load and fetch any new podcasts. */
async function finishImport(result: ImportResult): Promise<void> {
  if (result.added === 0) {
    setListError("Those are already in the list.");
    return;
  }
  drawChannels();
  drawPodcasts();
  hideAdd();
  note(importNote(result.added, result.skipped));
  await Promise.all(result.podcasts.map((url) => refreshPodcast(url)));
}

/** A short line for how many entries were added and how many were already listed. */
function importNote(added: number, skipped: number): string {
  const addedLine = added === 1 ? "Added 1." : `Added ${added}.`;
  if (skipped === 0) {
    return addedLine;
  }
  const skippedLine = skipped === 1 ? "1 was already in the list." : `${skipped} were already in the list.`;
  return `${addedLine} ${skippedLine}`;
}

/** Wire the add screen. A new item is written to the library file. */
export function wireAdd(): void {
  document.querySelector("#add")?.addEventListener("click", () => {
    showAdd();
  });
  document.querySelector("#addBack")?.addEventListener("click", () => {
    hideAdd();
  });
  document.querySelector("#otherStream")?.addEventListener("click", () => {
    otherStreamOpen = !otherStreamOpen;
    placeForm();
    setAddError("");
  });
  document.querySelector("#kindPodcast")?.addEventListener("click", () => {
    addKind = "podcast";
    syncAddKind();
    setAddError("");
  });
  document.querySelector("#kindChannel")?.addEventListener("click", () => {
    addKind = "channel";
    syncAddKind();
    setAddError("");
  });
  document.querySelector("#kindFile")?.addEventListener("click", () => {
    addKind = "file";
    syncAddKind();
    resetLoadChoice();
  });
  document.querySelector("#configDownload")?.addEventListener("click", () => {
    downloadConfig();
  });
  document.querySelector("#addForm")?.addEventListener("submit", (event) => {
    submitAdd(event);
  });
  const file = document.querySelector<HTMLInputElement>("#listFile");
  file?.addEventListener("change", () => {
    const chosen = file.files?.[0];
    file.value = "";
    if (chosen) {
      void loadFile(chosen);
    }
  });
  document.querySelector("#listLoad")?.addEventListener("click", () => {
    openLoadChoice();
  });
  document.querySelector("#listFetch")?.addEventListener("click", () => {
    void loadLink();
  });
}
