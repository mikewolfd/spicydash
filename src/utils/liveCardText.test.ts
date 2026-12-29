import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fccFilingText, liveCardSubtitle } from './liveCardText.ts';

// Texts reduced from live answers of 2026-12-29. Private people have made-up names.
describe('the line under a live result', () => {
  const cases: [name: string, title: string, raw: string, date: string, expected: string][] = [
    ['drops the repeated title and an internal ID', 'ANN EXAMPLE',
      'ANN EXAMPLE\nperson:215077ee6a05d9d2 · ann example · lobbyist\nperson215077ee6a05d9d2', '', 'Lobbyist'],
    ['writes a coded role as words', 'ANN EXAMPLE', 'ANN EXAMPLE\nperson:1d8c5086a1f4e5be · ann example · state_legislator', '', 'State legislator'],
    ['falls back to the kind of record when only codes are left', 'Charles E. Schumer',
      'Charles E. Schumer\n1860d4144486b65e', '', 'Record type'],
    ['keeps the state and party of a member', 'Charles E. Schumer',
      'Charles E. Schumer\nS000148 · Charles · Schumer · NY · Democrat', '', 'NY · Democrat'],
    ['keeps the state of an organization', "SCHUMER '98", "SCHUMER '98\nNY", '', 'NY'],
    ['keeps an FEC committee number', 'FRIENDS OF SCHUMER',
      'FRIENDS OF SCHUMER\nC00126219 · House · Principal campaign committee', '', 'C00126219 · House · Principal campaign committee'],
    ['drops coded notes of a court case', 'DASCHLE v. THUNE',
      'DASCHLE v. THUNE · D.S.D. · 0404177 · FJC IDB NOS=441; district=69; disp=12 · SD · fjc_nos_441_civil_rights_voting\nfjcidb4416940404177200411013761 nos441 district69 disp12 fjcnos441civilrightsvoting\nfjc_idb_441:69:4',
      '2004-11-01', '2004-11-01 · D.S.D. · SD'],
    ['shows the day of a time stamp', 'Water Quality Recommendations',
      'Water Quality Recommendations\nEPA-HQ-OW-2018-0855 · EPA · Administrative docket for recommendations.\nepahqow20180855', '2023-05-22T12:49:52Z',
      '2023-05-22 · EPA-HQ-OW-2018-0855 · Administrative docket for recommendations.'],
    ['writes out a bill number', 'TRACED Example Act',
      'TRACED Example Act\n116-s-151 · Sen. Thune, John [R-SD] · Became Public Law No: 116-105.\n116s151 116105', '',
      'S. 151 (116th Congress) · Sen. Thune, John [R-SD] · Became Public Law No: 116-105.'],
    ['shows a report number once, as printed', 'Clean Water Act: Longstanding Issues',
      'Clean Water Act: Longstanding Issues\ngao-10-165t · GAO-10-165T · Congress enacted the law.', '', 'GAO-10-165T · Congress enacted the law.'],
    ['shows a stored list as words, once', 'Pallone-Thune TRACED Act',
      'Pallone-Thune TRACED Act\n116-105; 47 U.S.C. 609; 133 Stat. 3274 · ["47 U.S.C. 609"]\nurnrefuscpopularname 116105\nurn:ref:usc-popular-name:x', '',
      '116-105; 47 U.S.C. 609; 133 Stat. 3274'],
    ['reads the descriptions in part of a lobbying report', 'EXAMPLE GROUP, INC.',
      ', "general_issue_code_display": "Taxation/Internal Revenue Code", "description": "Letter on \\"ERC\\" credits."}, {"general_issue_code": "TOU", "d',
      '2025-04-17T10:17:29-04:00', '2025-04-17 · Letter on "ERC" credits.'],
    ['names the issues when a lobbying report has no description', 'EXAMPLE GROUP, INC.',
      ', "general_issue_code_display": "Travel/Tourism", "des', '', 'Travel/Tourism'],
    ['drops the end of a title that the text begins with', 'Approval of Implementation Plans; Indiana',
      'ans; Indiana\n04-24822 · The EPA is proposing to approve revisions.', '', '04-24822 · The EPA is proposing to approve revisions.'],
  ];
  for (const [name, title, raw, date, expected] of cases) {
    it(name, () => assert.equal(liveCardSubtitle(raw, title, 'Record type', date), expected));
  }

  it('begins a part of a long text with a whole word', () => {
    const raw = `ractices or other activity. ${'Bills introduced in the 110th Congress would address this. '.repeat(3)}`;
    const text = liveCardSubtitle(raw, 'Reporting Issues', 'Report', '2008-10-24 04:00:00+00:00');
    assert.match(text, /^2008-10-24 · … or other activity\. .*…$/);
  });
});

describe('the title of an FCC filing', () => {
  const line = (raw: string, number: string) => {
    const { title, text } = fccFilingText(raw, number);
    return [title, liveCardSubtitle(text, title, 'FCC filing', '')];
  };

  it('names the docket and keeps the filer and the number', () => {
    assert.deepEqual(line('26110082351\n["Office of a Senator"] · ["02-278"] · COMMENT\n02278', '26110082351'),
      ['Comment to the FCC on docket 02-278', 'Office of a Senator · Filing 26110082351']);
    assert.deepEqual(line('26110022424\nFavorite station. · ["Ann Example"] · ["26-131","17-59"] · COMMENT\n26131', '26110022424'),
      ['Comment to the FCC on docket 26-131 and 1 more', 'Favorite station. · Ann Example · Filing 26110022424']);
  });

  it('keeps the number in the title when the text has no docket', () => {
    assert.deepEqual(line('a long comment without the fields around it', '26110000001'),
      ['FCC filing 26110000001', 'A long comment without the fields around it']);
  });
});
