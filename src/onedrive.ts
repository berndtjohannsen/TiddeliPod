/** The optional OneDrive list. One file, tiddelipod.json, in the app folder Apps/TiddeliPod. */
import { adoptSharedFile, libraryFileText, libraryParked } from "./library.js";
import { castView, configFileName, configFileText, player, reconcileSharedConfig, state } from "./session.js";
import { failureReason, log } from "./log.js";

/** The public id of this copy's Microsoft app. Another copy replaces the id in this file. */
const onedriveConfigUrl = "onedrive.json";

/** Empty until onedrive.json has been read. A missing id leaves OneDrive unset. */
let onedriveClientId = "";

/** Where the connection is kept on this device. The list itself stays in OneDrive. */
const storeKey = "tiddelipod-onedrive";

/** The file date last accepted or written here. Zero means this OneDrive has not been used yet. */
const seenKey = "tiddelipod-onedrive-seen";

/** Held only while Microsoft's page is open, so the return can be checked. */
const pendingKey = "tiddelipod-onedrive-auth";

/** Which connected cloud keeps the list. Dropbox waits while this is OneDrive. */
const cloudKey = "tiddelipod-shared-cloud";

/** The one shared file inside the OneDrive app folder. */
const sharedName = "tiddelipod.json";

/** The date of the choices file last accepted or written in this OneDrive. */
const configSeenKey = "tiddelipod-onedrive-config-seen";

/** Microsoft sign-in, and the file calls. Personal and work accounts both use common. */
const authority = "https://login.microsoftonline.com/common/oauth2/v2.0";
const graphRoot = "https://graph.microsoft.com/v1.0/me/drive/special/approot";

/** Permission asked of the user: this app's own folder, and a connection that survives a restart. */
const scope = "https://graph.microsoft.com/Files.ReadWrite.AppFolder offline_access";

/** What Connect did. A redirect does not come back to this call. */
export type OneDriveChoice = "unready" | "failed" | "opened";

/** The connection kept on this device. The access permission is the short one. */
interface OneDriveSession {
  refreshToken: string;
  accessToken: string;
  accessUntil: number;
}

/** OneDrive's description of the list file. */
interface DriveItem {
  lastModifiedDateTime?: string;
  "@microsoft.graph.downloadUrl"?: string;
}

