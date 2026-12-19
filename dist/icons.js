/** Small interface icons drawn as SVG, not loaded from image files. */
function svg(body) {
    return `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
}
export const icons = {
    refresh: svg(`<path d="M17.6 6.4A8 8 0 1 0 20 12h-2a6 6 0 1 1-1.7-4.2L14 10h6V4z"/>`),
    add: svg(`<path d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z"/>`),
    settings: svg(`<path fill-rule="evenodd" d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.61l-1.92-3.32a.5.5 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.5.5 0 0 0-.48-.41h-3.84a.5.5 0 0 0-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.5.5 0 0 0-.59.22L2.74 8.87a.5.5 0 0 0 .12.61l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94l-2.03 1.58a.5.5 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.5.5 0 0 0-.12-.61l-2.01-1.58zM12 15.6A3.6 3.6 0 1 1 15.6 12 3.6 3.6 0 0 1 12 15.6z"/>`),
    /** Alarm clock. Starts or shows the sleep timer. */
    sleep: svg(`<circle cx="12" cy="13" r="7"/><path d="M12 13V9.5"/><path d="M12 13 14.6 14.4"/><path d="M6 4.2 3.5 6.7"/><path d="M18 4.2 20.5 6.7"/><path d="M6.5 19.2 4.8 21"/><path d="M17.5 19.2 19.2 21"/>`),
    play: svg(`<path d="M8 5v14l11-7z"/>`),
    /** Open ring. Spins while a chosen episode or channel has not started. */
    wait: `<svg class="wait" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5a8.5 8.5 0 1 1-6.6 3.1" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>`,
    pause: svg(`<path d="M6 5h4v14H6zm8 0h4v14h-4z"/>`),
    stop: svg(`<path d="M6 6h12v12H6z"/>`),
    info: svg(`<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M11 10h2v7h-2zm0-4h2v2h-2z"/>`),
    /** Question mark. Opens the help text. */
    help: svg(`<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9.5 9.4a2.6 2.6 0 1 1 3.6 2.4c-.9.4-1.5 1.1-1.5 2.1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="17.2" r="1.15"/>`),
    close: svg(`<path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2"/>`),
    /** Empty check. Marks an episode that has not been played. */
    unplayed: svg(`<path d="M5 12.5 9.5 17 19 7.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`),
    /** Filled check. Marks an episode that has been played. */
    played: svg(`<circle cx="12" cy="12" r="10"/><path d="M7.4 12.4 10.4 15.4 16.7 8.7" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`),
    chevron: svg(`<path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`),
    /** Bluetooth mark. Opens the speakers already connected. */
    bluetooth: svg(`<path d="M17.7 7.7 12 2h-1v7.6L6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 11 14.4V22h1l5.7-5.7-4.3-4.3 4.3-4.3zM13 5.8l1.9 1.9L13 9.6V5.8zm1.9 10.5L13 18.2v-3.8l1.9 1.9z"/>`),
    /** Chromecast mark. Opens the browser's device list. */
    chromecast: svg(`<path d="M3 15.5V6.5A2.5 2.5 0 0 1 5.5 4h13A2.5 2.5 0 0 1 21 6.5v9a2.5 2.5 0 0 1-2.5 2.5H14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M3 12.5a8 8 0 0 1 8 8M3 16.5a4 4 0 0 1 4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="3.2" cy="20.8" r="1.3"/>`),
    /** Window with an arrow. Moves the player into its own window. */
    popout: svg(`<rect x="3.5" y="8.5" width="11" height="11" rx="1.5"/><path d="M10 4.5h9.5V14"/><path d="M19.5 4.5 13.5 10.5"/>`),
    /** Arrow into a tray. The episode is not stored on this device. */
    download: svg(`<path d="M12 3.5v8.5M8.2 9.2 12 13l3.8-3.8M6 16.5v3.5h12v-3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`),
    /** The same tray with a check. The episode is stored on this device. */
    downloaded: svg(`<path d="M8 8.5 10.7 11.2 16.2 5.5M6 16.5v3.5h12v-3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`),
    /** Two pages. Copies the log lines that are shown. */
    copy: svg(`<rect x="8" y="7" width="11" height="13" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M6 16H5.5A1.5 1.5 0 0 1 4 14.5v-9A1.5 1.5 0 0 1 5.5 4h8A1.5 1.5 0 0 1 15 5.5V6" fill="none" stroke="currentColor" stroke-width="2"/>`),
};
/** Rewind or fast-forward. The number of seconds sits inside the arrow. */
export function skipIcon(direction, seconds) {
    const label = String(seconds);
    const size = label.length <= 1 ? 7.5 : label.length === 2 ? 6.4 : 5;
    const arc = direction === "back"
        ? `<path d="M8.9 6.6A6.2 6.2 0 1 0 15.1 6.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
       <path d="M16.1 5.9 13.8 5.7 14.8 7.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`
        : `<path d="M15.1 6.6A6.2 6.2 0 1 1 8.9 6.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
       <path d="M7.9 5.9 10.2 5.7 9.2 7.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
    return svg(`${arc}<text x="12" y="14.2" text-anchor="middle" fill="currentColor" font-size="${size}" font-weight="600" font-family="system-ui,sans-serif">${label}</text>`);
}
