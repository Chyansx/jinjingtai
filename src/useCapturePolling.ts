import { useEffect, useEffectEvent, useRef } from "react";
import type { Status } from "./ipc-contract";
import type { LibrarySession } from "./useLibrarySession";
import { connected } from "./workspace-runtime";

/** The in-flight result belongs to the exact library snapshot and status
 * generation it started with. A foreground command always takes priority. */
export function useCapturePolling(
  read: LibrarySession["read"],
  onStatus: (status: Status) => void,
  onError: (value: boolean) => void,
  active: boolean,
) {
  const receive = useEffectEvent(onStatus);
  const reportError = useEffectEvent(onError);
  const signature = useRef<string | null>(null);
  const generation = useRef(0);
  const refresh = useRef(() => {});
  function invalidate(immediate = false) {
    generation.current++;
    signature.current = null;
    if (immediate) refresh.current();
  }
  useEffect(() => {
    if (!connected) return;
    let disposed = false;
    let busy = false;
    let queued = false;
    let wasVisible = !document.hidden;
    let timer: number;
    const poll = async () => {
      if (disposed) return;
      window.clearTimeout(timer);
      if (busy) {
        queued = true;
        return;
      }
      busy = true;
      const version = generation.current;
      const expected = read();
      const current = () =>
        !disposed && version === generation.current && expected === read();
      try {
        const response = await window.jinjingtai!.pollStatus(signature.current);
        if (!current()) return;
        reportError(false);
        if (response) {
          signature.current = response.signature;
          receive(response.status);
        }
      } catch {
        if (current()) {
          signature.current = null;
          reportError(true);
        }
      } finally {
        busy = false;
        if (!disposed) {
          timer = window.setTimeout(
            poll,
            queued
              ? 0
              : !active && wasVisible && document.hidden
                ? 20000
                : 2000,
          );
          queued = false;
        }
      }
    };
    const wake = () => {
      if (!document.hidden) {
        wasVisible = true;
        void poll();
      }
    };
    refresh.current = poll;
    document.addEventListener("visibilitychange", wake);
    void poll();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      refresh.current = () => {};
    };
  }, [read, active]);
  return invalidate;
}
