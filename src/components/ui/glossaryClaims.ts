/**
 * Tracks which component instance explains each glossary term on a page.
 * Instances register after they mount, in reading order, and the earliest one
 * still mounted owns the term. Ownership therefore survives re-renders and moves
 * on to the next mention when the owner leaves the page.
 */
export class GlossaryClaims {
  private readonly claimants = new Map<string, string[]>();
  private readonly listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Declares the full set of terms an instance mentions, keeping places it already holds. */
  setTerms(instanceId: string, terms: string[]): void {
    let changed = false;
    for (const [term, queue] of this.claimants) {
      if (!terms.includes(term)) changed = this.leave(term, queue, instanceId) || changed;
    }
    for (const term of terms) {
      const queue = this.claimants.get(term);
      if (!queue) {
        this.claimants.set(term, [instanceId]);
        changed = true;
      } else if (!queue.includes(instanceId)) {
        queue.push(instanceId);
      }
    }
    if (changed) this.notify();
  }

  release(instanceId: string): void {
    this.setTerms(instanceId, []);
  }

  /** Terms the instance owns, joined with "|" so the value compares by content. */
  ownedBy(instanceId: string): string {
    const owned: string[] = [];
    for (const [term, queue] of this.claimants) {
      if (queue[0] === instanceId) owned.push(term);
    }
    return owned.join('|');
  }

  /** Returns true when the owner of the term changed. */
  private leave(term: string, queue: string[], instanceId: string): boolean {
    const place = queue.indexOf(instanceId);
    if (place < 0) return false;
    queue.splice(place, 1);
    if (queue.length === 0) this.claimants.delete(term);
    return place === 0;
  }

  private notify(): void {
    for (const listener of [...this.listeners]) listener();
  }
}
