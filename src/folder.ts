/** The optional shared folder. One file, tiddelipod.json, holds the list, positions, and played marks. */
import { adoptSharedFile, libraryFileText, libraryParked, setSharedPublish } from "./library.js";
import { dropboxChosen, dropboxFollowsLibrary, publishDropbox, publishDropboxConfig, syncDropbox } from "./dropbox.js";
import { oneDriveChosen, oneDriveFollowsLibrary, publishOneDrive, publishOneDriveConfig, syncOneDrive } from "./onedrive.js";
import { castView, configFileName, configFileText, player, reconcileSharedConfig, setSharedConfigPublish, state } from "./session.js";
import { failureReason, log } from "./log.js";

/** Read or write access. The picker types are not in this compiler's library yet. */
interface FolderPermission {
  mode: "readwrite";
}

/** The folder question this compiler's library does not know. */
interface FolderPickerWindow {
  showDirectoryPicker?: (options?: { id?: string; mode?: "readwrite" }) => Promise<FileSystemDirectoryHandle>;
}

/** Permission questions on a folder handle. */
interface FolderAccess {
  queryPermission(descriptor: FolderPermission): Promise<PermissionState>;
  requestPermission(descriptor: FolderPermission): Promise<PermissionState>;
}

/** A writable file handle. createWritable is the shared-folder write. */
interface FolderFile extends FileSystemFileHandle {
  createWritable(): Promise<FileSystemWritableFileStream>;
}

/** What choosing or allowing a folder did. */
export type FolderChoice = "chosen" | "allowed" | "closed" | "denied" | "failed";

/** Where the chosen folder handle is kept. It cannot live in the settings text. */
const folderDbName = "tiddelipod";
const folderStoreName = "folder";
const folderKey = "directory";

/** The file's own date, remembered here so the shared file needs no timestamp field. */
const seenKey = "tiddelipod-folder-seen";

/** Which connected cloud keeps the list. Empty means the folder, when one is chosen. */
const cloudKey = "tiddelipod-shared-cloud";

/** The one shared file inside the chosen folder. */
const sharedName = "tiddelipod.json";

/** The date of the choices file last accepted or written in this folder. */
const configSeenKey = "tiddelipod-folder-config-seen";

/** The folder chosen for the shared list. Nothing until one is remembered. */
let folder: FileSystemDirectoryHandle | null = null;

/** True when this visit may already read and write that folder. */
let folderAllowed = false;

/** A newer file arrived while sound was playing. It is applied when the sound stops. */
let holdingNewer = false;

/** True after the browser's own list has been loaded, so a folder write cannot replace it too early. */
let followLibrary = false;

/** File work runs one at a time. */
let tail: Promise<void> = Promise.resolve();

/** Told when a newer file has been taken into this player. The argument is true when podcasts were added or removed. */
let adopted: (podcastsChanged: boolean) => Promise<void> = async () => {};

/** The browser's folder question, or nothing when this browser has none. */
function directoryPicker(): FolderPickerWindow["showDirectoryPicker"] {
  const pick = (window as unknown as FolderPickerWindow).showDirectoryPicker;
  return typeof pick === "function" ? pick.bind(window) : undefined;
}

/** True when this browser can ask for a real folder. */
export function canChooseFolder(): boolean {
  return typeof directoryPicker() === "function";
}

/** The name to show, and whether the folder can be used yet. */
export function sharedFolderState(): { offered: boolean; chosen: boolean; name: string; allowed: boolean } {
  const name = folder?.name ?? "";
  return {
    offered: canChooseFolder(),
    chosen: folder !== null,
    name: name === "" ? "Chosen folder" : name,
    allowed: folder !== null && folderAllowed,
  };
}

/** Redraw after a shared file replaces the list. */
export function setSharedAdopted(handler: (podcastsChanged: boolean) => Promise<void>): void {
  adopted = handler;
}

