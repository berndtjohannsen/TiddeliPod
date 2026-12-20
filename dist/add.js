import { drawChannels } from "./channels.js";
import { note, setLine } from "./dom.js";
import { httpUrl } from "./format.js";
import { exportList, importList, rememberChannel } from "./library.js";
import { drawPodcasts, refreshPodcast } from "./podcasts.js";
import { addPodcast, browsePodcasts, clearPodcastResults, researchPodcasts, searchChoice, searchPodcasts, setAddError, syncPodcastAction, } from "./search.js";
import { icons } from "./icons.js";
import { state } from "./session.js";
import { showStations } from "./stations.js";
/** Which tab of the add screen is open. */
let addKind = "podcast";
/** The Channel tab keeps the station list up. The address button opens the manual form. */
let otherStreamOpen = false;
/** Open the add screen in place of the player and the lists. */
export function showAdd() {
    addKind = "podcast";
    otherStreamOpen = false;
    syncAddKind();
    clearAddForm();
    setAddError("");
    resetLoadChoice();
    const line = document.querySelector("#note");
    if (line) {
        line.hidden = true;
    }
    const settings = document.querySelector("#settingsScreen");
    if (settings) {
        settings.hidden = true;
    }
    const help = document.querySelector("#helpScreen");
    if (help) {
        help.hidden = true;
    }
    const now = document.querySelector(".now");
    const lists = document.querySelector(".lists");
    const screen = document.querySelector("#addScreen");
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
export function hideAdd() {
    const settings = document.querySelector("#settingsScreen");
    const help = document.querySelector("#helpScreen");
    const now = document.querySelector(".now");
    const lists = document.querySelector(".lists");
    const screen = document.querySelector("#addScreen");
    if (screen) {
        screen.hidden = true;
    }
    if ((settings && !settings.hidden) || (help && !help.hidden)) {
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
function syncAddKind() {
    document.querySelector("#kindPodcast")?.setAttribute("aria-pressed", addKind === "podcast" ? "true" : "false");
    document.querySelector("#kindChannel")?.setAttribute("aria-pressed", addKind === "channel" ? "true" : "false");
    document.querySelector("#kindFile")?.setAttribute("aria-pressed", addKind === "file" ? "true" : "false");
    const list = document.querySelector(".load-list");
    const catalog = document.querySelector("#channelCatalog");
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
    const subscribed = document.querySelector("#subscribed");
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
    for (const field of document.querySelectorAll(".field[data-kind]")) {
        field.hidden = field.dataset.kind !== addKind;
    }
}
/** Keep the address form with the open tab. On Podcast it stays above the list. On Channel it sits under the address button. */
function placeForm() {
    const form = document.querySelector("#addForm");
    const slot = document.querySelector("#otherFields");
    const load = document.querySelector(".load-list");
    const subscribed = document.querySelector("#subscribed");
    const toggle = document.querySelector("#otherStream");
    if (!form || !slot || !load) {
        return;
    }
    const showManual = addKind === "channel" && otherStreamOpen;
    if (showManual) {
        slot.append(form);
        slot.hidden = false;
        form.hidden = false;
    }
    else {
        (subscribed ?? load).before(form);
        slot.hidden = true;
        form.hidden = addKind !== "podcast";
    }
    if (toggle) {
        toggle.setAttribute("aria-expanded", otherStreamOpen ? "true" : "false");
    }
    placeSave();
}
/** Podcast Search stays under the name. Channel Add stays under the address fields. */
function placeSave() {
    const form = document.querySelector("#addForm");
    const button = document.querySelector("#addSave");
    const name = document.querySelector(".field[data-kind='podcast']");
    if (!form || !button || !name) {
        return;
    }
    if (addKind === "podcast") {
        name.after(button);
        return;
    }
    form.append(button);
}
/** Empty the add form. */
function clearAddForm() {
    clearPodcastResults();
    for (const id of ["addRss", "addName", "addAudio", "addAbout", "listUrl"]) {
        const input = document.querySelector(`#${id}`);
        if (input) {
            input.value = "";
        }
    }
    syncPodcastAction();
}
/** The Import/Export tab starts at Export and Import. The file or address choice stays closed. */
function resetLoadChoice() {
    const load = document.querySelector("#listLoad");
    const choice = document.querySelector("#loadChoice");
    if (load) {
        load.hidden = false;
    }
    if (choice) {
        choice.hidden = true;
    }
    setListError("");
}
/** Open the file or address choice. Import itself does not read anything yet. */
function openLoadChoice() {
    const load = document.querySelector("#listLoad");
    const choice = document.querySelector("#loadChoice");
    if (load) {
        load.hidden = true;
    }
    if (choice) {
        choice.hidden = false;
    }
    setListError("");
}
/** Show or clear the list loader's own message. */
function setListError(message) {
    setLine("#listError", message);
}
/** Add the podcast or channel from the form. An address already listed is kept. */
function submitAdd(event) {
    event.preventDefault();
    if (addKind === "podcast") {
        const raw = document.querySelector("#addRss")?.value.trim() ?? "";
        if (!raw) {
            const choice = searchChoice();
            if (choice.country !== "" || choice.topic !== "") {
                void browsePodcasts();
                return;
            }
            setAddError("Enter a podcast name or an RSS address.");
            return;
        }
        const url = httpUrl(raw);
        if (url) {
            clearPodcastResults();
            if (addPodcast(url)) {
                const input = document.querySelector("#addRss");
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
    const name = document.querySelector("#addName")?.value.trim() ?? "";
    const url = httpUrl(document.querySelector("#addAudio")?.value ?? "");
    const description = document.querySelector("#addAbout")?.value.trim() ?? "";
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
        const input = document.querySelector(`#${id}`);
        if (input) {
            input.value = "";
        }
    }
    note(`Added ${name}.`);
}
/** Write the list out. A phone opens the share sheet when the browser can share the file. */
async function exportListFile() {
    const file = new File([`${JSON.stringify(exportList(), null, 2)}\n`], "tiddelipod.json", { type: "application/json" });
    if (phoneCanShare(file)) {
        try {
            await navigator.share({ files: [file], title: "TiddeliPod" });
            return;
        }
        catch (error) {
            // Closing the sheet is a choice. Any other failure saves the file instead.
            if (error instanceof DOMException && error.name === "AbortError") {
                return;
            }
        }
    }
    saveListFile(file);
}
/** A phone whose browser can hand the list file to another app. */
function phoneCanShare(file) {
    const phone = window.matchMedia("(hover: none) and (pointer: coarse)").matches;
    if (!phone || typeof navigator.share !== "function" || typeof navigator.canShare !== "function") {
        return false;
    }
    try {
        return navigator.canShare({ files: [file] });
    }
    catch {
        return false;
    }
}
/** Ask the browser to save tiddelipod.json. Played marks and positions stay out. */
function saveListFile(file) {
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}
/** Read a list file and add the podcasts and channels it contains. */
async function loadFile(file) {
    setListError("");
    try {
        const data = JSON.parse(await file.text());
        await finishImport(importList(data));
    }
    catch {
        setListError("That list has no podcasts or channels.");
    }
}
/** Read a list from an http or https address. The page tries first, then the local server. */
async function loadLink() {
    const url = httpUrl(document.querySelector("#listUrl")?.value ?? "");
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
    }
    catch {
        setListError("That list has no podcasts or channels.");
    }
}
/** The list at an address, or nothing when it cannot be read. */
async function fetchList(url) {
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
    }
    catch {
        return null;
    }
}
/** Read one address from the page. A blocked address returns nothing. */
async function readList(url) {
    try {
        const response = await fetch(url);
        if (!response.ok) {
            return null;
        }
        const data = await response.json();
        if (typeof data !== "object" || data === null || !("feeds" in data)) {
            return null;
        }
        return data;
    }
    catch {
        return null;
    }
}
/** Show the result of a load and fetch any new podcasts. The list already here stays. */
async function finishImport(result) {
    const line = importNote(result);
    if (result.added === 0) {
        setListError(line);
        return;
    }
    drawChannels();
    drawPodcasts();
    hideAdd();
    note(line);
    await Promise.all(result.podcasts.map((url) => refreshPodcast(url)));
}
/** A short line for what was added, and what was already in the list. */
function importNote(result) {
    const added = [];
    if (result.addedPodcasts === 1) {
        added.push("1 podcast");
    }
    else if (result.addedPodcasts > 1) {
        added.push(`${result.addedPodcasts} podcasts`);
    }
    if (result.addedChannels === 1) {
        added.push("1 channel");
    }
    else if (result.addedChannels > 1) {
        added.push(`${result.addedChannels} channels`);
    }
    let line = added.length === 0 ? "Nothing new." : `Added ${added.join(" and ")}.`;
    if (result.skipped === 1) {
        line += " 1 was already in the list.";
    }
    else if (result.skipped > 1) {
        line += ` ${result.skipped} were already in the list.`;
    }
    return line;
}
/** Wire the add screen. A new item is written to the library file. */
export function wireAdd() {
    /* The address button uses the same chevron as a podcast row. */
    const streamMark = document.querySelector("#otherStream .other-stream-mark");
    if (streamMark) {
        streamMark.innerHTML = icons.chevron;
    }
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
        void exportListFile();
    });
    document.querySelector("#addForm")?.addEventListener("submit", (event) => {
        submitAdd(event);
    });
    document.querySelector("#addRss")?.addEventListener("input", () => {
        syncPodcastAction();
    });
    document.querySelector("#searchLanguage")?.addEventListener("change", () => {
        researchPodcasts();
    });
    document.querySelector("#searchTopic")?.addEventListener("change", () => {
        researchPodcasts();
    });
    const file = document.querySelector("#listFile");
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