/** Microsoft's token reply. */
interface TokenReply {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

/** The connection loaded for this visit. Nothing until prepare or a successful sign-in. */
let session: OneDriveSession | null = null;

/** True once this visit has read the saved connection. */
let loaded = false;

/** True when the saved connection was refused and the user has to connect again. */
let needsConnect = false;

/** A newer file arrived while sound was playing. It is applied when the sound stops. */
let holdingNewer = false;

/** True after the browser's own list has been loaded, so a write cannot replace it too early. */
let followLibrary = false;

/** Told when a newer file has been taken into this player. The argument is true when podcasts were added or removed. */
let adopted: (podcastsChanged: boolean) => Promise<void> = async () => {};

/** File work runs one at a time. */
let tail: Promise<void> = Promise.resolve();

/** True after the user has been told that a write failed. The slow position save must not repeat it. */
let publishNoted = false;

/** True when this copy of the player has a Microsoft app id. */
export function oneDriveReady(): boolean {
  return onedriveClientId !== "";
}

/** True when this device has chosen OneDrive, even if the connection must be allowed again. */
export function oneDriveChosen(): boolean {
  return savedNow() !== null;
}

/** What Settings shows for the OneDrive group. */
export function oneDriveState(): { ready: boolean; connected: boolean; needsConnect: boolean } {
  const saved = savedNow();
  return {
    ready: oneDriveReady(),
    connected: saved !== null && !needsConnect,
    needsConnect: saved !== null && needsConnect,
  };
}

/** Redraw after a shared file replaces the list. */
export function setOneDriveAdopted(handler: (podcastsChanged: boolean) => Promise<void>): void {
  adopted = handler;
}

/** OneDrive reads and writes wait until the list in this browser has been loaded. */
export function oneDriveFollowsLibrary(): void {
  followLibrary = true;
}

/** Finish a return from Microsoft's page, and load a connection saved earlier. */
export async function prepareOneDrive(): Promise<void> {
  await readClientId();
  session = readSaved();
  loaded = true;
  const url = new URL(location.href);
  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error");
  const returnedState = url.searchParams.get("state");
  if (code === null && error === null) {
    return;
  }
  const pending = readPending();
  if (!pending || pending.state !== returnedState) {
    return;
  }
  clearPending();
  stripSignIn(url);
  if (error !== null) {
    log("debug", `OneDrive sign-in was closed. ${error}`);
    log("information", "OneDrive was not connected.");
    return;
  }
  if (!pending || pending.state !== returnedState || code === null) {
    log("information", "OneDrive could not be connected.");
    return;
  }
  try {
    session = await exchangeCode(code, pending.verifier);
    writeSaved(session);
    needsConnect = false;
    rememberSeen(0);
    keepThisCloud();
    log("information", "The list is in OneDrive.");
  } catch (reason) {
    log("debug", `OneDrive could not be connected. ${failureReason(reason)}`);
    log("information", "OneDrive could not be connected.");
  }
}

/** Send the user to Microsoft's page. This page is left. */
export async function beginOneDrive(): Promise<OneDriveChoice> {
  if (!oneDriveReady()) {
    return "unready";
  }
  try {
    const verifier = randomVerifier();
    const state = randomVerifier();
    sessionStorage.setItem(pendingKey, JSON.stringify({ verifier, state }));
    keepThisCloud();
    const url = new URL(`${authority}/authorize`);
    url.searchParams.set("client_id", onedriveClientId);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("redirect_uri", redirectUri());
    url.searchParams.set("response_mode", "query");
    url.searchParams.set("scope", scope);
    url.searchParams.set("code_challenge", await codeChallenge(verifier));
    url.searchParams.set("code_challenge_method", "S256");
    url.searchParams.set("state", state);
    location.assign(url.href);
    return "opened";
  } catch (error) {
    log("debug", `OneDrive could not be opened. ${failureReason(error)}`);
    return "failed";
  }
}

/** Forget the connection on this device. The file in OneDrive is left as it is. */
export function disconnectOneDrive(): void {
  session = null;
  loaded = true;
  needsConnect = false;
  holdingNewer = false;
  localStorage.removeItem(storeKey);
  rememberSeen(0);
  clearPending();
  releaseThisCloud();
}

/** Look at the OneDrive file. While sound is playing, a newer file waits unless this start asked for it. */
export function syncOneDrive(force = false): Promise<boolean> {
  return queue(async () => {
    let heard = true;
    try {
      await syncNow(force);
    } catch (error) {
      heard = false;
      log("debug", `OneDrive could not be read. ${failureReason(error)}`);
      log("information", "OneDrive could not be read.");
    }
    try {
      await syncConfig();
    } catch (error) {
      log("debug", `The shared choices could not be read. ${failureReason(error)}`);
      log("information", "The shared choices could not be read.");
    }
    return heard;
  });
}

/** Write the choices file. A user change does not wait for playback to stop. */
export function publishOneDriveConfig(): Promise<void> {
  return queue(async () => {
    try {
      await syncConfig(true);
    } catch (error) {
      log("debug", `The shared choices could not be updated. ${failureReason(error)}`);
      log("information", "The shared choices could not be updated.");
    }
  });
}

/** Saves publish the list here when OneDrive is the shared file. */
export async function publishOneDrive(): Promise<string> {
  try {
    await queue(publishNow);
    publishNoted = false;
    return "";
  } catch (error) {
    const reason = `OneDrive could not be updated. ${failureReason(error)}`;
    log("debug", reason);
    if (!publishNoted) {
      publishNoted = true;
      log("information", "OneDrive could not be updated.");
    }
    return reason;
  }
}

/** Run one OneDrive task after the one already running. */
function queue<T>(task: () => Promise<T>): Promise<T> {
  const run = tail.then(task, task);
  tail = run.then(() => undefined, () => undefined);
  return run;
}

/** Read this copy's Microsoft app id. A missing or empty file leaves OneDrive unset. */
async function readClientId(): Promise<void> {
  try {
    const response = await fetch(onedriveConfigUrl, { cache: "no-store" });
    if (!response.ok) {
      return;
    }
    const data: unknown = await response.json();
    if (typeof data !== "object" || data === null || !("clientId" in data)) {
      return;
    }
    const id = (data as { clientId: unknown }).clientId;
    if (typeof id === "string") {
      onedriveClientId = id.trim();
    }
  } catch {
    onedriveClientId = "";
  }
}

/** The saved connection, read once per visit unless sign-in replaces it. */
function savedNow(): OneDriveSession | null {
  if (!loaded) {
    session = readSaved();
    loaded = true;
  }
  return session;
}

/** The connection stored on this device, or nothing. */
function readSaved(): OneDriveSession | null {
  try {
    const raw = localStorage.getItem(storeKey);
    if (raw === null) {
      return null;
    }
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data) || typeof data.refreshToken !== "string" || data.refreshToken === "") {
      return null;
    }
    return {
      refreshToken: data.refreshToken,
      accessToken: typeof data.accessToken === "string" ? data.accessToken : "",
      accessUntil: typeof data.accessUntil === "number" ? data.accessUntil : 0,
    };
  } catch {
    return null;
  }
}

