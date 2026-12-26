/**
 * Catalogs that the site build reads at a fixed release instead of the newest one.
 *
 * Hold a release only while the build can't read the newest, and take the entry out once it can.
 * Every script that builds or checks the site calls `holdReleases` first, so they agree.
 */
import { SPICYENTITIES_POINTER_URL } from '../src/config/catalogUrls.ts';
import { holdCatalogReleases } from '../src/server/manifestService.ts';

const HELD_RELEASES: Readonly<Record<string, string>> = {
  // The release of Dec 26, 2026 grew from 153,341 to 5,914,788 relationships and from 921,368 to
  // 21,165,132 organizations. graphStore.ts keeps both in memory, so the build ran out of it at 8 GB.
  // It also has no projected_relationships.episode_evidence, which preFlaggedConflictsExplorer.ts reads.
  [SPICYENTITIES_POINTER_URL]: 'dbc16cc22fa52a1a2fc1b31b4d56e1c6a76585530e3cb2d1f767b565dda95f38',
};

/** The release a catalog is held at, or nothing when it is read at its newest. */
export const heldReleaseOf = (pointerUrl: string): string | undefined => HELD_RELEASES[pointerUrl];

export function holdReleases(): void {
  holdCatalogReleases(HELD_RELEASES);
  for (const [pointerUrl, releaseId] of Object.entries(HELD_RELEASES)) {
    console.log(`Held at release ${releaseId.slice(0, 12)}: ${pointerUrl}`);
  }
}
