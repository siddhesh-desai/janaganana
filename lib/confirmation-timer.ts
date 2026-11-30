/** Cancellable, single-fire confirmation delay. Wall-clock time avoids timer drift. */
export class ConfirmationTimer {
  private timer?: ReturnType<typeof setTimeout>;
  private generation = 0;
  start(
    tick: (seconds: number) => void,
    elapsed: () => void,
    progress?: (fraction: number) => void,
  ) {
    this.cancel();
    const generation = this.generation;
    const deadline = Date.now() + 2000;
    let lastSecond = -1;
    const update = () => {
      if (generation !== this.generation) return;
      const remaining = Math.max(0, deadline - Date.now());
      const seconds = Math.ceil(remaining / 1000);
      if (seconds !== lastSecond) {
        lastSecond = seconds;
        tick(seconds);
      }
      progress?.(1 - remaining / 2000);
      if (!remaining) {
        this.cancel();
        elapsed();
        return;
      }
      this.timer = setTimeout(
        update,
        Math.min(progress ? 50 : 1000, remaining),
      );
    };
    update();
  }
  cancel() {
    this.generation++;
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
  }
}
