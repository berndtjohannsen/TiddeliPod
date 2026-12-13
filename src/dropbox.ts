/** The optional Dropbox list. One file, tiddelipod.json, in the user's own Dropbox app folder. */
import { adoptSharedFile, libraryFileText, libraryParked } from "./library.js";
import { castView, configFileName, configFileText, player, reconcileSharedConfig, state } from "./session.js";
import { failureReason, log } from "./log.js";

/** A hosted copy may put its app key here. A visitor's own key, saved on the device, is used instead. */
const dropboxConfigUrl = "dropbox.json";

/** The app key typed on this device. Nothing here means the file's key is used. */
const deviceKey = "tiddelipod-dropbox-key";

/** Where the connection is kept on this device. The list itself stays in Dropbox. */
const storeKey = "tiddelipod-dropbox";

/** The file date last accepted or written here. Zero means this Dropbox has not been used yet. */
const seenKey = "tiddelipod-dropbox-seen";

/** Held only while Dropbox's page is open, so the return can be checked. */
const pendingKey = "tiddelipod-dropbox-auth";

/** Which connected cloud keeps the list. OneDrive waits while this is Dropbox. */
const cloudKey = "tiddelipod-shared-cloud";

/** The one shared file inside the Dropbox app folder. */
const sharedPath = "/tiddelipod.json";

/** The choices file inside the same app folder. */
const configPath = `/${configFileName}`;

/** The date of the choices file last accepted or written in this Dropbox. */
const configSeenKey = "tiddelipod-dropbox-config-seen";

/** Dropbox sign-in, and the file calls. A browser app uses PKCE and sends no secret. */
const authorizeUrl = "https://www.dropbox.com/oauth2/authorize";
const tokenUrl = "https://api.dropboxapi.com/oauth2/token";
const apiRoot = "https://api.dropboxapi.com/2";
const contentRoot = "https://content.dropboxapi.com/2";

/** Permission asked of the user: read and write this app's own folder, including the file date. */
const scope = "files.metadata.read files.content.read files.content.write";

/** What Connect did. A redirect does not come back to this call. */
export type DropboxChoice = "unready" | "failed" | "opened";

/** The connection kept on this device. The access permission is the short one. */
interface DropboxSession {
  appKey: string;
  refreshToken: string;
  accessToken: string;
  accessUntil: number;
}

/** Dropbox's description of the list file. */
interface FileMeta {
  server_modified?: string;
}

/** Dropbox's token reply. expires_in arrives as a number. */
interface TokenReply {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
}

/** The app key from dropbox.json, used when this device has not typed one. */
let fileKey = "";

/** The app key this visit uses. */
let appKey = "";

/** The connection loaded for this visit. Nothing until prepare or a successful sign-in. */
let session: DropboxSession | null = null;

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

/** The app key in use. Empty until a file or this device provides one. */
export function dropboxAppKey(): string {
  return appKey;
}

/** True when this device has an app key to connect with. */
export function dropboxReady(): boolean {
  return appKey !== "";
}

/** True when this device has chosen Dropbox, even if the connection must be allowed again. */
export function dropboxChosen(): boolean {
  return savedNow() !== null;
}

/** What Settings shows for the Dropbox group. */
export function dropboxState(): { ready: boolean; connected: boolean; needsConnect: boolean } {
  const saved = savedNow();
  return {
    ready: dropboxReady(),
    connected: saved !== null && !needsConnect,
    needsConnect: saved !== null && needsConnect,
  };
}

/** Remember the app key typed on this device. A different key drops the old connection. */
export function rememberDropboxAppKey(value: string): void {
  const next = value.trim();
  localStorage.setItem(deviceKey, next);
  appKey = next;
  const saved = savedNow();
  if (saved && saved.appKey !== next) {
    disconnectDropbox();
  }
}

/** Redraw after a shared file replaces the list. */
export function setDropboxAdopted(handler: (podcastsChanged: boolean) => Promise<void>): void {
  adopted = handler;
}

/** Dropbox reads and writes wait until the list in this browser has been loaded. */
export function dropboxFollowsLibrary(): void {
  followLibrary = true;
}

