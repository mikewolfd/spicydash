import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_CATALOG } from '../data/dashboardCatalog.ts';
import type { LiveArchetypeDossier } from '../types/entities.ts';
import { getDashboardNextQuestions } from './dashboardNextQuestions.ts';
import { buildRecordNextQuestions } from './recordNextQuestions.ts';

test('V2 all 27 dashboards and court-case/court profiles have non-template next questions', () => {
  assert.equal(DASHBOARD_CATALOG.length, 27);
  for (const entry of DASHBOARD_CATALOG) {
    const questions = getDashboardNextQuestions(entry.slug);
    assert.ok(questions.length >= 2 && questions.length <= 3, `Expected 2–3 questions for ${entry.slug}`);
    for (const q of questions) {
      assert.doesNotMatch(q.question, /^What does .* show\?$/i, `Template question on ${entry.slug}: ${q.question}`);
    }
  }

  const courtCaseDossier: LiveArchetypeDossier = {
    key: '1954-054',
    archetype: 'court-case',
    archetypeLabel: 'Supreme Court case',
    engineGroup: 'legal-policy',
    title: 'Brown v. Board of Education',
    subtitle: 'SCDB 1954',
    catalogSources: ['spicygov'],
    servingTable: 'scdb_cases',
    rollupMode: 'parent',
    supportsParentRollup: false,
    conflictCount: 0,
    plainSummary: '',
    whyItMatters: '',
    identifiers: [],
    stats: [],
    relationships: [],
    ddkTables: [],
    tables: [
      {
        id: 'scdb-profile',
        title: 'Supreme Court decision profile',
        subtitle: '',
        columns: [{ key: 'field', label: 'Field' }],
        rows: [{ id: '1', cells: { field: '9-0' } }],
      },
    ],
  };
  const courtCaseQs = buildRecordNextQuestions(courtCaseDossier);
  assert.ok(courtCaseQs.length >= 2);
  for (const q of courtCaseQs) {
    assert.doesNotMatch(q.question, /profile\?$/i, `Awkward profile? phrasing: ${q.question}`);
  }
});
