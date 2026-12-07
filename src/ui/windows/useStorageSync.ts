import { useEffect, useRef } from "react";

/**
 * Calls `onChange` when another window changes one of these localStorage keys
 * (the browser only fires `storage` events for other windows' writes). A cleared storage counts as a change.
 */
export function useStorageSync(keys: readonly string[], onChange: () => void): void {
  const latest = useRef(onChange);
  latest.current = onChange;
  const watched = keys.join("\n");
  useEffect(() => {
    const names = watched.split("\n");
    const on = (e: StorageEvent) => { if (e.key === null || names.includes(e.key)) latest.current(); };
    window.addEventListener("storage", on);
    return () => window.removeEventListener("storage", on);
  }, [watched]);
}