/** Finish a return from Dropbox's page, and load a connection saved earlier. */
export async function prepareDropbox(): Promise<void> {
  await readAppKey();
  session = readSaved();
  loaded = true;
  if (session && session.appKey !== appKey) {
    session = null;
    localStorage.removeItem(storeKey);
    rememberSeen(0);
    releaseThisCloud();
  }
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
    log("debug", `Dropbox sign-in was closed. ${error}`);
    log("information", "Dropbox was not connected.");
    return;
  }
  if (code === null) {
    log("information", "Dropbox could not be connected.");
    return;
  }
  try {
    session = await exchangeCode(code, pending.verifier);
    writeSaved(session);
    needsConnect = false;
    rememberSeen(0);
    keepThisCloud();
    log("information", "The list is in Dropbox.");
  } catch (reason) {
    log("debug", `Dropbox could not be connected. ${failureReason(reason)}`);
    log("information", "Dropbox could not be connected.");
  }
}

/** Send the user to Dropbox's page. This page is left. */
export async function beginDropbox(): Promise<DropboxChoice> {
  if (!dropboxReady()) {
    return "unready";
  }
  try {
    const verifier = randomVerifier();
    const state = randomVerifier();
    sessionStorage.setItem(pendingKey, JSON.stringify({ verifier, state }));
    keepThisCloud();
    const url = new URL(authorizeUrl);
    url.searchParams.set("client_id", appKey);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("redirect_uri", redirectUri());
    url.searchParams.set("code_challenge", await codeChallenge(verifier));
    url.searchParams.set("code_challenge_method", "S256");
    url.searchParams.set("token_access_type", "offline");
    url.searchParams.set("scope", scope);
    url.searchParams.set("state", state);
    location.assign(url.href);
    return "opened";
  } catch (error) {
    log("debug", `Dropbox could not be opened. ${failureReason(error)}`);
    return "failed";
  }
}

/** Forget the connection on this device. The file in Dropbox is left as it is. */
export function disconnectDropbox(): void {
  session = null;
  loaded = true;
  needsConnect = false;
  holdingNewer = false;
  localStorage.removeItem(storeKey);
  rememberSeen(0);
  clearPending();
  releaseThisCloud();
}

