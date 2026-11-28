"use client";
import { useSyncExternalStore } from "react";
import type { InterviewMode } from "./interview-mode";

export type Phase = "setup" | "interview" | "review";
export const interviewPath = (mode: InterviewMode) => `/interview/${mode}`;
export function phaseForPath(path: string): Phase {
  if (path === "/demo" || path.startsWith("/interview")) return "interview";
  if (path === "/review" || path === "/complete") return "review";
  return "setup";
}
const changed = "vaanisetu:navigate";
const snapshot = () => window.location.pathname;
function subscribe(listener: () => void) {
  window.addEventListener("popstate", listener);
  window.addEventListener(changed, listener);
  return () => {
    window.removeEventListener("popstate", listener);
    window.removeEventListener(changed, listener);
  };
}
/** Native history integrates with the Next App Router and keeps the shared shell mounted. */
export function useSurveyNavigation() {
  const path = useSyncExternalStore(subscribe, snapshot, () => "/setup");
  function navigate(to: string, replace = false) {
    if (window.location.pathname === to) return;
    if (replace) window.history.replaceState(null, "", to);
    else window.history.pushState(null, "", to);
    window.dispatchEvent(new Event(changed));
  }
  return { path, navigate };
}
