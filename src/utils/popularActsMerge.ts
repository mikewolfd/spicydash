/**
 * Conservative citation merger for OLRC / RefSpec `usc-popular-names` rows.
 *
 * In RefSpec `usc-popular-names`, a single popular act often has split rows with
 * the exact same `name_key`: a `short-title-ref` row carrying `usc_title`/`usc_section`
 * and a `cite` row carrying `statutes_at_large_*`/`table3_key` (for example,
 * "Clean Water Act of 1977" splits `33 U.S.C. § 1251` and `91 Stat. 1566` / `95-217`).
 *
 * Merging rules (never guess, never fabricate):
 * 1. Pure `see_also` alias rows (such as bare "Clean Water Act" -> "Federal Water
 *    Pollution Control Act") are preserved untouched.
 * 2. Within an exact `name_key` group, if there are no already-complete rows and
 *    there is exactly ONE distinct statutory-only citation (`statutes_at_large` /
 *    `table3_key`) alongside one or more U.S. Code-only rows, combine that single
 *    unambiguous statutory citation into the U.S. Code row(s).
 * 3. If an already-complete row exists for the exact same `(usc_title, usc_section)`
 *    or exact same statutory citation within the same `name_key`, subsume redundant
 *    partial duplicate rows.
 *    A "see also" note on a folded row moves to the row that is kept.
 * 4. Whenever multiple distinct statutory citations exist alongside U.S. Code rows,
 *    keep rows separate rather than guessing pairings.
 */
export interface PopularActRowLike {
  name: string;
  name_key: string;
  content_type?: string;
  table3_key: string;
  usc_title: string;
  usc_section: string;
  see_also?: string;
  see_also_key?: string;
  release_point: string;
  statutes_at_large_volume: string;
  statutes_at_large_page: string;
}

function norm(val: string | undefined | null): string {
  return (val ?? '').trim();
}

function statSignature(r: PopularActRowLike): string {
  return [
    norm(r.statutes_at_large_volume),
    norm(r.statutes_at_large_page),
    norm(r.table3_key),
  ].join('|');
}

function uscSignature(r: PopularActRowLike): string {
  return `${norm(r.usc_title).toLowerCase()}|${norm(r.usc_section).toLowerCase()}`;
}

function fullSignature(r: PopularActRowLike): string {
  return [
    (norm(r.name_key) || norm(r.name)).toLowerCase(),
    norm(r.usc_title).toLowerCase(),
    norm(r.usc_section).toLowerCase(),
    norm(r.statutes_at_large_volume),
    norm(r.statutes_at_large_page),
    norm(r.table3_key),
    (norm(r.see_also_key) || norm(r.see_also)).toLowerCase(),
  ].join('|');
}

export function isPopularActAliasRow(r: PopularActRowLike): boolean {
  const hasUsc = Boolean(norm(r.usc_title) || norm(r.usc_section));
  const hasStat = Boolean(norm(r.statutes_at_large_volume) || norm(r.table3_key));
  const hasSeeAlso = Boolean(norm(r.see_also) || norm(r.see_also_key));
  return !hasUsc && !hasStat && hasSeeAlso;
}

/** Keeps the "see also" cross-reference when the row that carried it is folded into another. */
function withSeeAlsoFrom<T extends PopularActRowLike>(row: T, folded: T[]): T {
  if (norm(row.see_also) || norm(row.see_also_key)) return row;
  const source = folded.find((r) => norm(r.see_also) || norm(r.see_also_key));
  return source
    ? { ...row, see_also: source.see_also, see_also_key: source.see_also_key }
    : row;
}