/** The cloud that keeps the list, or nothing when the folder or this browser does. */
export function sharedCloudKind(): "dropbox" | "onedrive" | "" {
  const prefer = localStorage.getItem(cloudKey);
  const dropbox = dropboxChosen();
  const drive = oneDriveChosen();
  if (prefer === "dropbox" && dropbox) {
    return "dropbox";
  }
  if (prefer === "onedrive" && drive) {
    return "onedrive";
  }
  if (drive && !dropbox) {
    return "onedrive";
  }
  if (dropbox && !drive) {
    return "dropbox";
  }
  if (drive) {
    return "onedrive";
  }
  return "";
}

/** Folder reads and writes wait until the list in this browser has been loaded. The clouds wait with them. */
export function sharedFolderFollowsLibrary(): void {
  followLibrary = true;
  oneDriveFollowsLibrary();
  dropboxFollowsLibrary();
}

/** Run one folder task after the one already running. */
function queue(task: () => Promise<void>): Promise<void> {
  const run = tail.then(task, task);
  tail = run.then(() => undefined, () => undefined);
  return run;
}

/** Open the small store that keeps the folder handle. */
function openFolderStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(folderDbName, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(folderStoreName)) {
        request.result.createObjectStore(folderStoreName);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("The folder store could not be opened."));
  });
}

/** The remembered folder, or nothing when none was kept. */
async function loadFolder(): Promise<FileSystemDirectoryHandle | null> {
  const db = await openFolderStore();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(folderStoreName, "readonly").objectStore(folderStoreName).get(folderKey);
      request.onsuccess = () => {
        resolve(request.result instanceof FileSystemDirectoryHandle ? request.result : null);
      };
      request.onerror = () => reject(request.error ?? new Error("The saved folder could not be read."));
    });
  } finally {
    db.close();
  }
}

/** Remember the folder on this device. */
async function storeFolder(handle: FileSystemDirectoryHandle): Promise<void> {
  const db = await openFolderStore();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(folderStoreName, "readwrite");
      tx.objectStore(folderStoreName).put(handle, folderKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("The folder could not be remembered."));
    });
  } finally {
    db.close();
  }
}

/** Drop the remembered folder. The file in the folder is left as it is. */
async function clearFolder(): Promise<void> {
  const db = await openFolderStore();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(folderStoreName, "readwrite");
      tx.objectStore(folderStoreName).delete(folderKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("The folder could not be forgotten."));
    });
  } finally {
    db.close();
  }
}

/** Read and write permission for the shared folder. */
function folderAccess(handle: FileSystemDirectoryHandle): FolderAccess {
  return handle as unknown as FolderAccess;
}

