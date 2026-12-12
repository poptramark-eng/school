"use client";

import { useEffect, useRef } from "react";

type GuardOptions = {
  guardOtherFormSubmissions?: boolean;
  message?: string;
  ignoreFormSelector?: string;
};

// A single shared listener set prevents stacked prompts when multiple forms are dirty.
const DEFAULT_MESSAGE = "You have unsaved changes. Leave this page and discard them?";
const activeGuards = new Map<symbol, string>();
const activeSubmissionGuards = new Map<symbol, { message: string; ignoreFormSelector: string }>();
let listenersInstalled = false;

function firstMessage(guards: Map<symbol, string>, fallback = DEFAULT_MESSAGE) {
  return guards.values().next().value ?? fallback;
}

function handleBeforeUnload(event: BeforeUnloadEvent) {
  if (activeGuards.size === 0) return;
  event.preventDefault();
  event.returnValue = "";
}

function handleDocumentClick(event: MouseEvent) {
  if (activeGuards.size === 0 || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const target = event.target;
  if (!(target instanceof Element)) return;
  const link = target.closest<HTMLAnchorElement>("a[href]");
  if (!link || link.hasAttribute("download") || link.target === "_blank" || link.getAttribute("aria-disabled") === "true") return;

  const destination = new URL(link.href, window.location.href);
  const current = new URL(window.location.href);
  if (destination.origin === current.origin && destination.pathname === current.pathname && destination.search === current.search) return;

  if (!window.confirm(firstMessage(activeGuards))) {
    event.preventDefault();
    event.stopPropagation();
  }
}

function handleOtherFormSubmission(event: SubmitEvent) {
  if (activeSubmissionGuards.size === 0 || event.defaultPrevented) return;
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  const guards = [...activeSubmissionGuards.values()].filter((guard) => !form.matches(guard.ignoreFormSelector));
  if (!guards.length) return;
  if (!window.confirm(guards[0].message)) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}

function installListeners() {
  if (listenersInstalled) return;
  window.addEventListener("beforeunload", handleBeforeUnload);
  document.addEventListener("click", handleDocumentClick, true);
  document.addEventListener("submit", handleOtherFormSubmission, true);
  listenersInstalled = true;
}

function removeListeners() {
  if (!listenersInstalled || activeGuards.size > 0) return;
  window.removeEventListener("beforeunload", handleBeforeUnload);
  document.removeEventListener("click", handleDocumentClick, true);
  document.removeEventListener("submit", handleOtherFormSubmission, true);
  listenersInstalled = false;
}

export function useUnsavedChangesGuard(dirty: boolean, pending = false, options: GuardOptions = {}) {
  const token = useRef(Symbol("unsaved-form"));
  const message = options.message ?? DEFAULT_MESSAGE;
  const guardOtherFormSubmissions = options.guardOtherFormSubmissions ?? false;
  const ignoreFormSelector = options.ignoreFormSelector ?? "form.marks-grid-form";
  useEffect(() => {
    if (!dirty || pending) return;
    activeGuards.set(token.current, message);
    if (guardOtherFormSubmissions) activeSubmissionGuards.set(token.current, { message, ignoreFormSelector });
    installListeners();
    return () => {
      activeGuards.delete(token.current);
      activeSubmissionGuards.delete(token.current);
      removeListeners();
    };
  }, [dirty, pending, message, guardOtherFormSubmissions, ignoreFormSelector]);
}
