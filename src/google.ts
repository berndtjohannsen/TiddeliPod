/** The optional Google Drive list. One file, tiddelipod.json, in Drive's app folder. */
import { adoptSharedFile, libraryFileText, libraryParked } from "./library.js";
import { castView, configFileName, configFileText, player, reconcileSharedConfig, state } from "./session.js";
import { failureReason, log } from "./log.js";

/** The public id of this copy's Google app. Another copy replaces the id in this file. */
const googleConfigUrl = "google.json";

/** Empty until google.json has been read. A missing id leaves Google Drive unset. */
let googleClientId = "";

/** Where the connection is kept on this device. The list itself stays in Google Drive. */
const storeKey = "tiddelipod-google";

/** The file date last accepted or written here. Zero means this Drive has not been used yet. */
const seenKey = "tiddelipod-google-seen";

/** Held only while Google's page is open, so the return can be checked. */
const pendingKey = "tiddelipod-google-auth";

/** Which connected cloud keeps the list. The others wait while this is Google Drive. */
const cloudKey = "tiddelipod-shared-cloud";

/** The one shared file inside Google Drive's app folder. */
const sharedName = "tiddelipod.json";

/** The date of the choices file last accepted or written in this Drive. */
const configSeenKey = "tiddelipod-google-config-seen";

/** Google sign-in, and the file calls. A browser app uses PKCE and sends no secret. */
const authorizeUrl = "https://accounts.google.com/o/oauth2/v2/auth";
const tokenUrl = "https://oauth2.googleapis.com/token";
const filesUrl = "https://www.googleapis.com/drive/v3/files";
const uploadUrl = "https://www.googleapis.com/upload/drive/v3/files";

/** Permission asked of the user: this app's own Drive folder, and nothing else. */
const scope = "https://www.googleapis.com/auth/drive.appdata";

/** What Connect did. A redirect does not come back to this call. */
export type GoogleChoice = "unready" | "failed" | "opened";

/** The connection kept on this device. The access permission is the short one. */
interface GoogleSession {
  refreshToken: string;
  accessToken: string;
  accessUntil: number;
}

/** One file in the app folder. */
interface GoogleFile {
  id: string;
  modifiedTime?: string;
}

/** Google's token reply. */
interface TokenReply {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

/** The connection loaded for this visit. Nothing until prepare or a successful sign-in. */
let session: GoogleSession | null = null;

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

/** True when this copy has a Google client id. */
export function googleReady(): boolean {
  return googleClientId !== "";
}

/** True when this device has chosen Google Drive, even if the connection must be allowed again. */
export function googleChosen(): boolean {
  return savedNow() !== null;
}

/** What Settings shows for the Google Drive group. */
export function googleState(): { ready: boolean; connected: boolean; needsConnect: boolean } {
  const saved = savedNow();
  return {
    ready: googleReady(),
    connected: saved !== null && !needsConnect,
    needsConnect: saved !== null && needsConnect,
  };
}

/** Redraw after a shared file replaces the list. */
export function setGoogleAdopted(handler: (podcastsChanged: boolean) => Promise<void>): void {
  adopted = handler;
}

/** Google Drive reads and writes wait until the list in this browser has been loaded. */
export function googleFollowsLibrary(): void {
  followLibrary = true;
}

/** Finish a return from Google's page, and load a connection saved earlier. */
export async function prepareGoogle(): Promise<void> {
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
    log("debug", `Google Drive sign-in was closed. ${error}`);
    log("information", "Google Drive was not connected.");
    return;
  }
  if (code === null) {
    log("information", "Google Drive could not be connected.");
    return;
  }
  try {
    session = await exchangeCode(code, pending.verifier);
    writeSaved(session);
    needsConnect = false;
    rememberSeen(0);
    keepThisCloud();
    log("information", "The list is in Google Drive.");
  } catch (reason) {
    log("debug", `Google Drive could not be connected. ${failureReason(reason)}`);
    log("information", "Google Drive could not be connected.");
  }
}

/** Send the user to Google's page. This page is left. */
export async function beginGoogle(): Promise<GoogleChoice> {
  if (!googleReady()) {
    return "unready";
  }
  try {
    const verifier = randomVerifier();
    const state = randomVerifier();
    sessionStorage.setItem(pendingKey, JSON.stringify({ verifier, state }));
    keepThisCloud();
    const url = new URL(authorizeUrl);
    url.searchParams.set("client_id", googleClientId);
    url.searchParams.set("redirect_uri", redirectUri());
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", scope);
    url.searchParams.set("code_challenge", await codeChallenge(verifier));
    url.searchParams.set("code_challenge_method", "S256");
    url.searchParams.set("state", state);
    url.searchParams.set("access_type", "offline");
    url.searchParams.set("prompt", "consent");
    location.assign(url.href);
    return "opened";
  } catch (error) {
    log("debug", `Google Drive could not be opened. ${failureReason(error)}`);
    return "failed";
  }
}

