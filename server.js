/** Serves this folder and opens the player. Started by npm start. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT) || 4173;
const address = `http://127.0.0.1:${port}/`;
const libraryPath = path.join(root, "tiddelipod.json");

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
};

const server = http.createServer((request, response) => {
  const requestUrl = new URL(request.url ?? "/", address);
  // The library file is the only path this server writes.
  if (request.method === "PUT" && requestUrl.pathname === "/tiddelipod.json") {
    writeLibrary(request, response);
    return;
  }
  // A list address the page is not allowed to read. The response must be a list.
  if (request.method === "GET" && requestUrl.pathname === "/load-list") {
    loadRemoteList(requestUrl, response);
    return;
  }
  let file = decodeURIComponent(requestUrl.pathname);
  if (file === "/") {
    file = "/index.html";
  }
  const full = path.join(root, file);
  const relative = path.relative(root, full);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }
  fs.readFile(full, (error, data) => {
    if (error) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }
    const type = types[path.extname(full)] ?? "application/octet-stream";
    // The version file is always re-read. These files must be too, or Firefox keeps an old page.
    const fresh = [".html", ".js", ".css", ".json"].includes(path.extname(full));
    response.writeHead(200, {
      "Content-Type": type,
      ...(fresh ? { "Cache-Control": "no-store" } : {}),
    });
    response.end(data);
  });
});

server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(`Port ${port} is already in use. Open ${address}`);
  } else {
    console.error(error.message);
  }
  process.exit(1);
});

server.listen(port, "127.0.0.1", () => {
  console.log(address);
  if (!process.env.PORT) {
    openBrowser(address);
  }
});

/** Fetch a list address and return it only when the body is a library list. */
async function loadRemoteList(requestUrl, response) {
  const target = requestUrl.searchParams.get("url") ?? "";
  let parsed;
  try {
    parsed = new URL(target);
  } catch {
    response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Enter an http or https address.");
    return;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Enter an http or https address.");
    return;
  }
  try {
    const remote = await fetch(parsed.href, { redirect: "follow", signal: AbortSignal.timeout(15000) });
    const finalUrl = new URL(remote.url);
    if (!remote.ok || (finalUrl.protocol !== "http:" && finalUrl.protocol !== "https:")) {
      response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("That address did not have a list.");
      return;
    }
    const text = await readLimited(remote, 1_000_000);
    const normalized = libraryText(text);
    if (!normalized) {
      response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("That address did not have a list.");
      return;
    }
    response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    response.end(normalized);
  } catch {
    if (!response.writableEnded) {
      response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("That address did not have a list.");
    }
  }
}

/** The response body, or a failure when it is larger than the limit. */
async function readLimited(remote, limit) {
  const reader = remote.body?.getReader();
  if (!reader) {
    const text = await remote.text();
    if (text.length > limit) {
      throw new Error("too large");
    }
    return text;
  }
  const chunks = [];
  let size = 0;
  while (true) {
    const step = await reader.read();
    if (step.done) {
      break;
    }
    size += step.value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new Error("too large");
    }
    chunks.push(Buffer.from(step.value));
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Replace tiddelipod.json. Any other path stays read-only. */
function writeLibrary(request, response) {
  const chunks = [];
  let size = 0;
  request.on("data", (chunk) => {
    size += chunk.length;
    if (size > 1_000_000) {
      response.writeHead(413);
      response.end("Too large");
      request.destroy();
    } else {
      chunks.push(chunk);
    }
  });
  request.on("end", () => {
    if (response.writableEnded) {
      return;
    }
    const text = libraryText(Buffer.concat(chunks).toString("utf8"));
    if (!text) {
      response.writeHead(400);
      response.end("The library file was not valid.");
      return;
    }
    fs.writeFile(libraryPath, text, (error) => {
      if (error) {
        response.writeHead(500);
        response.end("Could not save the list.");
        return;
      }
      response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      response.end('{"ok":true}');
    });
  });
}

/** Pretty library JSON, or nothing when the body is not version 1.0. */
function libraryText(raw) {
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return "";
  }
  if (!data || data.version !== "1.0" || !Array.isArray(data.feeds)) {
    return "";
  }
  const feeds = [];
  for (const item of data.feeds) {
    if (!item || typeof item.url !== "string" || item.url === "") {
      continue;
    }
    if (item.type === "rss") {
      feeds.push({
        type: "rss",
        url: item.url,
        playedEpisodes: Array.isArray(item.playedEpisodes)
          ? item.playedEpisodes.filter((url) => typeof url === "string" && url !== "")
          : [],
        playbackPositions: positionsOf(item.playbackPositions),
      });
    } else if (item.type === "live") {
      feeds.push({
        type: "live",
        name: typeof item.name === "string" && item.name !== "" ? item.name : item.url,
        url: item.url,
        description: typeof item.description === "string" ? item.description : "",
      });
    }
  }
  const description = typeof data.description === "string" ? data.description.trim() : "";
  return `${JSON.stringify({ version: "1.0", description, feeds }, null, 2)}\n`;
}

/** Whole-second positions. Anything else is left out. */
function positionsOf(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  const positions = {};
  for (const [url, seconds] of Object.entries(value)) {
    if (url !== "" && typeof seconds === "number" && Number.isFinite(seconds) && seconds >= 0) {
      positions[url] = Math.floor(seconds);
    }
  }
  return positions;
}

/** Open the player in the default browser. */
function openBrowser(url) {
  const child = process.platform === "win32"
    ? spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" })
    : process.platform === "darwin"
      ? spawn("open", [url], { detached: true, stdio: "ignore" })
      : spawn("xdg-open", [url], { detached: true, stdio: "ignore" });
  child.unref();
}