/** Keep the connection on this device. */
function writeSaved(next: OneDriveSession): void {
  session = next;
  loaded = true;
  localStorage.setItem(storeKey, JSON.stringify(next));
}

/** The sign-in check stored for the jump to Microsoft. */
function readPending(): { verifier: string; state: string } | null {
  try {
    const raw = sessionStorage.getItem(pendingKey);
    if (raw === null) {
      return null;
    }
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data) || typeof data.verifier !== "string" || typeof data.state !== "string") {
      return null;
    }
    return { verifier: data.verifier, state: data.state };
  } catch {
    return null;
  }
}

/** Drop the sign-in check. */
function clearPending(): void {
  sessionStorage.removeItem(pendingKey);
}

/** Leave the player address without Microsoft's sign-in query. */
function stripSignIn(url: URL): void {
  for (const key of ["code", "state", "session_state", "client_info", "error", "error_description", "error_uri"]) {
    url.searchParams.delete(key);
  }
  history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
}

/** This page, without a query, which is the address Microsoft sends the user back to. */
function redirectUri(): string {
  return `${location.origin}${location.pathname}`;
}

/** A random sign-in value. */
function randomVerifier(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base64Url(bytes);
}

/** The sign-in check Microsoft expects from the verifier. */
async function codeChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

/** Base64 that is safe in an address. */
function base64Url(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) {
    text += String.fromCharCode(byte);
  }
  return btoa(text).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

/** Trade Microsoft's code for a connection. */
async function exchangeCode(code: string, verifier: string): Promise<OneDriveSession> {
  const body = new URLSearchParams({
    client_id: onedriveClientId,
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri(),
    code_verifier: verifier,
  });
  return tokenSession(body, null);
}

/** Run a file call. A refused permission is renewed once. */
async function withToken<T>(task: (token: string) => Promise<T>): Promise<T> {
  try {
    return await task(await accessToken());
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes("401")) {
      throw error;
    }
    const saved = savedNow();
    if (saved) {
      saved.accessUntil = 0;
    }
    return task(await accessToken());
  }
}

/** A permission Microsoft will accept for a file call. */
async function accessToken(): Promise<string> {
  const saved = savedNow();
  if (!saved) {
    throw new Error("OneDrive is not connected.");
  }
  if (saved.accessToken !== "" && saved.accessUntil > Date.now() + 60_000) {
    return saved.accessToken;
  }
  const body = new URLSearchParams({
    client_id: onedriveClientId,
    grant_type: "refresh_token",
    refresh_token: saved.refreshToken,
    scope,
  });
  try {
    const next = await tokenSession(body, saved);
    writeSaved(next);
    needsConnect = false;
    return next.accessToken;
  } catch (error) {
    needsConnect = true;
    throw error;
  }
}