/** Forget the connection on this device. The file in Google Drive is left as it is. */
export function disconnectGoogle(): void {
  session = null;
  loaded = true;
  needsConnect = false;
  holdingNewer = false;
  localStorage.removeItem(storeKey);
  rememberSeen(0);
  clearPending();
  releaseThisCloud();
}

/** Look at the Google Drive file. While sound is playing, a newer file waits unless this start asked for it. */
export function syncGoogle(force = false): Promise<boolean> {
  return queue(async () => {
    let heard = true;
    try {
      await syncNow(force);
    } catch (error) {
      heard = false;
      log("debug", `Google Drive could not be read. ${failureReason(error)}`);
      log("information", "Google Drive could not be read.");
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

/** Write the choices file when this device is keeping the list in Google Drive. */
export function publishGoogleConfig(): Promise<void> {
  return queue(async () => {
    try {
      await syncConfig(true);
    } catch (error) {
      log("debug", `The shared choices could not be updated. ${failureReason(error)}`);
      log("information", "The shared choices could not be updated.");
    }
  });
}

/** Saves publish the list here when Google Drive is the shared file. */
export async function publishGoogle(): Promise<string> {
  try {
    await queue(() => publishNow());
    return "";
  } catch (error) {
    const reason = `Google Drive could not be updated. ${failureReason(error)}`;
    log("debug", reason);
    if (!libraryParked()) {
      log("information", "Google Drive could not be updated.");
    }
    return reason;
  }
}

/** Run one Google Drive task after the one already running. */
function queue<T>(task: () => Promise<T>): Promise<T> {
  const run = tail.then(task, task);
  tail = run.then(() => undefined, () => undefined);
  return run;
}

/** Read this copy's Google client id. A missing or empty file leaves Google Drive unset. */
async function readClientId(): Promise<void> {
  try {
    const response = await fetch(googleConfigUrl, { cache: "no-store" });
    if (!response.ok) {
      return;
    }
    const data: unknown = await response.json();
    if (!isRecord(data) || typeof data.clientId !== "string") {
      return;
    }
    googleClientId = data.clientId.trim();
  } catch {
    googleClientId = "";
  }
}

/** The saved connection, read once per visit unless sign-in replaces it. */
function savedNow(): GoogleSession | null {
  if (!loaded) {
    session = readSaved();
    loaded = true;
  }
  return session;
}

/** The connection stored on this device, or nothing. */
function readSaved(): GoogleSession | null {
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
function writeSaved(next: GoogleSession): void {
  session = next;
  loaded = true;
  localStorage.setItem(storeKey, JSON.stringify(next));
}

/** The sign-in check stored for the jump to Google. */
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

/** Leave the player address without Google's sign-in query. */
function stripSignIn(url: URL): void {
  for (const key of ["code", "state", "scope", "authuser", "prompt", "hd", "iss", "error", "error_description"]) {
    url.searchParams.delete(key);
  }
  history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
}

/** This page, without a query, which is the address Google sends the user back to. */
function redirectUri(): string {
  return `${location.origin}${location.pathname}`;
}

/** A random sign-in value. */
function randomVerifier(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base64Url(bytes);
}

/** The sign-in check Google expects from the verifier. */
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

/** Trade Google's code for a connection. No client secret is sent. */
async function exchangeCode(code: string, verifier: string): Promise<GoogleSession> {
  const body = new URLSearchParams({
    client_id: googleClientId,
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

/** A permission Google will accept for a file call. */
async function accessToken(): Promise<string> {
  const saved = savedNow();
  if (!saved) {
    throw new Error("Google Drive is not connected.");
  }
  if (saved.accessToken !== "" && saved.accessUntil > Date.now() + 60_000) {
    return saved.accessToken;
  }
  const body = new URLSearchParams({
    client_id: googleClientId,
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
async function tokenSession(body: URLSearchParams, previous: GoogleSession | null): Promise<GoogleSession> {
  const response = await fetch(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const reply = await response.json() as TokenReply;
  if (!response.ok || typeof reply.access_token !== "string") {
    const detail = reply.error_description ?? reply.error ?? `Google Drive replied ${response.status}.`;
    throw new Error(detail);
  }
  const refreshToken = typeof reply.refresh_token === "string" && reply.refresh_token !== ""
    ? reply.refresh_token
    : previous?.refreshToken ?? "";
  if (refreshToken === "") {
    throw new Error("Google Drive did not return a connection.");
  }
  const expiresIn = typeof reply.expires_in === "number" ? reply.expires_in : 3600;
  return {
    refreshToken,
    accessToken: reply.access_token,
    accessUntil: Date.now() + expiresIn * 1000,
  };
}

/** The list file, or nothing when Google Drive does not have it yet. */
function readSharedFile(token: string): Promise<{ text: string; modified: number } | null> {
  return readNamedFile(token, sharedName);
}

/** One file in the app folder, or nothing when Google Drive does not have it yet. */
async function readNamedFile(token: string, name: string): Promise<{ text: string; modified: number } | null> {
  const file = await findNamed(token, name);
  if (!file) {
    return null;
  }
  const content = await fetch(`${filesUrl}/${encodeURIComponent(file.id)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (content.status === 401) {
    throw new Error("Google Drive replied 401.");
  }
  if (content.status === 404) {
    return null;
  }
  if (!content.ok) {
    throw new Error(`Google Drive replied ${content.status}.`);
  }
  return { text: await content.text(), modified: fileTime(file) };
}

/** Write the current list and return the file's own date. */
function writeSharedFile(token: string): Promise<number> {
  return writeNamedFile(token, sharedName, libraryFileText());
}

/** Write one file in the app folder and return its own date. */
async function writeNamedFile(token: string, name: string, body: string): Promise<number> {
  let file = await findNamed(token, name);
  if (!file) {
    file = await createNamed(token, name);
  }
  const response = await fetch(`${uploadUrl}/${encodeURIComponent(file.id)}?uploadType=media&fields=modifiedTime`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body,
  });
  if (response.status === 401) {
    throw new Error("Google Drive replied 401.");
  }
  if (!response.ok) {
    throw new Error(`Google Drive replied ${response.status}.`);
  }
  const written = await response.json() as GoogleFile;
  return fileTime(written);
}

/** The app-folder file with this name, or nothing. */
async function findNamed(token: string, name: string): Promise<GoogleFile | null> {
  const url = new URL(filesUrl);
  url.searchParams.set("spaces", "appDataFolder");
  url.searchParams.set("q", `name = '${name}' and trashed = false`);
  url.searchParams.set("fields", "files(id,modifiedTime)");
  url.searchParams.set("pageSize", "1");
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (response.status === 401) {
    throw new Error("Google Drive replied 401.");
  }
  if (!response.ok) {
    throw new Error(`Google Drive replied ${response.status}.`);
  }
  const data: unknown = await response.json();
  if (!isRecord(data) || !Array.isArray(data.files) || data.files.length === 0) {
    return null;
  }
  const file = data.files[0];
  if (!isRecord(file) || typeof file.id !== "string" || file.id === "") {
    return null;
  }
  return { id: file.id, modifiedTime: typeof file.modifiedTime === "string" ? file.modifiedTime : undefined };
}

/** Create an empty file in the app folder. The bytes are written next. */
async function createNamed(token: string, name: string): Promise<GoogleFile> {
  const response = await fetch(`${filesUrl}?fields=id,modifiedTime`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ name, parents: ["appDataFolder"] }),
  });
  if (response.status === 401) {
    throw new Error("Google Drive replied 401.");
  }
  if (!response.ok) {
    throw new Error(`Google Drive replied ${response.status}.`);
  }
  const file = await response.json() as GoogleFile;
  if (typeof file.id !== "string" || file.id === "") {
    throw new Error("Google Drive did not create the list file.");
  }
  return file;
}

/** The file's own date, or now when Google did not say. */
function fileTime(file: GoogleFile): number {
  const modified = Date.parse(file.modifiedTime ?? "");
  return Number.isFinite(modified) ? modified : Date.now();
}

/** Read or write the choices file. A user change is written even while sound is playing. */
async function syncConfig(forceWrite = false): Promise<void> {
  if (libraryParked() || !googleChosen()) {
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

/** Read Google Drive when this player can accept a change. A playing player waits. */
async function syncNow(force: boolean): Promise<void> {
  if (!followLibrary || libraryParked() || !googleChosen()) {
    return;
  }
  const found = await withToken((token) => readSharedFile(token));
  const seen = seenModified();
  if (!found) {
    const modified = await withToken((token) => writeSharedFile(token));
    rememberSeen(modified);
    holdingNewer = false;
    log("information", "The list was written to Google Drive.");
    return;
  }
  const newer = seen === 0 || found.modified > seen;
  if (!newer) {
    holdingNewer = false;
    if (found.modified < seen) {
      const modified = await withToken((token) => writeSharedFile(token));
      rememberSeen(modified);
      log("debug", "Wrote the shared list to Google Drive.");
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
  if (!followLibrary || libraryParked() || holdingNewer || !googleChosen()) {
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
    log("information", "The list was written to Google Drive.");
  } else {
    log("debug", "Wrote the shared list to Google Drive.");
  }
}

/** The date of the Google Drive file last accepted or written here. */
function seenModified(): number {
  const raw = localStorage.getItem(seenKey);
  const parsed = raw === null ? 0 : Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/** Remember the Google Drive file's own date. */
function rememberSeen(modified: number): void {
  if (modified > 0) {
    localStorage.setItem(seenKey, String(modified));
    return;
  }
  localStorage.removeItem(seenKey);
}

/** Google Drive keeps the list until the user disconnects it. */
function keepThisCloud(): void {
  localStorage.setItem(cloudKey, "google");
}

/** Let another cloud keep the list again after Google Drive is disconnected. */
function releaseThisCloud(): void {
  if (localStorage.getItem(cloudKey) === "google") {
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
