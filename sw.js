/* Loads the current player files. Nothing is kept as an old copy. */
const shellFile = /\.(?:html|js|css|json|webmanifest|png|svg|ico)$/i;

/** The version used for this load. A new version uses a new address, so an old copy is not reused. */
let shellVersion = "";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") {
    return;
  }
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }
  if (url.pathname.endsWith("/version.json")) {
    event.respondWith(fetch(versionAddress(), { cache: "no-store" }));
    return;
  }
  if (request.mode !== "navigate" && !shellFile.test(url.pathname)) {
    return;
  }
  event.respondWith(loadCurrent(request));
});

/** version.json with a one-time address, so the published version is the one just read. */
function versionAddress() {
  const url = new URL("version.json", self.registration.scope);
  url.searchParams.set("t", String(Date.now()));
  return url.href;
}

/** Read version.json. A failed read keeps the version already in use. */
async function readShellVersion() {
  try {
    const response = await fetch(versionAddress(), { cache: "no-store" });
    if (!response.ok) {
      return shellVersion;
    }
    const data = await response.json();
    const version = data && typeof data.version === "string" ? data.version.trim() : "";
    if (version && version.length <= 32 && !/\s/.test(version)) {
      shellVersion = version;
    }
  } catch (error) {
    /* The version already in use stays. */
  }
  return shellVersion;
}

/** Fetch this file for the current version. A network failure uses an ordinary read. */
async function loadCurrent(request) {
  const version = request.mode === "navigate" || !shellVersion
    ? await readShellVersion()
    : shellVersion;
  const url = new URL(request.url);
  if (version) {
    url.searchParams.set("v", version);
  }
  try {
    return await fetch(url.href);
  } catch (error) {
    return fetch(request);
  }
}
