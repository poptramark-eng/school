"use client";

import { useEffect, useRef } from "react";

const activeGuards = new Set<symbol>();
let listenersInstalled = false;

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

  const confirmed = window.confirm("You have unsaved changes. Leave this page and discard them?");
  if (!confirmed) {
    event.preventDefault();
    event.stopPropagation();
  }
}

function installListeners() {
  if (listenersInstalled) return;
  window.addEventListener("beforeunload", handleBeforeUnload);
  document.addEventListener("click", handleDocumentClick, true);
  listenersInstalled = true;
}

function removeListeners() {
  if (!listenersInstalled || activeGuards.size > 0) return;
  window.removeEventListener("beforeunload", handleBeforeUnload);
  document.removeEventListener("click", handleDocumentClick, true);
  listenersInstalled = false;
}

export function useUnsavedChangesGuard(dirty: boolean, pending = false) {
  const token = useRef(Symbol("unsaved-form"));
  useEffect(() => {
    if (!dirty || pending) return;
    activeGuards.add(token.current);
    installListeners();
    return () => {
      activeGuards.delete(token.current);
      removeListeners();
    };
  }, [dirty, pending]);
}
