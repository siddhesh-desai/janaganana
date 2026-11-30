// @vitest-environment jsdom
import React, { type ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { VoiceStage } from "../components/voice-stage";
import { householdSurvey } from "../lib/survey/household";

function props(): ComponentProps<typeof VoiceStage> {
  return {
    locale: "en-IN",
    question: "What is this member’s full name?",
    context: "Member 1",
    field: householdSurvey.groups[0].fields[0],
    state: "idle",
    running: true,
    busy: false,
    supported: true,
    transcript: "",
    interim: "",
    notice: "",
    captured: {
      id: "speech-1",
      transcript: "Rames Patil",
      values: [
        {
          label: "Full name",
          value: "Rames Patil",
          editable: true,
          inputType: "text",
        },
      ],
    },
    progress: { resolved: 1, total: 6 },
    conflict: false,
    onExit: vi.fn(),
    onToggle: vi.fn(),
    onConfirm: vi.fn(),
    onRetry: vi.fn(),
    onChoice: vi.fn(),
    onAnswerStatus: vi.fn(),
    onSubmit: vi.fn(),
    onAcceptConflict: vi.fn(),
    onKeepConflict: vi.fn(),
    questionVoice: false,
    ttsSupported: true,
    onQuestionVoice: vi.fn(),
    onEditCapture: vi.fn(() => null),
  };
}
describe("captured-answer inline editing", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });
  it("cancels auto-confirm immediately when the user opens an edit near the deadline", () => {
    const p = props();
    render(<VoiceStage {...p} />);
    act(() => vi.advanceTimersByTime(1999));
    fireEvent.click(
      screen.getByRole("button", { name: "Edit captured answer" }),
    );
    const bar = screen.getByRole("progressbar", {
        name: "Auto-confirm answer",
      }),
      frozen = bar.getAttribute("value");
    act(() => vi.advanceTimersByTime(10000));
    expect(p.onConfirm).not.toHaveBeenCalled();
    expect(bar.getAttribute("value")).toBe(frozen);
    expect(screen.queryByRole("button", { name: "Confirm & next" })).toBeNull();
    expect(
      (
        screen.getByRole("textbox", {
          name: "Edit Full name",
        }) as HTMLInputElement
      ).value,
    ).toBe("Rames Patil");
  });
  it("sends the spelling edit for immediate validation/acceptance", () => {
    const p = props();
    const view = render(<VoiceStage {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit Full name" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Edit Full name" }), {
      target: { value: "Ramesh Patil" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save & next" }));
    expect(p.onEditCapture).toHaveBeenCalledExactlyOnceWith(0, "Ramesh Patil");
    view.rerender(
      <VoiceStage {...p} captured={null} question="Relationship?" />,
    );
    act(() => vi.advanceTimersByTime(10000));
    expect(p.onConfirm).not.toHaveBeenCalled();
  });
  it("keeps invalid corrections open without restarting auto-confirm", () => {
    const p = props();
    p.onEditCapture = vi.fn(() => "Please enter a valid answer.");
    render(<VoiceStage {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit Full name" }));
    fireEvent.click(screen.getByRole("button", { name: "Save & next" }));
    expect(screen.getByRole("alert").textContent).toBe(
      "Please enter a valid answer.",
    );
    act(() => vi.advanceTimersByTime(10000));
    expect(p.onConfirm).not.toHaveBeenCalled();
  });
  it("resumes a fresh confirmation window when editing is cancelled", () => {
    const p = props();
    render(<VoiceStage {...p} />);
    act(() => vi.advanceTimersByTime(1000));
    fireEvent.click(screen.getByRole("button", { name: "Edit Full name" }));
    act(() => vi.advanceTimersByTime(10000));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    act(() => vi.advanceTimersByTime(1999));
    expect(p.onConfirm).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(p.onConfirm).toHaveBeenCalledOnce();
  });
  it("closes typing for the next question and lets the user reopen an empty input", () => {
    const p = props();
    p.captured = null;
    p.running = false;
    const view = render(<VoiceStage {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "Type an answer" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Type an answer" }), {
      target: { value: "Ramesh Patil" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Use answer" }));
    expect(p.onSubmit).toHaveBeenCalledExactlyOnceWith("Ramesh Patil");
    view.rerender(<VoiceStage {...p} question="How old is this person?" />);
    expect(screen.queryByRole("textbox", { name: "Type an answer" })).toBeNull();
    expect(document.activeElement?.tagName).not.toBe("INPUT");
    fireEvent.click(screen.getByRole("button", { name: "Type an answer" }));
    const input = screen.getByRole("textbox", {
      name: "Type an answer",
    }) as HTMLInputElement;
    expect(input.value).toBe("");
    expect(document.activeElement).toBe(input);
  });
});
