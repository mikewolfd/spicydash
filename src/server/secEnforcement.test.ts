import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DASHBOARD_DIRECTORY_BY_ID } from '../data/dashboardDirectory.ts';
import { buildCompanyEnforcement, SEC_ENFORCEMENT_BY_COMPANY } from './dossiers/archetypes/companyEnforcement.ts';
import { transformSecEnforcementRows } from './explorers/datasets/secEnforcementExplorer.ts';
import { transformSecEnforcement } from './insights/extended/secEnforcement.ts';
import { companiesNamed, readSecActions } from './secEnforcement.ts';

const release = (over: Record<string, unknown> = {}) => ({
  kind: 'litigation_release',
  release_number: 'LR-26729',
  file_number: '',
  release_date: '2025-05-01',
  respondents: 'Acme, Inc. and Jane R. Doe',
  release_url: 'https://www.sec.gov/enforcement-litigation/litigation-releases/lr-26729',
  related_documents_json: '[]',
  ...over,
});

describe('SEC enforcement releases', () => {
  it('finds each company that a release names, and no people', () => {
    const cases: [string, string[]][] = [
      ['Jane R. Doe', []],
      ['Mark R. Conway and Groundswell Partners LLC', ['Groundswell Partners LLC']],
      ['Horizon Advisors Ltd. and Horizon Advisors, LLC', ['Horizon Advisors Ltd.', 'Horizon Advisors, LLC']],
      ['Bay Acquisition Corp. (n/k/a Goozex Holdings, Inc.), et al.', ['Bay Acquisition Corp.', 'Goozex Holdings, Inc.']],
      ['Chemokine Corp., andGlobal Precision Inc.', ['Chemokine Corp.', 'Global Precision Inc.']],
      ['American Sands Corp. Next Fuel, Inc.', ['American Sands Corp.', 'Next Fuel, Inc.']],
      ['Morgan Stanley & Co. LLC', ['Morgan Stanley & Co. LLC']],
    ];
    for (const [text, companies] of cases) assert.deepEqual(companiesNamed(text), companies, text);
  });

  it('never cuts a company’s name down to the name of another company', () => {
    assert.deepEqual(companiesNamed('Bed Bath and Beyond Inc.'), ['Bed Bath and Beyond Inc.']);
    assert.deepEqual(companiesNamed('Cadaret, Grant & Co., Inc.'), ['Cadaret, Grant & Co., Inc.']);
    const cases: [string, string[]][] = [
      ['A.C. Simmonds and Sons, Inc.', ['A.C. Simmonds and Sons, Inc.']],
      ['J.J.B. Hilliard and W.L. Lyons, LLC', ['J.J.B. Hilliard and W.L. Lyons, LLC']],
      ['Edward D. Jones and Co., L.P.', ['Edward D. Jones and Co., L.P.']],
      ['Multi-Corp. International, Inc. Sky Harvest Energy Corp.', ['Multi-Corp. International, Inc.', 'Sky Harvest Energy Corp.']],
      ['Haywood Securities (USA) Inc.', ['Haywood Securities USA Inc.']],
      ['Omgeo Matching, LLC (n/k/a DTCC Matching (US) LLC)', ['Omgeo Matching, LLC', 'DTCC Matching US LLC']],
      ['Jane R. Doe (Defendant) and Acme, Inc.', ['Acme, Inc.']],
    ];
    for (const [text, companies] of cases) assert.deepEqual(companiesNamed(text), companies, text);
  });

  it('files a release under its companies, however the legal form is written', () => {
    assert.deepEqual(SEC_ENFORCEMENT_BY_COMPANY.keysOf(release()), ['org:acme incorporated']);
    assert.deepEqual(SEC_ENFORCEMENT_BY_COMPANY.keysOf(release({ respondents: 'Jane R. Doe' })), []);
  });

  it('shows every number of a release, so that a search finds each one', () => {
    const [row] = transformSecEnforcementRows(
      readSecActions([release({ release_number: '34-1', all_release_numbers: '34-1; AAER-2', file_number: '3-9' })])
    );
    assert.equal(row.cellSubtext?.release, 'Also AAER-2 · File 3-9');
  });

  it('links the release and its complaint, and says when there is none', () => {
    const complaint = JSON.stringify([
      { label: 'Press release', url: 'https://www.sec.gov/p' },
      { label: 'Complaint in this matter', url: 'https://www.sec.gov/c.pdf' },
    ]);
    const rows = transformSecEnforcementRows(
      readSecActions([release(), release({ release_date: '2026-01-02', related_documents_json: complaint })])
    );
    assert.deepEqual(rows.map((row) => row.cells.document), ['SEC complaint', 'None listed']);
    assert.equal(rows[0].cellHrefs?.document?.url, 'https://www.sec.gov/c.pdf');
    assert.deepEqual([rows[0]._filterVal, rows[0]._extraFilterVals], ['Court case', ['2026']]);
  });

  it('advances dynamically to the latest year and flags partial YTD when incomplete', () => {
    const page = transformSecEnforcement(
      DASHBOARD_DIRECTORY_BY_ID.get('insight-sec-enforcement')!,
      'r',
      '2026-02-01',
      readSecActions([
        release({ release_date: '2026-01-02' }),
        release(),
        release({ kind: 'trading_suspension' }),
        release({ release_date: '2024-03-01' }),
        release({ release_date: '2024-02-01', kind: 'administrative_proceeding' }),
      ])
    );
    assert.equal(page.cardHeadline, 'The SEC published 1 releases on its enforcement cases in 2026 through Jan 2, 2026');
    assert.deepEqual(page.stats.map((stat) => stat.value), ['3', '1', '1']);
    assert.equal(page.comparisonChart.points.at(-1)?.label, '2026*');
    assert.equal(page.comparisonChart.points.at(-1)?.isAlternateSource, true);
  });

  it('puts the matching rule on the company page, and shows nothing without a match', () => {
    const section = buildCompanyEnforcement([release()]);
    assert.match(section?.tables[0].subtitle ?? '', /not proof of wrongdoing/);
    assert.equal(section?.stats[0].value, '1 release');
    assert.equal(buildCompanyEnforcement([]), undefined);
  });
});