/** Read a token reply into a connection. */
async function tokenSession(body: URLSearchParams, previous: OneDriveSession | null): Promise<OneDriveSession> {
  const response = await fetch(`${authority}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const reply = await response.json() as TokenReply;
  if (!response.ok || typeof reply.access_token !== "string") {
    const detail = reply.error_description ?? reply.error ?? `OneDrive replied ${response.status}.`;
    throw new Error(detail);
  }
  const refreshToken = typeof reply.refresh_token === "string" && reply.refresh_token !== ""
    ? reply.refresh_token
    : previous?.refreshToken ?? "";
  if (refreshToken === "") {
    throw new Error("OneDrive did not return a connection.");
  }
  const expiresIn = typeof reply.expires_in === "number" ? reply.expires_in : 3600;
  return {
    refreshToken,
    accessToken: reply.access_token,
    accessUntil: Date.now() + expiresIn * 1000,
  };
}

/** The list file, or nothing when OneDrive does not have it yet. The bytes come from a short download address so the browser can read them. */
function readSharedFile(token: string): Promise<{ text: string; modified: number } | null> {
  return readNamedFile(token, sharedName);
}

/** One file in the app folder, or nothing when OneDrive does not have it yet. */
async function readNamedFile(token: string, name: string): Promise<{ text: string; modified: number } | null> {
  const found = await graph("GET", `${itemUrl(name)}?select=${encodeURIComponent("lastModifiedDateTime,@microsoft.graph.downloadUrl")}`, token);
  if (found.status === 404) {
    return null;
  }
  if (!found.response.ok) {
    throw new Error(`OneDrive replied ${found.response.status}.`);
  }
  const item = await found.response.json() as DriveItem;
  const download = item["@microsoft.graph.downloadUrl"];
  if (typeof download !== "string" || download === "") {
    throw new Error("OneDrive did not offer the list file.");
  }
  const content = await fetch(download);
  if (!content.ok) {
    throw new Error(`OneDrive replied ${content.status}.`);
  }
  const modified = Date.parse(item.lastModifiedDateTime ?? "");
  return { text: await content.text(), modified: Number.isFinite(modified) ? modified : Date.now() };
}

/** Write the current list and return the file's own date. */
function writeSharedFile(token: string): Promise<number> {
  return writeNamedFile(token, sharedName, libraryFileText());
}

/** Write one file in the app folder and return its own date. */
async function writeNamedFile(token: string, name: string, body: string): Promise<number> {
  const written = await graph("PUT", contentUrl(name), token, body);
  if (!written.response.ok) {
    throw new Error(`OneDrive replied ${written.response.status}.`);
  }
  const item = await written.response.json() as DriveItem;
  const modified = Date.parse(item.lastModifiedDateTime ?? "");
  return Number.isFinite(modified) ? modified : Date.now();
}

/** One call to the file. A refused permission is renewed once. */
async function graph(
  method: "GET" | "PUT",
  url: string,
  token: string,
  body?: string,
): Promise<{ response: Response; status: number }> {
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body,
  });
  return { response, status: response.status };
}

/** The file's description. */
function itemUrl(name: string): string {
  return `${graphRoot}:/${name}`;
}

/** The file's bytes. */
function contentUrl(name: string): string {
  return `${graphRoot}:/${name}:/content`;
}

/** Read or write the choices file. A user change is written even while sound is playing. */
async function syncConfig(forceWrite = false): Promise<void> {
  if (libraryParked() || !oneDriveChosen()) {
    return;
  }
  if (!forceWrite && !followLibrary) {
    return;
  }
  await reconcileSharedConfig(
    async () => withToken((token) => readNamedFile(token, configFileName)),
    () => withToken((token) => writeNamedFile(token, configFileName, configFileText())),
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

/** Read OneDrive when this player can accept a change. A playing player waits. */
async function syncNow(force: boolean): Promise<void> {
  if (!followLibrary || libraryParked() || !oneDriveChosen()) {
    return;
  }
  const found = await withToken((token) => readSharedFile(token));
  const seen = seenModified();
  if (!found) {
    const modified = await withToken((token) => writeSharedFile(token));
    rememberSeen(modified);
    holdingNewer = false;
    log("information", "The list was written to OneDrive.");
    return;
  }
  const newer = seen === 0 || found.modified > seen;
  if (!newer) {
    holdingNewer = false;
    if (found.modified < seen) {
      const modified = await withToken((token) => writeSharedFile(token));
      rememberSeen(modified);
      log("debug", "Wrote the shared list to OneDrive.");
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
  if (!followLibrary || libraryParked() || holdingNewer || !oneDriveChosen()) {
    return;
  }
  const found = await withToken((token) => readSharedFile(token));
  const seen = seenModified();
  if (found && (seen === 0 || found.modified > seen)) {
    if (!holdingNewer) {
      log("information", "A newer shared list is waiting until playback stops.");
    }
    holdingNewer = true;
    return;
  }
  const modified = await withToken((token) => writeSharedFile(token));
  rememberSeen(modified);
  if (!found) {
    log("information", "The list was written to OneDrive.");
  } else {
    log("debug", "Wrote the shared list to OneDrive.");
  }
}

/** The date of the OneDrive file last accepted or written here. */
function seenModified(): number {
  const raw = localStorage.getItem(seenKey);
  const parsed = raw === null ? 0 : Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/** Remember the OneDrive file's own date. */
function rememberSeen(modified: number): void {
  if (modified > 0) {
    localStorage.setItem(seenKey, String(modified));
    return;
  }
  localStorage.removeItem(seenKey);
}

/** OneDrive keeps the list until the user disconnects it. */
function keepThisCloud(): void {
  localStorage.setItem(cloudKey, "onedrive");
}

/** Let Dropbox keep the list again after OneDrive is disconnected. */
function releaseThisCloud(): void {
  if (localStorage.getItem(cloudKey) === "onedrive") {
    localStorage.removeItem(cloudKey);
  }
}

/** True while this player or Chromecast is actually sounding. A pause is not sounding. */
function soundingNow(): boolean {
  if (castView.connected && castView.url !== "" && !castView.paused) {
    return true;
  }
  return Boolean(player) && state.track.kind !== "none" && !player.paused;
}

/** A plain object, as opposed to null or an array. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
