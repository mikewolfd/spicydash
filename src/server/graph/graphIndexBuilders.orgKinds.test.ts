import assert from 'node:assert/strict';
import test from 'node:test';
import { archetypeForOrgKind, formatOrgKindLabel } from './graphIndexBuilders.ts';

test('Section I org_kind mapping and labels avoid regex classification', () => {
  assert.equal(archetypeForOrgKind('court', false), 'court');
  assert.equal(formatOrgKindLabel('court', false), 'Court');

  for (const kind of [
    'postsecondary_institution',
    'postsecondary_system',
    'education_organization',
    'healthcare_organization',
  ]) {
    assert.equal(archetypeForOrgKind(kind, false), 'hospital-research');
  }

  for (const kind of [
    'federal_agency_unit',
    'federal_agency_registration',
    'federal_government_registration',
  ]) {
    assert.equal(archetypeForOrgKind(kind, false), 'corporate-family');
    assert.equal(formatOrgKindLabel(kind, false), 'Federal office');
    assert.equal(archetypeForOrgKind(kind, true), 'federal-agency');
    assert.equal(formatOrgKindLabel(kind, true), 'Federal agency');
  }

  assert.equal(archetypeForOrgKind('sam_registrant', false), 'corporate-family');
  assert.equal(formatOrgKindLabel('sam_registrant', false), 'SAM.gov registrant');
  assert.equal(archetypeForOrgKind('fec_noncommittee_filer', false), 'pac-committee');
  assert.equal(archetypeForOrgKind('irs_exempt_organization', false), 'nonprofit-527');
});