/** Look at the Dropbox file. While sound is playing, a newer file waits unless this start asked for it. */
export function syncDropbox(force = false): Promise<boolean> {
  return queue(async () => {
    let heard = true;
    try {
      await syncNow(force);
    } catch (error) {
      heard = false;
      log("debug", `Dropbox could not be read. ${failureReason(error)}`);
      log("information", "Dropbox could not be read.");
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
export function publishDropboxConfig(): Promise<void> {
  return queue(async () => {
    try {
      await syncConfig(true);
    } catch (error) {
      log("debug", `The shared choices could not be updated. ${failureReason(error)}`);
      log("information", "The shared choices could not be updated.");
    }
  });
}

/** Saves publish the list here when Dropbox is the shared file. */
export async function publishDropbox(): Promise<string> {
  try {
    await queue(publishNow);
    publishNoted = false;
    return "";
  } catch (error) {
    const reason = `Dropbox could not be updated. ${failureReason(error)}`;
    log("debug", reason);
    if (!publishNoted) {
      publishNoted = true;
      log("information", "Dropbox could not be updated.");
    }
    return reason;
  }
}

/** Run one Dropbox task after the one already running. */
function queue<T>(task: () => Promise<T>): Promise<T> {
  const run = tail.then(task, task);
  tail = run.then(() => undefined, () => undefined);
  return run;
}

/** Read the hosted app key, then let a key saved on this device replace it. */
async function readAppKey(): Promise<void> {
  fileKey = "";
  try {
    const response = await fetch(dropboxConfigUrl, { cache: "no-store" });
    if (response.ok) {
      const data: unknown = await response.json();
      if (typeof data === "object" && data !== null && "appKey" in data) {
        const key = (data as { appKey: unknown }).appKey;
        if (typeof key === "string") {
          fileKey = key.trim();
        }
      }
    }
  } catch {
    fileKey = "";
  }
  const stored = localStorage.getItem(deviceKey);
  appKey = stored === null ? fileKey : stored.trim();
}

/** The saved connection, read once per visit unless sign-in replaces it. */
function savedNow(): DropboxSession | null {
  if (!loaded) {
    session = readSaved();
    loaded = true;
  }
  return session;
}

/** The connection stored on this device, or nothing. */
function readSaved(): DropboxSession | null {
  try {
    const raw = localStorage.getItem(storeKey);
    if (raw === null) {
      return null;
    }
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data) || typeof data.refreshToken !== "string" || data.refreshToken === "") {
      return null;
    }
    if (typeof data.appKey !== "string" || data.appKey === "") {
      return null;
    }
    return {
      appKey: data.appKey,
      refreshToken: data.refreshToken,
      accessToken: typeof data.accessToken === "string" ? data.accessToken : "",
      accessUntil: typeof data.accessUntil === "number" ? data.accessUntil : 0,
    };
  } catch {
    return null;
  }
}

/** Keep the connection on this device. */
function writeSaved(next: DropboxSession): void {
  session = next;
  loaded = true;
  localStorage.setItem(storeKey, JSON.stringify(next));
}

/** The sign-in check stored for the jump to Dropbox. */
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

/** Remove the sign-in values from the address so a refresh does not try again. */
function stripSignIn(url: URL): void {
  for (const key of ["code", "state", "error", "error_description"]) {
    url.searchParams.delete(key);
  }
  history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
}

/** This page, without a query, which is the address Dropbox sends the user back to. */
function redirectUri(): string {
  return `${location.origin}${location.pathname}`;
}

/** A random sign-in value. Thirty-two bytes is long enough for Dropbox. */
function randomVerifier(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base64Url(bytes);
}

/** The sign-in check Dropbox expects from the verifier. */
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

/** Trade Dropbox's code for a connection. No app secret is sent. */
async function exchangeCode(code: string, verifier: string): Promise<DropboxSession> {
  const body = new URLSearchParams({
    client_id: appKey,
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

/** A permission Dropbox will accept for a file call. */
async function accessToken(): Promise<string> {
  const saved = savedNow();
  if (!saved) {
    throw new Error("Dropbox is not connected.");
  }
  if (saved.accessToken !== "" && saved.accessUntil > Date.now() + 60_000) {
    return saved.accessToken;
  }
  const body = new URLSearchParams({
    client_id: saved.appKey,
    grant_type: "refresh_token",
    refresh_token: saved.refreshToken,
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
async function tokenSession(body: URLSearchParams, previous: DropboxSession | null): Promise<DropboxSession> {
  const response = await fetch(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const reply = await response.json() as TokenReply;
  if (!response.ok || typeof reply.access_token !== "string") {
    const detail = reply.error_description ?? reply.error ?? `Dropbox replied ${response.status}.`;
    throw new Error(detail);
  }
  const refreshToken = typeof reply.refresh_token === "string" && reply.refresh_token !== ""
    ? reply.refresh_token
    : previous?.refreshToken ?? "";
  if (refreshToken === "") {
    throw new Error("Dropbox did not return a connection.");
  }
  const expiresIn = Number(reply.expires_in);
  const seconds = Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 14400;
  return {
    appKey,
    refreshToken,
    accessToken: reply.access_token,
    accessUntil: Date.now() + seconds * 1000,
  };
}

/** The list file's date, or nothing when Dropbox does not have it yet. */
function readModified(token: string): Promise<number | null> {
  return readModifiedAt(token, sharedPath);
}

/** One file's date, or nothing when Dropbox does not have it yet. */
async function readModifiedAt(token: string, path: string): Promise<number | null> {
  const response = await fetch(`${apiRoot}/files/get_metadata`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ path }),
  });
  if (await missingFile(response)) {
    return null;
  }
  if (response.status === 401) {
    throw new Error("Dropbox replied 401.");
  }
  if (!response.ok) {
    throw new Error(`Dropbox replied ${response.status}.`);
  }
  const item = await response.json() as FileMeta;
  return modifiedAt(item.server_modified);
}

/** The list file itself. */
function readSharedFile(token: string): Promise<{ text: string; modified: number }> {
  return readNamedFile(token, sharedPath);
}

/** One file in the app folder. */
async function readNamedFile(token: string, path: string): Promise<{ text: string; modified: number }> {
  const response = await fetch(`${contentRoot}/files/download`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Dropbox-API-Arg": JSON.stringify({ path }),
    },
  });
  if (response.status === 401) {
    throw new Error("Dropbox replied 401.");
  }
  if (!response.ok) {
    throw new Error(`Dropbox replied ${response.status}.`);
  }
  const header = response.headers.get("Dropbox-API-Result");
  let modified = Date.now();
  if (header) {
    try {
      const item = JSON.parse(header) as FileMeta;
      modified = modifiedAt(item.server_modified);
    } catch {
      modified = Date.now();
    }
  }
  return { text: await response.text(), modified };
}

/** Write the current list and return the file's own date. */
function writeSharedFile(token: string): Promise<number> {
  return writeNamedFile(token, sharedPath, libraryFileText());
}

/** Write one file in the app folder and return its own date. */
async function writeNamedFile(token: string, path: string, body: string): Promise<number> {
  const response = await fetch(`${contentRoot}/files/upload`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/octet-stream",
      "Dropbox-API-Arg": JSON.stringify({
        path,
        mode: { ".tag": "overwrite" },
        autorename: false,
        mute: true,
      }),
    },
    body,
  });
  if (response.status === 401) {
    throw new Error("Dropbox replied 401.");
  }
  if (!response.ok) {
    throw new Error(`Dropbox replied ${response.status}.`);
  }
  const item = await response.json() as FileMeta;
  return modifiedAt(item.server_modified);
}

/** Read or write the choices file. A user change is written even while sound is playing. */
async function syncConfig(forceWrite = false): Promise<void> {
  if (libraryParked() || !dropboxChosen()) {
    return;
  }
  if (!forceWrite && !followLibrary) {
    return;
  }
  await reconcileSharedConfig(
    async () => {
      const modified = await withToken((token) => readModifiedAt(token, configPath));
      if (modified === null) {
        return null;
      }
      return withToken((token) => readNamedFile(token, configPath));
    },
    () => withToken((token) => writeNamedFile(token, configPath, configFileText())),
    configSeenKey,
    forceWrite,
  );
}

/** True when Dropbox says the list file is not there yet. */
async function missingFile(response: Response): Promise<boolean> {
  if (response.status !== 409) {
    return false;
  }
  const text = await response.text();
  return text.includes("not_found");
}

/** Dropbox's file date, or now when the reply has none. */
function modifiedAt(value: string | undefined): number {
  const modified = Date.parse(value ?? "");
  return Number.isFinite(modified) ? modified : Date.now();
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

/** Read Dropbox when this player can accept a change. A playing player waits. */
async function syncNow(force: boolean): Promise<void> {
  if (!followLibrary || libraryParked() || !dropboxChosen()) {
    return;
  }
  const modified = await withToken((token) => readModified(token));
  const seen = seenModified();
  if (modified === null) {
    const written = await withToken((token) => writeSharedFile(token));
    rememberSeen(written);
    holdingNewer = false;
    log("information", "The list was written to Dropbox.");
    return;
  }
  const newer = seen === 0 || modified > seen;
  if (!newer) {
    holdingNewer = false;
    if (modified < seen) {
      const written = await withToken((token) => writeSharedFile(token));
      rememberSeen(written);
      log("debug", "Wrote the shared list to Dropbox.");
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
  const found = await withToken((token) => readSharedFile(token));
  await takeFile(found.text, found.modified);
}

/** Write this player's list when it is the current copy. A newer file is left untouched. */
async function publishNow(): Promise<void> {
  if (!followLibrary || libraryParked() || holdingNewer || !dropboxChosen()) {
    return;
  }
  const modified = await withToken((token) => readModified(token));
  const seen = seenModified();
  if (modified !== null && (seen === 0 || modified > seen)) {
    if (!holdingNewer) {
      log("information", "A newer shared list is waiting until playback stops.");
    }
    holdingNewer = true;
    return;
  }
  const written = await withToken((token) => writeSharedFile(token));
  rememberSeen(written);
  if (modified === null) {
    log("information", "The list was written to Dropbox.");
  } else {
    log("debug", "Wrote the shared list to Dropbox.");
  }
}

/** The date of the Dropbox file last accepted or written here. */
function seenModified(): number {
  const raw = localStorage.getItem(seenKey);
  const parsed = raw === null ? 0 : Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/** Remember the Dropbox file's own date. */
function rememberSeen(modified: number): void {
  if (modified > 0) {
    localStorage.setItem(seenKey, String(modified));
    return;
  }
  localStorage.removeItem(seenKey);
}

/** Dropbox keeps the list until the user disconnects it. */
function keepThisCloud(): void {
  localStorage.setItem(cloudKey, "dropbox");
}

/** Let OneDrive keep the list again after Dropbox is disconnected. */
function releaseThisCloud(): void {
  if (localStorage.getItem(cloudKey) === "dropbox") {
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
