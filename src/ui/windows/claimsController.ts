import { claim, contested, ownerOf, release, type Claims } from "../../core/windowClaims";

/** The two Tauri event calls the controller needs, injected so tests can use an in-memory bus. */
export interface ClaimsBus {
  emit(event: string, payload: unknown): void;
  /** Hears other windows only. Returns an unsubscribe function. */
  listen(event: string, cb: (payload: unknown) => void): () => void;
}

export interface ClaimsControllerOptions {
  label: string;
  bus: ClaimsBus;
  /** Labels of the windows that exist right now. */
  liveLabels: () => Promise<string[]>;
  /** How long to wait for a simultaneous claim from another window before trusting ours. */
  settleMs?: number;
  /** Called when what other windows hold changes (so the picker can redraw). */
  onChange?: () => void;
}

const CLAIM = "nb-claim", RELEASE = "nb-release", HELLO = "nb-hello";

/**
 * Keeps this window's view of which other windows hold which notebook.
 * `peers` never contains this window's own claim, so a simultaneous claim for the same folder stays visible.
 */
export function createClaimsController(opts: ClaimsControllerOptions) {
  const { label, bus, liveLabels, settleMs = 150, onChange } = opts;
  let peers: Claims = new Map();
  let live: string[] = [label];
  let mine: string | null = null;
  const offs: Array<() => void> = [];

  const announce = () => { if (mine) bus.emit(CLAIM, { label, folder: mine }); };
  /** Looks up which windows exist; true when that changed since last time. */
  const refresh = async (): Promise<boolean> => {
    const next = await liveLabels();
    const changed = next.length !== live.length || next.some((l) => !live.includes(l));
    live = next;
    return changed;
  };
  const settle = () => new Promise((r) => setTimeout(r, settleMs));
  const set = (next: Claims) => { peers = next; onChange?.(); };
  const releaseFolder = () => { if (mine === null) return; mine = null; bus.emit(RELEASE, { label }); };

  return {
    start() {
      offs.push(
        bus.listen(CLAIM, (p) => { const c = p as { label: string; folder: string }; set(claim(peers, c.folder, c.label)); }),
        bus.listen(RELEASE, (p) => set(release(peers, (p as { label: string }).label))),
        // A window saying hello holds nothing yet (new, or its page reloaded): forget what it held, then say what we hold.
        bus.listen(HELLO, (p) => { set(release(peers, (p as { label: string }).label)); announce(); }),
      );
      bus.emit(HELLO, { label });
    },
    stop() { releaseFolder(); for (const off of offs.splice(0)) off(); },
    refresh,
    /** The other live window holding `folder`, as of the last refresh. */
    ownerElsewhere(folder: string): string | null { return ownerOf(peers, folder, label, live); },
    /** True when this window now holds `folder`; false when another window holds it or won a simultaneous claim. */
    async claimFolder(folder: string): Promise<boolean> {
      await refresh();
      if (ownerOf(peers, folder, label, live) !== null) return false;
      // Ask every holder to say again what it holds, so a lost announcement cannot let us open a notebook that is taken.
      bus.emit(HELLO, { label });
      await settle();
      await refresh();
      if (ownerOf(peers, folder, label, live) !== null) return false;
      mine = folder;
      announce();
      await settle();
      await refresh();
      if (contested(peers, folder, label, live) !== null) { releaseFolder(); return false; }
      return true;
    },
    releaseFolder,
  };
}
