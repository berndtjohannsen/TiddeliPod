export const state = {
    channels: [],
    podcasts: [],
    track: { kind: "none" },
    positions: new Map(),
    played: new Set(),
    seeking: false,
    openPodcastUrl: "",
    downloaded: new Set(),
};
/** The audio element wrapper. Set once when the page starts. */
export let player;
/** Remember the player created at startup. */
export function setPlayer(next) {
    player = next;
}
/** Seconds for one rewind or fast-forward jump, until general settings exist. */
export const jumpSeconds = 10;
