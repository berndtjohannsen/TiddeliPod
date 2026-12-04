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

  on(event: string, handler: () => void): void {
    this.audio.addEventListener(event, handler);
  }
}
