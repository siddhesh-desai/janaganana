export type FeedbackCue = "ready" | "heard" | "success" | "error";
const notes: Record<FeedbackCue, number[]> = {
  ready: [523.25],
  heard: [659.25],
  success: [659.25, 880],
  error: [392, 329.63],
};

/** Quiet, short sine tones. No external audio requests or recording. */
export class FeedbackAudio {
  enabled = true;
  private context?: AudioContext;
  private last = new Map<FeedbackCue, number>();
  unlock() {
    if (!this.enabled || typeof window === "undefined") return;
    try {
      const Constructor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Constructor) return;
      this.context ??= new Constructor();
      if (this.context.state === "suspended")
        void this.context.resume().catch(() => {});
    } catch {
      /* Audio feedback is optional; the interview remains usable. */
    }
  }
  play(cue: FeedbackCue) {
    const context = this.context;
    if (!this.enabled || !context || context.state !== "running") return;
    const time = context.currentTime;
    if (time - (this.last.get(cue) ?? -Infinity) < 0.35) return;
    this.last.set(cue, time);
    try {
      notes[cue].forEach((frequency, index) => {
        const start = time + index * 0.105,
          end = start + 0.19;
        const oscillator = context.createOscillator(),
          gain = context.createGain();
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(frequency, start);
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(
          cue === "heard" ? 0.012 : 0.025,
          start + 0.018,
        );
        gain.gain.exponentialRampToValueAtTime(0.0001, end);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(start);
        oscillator.stop(end + 0.015);
        oscillator.onended = () => {
          oscillator.disconnect();
          gain.disconnect();
        };
      });
    } catch {
      /* A missing audio device must not stop data entry. */
    }
  }
  close() {
    if (this.context) void this.context.close().catch(() => {});
    this.context = undefined;
    this.last.clear();
  }
}
