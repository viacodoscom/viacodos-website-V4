"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { ViaCodosMark } from "./ViaCodosLogo";

const DELAY_SHOW_MS = 140;
const MAX_WAIT_MS = 8000;
const FADE_OUT_MS = 140;

function NavigationLoaderInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams?.toString() ?? ""}`;

  const [mounted, setMounted] = useState(false);
  const [fadingOut, setFadingOut] = useState(false);

  const activeRef = useRef(false);
  const prevRouteRef = useRef(routeKey);
  const delayTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const maxTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (delayTimerRef.current !== null) {
      window.clearTimeout(delayTimerRef.current);
      delayTimerRef.current = null;
    }
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (maxTimerRef.current !== null) {
      window.clearTimeout(maxTimerRef.current);
      maxTimerRef.current = null;
    }
  }, []);

  const hideOverlay = useCallback(() => {
    clearTimers();
    if (!activeRef.current) return;
    activeRef.current = false;
    setFadingOut(true);
    hideTimerRef.current = window.setTimeout(() => {
      setMounted(false);
      setFadingOut(false);
    }, FADE_OUT_MS);
  }, [clearTimers]);

  const showOverlay = useCallback(() => {
    clearTimers();
    activeRef.current = true;

    // Only display the overlay if navigation takes longer than DELAY_SHOW_MS so fast navigations feel instant
    delayTimerRef.current = window.setTimeout(() => {
      if (!activeRef.current) return;
      setFadingOut(false);
      setMounted(true);
    }, DELAY_SHOW_MS);

    maxTimerRef.current = window.setTimeout(() => {
      hideOverlay();
    }, MAX_WAIT_MS);
  }, [clearTimers, hideOverlay]);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

      const target = e.target as Element | null;
      const anchor = target?.closest("a");
      if (!anchor) return;
      if (anchor.hasAttribute("download")) return;

      const targetAttr = anchor.getAttribute("target");
      if (targetAttr && targetAttr !== "_self") return;

      const rawHref = anchor.getAttribute("href");
      if (
        !rawHref ||
        rawHref.startsWith("#") ||
        rawHref.startsWith("mailto:") ||
        rawHref.startsWith("tel:") ||
        rawHref.startsWith("javascript:")
      ) {
        return;
      }

      try {
        const dest = new URL(anchor.href, window.location.href);
        if (dest.origin !== window.location.origin) return;
        if (
          dest.pathname === window.location.pathname &&
          dest.search === window.location.search
        ) {
          return;
        }
        showOverlay();
      } catch {
        // Ignore invalid URLs
      }
    };

    const handlePopState = () => {
      showOverlay();
    };

    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        clearTimers();
        activeRef.current = false;
        setMounted(false);
        setFadingOut(false);
      }
    };

    document.addEventListener("click", handleClick, true);
    window.addEventListener("popstate", handlePopState);
    window.addEventListener("pageshow", handlePageShow);
    return () => {
      document.removeEventListener("click", handleClick, true);
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, [clearTimers, showOverlay]);

  useEffect(() => {
    if (prevRouteRef.current !== routeKey) {
      prevRouteRef.current = routeKey;
      hideOverlay();
    }
  }, [routeKey, hideOverlay]);

  useEffect(() => clearTimers, [clearTimers]);

  if (!mounted) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading section"
      className={`fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/20 backdrop-blur-[2px] pointer-events-none transition-opacity duration-150 ${
        fadingOut ? "opacity-0" : "opacity-100"
      }`}
    >
      <div className="flex flex-col items-center justify-center rounded-2xl bg-[#0A192F]/90 px-6 py-4 shadow-xl border border-white/15">
        <div className="animate-pulse">
          <ViaCodosMark size={38} />
        </div>
        <div className="mt-2 inline-flex items-baseline gap-1 text-[11px] font-semibold tracking-[0.18em] uppercase text-white">
          <span>Loading</span>
          <span className="inline-flex items-center gap-0.5" aria-hidden="true">
            <span className="h-1 w-1 rounded-full bg-sky-300 animate-loading-dot" />
            <span className="h-1 w-1 rounded-full bg-sky-300 animate-loading-dot [animation-delay:180ms]" />
            <span className="h-1 w-1 rounded-full bg-sky-300 animate-loading-dot [animation-delay:360ms]" />
          </span>
        </div>
      </div>
    </div>
  );
}

export function NavigationLoader() {
  return (
    <Suspense fallback={null}>
      <NavigationLoaderInner />
    </Suspense>
  );
}
