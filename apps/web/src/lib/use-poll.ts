"use client";

import { useEffect, useRef } from "react";

/**
 * Repeat `task` until it returns true. The next run is timed from the end of the last one, so a slow
 * server never gets a pile of waiting requests, and a hidden tab waits until it is looked at again.
 */
export function usePoll(task: () => Promise<boolean | void>, ms: number, restartKey?: unknown) {
  const latest = useRef(task);
  useEffect(() => {
    latest.current = task;
  });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let running = false;

    const run = async () => {
      if (running || stopped) return;
      running = true;
      clearTimeout(timer);
      try {
        if ((await latest.current()) === true) stopped = true;
      } catch {
        // The task shows its own errors; keep trying.
      }
      running = false;
      if (!stopped && !document.hidden) timer = setTimeout(run, ms);
    };
    const onVisible = () => {
      if (!document.hidden) void run();
    };
    document.addEventListener("visibilitychange", onVisible);
    void run();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [ms, restartKey]);
}
