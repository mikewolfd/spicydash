import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { LiveSearchMatch } from '../types/entities.ts';
import { filterUscCrossLinks } from './uscCrossLinks.ts';

const hit = (
  archetype: LiveSearchMatch['archetype'],
  key: string,
  title: string,
  subtitle = ''
): LiveSearchMatch => ({
  archetype,
  archetypeLabel: archetype,
  engineGroup: 'legal-policy',
  key,
  title,
  subtitle,
  catalog: 'spicygov',
});

describe('filterUscCrossLinks', () => {
  it('matches exact U.S. Code Title + Section citations and rejects bare section-number or bill collisions', () => {
    const matches = [
      hit('crs-report', 'R46402', 'The Section 199A Deduction (26 U.S.C. § 199A): Overview', 'CRS Report R46402'),
      hit('crs-report', 'IF99998', 'The Section 199A Deduction Without Title', 'CRS Report IF99998'),
      hit('crs-report', 'IF12345', 'Tax Rules for 199th District', 'Unrelated number'),
      hit('bill-diff', '119-hr-1', 'Amendments to 26 U.S.C. § 199A', 'Bill'),
      hit('cfr-part', '26-cfr-1', '26 CFR Part 1 implementing 26 U.S.C. 199A', 'Income Taxes'),
      hit('federal-agency', 'irs', 'Internal Revenue Service 26 U.S.C. 199A'),
    ];
    const result = filterUscCrossLinks('26-usc-199A', matches);
    assert.deepEqual(result.crsReports.map((r) => r.key), ['R46402']);
    assert.deepEqual(result.bills.map((r) => r.key), ['119-hr-1']);
    assert.deepEqual(result.cfrParts.map((r) => r.key), ['26-cfr-1']);
  });

  it('rejects FISA Section 702 (50 U.S.C. § 1881a) and H.R. 702 on 5-usc-702 while keeping exact Title 5 citations', () => {
    const matches = [
      hit('crs-report', 'R47220', 'FISA Section 702: Foreign Intelligence Surveillance', '50 U.S.C. § 1881a'),
      hit('crs-report', 'IF11451', 'Reauthorizing Section 702 of FISA', 'CRS In Focus'),
      hit('crs-report', 'IF99999', 'Analysis of H.R. 702 Appropriations', 'CRS Brief'),
      hit('crs-report', 'R41546', 'Judicial Review Under 5 U.S.C. § 702', 'CRS Report'),
      hit('crs-report', 'R44699', 'APA Standing Under 5 U.S.C. 702', 'CRS Report'),
      hit('bill-diff', '119-s-10', 'Clarifying 5-usc-702 Judicial Review', 'Senate bill'),
    ];
    const result = filterUscCrossLinks('5-usc-702', matches);
    assert.deepEqual(result.crsReports.map((r) => r.key), ['R41546', 'R44699']);
    assert.deepEqual(result.bills.map((r) => r.key), ['119-s-10']);
  });
});
