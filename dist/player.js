/** Wraps the audio element used by the phone. */
export class Player {
    audio;
    constructor(audio) {
        this.audio = audio;
    }
    get currentTime() {
        return this.audio.currentTime;
    }
    get duration() {
        return Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
    }
    get paused() {
        return this.audio.paused;
    }
    get src() {
        return this.audio.src;
    }
    /** Play a podcast episode from a saved offset, in seconds. */
    async playEpisode(url, offsetSeconds) {
        const same = this.audio.src === url;
        if (!same) {
            this.audio.src = url;
            if (offsetSeconds > 0) {
                this.audio.addEventListener("loadedmetadata", () => {
                    this.audio.currentTime = offsetSeconds;
                }, { once: true });
            }
        }
        await this.audio.play();
    }
    /** Join a live stream at what is being broadcast now. */
    async startLive(url) {
        this.audio.src = url;
        await this.audio.play();
    }
    /** Hold a podcast where it is. */
    pause() {
        this.audio.pause();
    }
    /** Drop a live stream so it does not keep playing. */
    stopLive() {
        this.audio.pause();
        this.audio.removeAttribute("src");
        this.audio.load();
    }
    seek(seconds) {
        if (this.duration > 0) {
            this.audio.currentTime = seconds;
        }
    }
    skip(seconds) {
        if (this.duration <= 0) {
            return;
        }
        const next = Math.min(this.duration, Math.max(0, this.audio.currentTime + seconds));
        this.audio.currentTime = next;
    }
    setVolume(level) {
        this.audio.volume = level;
    }
    setSpeed(rate) {
        this.audio.playbackRate = rate;
    }
    on(event, handler) {
        this.audio.addEventListener(event, handler);
    }
}