/** The date of the shared file last accepted or written here. Zero means this folder has not been used yet. */
function seenModified(): number {
  const raw = localStorage.getItem(seenKey);
  const parsed = raw === null ? 0 : Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/** Remember the shared file's own date. */
function rememberSeen(modified: number): void {
  if (modified > 0) {
    localStorage.setItem(seenKey, String(modified));
    return;
  }
  localStorage.removeItem(seenKey);
}

/** True while this player or Chromecast is actually sounding. A pause is not sounding. */
function soundingNow(): boolean {
  if (castView.connected && castView.url !== "" && !castView.paused) {
    return true;
  }
  return Boolean(player) && state.track.kind !== "none" && !player.paused;
}

/** True when this visit may still use the folder. */
async function permitted(): Promise<boolean> {
  if (!folder) {
    return false;
  }
  try {
    folderAllowed = await folderAccess(folder).queryPermission({ mode: "readwrite" }) === "granted";
  } catch (error) {
    folderAllowed = false;
    log("debug", `The shared folder could not be used. ${failureReason(error)}`);
  }
  return folderAllowed;
}

/** The shared file, or nothing when the folder does not have it yet. */
function readSharedFile(): Promise<{ text: string; modified: number } | null> {
  return readNamedFile(sharedName);
}

/** One file in the folder, or nothing when it is not there yet. */
async function readNamedFile(name: string): Promise<{ text: string; modified: number } | null> {
  if (!folder) {
    return null;
  }
  try {
    const handle = await folder.getFileHandle(name);
    const file = await handle.getFile();
    return { text: await file.text(), modified: file.lastModified };
  } catch (error) {
    if (error instanceof DOMException && error.name === "NotFoundError") {
      return null;
    }
    throw error;
  }
}

/** Write the current list and return the file's own date. */
function writeSharedFile(): Promise<number> {
  return writeNamedFile(sharedName, libraryFileText());
}

/** Write one file in the folder and return its own date. */
async function writeNamedFile(name: string, text: string): Promise<number> {
  if (!folder) {
    throw new Error("No shared folder is chosen.");
  }
  const handle = await folder.getFileHandle(name, { create: true }) as FolderFile;
  const writable = await handle.createWritable();
  await writable.write(text);
  await writable.close();
  const file = await handle.getFile();
  return file.lastModified;
}

/** Read or write the choices file. A user change is written even while sound is playing. */
async function syncFolderConfig(forceWrite = false): Promise<void> {
  if (libraryParked() || !(await permitted())) {
    return;
  }
  if (!forceWrite && !followLibrary) {
    return;
  }
  await reconcileSharedConfig(
    () => readNamedFile(configFileName),
    () => writeNamedFile(configFileName, configFileText()),
    configSeenKey,
    forceWrite,
  );
}

/** Take a newer file into this player and remember its date. */
async function takeFile(text: string, modified: number): Promise<void> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    log("debug", `The shared list could not be read. ${failureReason(error)}`);
    log("information", "The shared list could not be read.");
    return;
  }
  let podcastsChanged = false;
  try {
    podcastsChanged = adoptSharedFile(data);
  } catch (error) {
    log("debug", `The shared list could not be read. ${failureReason(error)}`);
    log("information", "The shared list could not be read.");
    return;
  }
  rememberSeen(modified);
  holdingNewer = false;
  await adopted(podcastsChanged);
  log("information", "The shared list was updated.");
}

/** Read the folder when this player can accept a change. A playing player waits. */
async function syncNow(force: boolean): Promise<void> {
  if (!followLibrary || libraryParked() || !(await permitted())) {
    return;
  }
  const found = await readSharedFile();
  const seen = seenModified();
  if (!found) {
    const modified = await writeSharedFile();
    rememberSeen(modified);
    holdingNewer = false;
    log("information", "The list was written to the shared folder.");
    return;
  }
  const newer = seen === 0 || found.modified > seen;
  if (!newer) {
    holdingNewer = false;
    if (found.modified < seen) {
      const modified = await writeSharedFile();
      rememberSeen(modified);
      log("debug", "Wrote the shared list.");
    }
    return;
  }
  if (soundingNow() && !force) {
    if (!holdingNewer) {
      log("information", "A newer shared list is waiting until playback stops.");
    }
    holdingNewer = true;
    return;
  }
  await takeFile(found.text, found.modified);
}

/** Write this player's list when it is the current copy. A newer file is left untouched. */
async function publishNow(): Promise<void> {
  if (!followLibrary || libraryParked() || holdingNewer || !(await permitted())) {
    return;
  }
  const found = await readSharedFile();
  const seen = seenModified();
  if (found && (seen === 0 || found.modified > seen)) {
    if (!holdingNewer) {
      log("information", "A newer shared list is waiting until playback stops.");
    }
    holdingNewer = true;
    return;
  }
  const modified = await writeSharedFile();
  rememberSeen(modified);
  if (!found) {
    log("information", "The list was written to the shared folder.");
  } else {
    log("debug", "Wrote the shared list.");
  }
}

/** Look at the shared file. The connected cloud is the shared file, and the latest one wins. */
export function syncSharedFolder(force = false): Promise<void> {
  const cloud = sharedCloudKind();
  if (cloud === "dropbox") {
    return syncDropbox(force);
  }
  if (cloud === "onedrive") {
    return syncOneDrive(force);
  }
  return queue(async () => {
    try {
      await syncNow(force);
    } catch (error) {
      log("debug", `The shared folder could not be read. ${failureReason(error)}`);
      log("information", "The shared folder could not be read.");
    }
    try {
      await syncFolderConfig();
    } catch (error) {
      log("debug", `The shared choices could not be read. ${failureReason(error)}`);
      log("information", "The shared choices could not be read.");
    }
  });
}

