import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  normalizeLiveScore,
  rankSearchMatches,
  scoreMatchRelevance,
  type RankableSearchMatch,
} from './searchRanking.ts';

function makeMatch(overrides: Partial<RankableSearchMatch> = {}): RankableSearchMatch {
  return {
    key: 'test-1',
    archetype: 'bill-diff',
    archetypeLabel: 'Bill and text changes',
    engineGroup: 'legal-policy',
    title: 'Sample Record',
    subtitle: 'Public record',
    catalog: 'spicygov',
    ...overrides,
  };
}

describe('normalizeLiveScore', () => {
  it('passes calibrated scores through and compresses legacy raw BM25 scores (> 4)', () => {
    assert.equal(normalizeLiveScore(undefined), 0);
    assert.equal(normalizeLiveScore(Number.NaN), 0);
    assert.equal(normalizeLiveScore(Number.POSITIVE_INFINITY), 0);
    assert.equal(normalizeLiveScore(-2.5), 0);
    assert.equal(normalizeLiveScore(0), 0);
    assert.equal(normalizeLiveScore(0.85), 0.85);
    assert.equal(normalizeLiveScore(2.4), 2.4);
    assert.equal(normalizeLiveScore(4), 4);
    assert.equal(normalizeLiveScore(12), 12 / (12 + 12));
    assert.equal(normalizeLiveScore(24), 24 / (24 + 12));
    // Strictly idempotent across both regimes.
    assert.equal(normalizeLiveScore(normalizeLiveScore(21.4)), normalizeLiveScore(21.4));
    assert.equal(normalizeLiveScore(normalizeLiveScore(1.75)), 1.75);
  });
});

describe('scoreMatchRelevance & rankSearchMatches with liveScore', () => {
  it('lifts high-relevance live body hits above weak title token matches', () => {
    const gaoBodyHit = makeMatch({
      key: 'gao-25-1001',
      archetype: 'gao-report',
      archetypeLabel: 'GAO report',
      title: 'Medicare and Medicaid: Integrated Care Oversight',
      rank: { liveScore: 2.1, listPlace: 0 },
    });
    const crsBodyHit = makeMatch({
      key: 'R48001',
      archetype: 'crs-report',
      archetypeLabel: 'CRS report',
      title: 'Beneficiaries Enrolled in Both Federal Health Programs',
      rank: { liveScore: 1.9, listPlace: 1 },
    });
    const weakTitleHit = makeMatch({
      key: 'ld2-weak',
      archetype: 'lobbyist-witness',
      archetypeLabel: 'Lobbying filing',
      engineGroup: 'people',
      title: 'Notes on Dual Eligible Coalition Meeting',
      rank: { liveScore: 0.25, listPlace: 2 },
    });

    assert.ok(
      scoreMatchRelevance('dual eligible', gaoBodyHit) > scoreMatchRelevance('dual eligible', weakTitleHit)
    );
    const ranked = rankSearchMatches('dual eligible', [weakTitleHit, crsBodyHit, gaoBodyHit]);
    assert.deepEqual(ranked.map((m) => m.key), ['gao-25-1001', 'R48001', 'ld2-weak']);
  });

  it('still pins exact official-ID, exact agency-name, and exact law-acronym local profiles at #1', () => {
    const fullTextHit = makeMatch({
      key: '119-hr-999',
      title: 'EPA Oversight and Accountability Bill',
      rank: { liveScore: 3.0, listPlace: 0 },
    });

    const exactOfficialId = makeMatch({
      key: 'urn:ref:federal-register-agency:145',
      archetype: 'federal-agency',
      archetypeLabel: 'Federal agency',
      engineGroup: 'organizations',
      title: 'Environmental Protection Agency',
      catalog: 'refspec',
      rank: { officialCode: true },
    });
    assert.equal(rankSearchMatches('EPA', [fullTextHit, exactOfficialId])[0].key, exactOfficialId.key);

    const exactAgency = makeMatch({
      key: 'urn:ref:federal-register-agency:145',
      archetype: 'federal-agency',
      archetypeLabel: 'Federal agency',
      engineGroup: 'organizations',
      title: 'Environmental Protection Agency',
      catalog: 'refspec',
      rank: { exactAgencyName: true },
    });
    assert.equal(
      rankSearchMatches('Environmental Protection Agency', [
        makeMatch({ key: '119-hr-888', title: 'Environmental Protection Agency Funding', rank: { liveScore: 3.0 } }),
        exactAgency,
      ])[0].key,
      exactAgency.key
    );

    const exactLawAcronym = makeMatch({
      key: 'Health Insurance Portability and Accountability Act of 1996',
      archetype: 'popular-act',
      archetypeLabel: 'Federal law',
      title: 'Health Insurance Portability and Accountability Act of 1996',
      catalog: 'refspec',
    });
    const hipaaBodyHit = makeMatch({
      key: 'gao-25-444',
      archetype: 'gao-report',
      archetypeLabel: 'GAO report',
      title: 'Health Privacy Audit Findings',
      rank: { liveScore: 2.8 },
    });
    assert.equal(rankSearchMatches('HIPAA', [hipaaBodyHit, exactLawAcronym])[0].key, exactLawAcronym.key);
  });

  it('keeps the highest liveScore when deduplicating identical record IDs', () => {
    const low = makeMatch({
      key: 'gao-25-500',
      archetype: 'gao-report',
      archetypeLabel: 'GAO report',
      title: 'Dual Eligible Audit',
      subtitle: 'Short',
      rank: { liveScore: 2.2 },
    });
    const highSubLowScore = makeMatch({
      key: 'gao-25-500',
      archetype: 'gao-report',
      archetypeLabel: 'GAO report',
      title: 'Dual Eligible Audit',
      subtitle: 'A much longer descriptive subtitle from another source',
      rank: { liveScore: 0.3 },
    });
    const rival = makeMatch({
      key: 'gao-25-501',
      archetype: 'gao-report',
      archetypeLabel: 'GAO report',
      title: 'Dual Eligible Audit Follow-up',
      subtitle: 'Public record',
      rank: { liveScore: 1.5 },
    });
    const ranked = rankSearchMatches('dual eligible', [low, highSubLowScore, rival]);
    assert.deepEqual(ranked.map((m) => m.key), ['gao-25-500', 'gao-25-501']);
    assert.equal(ranked[0].subtitle, highSubLowScore.subtitle);
  });
});
