/** The visit log. Information is always kept. Debug lasts until the next start. */

/** How much detail the log keeps. Debug is never stored for the next start. */
export type LogLevel = "information" | "debug";

/** One recorded line. */
interface LogLine {
  at: Date;
  level: LogLevel;
  message: string;
}

/** Information on every start. Debug is chosen only for the current visit. */
let level: LogLevel = "information";

/** Lines from this visit. A new start begins empty, at information. */
const lines: LogLine[] = [];

/** Enough for one visit without growing without limit. */
const maxLines = 200;

/** A short reason from a failed call, for the debug log. */
export function failureReason(error: unknown): string {
  if (error instanceof DOMException) {
    return error.message ? `${error.name}: ${error.message}` : error.name;
  }
  if (typeof error === "object" && error !== null) {
    const record = error as { code?: unknown; description?: unknown; message?: unknown; name?: unknown };
    const code = record.code === undefined ? "" : String(record.code);
    const description = typeof record.description === "string" ? record.description : "";
    if (code && description) {
      return `${code}: ${description}`;
    }
    if (code) {
      return code;
    }
    if (description) {
      return description;
    }
    if (typeof record.message === "string" && record.message) {
      return record.message;
    }
    if (typeof record.name === "string" && record.name) {
      return record.name;
    }
  }
  if (typeof error === "string" && error) {
    return error;
  }
  return "unknown";
}

/** Record a line. Debug lines are kept only while debug is chosen. */
export function log(entryLevel: LogLevel, message: string): void {
  const text = message.trim();
  if (!text || (entryLevel === "debug" && level !== "debug")) {
    return;
  }
  lines.push({ at: new Date(), level: entryLevel, message: text });
  if (lines.length > maxLines) {
    lines.shift();
  }
  drawLog();
}

/** Choose the detail for this visit. The next start uses information again. */
function chooseLevel(next: LogLevel): void {
  if (level === next) {
    return;
  }
  level = next;
  paintLevel();
  log("information", next === "debug" ? "Log detail is debug until the next start." : "Log detail is information.");
}

/** Mark the chosen detail. */
function paintLevel(): void {
  document.querySelector("#logInformation")?.setAttribute("aria-pressed", level === "information" ? "true" : "false");
  document.querySelector("#logDebug")?.setAttribute("aria-pressed", level === "debug" ? "true" : "false");
}

/** Draw the lines for the current detail. Debug lines stay hidden while information is chosen. */
function drawLog(): void {
  const list = document.querySelector("#logLines");
  if (!list) {
    return;
  }
  list.replaceChildren();
  for (const line of lines) {
    if (line.level === "debug" && level !== "debug") {
      continue;
    }
    const item = document.createElement("li");
    const time = document.createElement("time");
    time.dateTime = line.at.toISOString();
    time.textContent = line.at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    item.append(time, document.createTextNode(line.level === "debug" ? `Debug. ${line.message}` : line.message));
    list.append(item);
  }
  if (list.parentElement) {
    list.parentElement.scrollTop = list.parentElement.scrollHeight;
  }
}

/** Show the current detail and the lines kept for this visit. */
export function paintLog(): void {
  paintLevel();
  drawLog();
}

/** Wire the detail buttons. The level is information, including after a previous debug visit. */
export function wireLog(): void {
  document.querySelector("#logInformation")?.addEventListener("click", () => {
    chooseLevel("information");
  });
  document.querySelector("#logDebug")?.addEventListener("click", () => {
    chooseLevel("debug");
  });
  log("information", "Started.");
}
