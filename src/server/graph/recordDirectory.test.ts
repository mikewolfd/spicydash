import assert from 'node:assert/strict';
import test from 'node:test';
import type { OrgEntityMeta } from './graphTypes.ts';
import { assembleDirectory, packOrg } from './recordDirectory.ts';

const LISTS = { projectedAsOfDate: '', agencies: [], congressionalCommittees: [], committeeOrgIds: [], agencyOrgIds: [] };

test('an organization keeps every field and number after its empty fields are left out of the file', () => {
  const org: OrgEntityMeta = {
    orgId: 'org:1', canonicalName: 'Alpha Corp', orgKind: 'sec_registrant', parentOrgId: '', secCik: '4904', uei: 'ABC123DEF456',
    ein: '12-3456789', fecCommitteeId: '', ldaRegistrantId: '', ldaClientId: '', agencyCode: '', state: '', edgeCount: 0,
  };
  const packed = packOrg(org);
  assert.deepEqual(Object.keys(packed), ['canonicalName', 'orgKind', 'secCik', 'uei', 'ein']);

  const published = JSON.parse(JSON.stringify({ id: org.orgId, org: packed, externalIds: ['lei:X1'] }));
  const directory = assembleDirectory(LISTS, [published]);
  assert.deepEqual(directory.orgMetaById.get('org:1'), org);
  for (const number of ['sec:4904', 'sec:0000004904', 'sam:abc123def456', 'ein:123456789', 'lei:X1']) {
    assert.equal(directory.externalEntityIdMap.get(number), 'org:1', number);
  }
  for (const number of ['cik:4904', '4904', 'abc123def456']) assert.equal(directory.orgIdByExternalId.get(number), 'org:1', number);
});
