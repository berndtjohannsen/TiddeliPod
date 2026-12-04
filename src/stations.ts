/** Stations beside the app. The Channel tab shows one station's channels, with Add on each row. */
import { drawChannels, dropChannel } from "./channels.js";
import { note } from "./dom.js";
import { httpUrl } from "./format.js";
import { rememberChannel } from "./library.js";
import { state } from "./session.js";

/** The station index beside the app. Each station file is named from here. */
const catalogIndex = "channels/index.json";

/** One station the index points at. The url is relative to the index file. */
interface StationRef {
  name: string;
  description: string;
  url: string;
}

/** One channel inside a station file. */
interface CatalogChannel {
  name: string;
  url: string;
  description: string;
}

/** Stations already read. Empty until the Channel tab has loaded the index. */
let stations: StationRef[] | null = null;

/** The station whose channels are listed. The first station is chosen once the index is read. */
let openStation = "";

/** Channels already read for a station file address. */
const stationChannels = new Map<string, CatalogChannel[]>();

/** A newer Channel-tab load replaces an older one that is still waiting. */
let catalogTicket = 0;

/** Show the station choices and the channels of the selected station. */
export async function showStations(): Promise<void> {
  const ticket = ++catalogTicket;
  setCatalogError("");
  if (!stations) {
    stations = await readStations();
  }
  if (ticket !== catalogTicket || !catalogVisible()) {
    return;
  }
  if (!stations) {
    setCatalogError("The station list could not be read.");
    renderStationBar([]);
    renderChannels([]);
    return;
  }
  if (!stations.some((station) => station.url === openStation)) {
    openStation = stations[0].url;
  }
  renderStationBar(stations);
  await showStation(openStation, ticket);
}

/** The Channel tab is showing this catalog. A tab change hides it. */
function catalogVisible(): boolean {
  const catalog = document.querySelector<HTMLElement>("#channelCatalog");
  return catalog !== null && !catalog.hidden;
}

/** Read one station file and list its channels. */
async function showStation(url: string, ticket: number): Promise<void> {
  let channels = stationChannels.get(url);
  if (!channels) {
    renderChannels([]);
  }
  if (!channels) {
    const read = await readStation(url);
    if (read) {
      stationChannels.set(url, read);
      channels = read;
    }
  }
  if (ticket !== catalogTicket || !catalogVisible() || openStation !== url) {
    return;
  }
  if (!channels) {
    setCatalogError("That station could not be read.");
    renderChannels([]);
    return;
  }
  renderChannels(channels);
}

/** Add one catalog channel and keep the station list open. */
function addCatalogChannel(channel: CatalogChannel): void {
  if (state.channels.some((item) => item.url === channel.url)) {
    return;
  }
  state.channels.push({ name: channel.name, url: channel.url, description: channel.description });
  rememberChannel(channel.name, channel.url, channel.description);
  drawChannels();
  note(`Added ${channel.name}.`);
  void showStations();
}

/** The station index, or nothing when the file cannot be read. */
async function readStations(): Promise<StationRef[] | null> {
  try {
    const response = await fetch(catalogIndex, { cache: "no-store" });
    if (!response.ok) {
      return null;
    }
    const data: unknown = await response.json();
    if (typeof data !== "object" || data === null || !("stations" in data)) {
      return null;
    }
    const list = (data as { stations: unknown }).stations;
    if (!Array.isArray(list)) {
      return null;
    }
    const next: StationRef[] = [];
    for (const item of list) {
      if (typeof item !== "object" || item === null) {
        continue;
      }
      const record = item as { name?: unknown; description?: unknown; url?: unknown };
      if (typeof record.name !== "string" || record.name.trim() === "") {
        continue;
      }
      if (typeof record.url !== "string" || record.url.trim() === "") {
        continue;
      }
      const description = typeof record.description === "string" ? record.description.trim() : "";
      next.push({
        name: record.name.trim(),
        description,
        url: new URL(record.url, new URL(catalogIndex, window.location.href)).href,
      });
    }
    return next.length > 0 ? next : null;
  } catch {
    return null;
  }
}

/** Channels from one station file, or nothing when the file cannot be read. */
async function readStation(url: string): Promise<CatalogChannel[] | null> {
  try {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) {
      return null;
    }
    const data: unknown = await response.json();
    if (typeof data !== "object" || data === null || !("channels" in data)) {
      return null;
    }
    const list = (data as { channels: unknown }).channels;
    if (!Array.isArray(list)) {
      return null;
    }
    const next: CatalogChannel[] = [];
    for (const item of list) {
      if (typeof item !== "object" || item === null) {
        continue;
      }
      const record = item as { name?: unknown; url?: unknown; description?: unknown };
      const address = typeof record.url === "string" ? httpUrl(record.url) : "";
      if (!address || typeof record.name !== "string" || record.name.trim() === "") {
        continue;
      }
      const description = typeof record.description === "string" ? record.description.trim() : "";
      if (!next.some((channel) => channel.url === address)) {
        next.push({ name: record.name.trim(), url: address, description });
      }
    }
    return next;
  } catch {
    return null;
  }
}

/** Draw the station choices. The selected one stays pressed. */
function renderStationBar(list: StationRef[]): void {
  const bar = document.querySelector("#stationBar");
  const about = document.querySelector<HTMLElement>("#stationAbout");
  if (about) {
    const current = list.find((station) => station.url === openStation);
    about.textContent = current?.description ?? "";
    about.hidden = about.textContent === "";
  }
  if (!bar) {
    return;
  }
  bar.replaceChildren();
  for (const station of list) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = station.name;
    button.setAttribute("aria-pressed", station.url === openStation ? "true" : "false");
    button.addEventListener("click", () => {
      openStation = station.url;
      void showStations();
    });
    bar.append(button);
  }
}

/** Draw the channels of the selected station. A check adds the channel. Clearing it removes it. */
function renderChannels(channels: CatalogChannel[]): void {
  const list = document.querySelector("#catalogList");
  if (!list) {
    return;
  }
  list.replaceChildren();
  for (const channel of channels) {
    const listed = state.channels.some((item) => item.url === channel.url);
    const row = document.createElement("label");
    row.className = "catalog-row";
    const text = document.createElement("span");
    text.className = "catalog-text";
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = channel.name;
    text.append(name);
    if (channel.description) {
      const detail = document.createElement("span");
      detail.className = "detail";
      detail.textContent = channel.description;
      text.append(detail);
    }
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = listed;
    box.setAttribute("aria-label", channel.name);
    box.addEventListener("change", () => {
      if (box.checked) {
        addCatalogChannel(channel);
        return;
      }
      dropChannel(channel.url);
      note(`Removed ${channel.name}.`);
      void showStations();
    });
    row.append(text, box);
    list.append(row);
  }
}

/** Show or clear the catalog's own message. */
function setCatalogError(message: string): void {
  const line = document.querySelector<HTMLElement>("#catalogError");
  if (!line) {
    return;
  }
  line.hidden = message === "";
  line.textContent = message;
}
