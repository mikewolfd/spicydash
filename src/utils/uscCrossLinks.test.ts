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
  it('matches exact U.S. Code section citations and rejects substring or bill-number collisions', () => {
    const matches = [
      hit('crs-report', 'R46402', 'The Section 199A Deduction: Overview', 'CRS Report R46402'),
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

  it('rejects H.R. 702 bill numbers on 5-usc-702 unless cited as U.S.C. or section', () => {
    const matches = [
      hit('crs-report', 'IF99999', 'Analysis of H.R. 702 Appropriations', 'CRS Brief'),
      hit('crs-report', 'R41546', 'Judicial Review Under 5 U.S.C. § 702', 'CRS Report'),
    ];
    const result = filterUscCrossLinks('5-usc-702', matches);
    assert.deepEqual(result.crsReports.map((r) => r.key), ['R41546']);
  });
});
