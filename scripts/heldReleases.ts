/**
 * Catalogs that the site build reads at a fixed release instead of the newest one.
 *
 * Hold a release only while the build can't read the newest, and take the entry out once it can.
 * Every script that builds or checks the site calls `holdReleases` first, so they agree.
 */
import { holdCatalogReleases } from '../src/server/manifestService.ts';

const HELD_RELEASES: Readonly<Record<string, string>> = {};

/** The release a catalog is held at, or nothing when it is read at its newest. */
export const heldReleaseOf = (pointerUrl: string): string | undefined => HELD_RELEASES[pointerUrl];

export function holdReleases(): void {
  holdCatalogReleases(HELD_RELEASES);
  for (const [pointerUrl, releaseId] of Object.entries(HELD_RELEASES)) {
    console.log(`Held at release ${releaseId.slice(0, 12)}: ${pointerUrl}`);
  }
}
