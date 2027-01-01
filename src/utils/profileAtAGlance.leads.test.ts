import assert from 'node:assert/strict';
import test from 'node:test';
import type { LiveArchetypeDossier } from '../types/entities.ts';
import type { GraphEdgeRecord } from '../types/graph.ts';
import { buildProfileAtAGlance } from './profileAtAGlance.ts';

const page = (parts: Partial<LiveArchetypeDossier>): LiveArchetypeDossier => ({
  key: 'org:1',
  archetype: 'corporate-family',
  archetypeLabel: 'SEC registrant',
  engineGroup: 'organizations',
  title: 'Travel Company, Inc.',
  subtitle: 'SEC registrant',
  catalogSources: ['spicyentities'],
  servingTable: '',
  rollupMode: 'legal',
  supportsParentRollup: false,
  conflictCount: 0,
  plainSummary: '',
  whyItMatters: '',
  identifiers: [],
  stats: [],
  relationships: [],
  tables: [],
  ddkTables: [],
  ...parts,
});

const link = (parts: Partial<GraphEdgeRecord>): GraphEdgeRecord => ({
  key: `${parts.subjectId}-${parts.roleDetail}`,
  relationshipType: 'director_of',
  subjectId: 'org:2',
  subjectLabel: 'Venture Fund LP',
  subjectKind: 'organization',
  objectId: 'org:1',
  objectLabel: 'Travel Company, Inc.',
  objectKind: 'organization',
  conflict: false,
  sourceCatalog: 'spicyentities',
  ...parts,
});

test('a fund that files as a director is not called a member of the board', () => {
  assert.doesNotMatch(buildProfileAtAGlance(page({ relationships: [link({})] })), /board/);
  const person = link({ subjectId: 'person:2', subjectLabel: 'Ann Lee', subjectKind: 'person' });
  assert.match(buildProfileAtAGlance(page({ relationships: [link({}), person] })), /list Ann Lee on the board/);
});

test('an official is introduced by the highest post, not by the first one filed', () => {
  const post = (objectId: string, roleDetail: string) =>
    link({ relationshipType: 'appointed_to', subjectId: 'person:1', subjectLabel: 'Pat Roe', subjectKind: 'person', objectId, objectLabel: objectId, roleDetail });
  const official = page({
    key: 'person:1',
    archetype: 'executive-official',
    title: 'Pat Roe',
    relationships: [
      post('org:7', 'United States Governor of the Development Bank · PN30 (115th Congress)'),
      post('org:8', 'Secretary of the Treasury; vice Jo Doe, resigned · PN26 (115th Congress)'),
    ],
  });
  assert.equal(buildProfileAtAGlance(official), 'Pat Roe was nominated by the President to be Secretary of the Treasury. These records also name 1 other post.');
});

test('a Supreme Court case opens with its result and its subject', () => {
  const stat = (label: string, value: string, plainNote = '') => ({ label, value, plainNote, stafferNote: '' });
  const lead = buildProfileAtAGlance(
    page({
      archetype: 'court-case',
      title: 'Roe v. Doe',
      identifiers: [{ label: 'Decided', value: '2024-06-28', system: 'plain' }],
      stats: [stat('Vote split', '6–3'), stat('Outcome', 'Set aside', 'The Court canceled the lower ruling.'), stat('Issue area', 'Civil rights')],
    })
  );
  assert.equal(lead, 'On Jun 28, 2024, the Supreme Court ruled 6–3 in Roe v. Doe. The Court canceled the lower ruling. The Supreme Court Database files it under civil rights.');
});

test('an official term opens with its definition, or says that the list has none', () => {
  const term = (meaning: string) =>
    page({
      archetype: 'atlas-concept',
      title: 'Drought',
      tables: [{ id: 'term-definitions', title: '', subtitle: '', sourceTable: '', columns: [], rows: [{ id: '1', cells: { source: 'Weather Terms', code: '980', meaning } }] }],
    });
  assert.equal(buildProfileAtAGlance(term('A long dry spell.')), 'Weather Terms defines “Drought” as: A long dry spell. The term is on 1 official federal list.');
  assert.match(buildProfileAtAGlance(term('Not reported')), /1 official federal list, Weather Terms\. The list gives no definition\./);
});

test('a committee page uses past tense or a mixed-list caveat when seats are from an ended Congress', () => {
  const committee = (label: string, plainNote: string) =>
    page({
      archetype: 'congressional-committee',
      title: 'Committee on Agriculture',
      subtitle: 'House committee · HSAG00 · Active',
      stats: [{ label, value: '54', filterRole: 'committee_member:current', plainNote, stafferNote: '' }],
    });
  assert.equal(
    buildProfileAtAGlance(committee('Members in the 119th Congress', 'These seats are from the 119th Congress, which ended on Jan 3, 2027.')),
    'The House Committee on Agriculture had 54 members in the 119th Congress. GovData Atlas does not have the new Congress’s committees yet.'
  );
  assert.equal(
    buildProfileAtAGlance(committee('Members (includes 119th Congress)', 'Some of these seats are from the 119th Congress.')),
    'The House Committee on Agriculture lists 54 members, some still from the 119th Congress because not all committees have updated yet.'
  );
});