/** Write the choices file to the place that is keeping the list. */
async function publishSharedConfig(): Promise<void> {
  const cloud = sharedCloudKind();
  if (cloud === "dropbox") {
    await publishDropboxConfig();
    return;
  }
  if (cloud === "onedrive") {
    await publishOneDriveConfig();
    return;
  }
  await queue(async () => {
    try {
      await syncFolderConfig(true);
    } catch (error) {
      log("debug", `The shared choices could not be updated. ${failureReason(error)}`);
      log("information", "The shared choices could not be updated.");
    }
  });
}

/** Ask for a folder and remember it. Closing the question leaves the current choice. */
export async function pickSharedFolder(): Promise<FolderChoice> {
  if (folder && !folderAllowed) {
    return allowSharedFolder();
  }
  try {
    const pick = directoryPicker();
    if (!pick) {
      return "failed";
    }
    const picked = await pick({ id: "tiddelipod-library", mode: "readwrite" });
    await storeFolder(picked);
    folder = picked;
    folderAllowed = true;
    holdingNewer = false;
    rememberSeen(0);
    return "chosen";
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return "closed";
    }
    log("debug", `The folder could not be chosen. ${failureReason(error)}`);
    return "failed";
  }
}

/** Ask again to use the folder already remembered. */
export async function allowSharedFolder(): Promise<FolderChoice> {
  if (!folder) {
    return "failed";
  }
  try {
    folderAllowed = await folderAccess(folder).requestPermission({ mode: "readwrite" }) === "granted";
    return folderAllowed ? "allowed" : "denied";
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return "closed";
    }
    log("debug", `The folder was not allowed. ${failureReason(error)}`);
    return "failed";
  }
}

/** Forget the folder. The list in this browser is left as it is. */
export async function forgetSharedFolder(): Promise<boolean> {
  try {
    await clearFolder();
  } catch (error) {
    log("debug", `The folder could not be forgotten. ${failureReason(error)}`);
    return false;
  }
  folder = null;
  folderAllowed = false;
  holdingNewer = false;
  rememberSeen(0);
  return true;
}

/** Restore the folder from the last visit. Permission may need another tap. */
export async function restoreSharedFolder(): Promise<void> {
  if (!canChooseFolder()) {
    return;
  }
  try {
    folder = await loadFolder();
    if (folder) {
      folderAllowed = await folderAccess(folder).queryPermission({ mode: "readwrite" }) === "granted";
      log("debug", folderAllowed ? `Folder ${folder.name} is allowed.` : `Folder ${folder.name} needs permission.`);
    }
  } catch (error) {
    folder = null;
    folderAllowed = false;
    log("debug", `The saved folder could not be read. ${failureReason(error)}`);
  }
}

/** Notice a newer file when the player is shown again. */
export function watchSharedFolder(): void {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      void syncSharedFolder();
    }
  });
}

/** True after the user has been told that a folder write failed. The slow position save must not repeat it. */
let publishNoted = false;

/** Saves publish the list here. The connected cloud is the shared file, and the latest one wins. */
async function publishSharedFolder(): Promise<string> {
  const cloud = sharedCloudKind();
  if (cloud === "dropbox") {
    return publishDropbox();
  }
  if (cloud === "onedrive") {
    return publishOneDrive();
  }
  try {
    await queue(publishNow);
    publishNoted = false;
    return "";
  } catch (error) {
    const reason = `The shared folder could not be updated. ${failureReason(error)}`;
    log("debug", reason);
    if (!publishNoted) {
      publishNoted = true;
      log("information", "The shared folder could not be updated.");
    }
    return reason;
  }
}

setSharedPublish(publishSharedFolder);
setSharedConfigPublish(publishSharedConfig);
