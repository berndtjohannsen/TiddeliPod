import { drawChannels } from "./channels.js";
import { failureReason, log } from "./settings.js";
import { note } from "./dom.js";
import { emptyPodcast, httpUrl, published } from "./format.js";
import { exportList, importList, rememberChannel, rememberPodcast } from "./library.js";
import type { ImportResult } from "./library.js";
import { drawPodcasts, refreshPodcast } from "./podcasts.js";
import { state } from "./session.js";
import { showStations } from "./stations.js";

/** Which tab of the add screen is open. */
let addKind: "podcast" | "channel" | "file" = "podcast";

/** The Channel tab keeps the station list up. Other stream opens the address form. */
let otherStreamOpen = false;

/** A newer name search replaces an older one that is still waiting. */
let searchTicket = 0;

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
  const settings = document.querySelector<HTMLElement>("#settingsScreen");
  if (settings) {
    settings.hidden = true;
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
  const settings = document.querySelector<HTMLElement>("#settingsScreen");
  const now = document.querySelector<HTMLElement>(".now");
  const lists = document.querySelector<HTMLElement>(".lists");
  const screen = document.querySelector<HTMLElement>("#addScreen");
  if (screen) {
    screen.hidden = true;
  }
  if (settings && !settings.hidden) {
    return;
  }
  if (now) {
    now.hidden = false;
  }
  if (lists) {
    lists.hidden = false;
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
  const subscribed = document.querySelector<HTMLElement>("#subscribed");
  if (subscribed) {
    subscribed.hidden = addKind !== "podcast";
  }
  if (addKind === "channel") {
    void showStations();
  }
  if (addKind !== "podcast") {
    clearPodcastResults();
  }
  syncPodcastAction();
  for (const field of document.querySelectorAll<HTMLElement>(".field[data-kind]")) {
    field.hidden = field.dataset.kind !== addKind;
  }
}

/** Keep the address form with the open tab. On Podcast it stays above the list. On Channel it sits under Other stream. */
function placeForm(): void {
  const form = document.querySelector<HTMLElement>("#addForm");
  const slot = document.querySelector<HTMLElement>("#otherFields");
  const load = document.querySelector<HTMLElement>(".load-list");
  const subscribed = document.querySelector<HTMLElement>("#subscribed");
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
    (subscribed ?? load).before(form);
    slot.hidden = true;
    form.hidden = addKind !== "podcast";
  }
  if (toggle) {
    toggle.setAttribute("aria-expanded", otherStreamOpen ? "true" : "false");
  }
}

