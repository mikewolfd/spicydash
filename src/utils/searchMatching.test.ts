import assert from 'node:assert/strict';
import test from 'node:test';
import {
  containsWholeWord,
  matchesBoundaryAwareQuery,
  matchesDashboard,
  matchesWordOrPrefix,
} from './searchMatching.ts';
import { DASHBOARD_DIRECTORY_26 } from '../data/dashboardDirectory.ts';

test('prevents Social Security from colliding with SEC acronym keywords', () => {
  const secOwnershipDashboard = {
    title: 'Corporate Insider Ownership',
    subtitle: 'SEC Form 4 beneficial ownership filings and executive stock transactions',
    keywords: ['sec', 'form 4', 'insider', 'beneficial ownership', 'corporate'],
  };
  const bankruptcyDashboard = {
    title: 'Corporate Bankruptcies & SEC Disclosures',
    subtitle: 'Chapter 11 filings and SEC distress disclosures',
    keywords: ['sec', 'bankruptcy', 'chapter 11'],
  };

  assert.equal(
    matchesBoundaryAwareQuery('Social Security', secOwnershipDashboard),
    false
  );
  assert.equal(
    matchesBoundaryAwareQuery('Social Security', bankruptcyDashboard),
    false
  );
  assert.equal(
    matchesBoundaryAwareQuery('security', secOwnershipDashboard),
    false
  );

  // Genuine SEC queries still match cleanly
  assert.equal(matchesBoundaryAwareQuery('SEC', secOwnershipDashboard), true);
  assert.equal(
    matchesBoundaryAwareQuery('SEC Form 4', secOwnershipDashboard),
    true
  );
  assert.equal(
    matchesBoundaryAwareQuery('insider ownership', secOwnershipDashboard),
    true
  );
});

test('requires word boundaries for short acronyms and full coverage for multi-word queries', () => {
  assert.equal(containsWholeWord('social security administration', 'sec'), false);
  assert.equal(containsWholeWord('sec form 4 filings', 'sec'), true);
  assert.equal(matchesWordOrPrefix('veterans affairs', 'va'), false);
  assert.equal(matchesWordOrPrefix('va hospitals', 'va'), true);
  assert.equal(matchesWordOrPrefix('environmental protection agency', 'enviro'), true);

  const ssaCandidate = {
    title: 'Social Security Administration',
    subtitle: 'Federal retirement and disability benefit programs',
    keywords: ['ssa', 'social security', 'benefits'],
  };
  assert.equal(matchesBoundaryAwareQuery('Social Security', ssaCandidate), true);
  assert.equal(matchesBoundaryAwareQuery('SSA', ssaCandidate), true);
  assert.equal(
    matchesBoundaryAwareQuery('Clean Water Act', ssaCandidate),
    false
  );
});

test('one ordinary shared word does not suggest an unrelated dashboard', () => {
  const suggested = (query: string) =>
    DASHBOARD_DIRECTORY_26.filter((d) => matchesDashboard(query, d)).map((d) => d.title);
  // "white house" is a keyword of the executive orders dashboard; "house" alone fits others.
  assert.ok(suggested('white house').every((title) => /White House|OIRA|rulemaking/.test(title)));
  assert.deepEqual(suggested('Sam Altman'), []);
  assert.deepEqual(suggested('board of education'), []);
  // A distinctive word still leads to its dashboard.
  assert.ok(suggested('medicare fraud').some((title) => /Medicare/.test(title)));
  assert.ok(suggested('bankruptcy').some((title) => /Bankruptcy/.test(title)));
});
