import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmationTimer } from "../lib/confirmation-timer";

describe("answer confirmation window", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  it("reports smooth progress through the same three-second acceptance window", () => {
    const timer = new ConfirmationTimer(),
      progress = vi.fn(),
      next = vi.fn();
    timer.start(vi.fn(), next, progress);
    expect(progress).toHaveBeenLastCalledWith(0);
    vi.advanceTimersByTime(1500);
    expect(progress).toHaveBeenLastCalledWith(0.5);
    expect(next).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1500);
    expect(progress).toHaveBeenLastCalledWith(1);
    expect(next).toHaveBeenCalledOnce();
  });
  it("freezes progress when cancelled and cannot later submit", () => {
    const timer = new ConfirmationTimer(),
      progress = vi.fn(),
      next = vi.fn();
    timer.start(vi.fn(), next, progress);
    vi.advanceTimersByTime(1000);
    timer.cancel();
    const calls = progress.mock.calls.length;
    vi.advanceTimersByTime(10000);
    expect(progress).toHaveBeenCalledTimes(calls);
    expect(next).not.toHaveBeenCalled();
  });
  it("gives the user three seconds before advancing exactly once", () => {
    const timer = new ConfirmationTimer(),
      tick = vi.fn(),
      next = vi.fn();
    timer.start(tick, next);
    expect(tick).toHaveBeenLastCalledWith(3);
    vi.advanceTimersByTime(1000);
    expect(tick).toHaveBeenLastCalledWith(2);
    vi.advanceTimersByTime(1000);
    expect(tick).toHaveBeenLastCalledWith(1);
    vi.advanceTimersByTime(999);
    expect(next).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(next).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(60000);
    expect(next).toHaveBeenCalledOnce();
  });
  it("never advances after a user retries or leaves the screen", () => {
    const timer = new ConfirmationTimer(),
      next = vi.fn();
    timer.start(vi.fn(), next);
    vi.advanceTimersByTime(2999);
    timer.cancel();
    vi.advanceTimersByTime(10000);
    expect(next).not.toHaveBeenCalled();
  });
  it("does not deliver a cancelled question’s confirmation into a later question", () => {
    const timer = new ConfirmationTimer(),
      first = vi.fn(),
      second = vi.fn();
    timer.start(vi.fn(), first);
    vi.advanceTimersByTime(2000);
    timer.start(vi.fn(), second);
    vi.advanceTimersByTime(1000);
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2000);
    expect(second).toHaveBeenCalledOnce();
  });
  it("starts a fresh window when a paused answer is resumed", () => {
    const timer = new ConfirmationTimer(),
      next = vi.fn();
    timer.start(vi.fn(), next);
    vi.advanceTimersByTime(2000);
    timer.cancel();
    vi.advanceTimersByTime(20000);
    timer.start(vi.fn(), next);
    vi.advanceTimersByTime(2999);
    expect(next).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(next).toHaveBeenCalledOnce();
  });
});