/** Empty the add form. */
function clearAddForm(): void {
  clearPodcastResults();
  for (const id of ["addRss", "addName", "addAudio", "addAbout", "listUrl"]) {
    const input = document.querySelector<HTMLInputElement>(`#${id}`);
    if (input) {
      input.value = "";
    }
  }
  syncPodcastAction();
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

/** The podcast button searches a name and adds an address. */
function syncPodcastAction(): void {
  const button = document.querySelector("#addSave");
  if (!button) {
    return;
  }
  if (addKind !== "podcast") {
    button.textContent = "Add";
    return;
  }
  const raw = document.querySelector<HTMLInputElement>("#addRss")?.value.trim() ?? "";
  button.textContent = raw !== "" && !httpUrl(raw) ? "Search" : "Add";
}

/** Hide the podcast search list. */
function clearPodcastResults(): void {
  searchTicket += 1;
  const list = document.querySelector<HTMLElement>("#podcastResults");
  if (!list) {
    return;
  }
  list.replaceChildren();
  list.hidden = true;
}

/** One show from the podcast name search. */
interface PodcastHit {
  name: string;
  artist: string;
  feedUrl: string;
  episodes: number;
  updated: string;
}

/** Add one podcast address. An address already listed is kept. */
function addPodcast(url: string): boolean {
  if (state.podcasts.some((podcast) => podcast.url === url)) {
    setAddError("That podcast is already in the list.");
    return false;
  }
  state.podcasts.push(emptyPodcast(url));
  rememberPodcast(url);
  drawPodcasts();
  setAddError("");
  note("Added the podcast.");
  void refreshPodcast(url);
  return true;
}

/** Search by name and list shows the user can add. */
async function searchPodcasts(name: string): Promise<void> {
  const ticket = ++searchTicket;
  setAddError("");
  const list = document.querySelector<HTMLElement>("#podcastResults");
  if (list) {
    list.replaceChildren();
    list.hidden = false;
    const waiting = document.createElement("p");
    waiting.className = "feed-error";
    waiting.textContent = "Searching…";
    list.append(waiting);
  }
  let hits: PodcastHit[] = [];
  log("debug", `Search for ${name}.`);
  try {
    const response = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(name)}&entity=podcast&limit=25`,
    );
    if (!response.ok) {
      throw new Error(`The search replied ${response.status}.`);
    }
    hits = readPodcastHits(await response.json());
  } catch (error) {
    if (ticket !== searchTicket || addKind !== "podcast") {
      return;
    }
    log("information", "The search could not be completed.");
    log("debug", `Search for ${name} failed. ${failureReason(error)}`);
    clearPodcastResults();
    setAddError("The search could not be completed.");
    return;
  }
  if (ticket !== searchTicket || addKind !== "podcast") {
    return;
  }
  if (hits.length === 0) {
    log("debug", `Search for ${name} found nothing.`);
    clearPodcastResults();
    setAddError("No podcasts found with that name.");
    return;
  }
  log("debug", `Search for ${name} found ${hits.length}.`);
  renderPodcastHits(hits);
}

/** Shows from an iTunes search response, keeping those that have a feed. */
function readPodcastHits(data: unknown): PodcastHit[] {
  if (typeof data !== "object" || data === null || !("results" in data)) {
    return [];
  }
  const results = (data as { results: unknown }).results;
  if (!Array.isArray(results)) {
    return [];
  }
  const hits: PodcastHit[] = [];
  for (const item of results) {
    if (typeof item !== "object" || item === null) {
      continue;
    }
    const record = item as {
      collectionName?: unknown;
      artistName?: unknown;
      feedUrl?: unknown;
      trackCount?: unknown;
      releaseDate?: unknown;
    };
    const feedUrl = typeof record.feedUrl === "string" ? httpUrl(record.feedUrl) : "";
    const name = typeof record.collectionName === "string" ? record.collectionName.trim() : "";
    if (!feedUrl || !name || hits.some((hit) => hit.feedUrl === feedUrl)) {
      continue;
    }
    const artist = typeof record.artistName === "string" ? record.artistName.trim() : "";
    const episodes = typeof record.trackCount === "number" ? record.trackCount : 0;
    const updated = typeof record.releaseDate === "string" ? published(record.releaseDate) : "";
    hits.push({ name, artist, feedUrl, episodes, updated });
  }
  return hits;
}

/** Draw the search hits. Choosing one adds its feed. */
function renderPodcastHits(hits: PodcastHit[]): void {
  const list = document.querySelector<HTMLElement>("#podcastResults");
  if (!list) {
    return;
  }
  list.replaceChildren();
  list.hidden = false;
  for (const hit of hits) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "podcast-hit";
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = hit.name;
    const detail = document.createElement("span");
    detail.className = "detail";
    const count = hit.episodes === 1 ? "1 episode" : `${hit.episodes} episodes`;
    const parts = [hit.artist, count];
    if (hit.updated) {
      parts.push(hit.updated);
    }
    detail.textContent = parts.filter((part) => part !== "").join(" · ");
    button.append(name, detail);
    button.addEventListener("click", () => {
      addPodcast(hit.feedUrl);
    });
    list.append(button);
  }
}

/** Add the podcast or channel from the form. An address already listed is kept. */
function submitAdd(event: Event): void {
  event.preventDefault();
  if (addKind === "podcast") {
    const raw = document.querySelector<HTMLInputElement>("#addRss")?.value.trim() ?? "";
    if (!raw) {
      setAddError("Enter a podcast name or an RSS address.");
      return;
    }
    const url = httpUrl(raw);
    if (url) {
      clearPodcastResults();
      if (addPodcast(url)) {
        const input = document.querySelector<HTMLInputElement>("#addRss");
        if (input) {
          input.value = "";
        }
        syncPodcastAction();
      }
      return;
    }
    void searchPodcasts(raw);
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
  setAddError("");
  for (const id of ["addName", "addAudio", "addAbout"]) {
    const input = document.querySelector<HTMLInputElement>(`#${id}`);
    if (input) {
      input.value = "";
    }
  }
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
  document.querySelector("#addRss")?.addEventListener("input", () => {
    syncPodcastAction();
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
