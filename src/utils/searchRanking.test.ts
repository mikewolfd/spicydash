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
  it('passes calibrated [0, 3] scores linearly, compresses > 3 continuously, and stays strictly monotonic', () => {
    assert.equal(normalizeLiveScore(undefined), 0);
    assert.equal(normalizeLiveScore(Number.NaN), 0);
    assert.equal(normalizeLiveScore(Number.POSITIVE_INFINITY), 0);
    assert.equal(normalizeLiveScore(-2.5), 0);
    assert.equal(normalizeLiveScore(0), 0);
    assert.equal(normalizeLiveScore(0.85), 0.85);
    assert.equal(normalizeLiveScore(2.4), 2.4);
    assert.equal(normalizeLiveScore(3), 3);

    // Property monotonicity across calibrated and legacy raw BM25 ranges (zero cliff at 3 or 4).
    const samples = [0, 0.25, 1, 2, 3, 3.01, 3.99, 4, 4.01, 8, 12, 24, 100];
    const mapped = samples.map((x) => normalizeLiveScore(x));
    for (let i = 1; i < samples.length; i++) {
      assert.ok(
        mapped[i] >= mapped[i - 1],
        `monotonicity violated: f(${samples[i - 1]})=${mapped[i - 1]} > f(${samples[i]})=${mapped[i]}`
      );
    }
    assert.ok(mapped[samples.indexOf(4.01)] > mapped[samples.indexOf(4)], 'no cliff drop at raw = 4');
    assert.ok(mapped.at(-1)! < 4, 'bounded below 4');
    // Strictly idempotent across calibrated [0, 3].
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

  it('keeps exact IDs, agencies, law acronyms, A4 person nicknames, A6 court demotion, and H9 case priority above liveScore = 3.0 rivals', () => {
    const exactOfficialId = makeMatch({
      key: 'urn:ref:federal-register-agency:145',
      archetype: 'federal-agency',
      archetypeLabel: 'Federal agency',
      engineGroup: 'organizations',
      title: 'Environmental Protection Agency',
      catalog: 'refspec',
      rank: { officialCode: true },
    });
    const epaExactTitleRival = makeMatch({
      key: '119-hr-999',
      title: 'EPA',
      rank: { liveScore: 3.0, listPlace: 0 },
    });
    assert.equal(rankSearchMatches('EPA', [epaExactTitleRival, exactOfficialId])[0].key, exactOfficialId.key);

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
        makeMatch({ key: '119-hr-888', title: 'Environmental Protection Agency', rank: { liveScore: 3.0 } }),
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
    const hipaaExactTitleRival = makeMatch({
      key: 'gao-25-444',
      archetype: 'gao-report',
      archetypeLabel: 'GAO report',
      title: 'HIPAA',
      rank: { liveScore: 3.0 },
    });
    assert.equal(rankSearchMatches('HIPAA', [hipaaExactTitleRival, exactLawAcronym])[0].key, exactLawAcronym.key);

    // A4: person full name via nickname beats exact-title rival at liveScore = 3.0.
    const senator = makeMatch({
      key: 'S000148',
      archetype: 'member-of-congress',
      archetypeLabel: 'Member of Congress',
      engineGroup: 'people',
      title: 'Charles E. Schumer',
    });
    const chuckRival = makeMatch({
      key: '119-hres-1',
      title: 'Chuck Schumer',
      rank: { liveScore: 3.0 },
    });
    assert.equal(rankSearchMatches('Chuck Schumer', [chuckRival, senator])[0].key, senator.key);

    // A6: plain company query demotes court case even at liveScore = 3.0.
    const company = makeMatch({
      key: 'org:boeing',
      archetype: 'corporate-family',
      archetypeLabel: 'Company',
      engineGroup: 'organizations',
      title: 'Boeing Co.',
    });
    const courtCase = makeMatch({
      key: '2020-001',
      archetype: 'court-case',
      archetypeLabel: 'Supreme Court case',
      title: 'Boeing',
      rank: { liveScore: 3.0 },
    });
    assert.equal(rankSearchMatches('boeing', [courtCase, company])[0].key, company.key);

    // H9: "X v. Y" query keeps court case ahead of PAC even when PAC carries liveScore = 3.0.
    const scotusCase = makeMatch({
      key: '2023-015',
      archetype: 'court-case',
      archetypeLabel: 'Supreme Court case',
      title: 'Loper Bright v. Raimondo',
    });
    const pacRival = makeMatch({
      key: 'C00999999',
      archetype: 'pac-committee',
      archetypeLabel: 'Political committee',
      title: 'Loper Bright v. Raimondo',
      rank: { liveScore: 3.0 },
    });
    assert.equal(rankSearchMatches('Loper Bright v. Raimondo', [pacRival, scotusCase])[0].key, scotusCase.key);
  });

  it('keeps the highest valid liveScore across NaN, Infinity, negative, and undefined when deduping records', () => {
    const valid = makeMatch({
      key: 'gao-25-500',
      archetype: 'gao-report',
      archetypeLabel: 'GAO report',
      title: 'Dual Eligible Audit',
      subtitle: 'Short',
      rank: { liveScore: 2.2 },
    });
    const badScores = [Number.NaN, Number.POSITIVE_INFINITY, -3, undefined].map((liveScore, i) =>
      makeMatch({
        key: 'gao-25-500',
        archetype: 'gao-report',
        archetypeLabel: 'GAO report',
        title: 'Dual Eligible Audit',
        subtitle: `Longer subtitle copy ${i} from another source`,
        rank: { liveScore },
      })
    );
    const rival = makeMatch({
      key: 'gao-25-501',
      archetype: 'gao-report',
      archetypeLabel: 'GAO report',
      title: 'Dual Eligible Audit Follow-up',
      subtitle: 'Public record',
      rank: { liveScore: 1.5 },
    });
    const ranked = rankSearchMatches('dual eligible', [valid, ...badScores, rival]);
    assert.deepEqual(ranked.map((m) => m.key), ['gao-25-500', 'gao-25-501']);
    assert.equal(ranked[0].subtitle, badScores[0].subtitle);
    // Also verify reverse order (bad scores first) preserves 2.2 above rival 1.5 without NaN/Infinity/-3 corruption.
    const rankedReversed = rankSearchMatches('dual eligible', [...badScores, valid, rival]);
    assert.deepEqual(rankedReversed.map((m) => m.key), ['gao-25-500', 'gao-25-501']);
  });
});
