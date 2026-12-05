/** Wraps the audio element used by the phone. */

export class Player {
  constructor(private readonly audio: HTMLAudioElement) {}

  get currentTime(): number {
    return this.audio.currentTime;
  }

  get duration(): number {
    return Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
  }

  get paused(): boolean {
    return this.audio.paused;
  }

  get src(): string {
    return this.audio.src;
  }

  /** An address is already chosen, so a Cast device has something to fetch. */
  hasMedia(): boolean {
    return this.mediaUrl() !== "";
  }

  /** The address a Cast device should fetch. */
  mediaUrl(): string {
    const current = this.audio.currentSrc;
    if (current) {
      return current;
    }
    const chosen = this.audio.getAttribute("src");
    return chosen ? this.audio.src : "";
  }

  /** This browser can ask the user to pick a remote playback device. */
  canCast(): boolean {
    return remoteOf(this.audio) !== null;
  }

  /** Connected, connecting, or disconnected. Empty when Chromecast is not offered. */
  castState(): string {
    return remoteOf(this.audio)?.state ?? "";
  }

  /** Open the browser's own device list. */
  promptCast(): Promise<void> {
    const remote = remoteOf(this.audio);
    if (!remote) {
      return Promise.reject(new Error("Chromecast is not available."));
    }
    return remote.prompt();
  }

  /** Hear when a Cast device connects or drops. */
  onCast(event: "connecting" | "connect" | "disconnect", handler: () => void): void {
    remoteOf(this.audio)?.addEventListener(event, handler);
  }

  /** Play a podcast episode from a saved offset, in seconds. */
  async playEpisode(url: string, offsetSeconds: number): Promise<void> {
    const same = this.audio.src === url;
    if (!same) {
      this.audio.src = url;
      if (offsetSeconds > 0) {
        this.audio.addEventListener(
          "loadedmetadata",
          () => {
            this.audio.currentTime = offsetSeconds;
          },
          { once: true },
        );
      }
    }
    await this.audio.play();
  }

  /** Join a live stream at what is being broadcast now. */
  async startLive(url: string): Promise<void> {
    this.audio.src = url;
    await this.audio.play();
  }

  /** Hold a podcast where it is. */
  pause(): void {
    this.audio.pause();
  }

  /** Drop a live stream so it does not keep playing. */
  stopLive(): void {
    this.audio.pause();
    this.audio.removeAttribute("src");
    this.audio.load();
  }

  seek(seconds: number): void {
    if (this.duration > 0) {
      this.audio.currentTime = seconds;
    }
  }

  skip(seconds: number): void {
    if (this.duration <= 0) {
      return;
    }
    const next = Math.min(this.duration, Math.max(0, this.audio.currentTime + seconds));
    this.audio.currentTime = next;
  }

  setVolume(level: number): void {
    this.audio.volume = level;
  }

  setSpeed(rate: number): void {
    this.audio.playbackRate = rate;
  }

  /** The speaker this player is using. Empty means this device. */
  sinkId(): string {
    return this.audio.sinkId;
  }

  /** Send this player's sound to one speaker. An empty id uses this device. */
  useSpeaker(deviceId: string): Promise<void> {
    return this.audio.setSinkId(deviceId);
  }

  on(event: string, handler: () => void): void {
    this.audio.addEventListener(event, handler);
  }
}

/** The media element's remote playback, when this browser has that API. */
function remoteOf(audio: HTMLAudioElement): RemotePlayback | null {
  if (!("remote" in audio) || typeof audio.remote?.prompt !== "function") {
    return null;
  }
  return audio.remote;
}