export function mergeCompatiblePopularActRows<T extends PopularActRowLike>(
  rows: T[]
): T[] {
  if (rows.length <= 1) return rows.slice();

  const groupOrder: string[] = [];
  const groups = new Map<string, T[]>();

  for (const row of rows) {
    const key = (norm(row.name_key) || norm(row.name)).toLowerCase();
    let bucket = groups.get(key);
    if (!bucket) {
      bucket = [];
      groups.set(key, bucket);
      groupOrder.push(key);
    }
    bucket.push(row);
  }

  const merged: T[] = [];
  const seenOut = new Set<string>();
  const pushUnique = (row: T) => {
    const sig = fullSignature(row);
    if (seenOut.has(sig)) return;
    seenOut.add(sig);
    merged.push(row);
  };

  for (const groupKey of groupOrder) {
    const groupRows = groups.get(groupKey) ?? [];
    if (groupRows.length === 1) {
      pushUnique(groupRows[0]);
      continue;
    }

    const aliasRows: T[] = [];
    const completeRows: T[] = [];
    const uscOnlyRows: T[] = [];
    const statOnlyRows: T[] = [];
    const otherRows: T[] = [];

    for (const r of groupRows) {
      const hasUsc = Boolean(norm(r.usc_title));
      const hasStat = Boolean(norm(r.statutes_at_large_volume) || norm(r.table3_key));

      if (isPopularActAliasRow(r)) {
        aliasRows.push(r);
      } else if (hasUsc && hasStat) {
        completeRows.push(r);
      } else if (hasUsc && !hasStat) {
        uscOnlyRows.push(r);
      } else if (!hasUsc && !norm(r.usc_section) && hasStat) {
        statOnlyRows.push(r);
      } else {
        otherRows.push(r);
      }
    }

    // Emit pure see_also aliases untouched
    for (const alias of aliasRows) {
      pushUnique(alias);
    }

    // Deduplicate statutory-only rows by their exact stat/table3 signature
    const uniqueStatOnly: T[] = [];
    const seenStatSig = new Set<string>();
    for (const s of statOnlyRows) {
      const sig = statSignature(s);
      if (!seenStatSig.has(sig)) {
        seenStatSig.add(sig);
        uniqueStatOnly.push(s);
      }
    }

    // Case A: Exact single unambiguous statutory cite + U.S. Code ref(s) with no competing complete rows
    if (
      completeRows.length === 0 &&
      uniqueStatOnly.length === 1 &&
      uscOnlyRows.length >= 1
    ) {
      const statSrc = uniqueStatOnly[0];
      for (const u of uscOnlyRows) {
        const combined = {
          ...u,
          table3_key: norm(u.table3_key) || norm(statSrc.table3_key),
          statutes_at_large_volume:
            norm(u.statutes_at_large_volume) ||
            norm(statSrc.statutes_at_large_volume),
          statutes_at_large_page:
            norm(u.statutes_at_large_page) || norm(statSrc.statutes_at_large_page),
          release_point: norm(u.release_point) || norm(statSrc.release_point),
        };
        pushUnique(withSeeAlsoFrom(combined, statOnlyRows));
      }
      for (const o of otherRows) pushUnique(o);
      continue;
    }

    // Otherwise emit complete rows first, subsuming partial duplicates that already match a complete row
    const completeUscSigs = new Set(completeRows.map(uscSignature));
    const completeStatSigs = new Set(completeRows.map(statSignature));

    for (const c of completeRows) {
      const folded = [
        ...uscOnlyRows.filter((u) => uscSignature(u) === uscSignature(c)),
        ...statOnlyRows.filter((r) => statSignature(r) === statSignature(c)),
      ];
      pushUnique(withSeeAlsoFrom(c, folded));
    }
    for (const u of uscOnlyRows) {
      if (completeUscSigs.has(uscSignature(u))) continue;
      pushUnique(u);
    }
    for (const s of uniqueStatOnly) {
      if (completeStatSigs.has(statSignature(s))) continue;
      const sameCitation = statOnlyRows.filter((r) => statSignature(r) === statSignature(s));
      pushUnique(withSeeAlsoFrom(s, sameCitation));
    }
    for (const o of otherRows) {
      pushUnique(o);
    }
  }

  return merged;
}
