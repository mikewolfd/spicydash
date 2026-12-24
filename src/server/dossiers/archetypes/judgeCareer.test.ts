import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import { addJudgeCareer, JUDGE_CAREER_LOOKUPS, listOutsidePosts } from './judgeCareer.ts';

const [POSITIONS, SCHOOLS] = JUDGE_CAREER_LOOKUPS;
const read = (rows: Record<string, unknown>[]) => ({ rows, coverage: { state: 'complete' as const, count: rows.length } });

describe('the career of a judge', () => {
  it('lists jobs newest first, with years as exact as the source knows them', () => {
    const jobs = [
      { person_id: '1', position_type: 'prac', organization_name: 'Smith & Co', date_start: '1975-01-01', date_granularity_start: '%Y', date_termination: '1991-01-01', date_granularity_termination: '%Y' },
      { person_id: '1', position_type: 'jud', court_name: 'District Court, D. Colorado', date_start: '1991-05-02', date_granularity_start: '%Y-%m-%d', how_selected: 'a_pres' },
      { person_id: '1', position_type: null, job_title: 'U.S. Army' },
    ].map(POSITIONS.shape!.of);
    const schools = [{ person_id: '1', degree_level: 'jd', school_name: 'Yale Law School', degree_year: '1974' }].map(SCHOOLS.shape!.of);
    const parties = [{ political_party: 'r', source: 'a' }, { political_party: 'd', source: 'b' }];
    const page = addJudgeCareer({ identifiers: [], tables: [], ddkTables: [] } as unknown as LiveArchetypeDossier, { jobs: read(jobs), schools: read(schools), parties: read(parties), posts: read([]) });
    assert.deepEqual(page.tables[0].rows.map(({ cells }) => [cells.job, cells.years]), [['Judge', 'From 1991'], ['Lawyer in practice', '1975 to 1991'], ['U.S. Army', 'Not reported']]);
    assert.equal(page.tables[1].rows[0].cells.degree, 'J.D.');
    assert.deepEqual(page.identifiers.map(({ value }) => value), ['Democratic']);
  });

  it('gives each outside post once, without family trusts and unreadable lines', () => {
    const reports = [{ financial_disclosure_id: '1', year: 2018 }, { financial_disclosure_id: '2', year: 2020 }];
    const line = (id: string, position: string, organization_name: string) => ({ financial_disclosure_id: id, position, organization_name, redacted: false });
    const posts = listOutsidePosts(
      [line('1', 'Board Member', 'Legal Aid Society'), line('2', 'Board member', 'Legal Aid  Society'), line('2', 'Trustee', 'Trust #1'), line('1', 'Dee Sw 1.', 'Pi BS SATAY')],
      reports
    );
    assert.deepEqual(posts.map(({ organization, years }) => [organization, years]), [['Legal Aid Society', '2018 to 2020']]);
  });
});
