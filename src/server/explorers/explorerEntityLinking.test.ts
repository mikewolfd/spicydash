import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildCsrGraphIndex } from '../../utils/csrGraphIndex.ts';
import type { Person } from '../directory.ts';
import type { MultiCatalogDataCache, OrgEntityMeta } from '../graph/graphTypes.ts';
import { normalizeCourtKey } from './courtKeys.ts';
import { createMemberSeatLookup } from '../memberSeatLookup.ts';
import { getExplorerEntityLookup } from './explorerEntityLinking.ts';

function lookupFor(orgs: Partial<OrgEntityMeta>[], people: Partial<Person>[] = []) {
  return getExplorerEntityLookup({
    orgMetaById: new Map(orgs.map((o) => [o.orgId, o])),
    agencyByOrg: new Map(),
    orgIdByExternalId: new Map(),
    edgeCountByEntityId: new Map(),
    people: {
      byId: new Map(people.map((p) => [p.id, { terms: [], ...p }])),
      byExternal: new Map(people.filter((p) => p.bioguide).map((p) => [p.bioguide!.toLowerCase(), p])),
    },
    csrIndex: buildCsrGraphIndex([]),
    edges: [],
  } as unknown as MultiCatalogDataCache);
}

const keyOf = (dest: unknown) => (dest as { key?: string } | undefined)?.key;

describe('company links', () => {
  const lookup = lookupFor([
    { orgId: 'org:target', canonicalName: 'Target Corp', orgKind: 'sec_registrant', secCik: '27419' },
    { orgId: 'org:abbvie', canonicalName: 'ABBVIE US LLC', orgKind: 'sam_registrant' },
    { orgId: 'org:lundbeck', canonicalName: 'LUNDBECK LLC', orgKind: 'sam_registrant' },
    { orgId: 'org:breck', canonicalName: 'BRECKENRIDGE CORPORATION', orgKind: 'sam_registrant' },
    { orgId: 'org:apex-1', canonicalName: 'Apex Labs Inc', orgKind: 'sam_registrant' },
    { orgId: 'org:apex-2', canonicalName: 'APEX LABS, INC.', orgKind: 'sam_registrant' },
    { orgId: 'org:lilly-sec', canonicalName: 'ELI LILLY & Co', orgKind: 'sec_registrant', secCik: '59478' },
    { orgId: 'org:lilly-sam', canonicalName: 'ELI LILLY AND COMPANY', orgKind: 'sam_registrant' },
    { orgId: 'org:school', canonicalName: 'Medicore College', orgKind: 'postsecondary_institution' },
  ]);

  it('links the same full name in another spelling', () => {
    assert.equal(keyOf(lookup.resolveCompany('Abbvie US LLC*')), 'org:abbvie');
    assert.equal(keyOf(lookup.resolveCompany('Target Corporation')), 'org:target');
  });

  it('gives no link for a name that only resembles a company', () => {
    for (const name of ['Target Oncology Partners', 'Lundbeck Inc.', 'Breckenridge', 'Medicore College']) {
      assert.equal(lookup.resolveCompany(name), undefined, name);
    }
  });

  it('opens the SEC record of a public company that is also registered as a contractor', () => {
    assert.equal(keyOf(lookup.resolveCompany('Eli Lilly & Co.')), 'org:lilly-sec');
  });

  it('gives no link when two companies share the full name', () => {
    assert.equal(lookup.resolveCompany('Apex Labs Inc.'), undefined);
  });
});

const PAYNES = [
  { id: 'P000149', bioguide: 'P000149', name: 'Donald M. Payne', role: 'legislator',
    terms: [{ chamber: 'house', state: 'NJ', district: 10, party: '', start: '1989-01-03', end: '2012-03-06' }] },
  { id: 'P000604', bioguide: 'P000604', name: 'Donald M. Payne, Jr.', role: 'legislator',
    terms: [{ chamber: 'house', state: 'NJ', district: 10, party: '', start: '2012-11-15', end: '2024-04-24' }] },
];

describe('person links', () => {
  const lookup = lookupFor([], [
    ...PAYNES,
    { id: 'person:bates', name: 'John Deacon Bates', role: 'judge' },
    { id: 'person:miller', name: 'David Q. Miller', role: 'judge' },
  ] as unknown as Partial<Person>[]);

  it('keeps a father and a son with the same name apart', () => {
    const seats = createMemberSeatLookup({ people: { byId: new Map(PAYNES.map((p) => [p.id, p])) } } as never, 'House');
    const payne = (date?: string) => seats.resolveMember('Donald Payne', { state: 'NJ', district: '10', date });
    assert.equal(keyOf(payne('2015-05-01')), 'P000604');
    assert.equal(keyOf(payne('2001-05-01')), 'P000149');
    // Between the two terms, and without a date, nobody is chosen.
    assert.equal(payne('2012-06-01'), undefined);
    assert.equal(payne(), undefined);
  });

  it('links a judge only when the middle name fits', () => {
    assert.equal(keyOf(lookup.resolveJudge('Judge John D. Bates')), 'person:bates');
    assert.equal(lookup.resolveJudge('David R. Miller'), undefined);
    assert.equal(lookup.resolveJudge('David Miller'), undefined);
  });
});

describe('court links', () => {
  const courts = [
    'District Court, D. North Dakota', 'District Court, D. South Dakota', 'District Court, S.D. New York',
    'District Court, N.D. West Virginia', 'District Court, District of Columbia',
    'United States Bankruptcy Court, D. North Dakota', 'Bankruptcy Appellate Panel, D. Maine',
    'United States Bankruptcy Court, D. Maine', 'Court of Appeals for the D.C. Circuit',
    'Supreme Court of the United States',
  ];
  const lookup = lookupFor(courts.map((name) => ({ orgId: `org:${name}`, canonicalName: name, orgKind: 'court' })));

  it('resolves citations, IDs and full names to the same court', () => {
    const expected: [string, string][] = [
      ['D.N.D.', courts[0]], ['ndd', courts[0]], ['D.S.D.', courts[1]], ['S.D.N.Y.', courts[2]],
      ['nysd', courts[2]], ['N.D. W. Va.', courts[3]], ['U.S. District Court, D.C.', courts[4]],
      ['ndb', courts[5]], ['Bankr. D. Me.', courts[7]], ['D.C. Circuit', courts[8]], ['cadc', courts[8]],
      ['U.S. Supreme Court', courts[9]],
    ];
    for (const [text, name] of expected) assert.equal(keyOf(lookup.resolveCourt(text)), `org:${name}`, text);
    for (const name of courts) assert.equal(keyOf(lookup.resolveCourt(name)), `org:${name}`);
  });

  it('gives no link to a court that is not in the directory', () => {
    assert.equal(lookup.resolveCourt('E.D. Mich.'), undefined);
    assert.equal(lookup.resolveCourt('Superior Court of Delaware'), undefined);
    assert.equal(normalizeCourtKey('D.N.D.'), 'district court district of north dakota');
  });
});
