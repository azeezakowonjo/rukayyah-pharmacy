"use client";

import { useEffect, useRef } from "react";

export function useSafePosSync(
  syncFn: (signal: AbortSignal) => Promise<void>,
  intervalMs = 15000
) {
  const isTypingRef = useRef(false);
  const runningRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;

    const tick = async () => {
      if (
        document.hidden ||
        isTypingRef.current ||
        runningRef.current
      ) {
        return;
      }
      runningRef.current = true;
      try {
        await syncFn(controller.signal);
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          console.warn("POS sync skipped:", err);
        }
      } finally {
        runningRef.current = false;
      }
    };

    timer = window.setInterval(tick, intervalMs);

    return () => {
      window.clearInterval(timer);
      controller.abort();
    };
  }, [syncFn, intervalMs]);

  return {
    inputGuardProps: {
      onFocus: () => {
        isTypingRef.current = true;
      },
      onBlur: () => {
        // Short delay lets click-to-select/autocomplete finish before resuming sync
        window.setTimeout(() => {
          isTypingRef.current = false;
        }, 400);
      },
    },
  };
}