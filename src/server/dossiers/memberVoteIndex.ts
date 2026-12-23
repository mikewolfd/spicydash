import { TtlCache } from '../../utils/ttlCache.ts';
import { scanReleaseTable, type ExtendedManifestView } from '../core/parquetSlice.ts';
import type { RawDossierRow } from './dossierHelpers.ts';

/**
 * How every member voted, in a few numbers per vote. The table has millions of rows and is
 * not stored by member, so as rows it is too large to keep and too slow to read per request.
 */
export interface MemberVoteIndex {
  /** The member's rows of `member_votes`, in table order. */
  votesOf(bioguideId: string): RawDossierRow[];
}

/** Gives each distinct value a number, in order of first use. */
class Numbering<V> {
  readonly values: V[] = [];
  private readonly numbers = new Map<string, number>();

  numberOf(key: string, value: V): number {
    let number = this.numbers.get(key);
    if (number === undefined) {
      number = this.values.length;
      this.numbers.set(key, number);
      this.values.push(value);
    }
    return number;
  }

  find(key: string): number | undefined {
    return this.numbers.get(key);
  }
}

const memberKey = (bioguideId: unknown): string => String(bioguideId ?? '').trim().toUpperCase();

export class MemberVoteIndexBuilder {
  private readonly members = new Numbering<string>();
  private readonly votes = new Numbering<unknown>();
  private readonly positions = new Numbering<{ position: unknown; position_normalized: unknown }>();
  private readonly memberOfRow: Uint32Array;
  private readonly voteOfRow: Uint32Array;
  private readonly positionOfRow: Uint32Array;
  private rowCount = 0;

  constructor(maxRows: number) {
    this.memberOfRow = new Uint32Array(maxRows);
    this.voteOfRow = new Uint32Array(maxRows);
    this.positionOfRow = new Uint32Array(maxRows);
  }

  add(rows: RawDossierRow[]): void {
    for (const { bioguide_id, vote_id, position, position_normalized } of rows) {
      const member = memberKey(bioguide_id);
      if (!member) continue;
      const row = this.rowCount++;
      this.memberOfRow[row] = this.members.numberOf(member, member);
      this.voteOfRow[row] = this.votes.numberOf(String(vote_id), vote_id);
      this.positionOfRow[row] = this.positions.numberOf(
        JSON.stringify([position ?? null, position_normalized ?? null]),
        { position, position_normalized }
      );
    }
  }

  /** Puts each member's rows side by side, so finding them needs only a start and an end. */
  build(): MemberVoteIndex {
    const { members, votes, positions, rowCount } = this;
    const starts = new Uint32Array(members.values.length + 1);
    for (let row = 0; row < rowCount; row++) starts[this.memberOfRow[row] + 1]++;
    for (let i = 1; i < starts.length; i++) starts[i] += starts[i - 1];

    const next = starts.slice();
    const sortedVotes = new Uint32Array(rowCount);
    const sortedPositions = new Uint32Array(rowCount);
    for (let row = 0; row < rowCount; row++) {
      const at = next[this.memberOfRow[row]]++;
      sortedVotes[at] = this.voteOfRow[row];
      sortedPositions[at] = this.positionOfRow[row];
    }

    return {
      votesOf(bioguideId) {
        const id = memberKey(bioguideId);
        const member = members.find(id);
        if (member === undefined) return [];
        const rows: RawDossierRow[] = [];
        for (let at = starts[member]; at < starts[member + 1]; at++) {
          rows.push({
            bioguide_id: id,
            vote_id: votes.values[sortedVotes[at]],
            ...positions.values[sortedPositions[at]],
          });
        }
        return rows;
      },
    };
  }
}

/** The key names the release, whose files never change, so a long life cannot serve old votes. */
const INDEX_CACHE = new TtlCache<MemberVoteIndex>({ ttlMs: 7 * 24 * 60 * 60 * 1000, maxEntries: 1 });

export async function getMemberVoteIndex(manifest: ExtendedManifestView): Promise<MemberVoteIndex> {
  return INDEX_CACHE.getOrLoad(manifest.releaseId, async () => {
    const builder = new MemberVoteIndexBuilder(manifest.byTableName.member_votes?.rowCount ?? 0);
    await scanReleaseTable(
      manifest,
      'member_votes',
      ['bioguide_id', 'vote_id', 'position', 'position_normalized'],
      (rows) => builder.add(rows)
    );
    return builder.build();
  });
}
