/** Settings. The log always keeps information. Debug is for this visit only. */
/** Information on every start. Debug is chosen only for the current visit. */
let level = "information";
/** Lines from this visit. A new start begins empty, at information. */
const lines = [];
/** Enough for one visit without growing without limit. */
const maxLines = 200;
/** A short reason from a failed call, for the debug log. */
export function failureReason(error) {
    if (error instanceof DOMException) {
        return error.message ? `${error.name}: ${error.message}` : error.name;
    }
    if (typeof error === "object" && error !== null) {
        const record = error;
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
export function log(entryLevel, message) {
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
function chooseLevel(next) {
    if (level === next) {
        return;
    }
    level = next;
    paintLevel();
    log("information", next === "debug" ? "Log detail is debug until the next start." : "Log detail is information.");
}
/** Mark the chosen detail. */
function paintLevel() {
    document.querySelector("#logInformation")?.setAttribute("aria-pressed", level === "information" ? "true" : "false");
    document.querySelector("#logDebug")?.setAttribute("aria-pressed", level === "debug" ? "true" : "false");
}
/** Draw the lines for the current detail. Debug lines stay hidden while information is chosen. */
function drawLog() {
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
/** Show the player and the lists when no other screen is open. */
function showMain() {
    const add = document.querySelector("#addScreen");
    const settings = document.querySelector("#settingsScreen");
    if ((add && !add.hidden) || (settings && !settings.hidden)) {
        return;
    }
    const now = document.querySelector(".now");
    const lists = document.querySelector(".lists");
    if (now) {
        now.hidden = false;
    }
    if (lists) {
        lists.hidden = false;
    }
}
/** Open settings in place of the player and the lists. */
export function showSettings() {
    const add = document.querySelector("#addScreen");
    const now = document.querySelector(".now");
    const lists = document.querySelector(".lists");
    const screen = document.querySelector("#settingsScreen");
    if (add) {
        add.hidden = true;
    }
    if (now) {
        now.hidden = true;
    }
    if (lists) {
        lists.hidden = true;
    }
    if (screen) {
        screen.hidden = false;
    }
    paintLevel();
    drawLog();
}
/** Close settings. The player returns when the add screen is not open. */
export function hideSettings() {
    const screen = document.querySelector("#settingsScreen");
    if (screen) {
        screen.hidden = true;
    }
    showMain();
}
/** Wire the settings screen. The log level is information, including after a previous debug visit. */
export function wireSettings() {
    document.querySelector("#settings")?.addEventListener("click", () => {
        showSettings();
    });
    document.querySelector("#settingsBack")?.addEventListener("click", () => {
        hideSettings();
    });
    document.querySelector("#logInformation")?.addEventListener("click", () => {
        chooseLevel("information");
    });
    document.querySelector("#logDebug")?.addEventListener("click", () => {
        chooseLevel("debug");
    });
    log("information", "Started.");
}
