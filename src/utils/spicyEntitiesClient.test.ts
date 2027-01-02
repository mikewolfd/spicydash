import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EgoNetworkPanel } from '../components/entities/EgoNetworkPanel.tsx';
import { EntityDossierView } from '../components/entities/EntityDossierView.tsx';
import { currentGroupsOf } from '../components/entities/EntityProfile.tsx';
import { EvidenceReceiptList } from '../components/entities/EvidenceReceiptList.tsx';
import { PowerDiffView } from '../components/entities/PowerDiffView.tsx';
import { SixDegreesView } from '../components/entities/SixDegreesView.tsx';
import { RELATIONSHIP_GROUPS } from '../data/connectionGroups.ts';
import type { RowGroup } from 'hyparquet';
import {
  CONDUIT_HUB_CLASS_CODES,
  CONDUIT_HUB_CLASS_FROM_CODE,
  CONDUIT_HUB_CLASS_LABELS,
  CONDUIT_HUB_CLASSES,
  CONFLICT_MASK,
  CROSSWALK_SYSTEM_META,
  FLAG_ASSUMED_OPEN,
  FLAG_CONFLICT,
  FLAG_CYCLE_QUARANTINED,
  FLAG_IS_CURRENT,
  FLAG_IS_LINK,
  FLAG_IS_STRICT_LINK,
  FLAG_RESERVED_BIT7,
  FLAG_SOURCE_CONFLICT,
  FORBIDDEN_INTERNAL_TABLES,
  FORBIDDEN_TABLE_PREFIXES,
  HARD_NEVER_TRAVERSE_MASK,
  HUB_CLASSES,
  ORG_CROSSWALK_COLUMN_SYSTEMS,
  OWNERSHIP_CHILD_TO_PARENT,
  OWNERSHIP_PARENT_TO_CHILD,
  OWNERSHIP_PREDECESSOR_TO_SUCCESSOR,
  OWNERSHIP_SUCCESSOR_TO_PREDECESSOR,
  PERSON_CROSSWALK_COLUMN_SYSTEMS,
  RELATIONSHIP_FAMILIES,
  RELATIONSHIP_FAMILY_PREDICATES,
} from '../data/spicyEntitiesMeta.ts';
import type { EntityDossier, PublicationV2Manifest } from '../types/spicyEntities.ts';
import { buildEntityConnectionFiles, createConnectionTable, fileConnections } from '../server/publish/entityConnections.ts';
import { loadFiledEntity, MOST_CONNECTIONS_FILED, searchEntityNames } from './entities/connectionFiles.ts';
import { loadEdgeReceipts, loadEntityDossier, loadOtherNames, loadReceiptsByKeys } from './entities/dossier.ts';
import { loadEntityJudgements, readPublishableTableRows } from './entities/dossierHelpers.ts';
import { partitionMissingOrgIds } from './entities/dossierRelationships.ts';
import {
  formatEntitiesErrorForReader,
  formatEntitiesReleaseCounts,
  formatEntityRelLabel,
} from './entities/format.ts';
import { hasBrowserLoadableGraphShard } from './entities/graphSession.ts';
import {
  parseDerivedUltimateControllerRow,
  parsePublicationV2,
} from './entities/manifest.ts';
import {
  parsePowerDiffIndex,
  parsePowerDiffV1,
} from './entities/powerDiff.ts';
import { classifyRowGroupForKeys, readBoundedMatchingParquetRows, readRowsOfEntity } from './entities/tableReads.ts';
import {
  createBoundedRangeAsyncBuffer,
  fetchStrictBytes,
  isTier2ReferenceId,
  isValidEntityId,
  MAX_PARQUET_BYTES,
  parseEvidenceLocator,
  readVerifiedParquet,
} from './entities/transport.ts';
import { forgetSiteFiles } from './siteData.ts';
import { sanitizeUserErrorText } from './userSafeError.ts';

interface RawFixtureEntry {
  b64: string;
  rows: number;
}

interface DecodedFixtureEntry {
  buf: Buffer;
  bytes: number;
  sha256: string;
  rows: number;
}

interface AllRawFixtures {
  publicRecords: Record<string, RawFixtureEntry>;
  core: Record<string, RawFixtureEntry>;
  ownership: Record<string, RawFixtureEntry>;
  dark: Record<string, RawFixtureEntry>;
  range: Record<string, RawFixtureEntry>;
  worker: Record<string, RawFixtureEntry>;
}

const sha256 = (buf: Buffer): string => createHash('sha256').update(buf).digest('hex');

const rawFixtures = JSON.parse(
  readFileSync(new URL('../test/entitiesFixtures/zstdParquetFixtures.json', import.meta.url), 'utf8')
) as AllRawFixtures;

function decodeGroup(group: Record<string, RawFixtureEntry>): Record<string, DecodedFixtureEntry> {
  const out: Record<string, DecodedFixtureEntry> = {};
  for (const [key, val] of Object.entries(group)) {
    const buf = Buffer.from(val.b64, 'base64');
    out[key] = { buf, bytes: buf.byteLength, sha256: sha256(buf), rows: val.rows };
  }
  return out;
}

const fixtures = decodeGroup(rawFixtures.core);
const ownershipFixtures = decodeGroup(rawFixtures.ownership);
const darkFixtures = decodeGroup(rawFixtures.dark);
const rangeFixtures = decodeGroup(rawFixtures.range);

const ORIGIN = 'https://data.spicygov.ai';
const MANIFEST_URL = `${ORIGIN}/spicyentities/publication.v2.json`;

interface MutableTableManifest {
  audience: unknown;
  rows: unknown;
  bytes: unknown;
  partitionKeys: string[];
  parts: Array<{
    partId: string;
    path: string;
    url: string;
    sha256: string;
    bytes: number;
    rows: number;
    partitionValues: Record<string, string>;
  }>;
}

interface MutableManifest {
  schemaVersion: string;
  releaseId: string;
  lockSha256: string;
  publishedAt: string;
  baseUrl: string;
  privacyAudit: unknown;
  statutoryNotice: string;
  tables: Record<string, MutableTableManifest>;
  searchEntities?: MutableTableManifest;
  derivedTables?: {
    audience: string;
    ultimate_controllers: {
      assertionBasis: string;
      methodVersion: string;
      path: string;
      url: string;
      sha256: string;
      bytes: number;
      rows: number;
    };
  };
  powerDiff?: {
    audience: string;
    index: { path: string; url: string };
  };
}

function buildValidManifest(overrides: Partial<MutableManifest> = {}): MutableManifest {
  const tableNames = [
    'organizations',
    'people',
    'entity_redirects',
    'entity_resolution',
    'entity_identifiers',
    'entity_labels',
    'projected_relationships',
    'relationship_episodes',
  ];
  const tables: Record<string, MutableTableManifest> = {};
  for (const name of tableNames) {
    const f = fixtures[name];
    const relPath = `releases/seed-v71/tables/${name}/part-0.parquet`;
    tables[name] = {
      audience: 'publishable',
      rows: f.rows,
      bytes: f.bytes,
      partitionKeys: [],
      parts: [
        {
          partId: 'part-0',
          path: relPath,
          url: `${ORIGIN}/spicyentities/${relPath}`,
          sha256: f.sha256,
          bytes: f.bytes,
          rows: f.rows,
          partitionValues: {},
        },
      ],
    };
  }
  const duc = fixtures.derived_ultimate_controllers;
  const ducPath = 'releases/seed-v71/derived_ultimate_controllers.parquet';
  return {
    schemaVersion: 'spicyentities.publication.v2',
    releaseId: 'seed-v71',
    lockSha256: 'a'.repeat(64),
    publishedAt: '2026-12-23T00:00:00Z',
    baseUrl: `${ORIGIN}/spicyentities`,
    privacyAudit: { passed: true },
    statutoryNotice: 'Publishable public release only.',
    tables,
    derivedTables: {
      audience: 'publishable',
      ultimate_controllers: {
        assertionBasis: 'derived',
        methodVersion: 'alpha-icon@v1',
        path: ducPath,
        url: `${ORIGIN}/spicyentities/${ducPath}`,
        sha256: duc.sha256,
        bytes: duc.bytes,
        rows: duc.rows,
      },
    },
    powerDiff: {
      audience: 'publishable',
      index: {
        path: 'power_diff/index.json',
        url: `${ORIGIN}/spicyentities/power_diff/index.json`,
      },
    },
    ...overrides,
  };
}

function makeTableManifestFromGroup(group: Record<string, DecodedFixtureEntry>): {
  tables: Record<string, MutableTableManifest>;
  urlMap: Map<string, Buffer>;
} {
  const tables: Record<string, MutableTableManifest> = {};
  const urlMap = new Map<string, Buffer>();
  for (const [name, entry] of Object.entries(group)) {
    const relPath = `releases/seed-v71/${name}.parquet`;
    const url = `${ORIGIN}/spicyentities/${relPath}`;
    urlMap.set(url, entry.buf);
    tables[name] = {
      audience: 'publishable',
      rows: entry.rows,
      bytes: entry.bytes,
      partitionKeys: [],
      parts: [
        {
          partId: 'single',
          path: relPath,
          url,
          sha256: entry.sha256,
          bytes: entry.bytes,
          rows: entry.rows,
          partitionValues: {},
        },
      ],
    };
  }
  return { tables, urlMap };
}

/** Files the connections of these fixtures as the build does, and serves the files to the page. */
async function serveConnections(t: TestContext, manifest: PublicationV2Manifest, fetchImpl: typeof fetch): Promise<Map<string, unknown>> {
  const names = new Map<string, string>();
  for (const [table, idColumn] of [['organizations', 'org_id'], ['people', 'person_id']]) {
    for (const part of manifest.tables[table]?.parts ?? []) {
      for (const row of (await readVerifiedParquet(part, manifest.origin, { fetchImpl })).rows) {
        if (row.audience === 'publishable') names.set(String(row[idColumn]), String(row.canonical_name));
      }
    }
  }
  const files = new Map<string, unknown>();
  if (manifest.tables.projected_relationships) {
    await fileConnections({ addPage: async (name, content) => void files.set(name, content) }, manifest, names, { fetchImpl });
  } else {
    for (const [name, file] of createConnectionTable(names, 0).connectionFiles(manifest.releaseId)) files.set(name, file);
  }
  serveFiles(t, files);
  return files;
}

/** Serves built files to the page. */
function serveFiles(t: TestContext, files: ReadonlyMap<string, unknown>): void {
  const realFetch = globalThis.fetch;
  forgetSiteFiles();
  globalThis.fetch = (async (url: string) => {
    const content = files.get(url.replace(/^data\/|\.json\.gz$/g, ''));
    return content ? Response.json(content) : new Response('', { status: 404 });
  }) as typeof fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
    forgetSiteFiles();
  });
}

test('parsePublicationV2 enforces fail-closed privacyAudit, audience, same-origin, forbidden tables, and non-boolean counts', () => {
  const valid = parsePublicationV2(buildValidManifest(), MANIFEST_URL);
  assert.equal(valid.releaseId, 'seed-v71');
  assert.equal(valid.derivedTables?.ultimate_controllers?.assertionBasis, 'derived');

  for (const badAudit of [undefined, null, {}, { passed: false }, { passed: 'true' }, { passed: 1 }]) {
    assert.throws(
      () => parsePublicationV2(buildValidManifest({ privacyAudit: badAudit }), MANIFEST_URL),
      /privacyAudit\.passed === true/
    );
  }

  const badAud = buildValidManifest();
  badAud.tables.organizations.audience = 'internal_evidence_only';
  assert.throws(() => parsePublicationV2(badAud, MANIFEST_URL), /audience/);

  const forbidden = buildValidManifest();
  forbidden.tables.review_queue = structuredClone(forbidden.tables.organizations);
  assert.throws(() => parsePublicationV2(forbidden, MANIFEST_URL), /forbidden internal table/);

  const crossOrigin = buildValidManifest();
  crossOrigin.tables.organizations.parts[0].url = 'https://evil.example/part-0.parquet';
  assert.throws(() => parsePublicationV2(crossOrigin, MANIFEST_URL), /cross-origin/);

  for (const badVal of [true, false, Number.NaN, Number.POSITIVE_INFINITY, -1, 1.5]) {
    const badRows = buildValidManifest();
    badRows.tables.organizations.rows = badVal;
    assert.throws(() => parsePublicationV2(badRows, MANIFEST_URL), /invalid rows/);

    const badBytes = buildValidManifest();
    badBytes.tables.organizations.bytes = badVal;
    assert.throws(() => parsePublicationV2(badBytes, MANIFEST_URL), /invalid bytes/);
  }

  const badDerived = buildValidManifest();
  badDerived.derivedTables!.ultimate_controllers.assertionBasis = 'primary';
  assert.throws(() => parsePublicationV2(badDerived, MANIFEST_URL), /assertionBasis must be "derived"/);
});

test('fetchStrictBytes & readVerifiedParquet enforce redirect:error, 20 MiB cap, and SHA-256 verification', async () => {
  const manifest = parsePublicationV2(buildValidManifest(), MANIFEST_URL);
  const orgPart = manifest.tables.organizations.parts[0];

  let seenRedirectOption: RequestRedirect | undefined;
  await assert.rejects(
    readVerifiedParquet(orgPart, ORIGIN, {
      fetchImpl: (async (_url: RequestInfo | URL, init?: RequestInit) => {
        seenRedirectOption = init?.redirect;
        return new Response(null, { status: 302, headers: { Location: 'https://evil.example/' } });
      }) as typeof fetch,
    }),
    /redirects are refused/
  );
  assert.equal(seenRedirectOption, 'error');

  const oversized = { ...orgPart, bytes: MAX_PARQUET_BYTES + 1 };
  await assert.rejects(
    readVerifiedParquet(oversized, ORIGIN, {
      fetchImpl: (async () => {
        assert.fail('Oversized shard must fail closed before calling fetch');
      }) as typeof fetch,
    }),
    /exceeds browser limit/
  );

  await assert.rejects(
    fetchStrictBytes(orgPart.url, {
      expectedOrigin: ORIGIN,
      maxBytes: 16,
      fetchImpl: (async () => new Response(new Uint8Array(64))) as typeof fetch,
    }),
    /exceeded 16 byte limit/
  );

  const tampered = Buffer.from(fixtures.organizations.buf);
  tampered[0] ^= 0xff;
  await assert.rejects(
    readVerifiedParquet(orgPart, ORIGIN, {
      fetchImpl: (async () => new Response(tampered, { status: 200 })) as typeof fetch,
    }),
    /SHA-256 mismatch/
  );

  await assert.rejects(
    fetchStrictBytes(orgPart.url, {
      expectedOrigin: ORIGIN,
      maxBytes: MAX_PARQUET_BYTES,
      fetchImpl: (async () => {
        const res = new Response(new Uint8Array([1, 2, 3]), { status: 200 });
        Object.defineProperty(res, 'url', { value: 'https://evil.example/hijacked.parquet' });
        return res;
      }) as typeof fetch,
    }),
    /cross-origin URL refused/
  );
});

test('entity ID validation and Tier-2 reference badge detection enforce exact grammar', () => {
  for (const ok of [
    'org:acme_corp',
    'person:jane-doe.1',
    'gov_unit:us_senate',
    'ref_org:ct_0001234',
    'ref_person:abc123',
  ]) {
    assert.equal(isValidEntityId(ok), true, ok);
  }
  for (const bad of ['', 'org:', 'unknown:123', 'org:../etc', 'org:has space', `org:${'x'.repeat(65)}`]) {
    assert.equal(isValidEntityId(bad), false, bad);
  }
  assert.equal(isTier2ReferenceId('ref_org:ct_0001234'), true);
  assert.equal(isTier2ReferenceId('ref_person:abc'), true);
  assert.equal(isTier2ReferenceId('org:acme_corp'), false);
});

test('an active entities table permits redirects and genuine misses but blocks withdrawn names and stale shards', async (t) => {
  const { entities } = decodeGroup(rawFixtures.publicRecords);
  const { tables, urlMap } = makeTableManifestFromGroup({
    entities, entity_redirects: fixtures.entity_redirects, entity_resolution: fixtures.entity_resolution,
    organizations: fixtures.organizations, projected_relationships: fixtures.projected_relationships, people: fixtures.people,
  });
  const raw = buildValidManifest({ tables, derivedTables: undefined });
  const manifest = parsePublicationV2(raw, MANIFEST_URL);
  const fetchImpl: typeof fetch = async (url) => {
    const data = urlMap.get(String(url));
    assert.ok(data, String(url));
    return new Response(new Uint8Array(data));
  };
  await serveConnections(t, manifest, fetchImpl);
  const load = (id: string) => loadEntityDossier(manifest, id, { fetchImpl });
  for (const oldId of ['ref_org:ct_0001234', 'ref_org:res_redirect_old']) {
    const redirected = await load(oldId);
    assert.equal(redirected.found, true);
    assert.equal(redirected.resolvedEntityId, 'org:acme_corp');
    assert.equal(redirected.canonicalName, 'Acme active name');
    assert.equal(redirected.resolution.status, 'redirected');
  }
  assert.equal((await load('org:split_old')).resolution.status, 'split');
  for (const id of ['org:missing', 'org:apex_parent']) {
    // The older connection file still has a public name for Apex.
    const missing = await load(id);
    assert.equal(missing.found, false);
    assert.equal(missing.resolution.status, 'not_found');
    assert.doesNotMatch(JSON.stringify(missing), /Apex Global Holdings/);
  }
  for (const id of ['org:holding_shell', 'person:withdrawn', 'org:private']) {
    await assert.rejects(load(id), { code: 'security' });
  }
});

test('loadEntityDossier decodes ZSTD Parquet, follows 1-hop redirect, excludes internal rows, enforces strict_links vs assumed_open, and attaches Derived α-ICON v1 receipts', async (t) => {
  const manifest = parsePublicationV2(buildValidManifest(), MANIFEST_URL);
  const urlMap = new Map<string, Buffer>();
  for (const [name, table] of Object.entries(manifest.tables)) {
    urlMap.set(table.parts[0].url, fixtures[name].buf);
  }
  urlMap.set(
    manifest.derivedTables!.ultimate_controllers!.url,
    fixtures.derived_ultimate_controllers.buf
  );

  const mockFetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(init?.redirect, 'error');
    const body = urlMap.get(String(url));
    if (!body) return new Response('not found', { status: 404 });
    return new Response(new Uint8Array(body), {
      status: 200,
      headers: { 'Content-Length': String(body.byteLength) },
    });
  }) as typeof fetch;

  const files = await serveConnections(t, manifest, mockFetch);
  const strictDossier = await loadEntityDossier(manifest, 'ref_org:ct_0001234', {
    fetchImpl: mockFetch,
  });

  assert.equal(strictDossier.found, true);
  assert.equal(strictDossier.requestedEntityId, 'ref_org:ct_0001234');
  assert.equal(strictDossier.resolvedEntityId, 'org:acme_corp');
  assert.equal(strictDossier.resolution.status, 'redirected');
  assert.equal(strictDossier.resolution.redirectReason, 'tier2_promotion');
  assert.deepEqual(strictDossier.resolution.redirectedFrom, ['ref_org:ct_0001234']);
  assert.equal(strictDossier.canonicalName, 'Acme Corporation');

  assert.ok(strictDossier.crosswalk.some((c) => c.label === 'CIK' && c.value === '0000123456'));
  assert.ok(strictDossier.crosswalk.some((c) => c.label === 'State Charter' && c.value === 'US-CT|0001234'));

  assert.equal(
    strictDossier.relationships.boards!.some((r) => r.counterpartyId === 'person:private_member'),
    false
  );
  assert.equal(strictDossier.relationships.boards!.length, 1);
  assert.equal(strictDossier.relationships.boards![0].relationshipType, 'director_of');
  assert.equal(strictDossier.relationships.boards![0].assumedOpen, false);

  assert.equal(strictDossier.relationships.lobbying_domestic!.length, 1);
  const [lobbying] = await loadEdgeReceipts(manifest, 'org:acme_corp', 'org:lobby_firm', 'lobbies_for', { fetchImpl: mockFetch });
  assert.equal(lobbying.sourceTag, 'Senate LDA');
  assert.equal(strictDossier.relationships.ofac_sanctions!.length, 1);
  const { counterpartyId: bank, relationshipType: ban } = strictDossier.relationships.ofac_sanctions![0];
  const [sanction] = await loadEdgeReceipts(manifest, 'org:acme_corp', bank, ban, { fetchImpl: mockFetch });
  assert.equal(sanction.sourceTag, 'OFAC SDN');

  const uc = strictDossier.derivedUltimateController;
  assert.ok(uc);
  assert.equal(uc.assertionBasis, 'derived');
  assert.equal(uc.methodVersion, 'alpha-icon@v1');
  assert.equal(uc.ultimateControllerEntityId, 'org:apex_parent');
  assert.equal(uc.ultimateControllerName, 'Apex Global Holdings');
  assert.equal(uc.integratedOwnershipShare, 0.642);
  assert.equal(uc.controlStatus, 'cycle_solved_majority');
  assert.equal(uc.crossedCycleScc, true);
  assert.deepEqual(uc.conduitEntityIds, ['org:holding_shell']);
  assert.equal(uc.conduitNames['org:holding_shell'], 'Acme Holding Shell LLC');
  const supporting = await loadReceiptsByKeys(manifest, uc.supportingRelationshipKeys, { fetchImpl: mockFetch });
  assert.deepEqual(supporting.map(({ sourceTag }) => sourceTag), ['SEC EDGAR']);
  assert.deepEqual(await loadReceiptsByKeys(manifest, ['rk_internal_edge'], { fetchImpl: mockFetch }), []);
  assert.doesNotMatch(JSON.stringify([...files]), /internal_only|private_member|Internal Secret/);

  const openDossier = await loadEntityDossier(manifest, 'org:acme_corp', {
    fetchImpl: mockFetch,
    includeAssumedOpen: true,
  });
  assert.deepEqual([openDossier.totals.boards, openDossier.totals.staff], [1, 1]);
  assert.ok(openDossier.relationships.staff?.some((r) => r.relationshipType === 'officer_of' && r.assumedOpen));

  // Shared connections open on the kind that this name has the most of.
  const [grant] = strictDossier.relationships.grants ?? openDossier.relationships.staff!;
  const role = (relationshipType: string) => ({ ...grant, relationshipType, isCurrent: true, assumedOpen: false, conflict: false });
  assert.deepEqual(
    currentGroupsOf({
      ...strictDossier,
      ownershipTree: { parents: [], subsidiaries: [] },
      relationships: { staff: [role('officer_of')], boards: [role('director_of'), role('director_of')] },
    }),
    ['boards', 'staff']
  );

  const populatedHtml = renderToStaticMarkup(
    React.createElement(EntityDossierView, {
      manifest: null,
      manifestError: null,
      entityId: strictDossier.requestedEntityId,
      examples: [],
      initialDossier: strictDossier,
      onNavigateEntity: () => undefined,
      onOpenSixDegrees: () => undefined,
    })
  );
  assert.match(populatedHtml, /This record was merged into another/);
  assert.match(populatedHtml, /ref_org:ct_0001234/);
  assert.match(populatedHtml, /data-assertion-basis="derived"/);
  // The words, without the markup that explains some of them
  assert.match(populatedHtml.replace(/<[^>]+>/g, ''), /Worked out by GovData Atlas/);
  assert.match(populatedHtml, /64\.2%/);
  assert.match(populatedHtml, /through a loop/);
  assert.match(populatedHtml, /Acme Holding Shell LLC/);
  // Every connection comes from a filing, and not every one in that list is a sanction
  assert.doesNotMatch(populatedHtml, /Official filing|Sanction or ban/);
  assert.match(populatedHtml, /OFAC Sanctions Designations/);
  // An explained word is a button, so it must not sit inside a link or another button
  assert.doesNotMatch(populatedHtml, /<(?:a|button)\b(?:(?!<\/(?:a|button)>).)*<button\b/s);
  // The name is the one title of its page
  assert.equal(populatedHtml.match(/<h1/g)?.length, 1);
  assert.match(populatedHtml, /<h1[^>]*><span[^>]*>Acme Corporation<\/span><\/h1>/);

  const splitDossier = await loadEntityDossier(manifest, 'org:split_old', { fetchImpl: mockFetch });
  assert.equal(splitDossier.found, false);
  assert.equal(splitDossier.resolution.status, 'split');
  assert.deepEqual(splitDossier.resolution.splitSuccessors, ['org:acme_corp', 'org:apex_parent']);

  const resRedirectDossier = await loadEntityDossier(manifest, 'ref_org:res_redirect_old', {
    fetchImpl: mockFetch,
  });
  assert.equal(resRedirectDossier.found, true);
  assert.equal(resRedirectDossier.resolution.status, 'redirected');
  assert.equal(resRedirectDossier.resolvedEntityId, 'org:acme_corp');

  for (const [fixtureKey, expectedPattern] of [
    ['duc_bad_rel', /rk_internal_edge/],
    ['duc_bad_controller', /org:internal_only/],
    ['duc_bad_conduit', /org:internal_only/],
  ] as const) {
    const badDuc = fixtures[fixtureKey];
    const badManifestRaw = buildValidManifest();
    badManifestRaw.derivedTables!.ultimate_controllers.sha256 = badDuc.sha256;
    badManifestRaw.derivedTables!.ultimate_controllers.bytes = badDuc.bytes;
    badManifestRaw.derivedTables!.ultimate_controllers.rows = badDuc.rows;
    const badManifest = parsePublicationV2(badManifestRaw, MANIFEST_URL);
    const badUrlMap = new Map(urlMap);
    badUrlMap.set(badManifest.derivedTables!.ultimate_controllers!.url, badDuc.buf);
    const badFetch = (async (url: RequestInfo | URL) => {
      const body = badUrlMap.get(String(url));
      return body
        ? new Response(new Uint8Array(body), {
            status: 200,
            headers: { 'Content-Length': String(body.byteLength) },
          })
        : new Response('not found', { status: 404 });
    }) as typeof fetch;
    await assert.rejects(
      serveConnections(t, badManifest, badFetch),
      expectedPattern
    );
  }

  const tier2Dossier: EntityDossier = {
    ...strictDossier,
    requestedEntityId: 'ref_org:ct_0009999',
    resolvedEntityId: 'ref_org:ct_0009999',
    isTier2Ref: true,
    resolution: { status: 'canonical', redirectedFrom: [], redirectReason: null, splitSuccessors: [] },
  };
  const tier2Html = renderToStaticMarkup(
    React.createElement(EntityDossierView, {
      manifest: null,
      manifestError: null,
      entityId: 'ref_org:ct_0009999',
      examples: [],
      initialDossier: tier2Dossier,
      onNavigateEntity: () => undefined,
      onOpenSixDegrees: () => undefined,
    })
  );
  assert.match(tier2Html, /Less certain identity/);
});

test('parseDerivedUltimateControllerRow fails closed on assertion_basis, audience, self-controller, and missing receipts', () => {
  const baseRow: Record<string, unknown> = {
    subject_entity_id: 'org:acme_corp',
    ultimate_controller_entity_id: 'org:apex_parent',
    assertion_basis: 'derived',
    method_version: 'alpha-icon@v1',
    alpha_threshold: 0.5,
    integrated_ownership_share: 0.65,
    control_status: 'sole_majority',
    hop_count: 2,
    crossed_cycle_scc: false,
    weights_normalized: false,
    conduit_entity_ids: ['org:holding_shell'],
    supporting_relationship_keys: ['rk_1'],
    as_of: '2026-12-20',
    audience: 'publishable',
  };

  assert.equal(parseDerivedUltimateControllerRow(baseRow, 'org:acme_corp').assertionBasis, 'derived');
  assert.throws(
    () => parseDerivedUltimateControllerRow({ ...baseRow, assertion_basis: 'primary' }, 'org:acme_corp'),
    /assertion_basis="derived"/
  );
  assert.throws(
    () => parseDerivedUltimateControllerRow({ ...baseRow, audience: 'internal_evidence_only' }, 'org:acme_corp'),
    /audience/
  );
  assert.throws(
    () => parseDerivedUltimateControllerRow({ ...baseRow, ultimate_controller_entity_id: 'org:acme_corp' }, 'org:acme_corp'),
    /self-controller/
  );
  assert.throws(
    () => parseDerivedUltimateControllerRow({ ...baseRow, supporting_relationship_keys: [] }, 'org:acme_corp'),
    /supporting_relationship_keys/
  );
  assert.throws(
    () => parseDerivedUltimateControllerRow({ ...baseRow, integrated_ownership_share: Number.NaN }, 'org:acme_corp'),
    /integrated_ownership_share/
  );
  assert.throws(
    () => parseDerivedUltimateControllerRow({ ...baseRow, method_version: undefined }, 'org:acme_corp'),
    /missing method_version/
  );
  assert.throws(
    () => parseDerivedUltimateControllerRow({ ...baseRow, method_version: '   ' }, 'org:acme_corp'),
    /missing method_version/
  );
});

test('power_diff index and v1 changelog parser enforces same-origin, publishable privacy, and safe integer summaries', () => {
  const indexUrl = `${ORIGIN}/spicyentities/power_diff/index.json`;
  const idx = parsePowerDiffIndex(
    {
      schema_version: 'spicyentities.power_diff_index.v1',
      entries: [
        {
          prev_release_id: 'seed-v70',
          curr_release_id: 'seed-v71',
          path: 'seed-v70__to__seed-v71.v1.json',
        },
      ],
    },
    indexUrl
  );
  assert.equal(idx.entries.length, 1);
  assert.equal(idx.entries[0].url, `${ORIGIN}/spicyentities/power_diff/seed-v70__to__seed-v71.v1.json`);

  assert.throws(
    () =>
      parsePowerDiffIndex(
        {
          entries: [
            {
              prev_release_id: 'seed-v70',
              curr_release_id: 'seed-v71',
              url: 'https://other-origin.example/diff.json',
            },
          ],
        },
        indexUrl
      ),
    /cross-origin/
  );

  const validDiff = {
    schema_version: 'spicyentities.power_diff.v1',
    diff_id: '0123456789abcdef',
    rollup_granularity: 'release',
    prev_release: { release_id: 'seed-v70' },
    curr_release: { release_id: 'seed-v71' },
    summary: {
      entities_added: 10,
      entities_redirected: 2,
      entities_split: 0,
      edges_added: 5,
      edges_ended: 1,
      edges_reopened: 0,
      edges_newly_conflicted: 0,
      leadership_changes: 1,
      ownership_changes: 2,
      lobbying_changes: 2,
      sanctions_exclusions_changes: 1,
    },
    entities_added: [],
    entities_redirected: [],
    entities_split: [],
    buckets: { ownership: [], leadership: [], lobbying: [], sanctions_exclusions: [] },
    locators: [],
    privacy: { audience: 'publishable', contains_private_individuals: false },
  };
  assert.equal(parsePowerDiffV1(validDiff).diff_id, '0123456789abcdef');

  assert.throws(
    () =>
      parsePowerDiffV1({
        ...validDiff,
        privacy: { audience: 'publishable', contains_private_individuals: true },
      }),
    /privacy/
  );
  assert.throws(
    () =>
      parsePowerDiffV1({
        ...validDiff,
        summary: { ...validDiff.summary, ownership_changes: true },
      }),
    /invalid integer count/
  );
  assert.throws(() => parsePowerDiffV1({ ...validDiff, prev_release: {} }), /prev_release\.release_id/);
  assert.throws(
    () => parsePowerDiffV1({ ...validDiff, curr_release: { release_id: '  ' } }),
    /curr_release\.release_id/
  );
  assert.throws(
    () => parsePowerDiffV1({ ...validDiff, entities_redirected: [{ superseded_id: 'org:a' }] }),
    /entities_redirected\[0\]/
  );
  assert.throws(
    () =>
      parsePowerDiffV1({
        ...validDiff,
        entities_split: [{ superseded_id: 'org:a', successor_ids: 'not-array' }],
      }),
    /entities_split\[0\]/
  );

  const canonicalSplitInput = {
    entity_id: 'org:legacy_parent',
    entity_kind: 'organization',
    split_successors: ['org:spinco_a', 'org:spinco_b'],
    reason: 'corporate spin-off',
    locators: ['sec:0000123456-25-000042'],
  };
  const legacySplitInput = {
    superseded_id: 'org:legacy_other',
    successor_ids: ['org:next_1', 'org:next_2'],
  };
  const dualAgreeingSplitInput = {
    entity_id: 'org:dual_ok',
    superseded_id: 'org:dual_ok',
    entity_kind: 'organization',
    split_successors: ['org:dual_a', 'org:dual_b'],
    successor_ids: ['org:dual_a', 'org:dual_b'],
  };
  const parsedSplitsDiff = parsePowerDiffV1({
    ...validDiff,
    summary: { ...validDiff.summary, entities_split: 3 },
    entities_split: [canonicalSplitInput, legacySplitInput, dualAgreeingSplitInput],
  });
  assert.equal(parsedSplitsDiff.entities_split.length, 3);
  assert.deepEqual(parsedSplitsDiff.entities_split[0], {
    entity_id: 'org:legacy_parent',
    superseded_id: 'org:legacy_parent',
    entity_kind: 'organization',
    split_successors: ['org:spinco_a', 'org:spinco_b'],
    successor_ids: ['org:spinco_a', 'org:spinco_b'],
    reason: 'corporate spin-off',
    locators: ['sec:0000123456-25-000042'],
  });
  assert.equal('superseded_id' in canonicalSplitInput, false);

  for (const badSplit of [
    {},
    { entity_id: 'org:a', split_successors: [] },
    { superseded_id: 'org:a', successor_ids: [] },
    { entity_id: '  ', split_successors: ['org:b'] },
    { entity_id: 'org:a', split_successors: ['org:b', '  '] },
    { entity_id: 'org:a', entity_kind: '  ', split_successors: ['org:b'] },
    { entity_id: 'org:a', superseded_id: 'org:different', split_successors: ['org:b'] },
    { entity_id: 'org:a', split_successors: ['org:b', 'org:c'], successor_ids: ['org:b', 'org:d'] },
    { entity_id: 'org:a', split_successors: ['org:b'], successor_ids: ['org:b', 'org:c'] },
  ]) {
    assert.throws(
      () => parsePowerDiffV1({ ...validDiff, entities_split: [badSplit] }),
      /entities_split\[0\]/
    );
  }

  const shaA = 'a'.repeat(64);
  const shaB = 'b'.repeat(64);
  const latestUrnEntry = {
    diff_id: '1111222233334444',
    prev_release_id: 'urn:spicyentities:release:seed-v68:0123456789ab',
    curr_release_id: 'urn:spicyentities:release:seed-v69:fedcba987654',
    prevReleaseId: 'urn:spicyentities:release:seed-v68:0123456789ab',
    currReleaseId: 'urn:spicyentities:release:seed-v69:fedcba987654',
    published_at: '2026-12-24T00:00:00Z',
    path: 'power_diff/seed-v68-0123456789ab__to__seed-v69-fedcba987654.v1.json',
    url: `${ORIGIN}/spicyentities/power_diff/seed-v68-0123456789ab__to__seed-v69-fedcba987654.v1.json`,
    sha256: shaA,
    bytes: 4096,
  };
  const olderUrnEntry = {
    diff_id: '5555666677778888',
    prev_release_id: 'urn:spicyentities:release:seed-v67:111122223333',
    curr_release_id: 'urn:spicyentities:release:seed-v68:0123456789ab',
    prevReleaseId: 'urn:spicyentities:release:seed-v67:111122223333',
    currReleaseId: 'urn:spicyentities:release:seed-v68:0123456789ab',
    path: 'power_diff/seed-v67-111122223333__to__seed-v68-0123456789ab.v1.json',
    url: `${ORIGIN}/spicyentities/power_diff/seed-v67-111122223333__to__seed-v68-0123456789ab.v1.json`,
    sha256: shaB,
    bytes: 2048,
  };

  const fullIdx = parsePowerDiffIndex(
    {
      schema_version: 'spicyentities.power_diff_index.v1',
      audience: 'publishable',
      latest: latestUrnEntry,
      diffs: [latestUrnEntry, olderUrnEntry],
      entries: [latestUrnEntry, olderUrnEntry],
    },
    indexUrl
  );
  assert.equal(fullIdx.entries.length, 2);
  assert.equal(fullIdx.entries[0].sha256, shaA);

  const splitLatestIdx = parsePowerDiffIndex(
    {
      schema_version: 'spicyentities.power_diff_index.v1',
      audience: 'publishable',
      latest: latestUrnEntry,
      diffs: [olderUrnEntry],
    },
    indexUrl
  );
  assert.equal(splitLatestIdx.entries.length, 2);
  assert.equal(splitLatestIdx.entries[0].currReleaseId, 'urn:spicyentities:release:seed-v69:fedcba987654');

  assert.throws(
    () =>
      parsePowerDiffIndex(
        { schema_version: 'spicyentities.power_diff_index.v1', audience: 'internal_evidence_only', entries: [] },
        indexUrl
      ),
    /privacy/i
  );
  assert.throws(
    () =>
      parsePowerDiffIndex(
        { entries: [{ ...latestUrnEntry, prev_release_id: 'urn:spicyentities:release:seed-v67:conflict' }] },
        indexUrl
      ),
    /conflicting prev_release_id/
  );
  assert.throws(
    () =>
      parsePowerDiffIndex(
        { entries: [{ prev_release_id: false, curr_release_id: 'seed-v69', url: latestUrnEntry.url }] },
        indexUrl
      ),
    /invalid prev_release_id/
  );
});

test('parseEvidenceLocator and EvidenceReceiptList distinguish primary vs derived provenance and never emit unsafe URLs', () => {
  const sec = parseEvidenceLocator('sec:0000123456-25-000042');
  assert.equal(sec.sourceTag, 'SEC EDGAR');
  assert.equal(sec.href, 'https://www.sec.gov/edgar/search/#/q=0000123456-25-000042');

  const archive = parseEvidenceLocator('objects/sha256/aa/' + 'a'.repeat(64));
  assert.equal(archive.sourceTag, 'Archive');
  assert.ok(archive.href?.startsWith('https://data.govdataatlas.com/spicyregs/raw/'));

  const rowOf = (table: string, key: string) => parseEvidenceLocator(`${table}@sha256:${'a'.repeat(64)}#${key}`);
  const subsidiary = rowOf('spicy-regs:pudl_ex21_subsidiaries', '{"child":"x","filing":"4904/0000004904-08-000022"}');
  assert.equal(subsidiary.label, 'List of subsidiaries in an annual report, filing 0000004904-08-000022');
  assert.equal(subsidiary.href, 'https://www.sec.gov/Archives/edgar/data/4904/000000490408000022/0000004904-08-000022-index.htm');
  assert.equal(rowOf('sec-dera:sec_dera_13f_managers', '{"accession_number":"0002085853-26-001042"}').href, undefined);
  assert.equal(rowOf('gleif:gleif_relationships', '{"child_lei":"529900MK41ZVLIL4E204"}').href, 'https://search.gleif.org/#/record/529900MK41ZVLIL4E204');
  assert.equal(rowOf('spicy-regs:nominations', '111-pn-839').href, 'https://www.congress.gov/nomination/111th-congress/839');
  const ended = rowOf('spicy-regs:nominations', '115-pn-715;ended-by=named-departed:119-pn-12-1');
  assert.equal(ended.label, 'Nomination PN715, 115th Congress (2017–2018). Had left by the day the Senate received nomination PN12-1, 119th Congress (2025–2026), which says so.');
  assert.equal(ended.href, 'https://www.congress.gov/nomination/115th-congress/715');
  assert.match(rowOf('spicy-regs:nominations', '111-pn-839;ended-by=fjc-service:1394351:2010-05-01').label, /^Nomination PN839, 111th Congress .*\. The end is from the judge’s service record/);
  const vacancy = rowOf('spicy-regs:nominations', '{"row":4,"control_number":"B-1"};ended-by=next-holder:119-pn-2');
  assert.equal(vacancy.label, 'Record of a nominee for a vacant federal post. Had left by the day the Senate confirmed the next holder, in nomination PN2, 119th Congress (2025–2026).');
  assert.equal(rowOf('spicy-regs:some_new_table', '{"cut').label, 'Some new table');

  const unsafeJs = parseEvidenceLocator('javascript:alert(1)');
  assert.equal(unsafeJs.href, undefined);

  const sanitizedHtml = renderToStaticMarkup(
    React.createElement(EvidenceReceiptList, {
      receipts: [
        { rawLocator: 'bad-js', sourceTag: 'Bad', label: 'JS link', href: 'javascript:alert(1)' },
        { rawLocator: 'bad-data', sourceTag: 'Bad', label: 'Data link', href: 'data:text/html,<b>x</b>' },
        { rawLocator: 'bad-vbs', sourceTag: 'Bad', label: 'VBS link', href: 'vbscript:msgbox(1)' },
        { rawLocator: 'good-https', sourceTag: 'SEC', label: 'Good filing', href: 'https://www.sec.gov/edgar/search/' },
        { rawLocator: 'good-https', sourceTag: 'SEC', label: 'Duplicate filing', href: 'https://www.sec.gov/edgar/search/' },
      ],
      basis: 'primary',
      defaultOpen: true,
    })
  );
  assert.doesNotMatch(sanitizedHtml, /href="javascript:/i);
  assert.doesNotMatch(sanitizedHtml, /href="data:/i);
  assert.doesNotMatch(sanitizedHtml, /href="vbscript:/i);
  assert.match(sanitizedHtml, /4 filings/);
  assert.equal((sanitizedHtml.match(/>Good filing</g) ?? []).length, 1);
  assert.doesNotMatch(sanitizedHtml, /Duplicate filing/);

  const primaryHtml = renderToStaticMarkup(
    React.createElement(EvidenceReceiptList, {
      locators: ['sec:0000123456-25-000042'],
      basis: 'primary',
      defaultOpen: true,
    })
  );
  assert.match(primaryHtml.replace(/<[^>]+>/g, ''), /SEC EDGAR/);

  const derivedHtml = renderToStaticMarkup(
    React.createElement(EvidenceReceiptList, {
      locators: ['sec:0000123456-25-000042'],
      basis: 'derived',
      defaultOpen: true,
    })
  );
  assert.match(derivedHtml, /Used in our calculation/);

  const sixHtml = renderToStaticMarkup(
    React.createElement(SixDegreesView, {
      manifest: null,
      srcEntityId: '',
      dstEntityId: '',
      examples: [],
      onUpdateQuery: () => undefined,
    })
  );
  for (const { label } of RELATIONSHIP_GROUPS) {
    assert.ok(sixHtml.includes(label), `SixDegreesView missing the ${label} chip`);
  }
  assert.match(sixHtml.replace(/<[^>]+>/g, ''), /Disputed connections are never used/);
  assert.doesNotMatch(sixHtml, /type="checkbox"[^>]*checked=""/);

  const profileHtml = renderToStaticMarkup(
    React.createElement(EntityDossierView, {
      manifest: null,
      manifestError: null,
      entityId: '',
      examples: [
        {
          entityId: 'ref_org:ct_0001234',
          canonicalName: 'Charter LLC',
          entityKind: 'organization',
          isTier2Ref: true,
          strictDegree: 0,
        },
      ],
      onNavigateEntity: () => undefined,
      onOpenSixDegrees: () => undefined,
    })
  );
  assert.match(profileHtml, /Each page shows ownership, management and lobbying/);
  assert.match(profileHtml.replace(/<[^>]+>/g, ''), /with the filing behind each one/);

  const diffHtml = renderToStaticMarkup(
    React.createElement(PowerDiffView, {
      manifest: null,
    })
  );
  assert.match(diffHtml, /What changed since the last version/);
});

test('OWNERSHIP_PARENT_TO_CHILD (5) and OWNERSHIP_CHILD_TO_PARENT (14) match canonical seed-v73 edge directions', async (t) => {
  const expectedParentToChild5 = [
    'parent_of',
    'cms_direct_owner_of',
    'cms_indirect_owner_of',
    'sec_adv_direct_owner_of',
    'sec_adv_indirect_owner_of',
  ];
  const expectedChildToParent14 = [
    'ultimate_parent',
    'subsidiary_of',
    'owned_by',
    'majority_owned_by',
    'gleif_direct_parent',
    'gleif_ultimate_parent',
    'gleif_subfund_of',
    'ror_parent_of',
    'pudl_ex21_subsidiary_of',
    'controlled_by_exempt_org',
    'cms_ma_parent_of',
    'epa_tri_parent_of',
    'bank_holding_subsidiary_of',
    'telecom_holding_subsidiary_of',
  ];
  assert.equal(OWNERSHIP_PARENT_TO_CHILD.size, 5);
  for (const pred of expectedParentToChild5) {
    assert.equal(OWNERSHIP_PARENT_TO_CHILD.has(pred), true, `Missing parent->child predicate ${pred}`);
  }
  assert.equal(OWNERSHIP_CHILD_TO_PARENT.size, 14);
  for (const pred of expectedChildToParent14) {
    assert.equal(OWNERSHIP_CHILD_TO_PARENT.has(pred), true, `Missing child->parent predicate ${pred}`);
  }
  for (const excluded of [
    'bank_holding_parent_of',
    'telecom_holding_parent_of',
    'cms_managing_control_of',
    'granted_to',
    'paid_vendor',
    'election_vendor_paid_by',
    'pharma_payment_to_hospital',
    'manufactures_covered_drug',
    'gleif_fund_managed_by',
    'state_charter_merged_into',
    'broadcast_licensee_of',
    'nuclear_licensee_of',
  ]) {
    assert.equal(OWNERSHIP_CHILD_TO_PARENT.has(excluded), false, `${excluded} must stay out of child->parent tree`);
    assert.equal(OWNERSHIP_PARENT_TO_CHILD.has(excluded), false, `${excluded} must stay out of parent->child tree`);
  }

  const { tables, urlMap } = makeTableManifestFromGroup(ownershipFixtures);
  const manifest = parsePublicationV2(
    buildValidManifest({ tables, derivedTables: undefined }),
    MANIFEST_URL
  );
  const mockFetch = (async (url: RequestInfo | URL) => {
    const body = urlMap.get(String(url));
    return body
      ? new Response(new Uint8Array(body), {
          status: 200,
          headers: { 'Content-Length': String(body.byteLength) },
        })
      : new Response('404', { status: 404 });
  }) as typeof fetch;

  await serveConnections(t, manifest, mockFetch);
  const dossier = await loadEntityDossier(manifest, 'org:root_co', { fetchImpl: mockFetch });
  assert.deepEqual(
    dossier.ownershipTree.parents.map((p) => [p.entityId, p.relationshipType]).sort(),
    [
      ['org:parent_cms_ma', 'cms_ma_parent_of'],
    ]
  );
  assert.deepEqual(
    (dossier.relationships.epa_facilities ?? []).map((p) => [p.counterpartyId, p.relationshipType]).sort(),
    [
      ['org:parent_epa', 'epa_tri_parent_of'],
      ['org:sub_epa_fac', 'epa_tri_parent_of'],
    ]
  );
  assert.deepEqual(
    dossier.ownershipTree.subsidiaries.map((s) => [s.entityId, s.relationshipType]).sort(),
    [
      ['org:sub_adv_ind', 'sec_adv_indirect_owner_of'],
      ['org:sub_cms_dir', 'cms_direct_owner_of'],
      ['org:sub_cms_ind', 'cms_indirect_owner_of'],
    ]
  );
  assert.equal(dossier.relationships.other, undefined);

  const facDossier = await loadEntityDossier(manifest, 'org:sub_epa_fac', { fetchImpl: mockFetch });
  assert.deepEqual(
    (facDossier.relationships.epa_facilities ?? []).map((p) => [p.counterpartyId, p.relationshipType]),
    [['org:root_co', 'epa_tri_parent_of']]
  );
  assert.equal(facDossier.ownershipTree.parents.length, 0);
  assert.equal(facDossier.ownershipTree.subsidiaries.length, 0);

  const cmsInd = dossier.ownershipTree.subsidiaries.find((s) => s.entityId === 'org:sub_cms_ind');
  assert.ok(cmsInd);
  assert.equal(cmsInd.episodeCount, 3);
  assert.equal(cmsInd.datePrecision, 'day');
  const [receipt] = await loadEdgeReceipts(manifest, 'org:root_co', cmsInd.entityId, cmsInd.relationshipType, { fetchImpl: mockFetch });
  assert.equal(receipt.dateBasis, 'filing_effective_date');
  assert.equal(receipt.endKind, 'open_reported');
  assert.equal(receipt.observedAt, '2026-12-15');
});

test('CROSSWALK_SYSTEM_META covers all 90 canonical seed-v72 identifier schemes, 41+26 crosswalk mappings, and URL hardening', () => {
  const canonical92 = [
    'bioguide', 'fjc', 'fec_candidate', 'nppes', 'sam', 'sec', 'ein', 'fec_committee',
    'lda_registrant', 'lda_client', 'regulations_gov_agency', 'federal_agencies',
    'federal_register_agency', 'bioguide_previous', 'ballotpedia', 'bonica_rid', 'cspan',
    'google_entity_id', 'govtrack', 'house_history', 'icpsr', 'lis', 'maplight',
    'opensecrets', 'pictorial', 'thomas', 'votesmart', 'wikidata', 'wikipedia',
    'fdic_cert', 'ipeds_system', 'ipeds_unitid', 'ipeds_unitid_previous', 'lei', 'opeid',
    'ror', 'sec_series', 'wikidata_org', 'lda_lobbyist', 'federal_hierarchy_org',
    'fpds_agency', 'ecfr_agency', 'opm_subelement', 'lcnaf', 'house_committee',
    'thomas_committee', 'courtlistener_court', 'pacer_pcl_court', 'fjc_court_label',
    'sec_person', 'ct_witness_appearance', 'courtlistener_person', 'scdb_justice',
    'senate_nomination', 'congressional_institution', 'fara_reg', 'ofac_uid',
    'sam_exclusion_id', 'cms_pac_id', 'cms_ccn', 'npi', 'gleif_ra_entity', 'bic', 'mic',
    'pudl_ex21_sub', 'sec_crd', 'sec_adv_file', 'dotgov_domain', 'ocd_person',
    'ocd_organization', 'fcc_frn', 'epa_frs', 'epa_tri_facility', 'cisa_dotgov_org',
    'epa_tri_org', 'opm_plum_appointee', 'state_charter',
    'irs990_grant_org', 'state_lobbying_client', 'sec_adv_owner', 'state_lobbying_firm',
    'state_lobbyist', 'irs_eo_bmf', 'gem_entity_id', 'cms_open_payments_entity',
    'cms_open_payments_hospital', 'courtlistener_school', 'cms_ma_plan',
    'scorecard_publisher', 'election_jurisdiction', 'election_vendor_org', 'irs527_org',
  ];
  assert.equal(canonical92.length, 92);
  for (const scheme of canonical92) {
    const meta = CROSSWALK_SYSTEM_META[scheme];
    assert.ok(meta && meta.label.length > 0, `Missing CROSSWALK_SYSTEM_META entry for ${scheme}`);
  }
  const orgColsV72: Record<string, string> = {
    agency_id: 'federal_agencies',
    agency_code: 'regulations_gov_agency',
    uei: 'sam',
    ein: 'ein',
    sec_cik: 'sec',
    fec_committee_id: 'fec_committee',
    lda_registrant_id: 'lda_registrant',
    lda_client_id: 'lda_client',
    regulations_gov_agency_codes: 'regulations_gov_agency',
    state_charter_id: 'state_charter',
    fcc_frn: 'fcc_frn',
    lei: 'lei',
    cms_pac_id: 'cms_pac_id',
    gleif_ra_entity: 'gleif_ra_entity',
    cms_ccn: 'cms_ccn',
    sec_crd: 'sec_crd',
    sec_adv_file: 'sec_adv_file',
    org_npi: 'npi',
    npi: 'npi',
    bic: 'bic',
    dotgov_domain: 'dotgov_domain',
    ofac_uid: 'ofac_uid',
    ipeds_unitid: 'ipeds_unitid',
    opeid: 'opeid',
    fara_reg: 'fara_reg',
    ror_id: 'ror',
    ror: 'ror',
    fdic_cert: 'fdic_cert',
    ocd_organization_id: 'ocd_organization',
    epa_tri_facility_id: 'epa_tri_facility',
    epa_frs_id: 'epa_frs',
    mic: 'mic',
    sam_exclusion_id: 'sam_exclusion_id',
  };
  for (const [col, sys] of Object.entries(orgColsV72)) {
    assert.equal(ORG_CROSSWALK_COLUMN_SYSTEMS[col], sys, `ORG_CROSSWALK_COLUMN_SYSTEMS.${col}`);
    assert.ok(CROSSWALK_SYSTEM_META[sys], `Missing CROSSWALK_SYSTEM_META for org col ${col} -> ${sys}`);
  }
  const personColsV72: Record<string, string> = {
    bioguide_id: 'bioguide',
    fjc_nid: 'fjc',
    courtlistener_person_id: 'courtlistener_person',
    scdb_justice_id: 'scdb_justice',
    fec_candidate_id: 'fec_candidate',
    fec_candidate_ids: 'fec_candidate',
    npi: 'nppes',
    icpsr_id: 'icpsr',
    icpsr_ids: 'icpsr',
    ct_witness_appearance_key: 'ct_witness_appearance',
    lda_lobbyist_id: 'lda_lobbyist',
    sec_person_cik: 'sec_person',
    ocd_person_id: 'ocd_person',
    wikidata_id: 'wikidata',
    senate_nomination_id: 'senate_nomination',
    opm_plum_appointee_id: 'opm_plum_appointee',
  };
  for (const [col, sys] of Object.entries(personColsV72)) {
    assert.equal(PERSON_CROSSWALK_COLUMN_SYSTEMS[col], sys, `PERSON_CROSSWALK_COLUMN_SYSTEMS.${col}`);
    assert.ok(CROSSWALK_SYSTEM_META[sys], `Missing CROSSWALK_SYSTEM_META for person col ${col} -> ${sys}`);
  }
  assert.equal(CROSSWALK_SYSTEM_META.fara_reg.label, 'FARA Reg');
  assert.equal(CROSSWALK_SYSTEM_META.ofac_uid.label, 'OFAC SDN UID');
  assert.equal(CROSSWALK_SYSTEM_META.pudl_ex21_sub.label, 'SEC Ex. 21 Sub');
  assert.equal(CROSSWALK_SYSTEM_META.fcc_frn.label, 'FCC FRN');
  assert.equal(CROSSWALK_SYSTEM_META.opm_plum_appointee.label, 'OPM Plum Appointee');
  assert.equal(CROSSWALK_SYSTEM_META.irs_eo_bmf.url?.('362778655'), 'https://apps.irs.gov/app/eos/allSearch?ein1=362778655');
  assert.equal(CROSSWALK_SYSTEM_META.ror.url?.('https://ror.org/03vek6s52'), 'https://ror.org/03vek6s52');
  assert.equal(CROSSWALK_SYSTEM_META.ror.url?.('03vek6s52'), 'https://ror.org/03vek6s52');
  assert.equal(CROSSWALK_SYSTEM_META.dotgov_domain.url?.('NASA.gov'), 'https://nasa.gov');
  assert.equal(CROSSWALK_SYSTEM_META.dotgov_domain.url?.('https://epa.gov/'), 'https://epa.gov');
  assert.equal(CROSSWALK_SYSTEM_META.dotgov_domain.url?.('evil.com/phish'), undefined);
  assert.equal(CROSSWALK_SYSTEM_META.dotgov_domain.url?.('bad host.gov'), undefined);
});

test('dark seed-v71 tables (entity_judgements, entity_lifecycle_events, full entity_labels) load fail-closed and render on EntityDossierView', async (t) => {
  const { tables, urlMap } = makeTableManifestFromGroup(darkFixtures);
  const manifest = parsePublicationV2(
    buildValidManifest({ tables, derivedTables: undefined }),
    MANIFEST_URL
  );
  const darkFetch = (async (url: RequestInfo | URL) => {
    const body = urlMap.get(String(url));
    return body
      ? new Response(new Uint8Array(body), {
          status: 200,
          headers: { 'Content-Length': String(body.byteLength) },
        })
      : new Response('404', { status: 404 });
  }) as typeof fetch;
  await serveConnections(t, manifest, darkFetch);
  const dossier = await loadEntityDossier(manifest, 'org:target_agency', { fetchImpl: darkFetch });
  const matches = await loadEntityJudgements(manifest, 'org:target_agency', dossier.crosswalk, { fetchImpl: darkFetch });
  // The same rows, found through the columns of ID numbers and not by reading the whole table
  const scanned = await loadEntityJudgements(manifest, 'org:target_agency', dossier.crosswalk, { fetchImpl: darkFetch, maxParquetBytes: 1 });
  assert.deepEqual(scanned, matches);

  assert.equal(matches.judgements.length, 2);
  assert.deepEqual(matches.judgements.map((j) => j.evidenceGrade), ['E1', 'E3']);
  assert.equal(matches.judgements.some((j) => j.rationale?.includes('MUST NOT LEAK')), false);
  const faraChip = matches.crosswalk.find((c) => c.system === 'fara_reg');
  assert.equal(faraChip?.evidenceGrade, 'E1');
  assert.equal(faraChip?.methodVersion, 'anchor:direct@v1');
  const ofacChip = matches.crosswalk.find((c) => c.system === 'ofac_uid');
  assert.equal(ofacChip?.evidenceGrade, 'E3');

  assert.equal(dossier.lifecycleEvents.length, 3);
  assert.equal(dossier.lifecycleEvents[0].eventKind, 'renamed');
  assert.equal(dossier.lifecycleEvents[0].effectiveOn, '2018-04-01');
  assert.equal(dossier.lifecycleEvents[1].relatedEntityId, 'org:successor_agency');
  assert.equal(dossier.lifecycleEvents[1].relatedEntityName, 'Department of Clean Energy');
  assert.equal(dossier.lifecycleEvents[1].receipt?.sourceTag, 'SEC EDGAR');
  assert.equal(dossier.lifecycleEvents[2].relatedEntityId, null);

  const names = await loadOtherNames(manifest, 'org:target_agency', dossier.canonicalName, { fetchImpl: darkFetch });
  assert.equal(names.length, 10);
  assert.equal(names.some((l) => l.label === 'secret_matching_token'), false);
  assert.ok(names.some((l) => l.label === 'Historical Alias 10' && l.validFrom === '2010-01-01'));

  const html = renderToStaticMarkup(
    React.createElement(EntityDossierView, {
      manifest: null,
      manifestError: null,
      entityId: 'org:target_agency',
      examples: [],
      initialDossier: dossier,
      initialMatches: matches,
      initialNames: names,
      initialEgoNetwork: {
        found: true,
        centerEntityId: 'org:target_agency',
        centerName: 'Bureau of Public Energy',
        centerKind: 'organization',
        totalDirectNeighbors: 2,
        hubCap: 250,
        hubNeighborsSkippedForShared: 0,
        sharedPeersTruncated: false,
        mode: 'strict_links',
        relationshipFamilies: [],
        elapsedMs: 1.2,
        clusters: [
          {
            group: 'ownership',
            totalCount: 1,
            neighbors: [
              {
                entityId: 'org:successor_agency',
                canonicalName: 'Department of Clean Energy',
                entityKind: 'organization',
                isTier2Ref: false,
                relationshipTypes: ['parent_of'],
                groups: ['ownership'],
                direction: 'outgoing',
                degree: 4,
                assumedOpenOnly: false,
              },
            ],
          },
        ],
        sharedPeers: [
          {
            entityId: 'org:peer_corp',
            canonicalName: 'Grid Oversight Corp',
            entityKind: 'organization',
            isTier2Ref: false,
            sharedCount: 2,
            adamicAdarScore: 1.5,
            isDirectNeighbor: false,
            degree: 3,
            sharedConnectors: [
              { entityId: 'org:successor_agency', canonicalName: 'Department of Clean Energy', degree: 4 },
            ],
            sharedGroups: ['ownership'],
          },
        ],
      },
      onNavigateEntity: () => undefined,
      onOpenSixDegrees: () => undefined,
      onOpenSixDegreesPair: () => undefined,
    })
  );
  assert.match(html, /data-evidence-grade="e1"/);
  assert.match(html, /anchor:direct@v1/);
  assert.match(html, /Direct publisher CIK-FARA registration crosswalk/);
  assert.match(html, /History/);
  assert.match(html, /Apr 1, 2018/);
  assert.match(html, /Department of Clean Energy/);
  assert.match(html, /Historical Alias 10/);
  assert.match(html, /2010 to Mar 31, 2018/);
  assert.doesNotMatch(html, /secret_matching_token/);
  assert.match(html, /Who this name is connected to/);
  assert.match(html, /Grid Oversight Corp/);
  assert.match(html, /2 in common/);

  const unsafeChipHtml = renderToStaticMarkup(
    React.createElement(EntityDossierView, {
      manifest: null,
      manifestError: null,
      entityId: 'org:target_agency',
      examples: [],
      initialDossier: {
        ...dossier,
        crosswalk: [
          { system: 'dotgov_domain', label: '.gov Domain', value: 'bad', href: 'javascript:alert(1)' },
          { system: 'ror', label: 'ROR', value: '03vek6s52', href: 'https://ror.org/03vek6s52' },
        ],
      },
      onNavigateEntity: () => undefined,
      onOpenSixDegrees: () => undefined,
    })
  );
  assert.doesNotMatch(unsafeChipHtml, /href="javascript:/i);
  assert.match(unsafeChipHtml, /href="https:\/\/ror\.org\/03vek6s52"/);

  const egoHtml = renderToStaticMarkup(
    React.createElement(EgoNetworkPanel, {
      manifest: null,
      entityId: 'org:target_agency',
      includeAssumedOpen: false,
      initialEgoNetwork: null,
    })
  );
  assert.equal(egoHtml, '');
});

test('range reads of a pinned file keep to their byte budget and refuse another file', async () => {
  const fakePin = {
    path: 'releases/seed-v71/large.parquet',
    url: `${ORIGIN}/spicyentities/releases/seed-v71/large.parquet`,
    sha256: 'a'.repeat(64),
    bytes: 200 * 1024,
    rows: 3,
  };
  const tightBuf = createBoundedRangeAsyncBuffer(fakePin, ORIGIN, {
    maxRangeBudgetBytes: 64 * 1024,
    fetchImpl: (async (_url: RequestInfo | URL, init?: RequestInit) => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      const hdrs = init?.headers as Record<string, string>;
      const m = /^bytes=(\d+)-(\d+)$/.exec(hdrs.Range);
      const start = Number(m![1]);
      const end = Number(m![2]);
      const len = end - start + 1;
      return new Response(new Uint8Array(len), {
        status: 206,
        headers: {
          'Content-Length': String(len),
          'Content-Range': `bytes ${start}-${end}/${fakePin.bytes}`,
        },
      });
    }) as typeof fetch,
  });
  const [r1, r2] = await Promise.allSettled([
    tightBuf.slice(0, 40 * 1024),
    tightBuf.slice(40 * 1024, 80 * 1024),
  ]);
  assert.equal(r1.status, 'fulfilled');
  assert.equal(r2.status, 'rejected');
  assert.match(String(r2.reason), /budget/);

  let bodyCanceled = false;
  const mismatchBuf = createBoundedRangeAsyncBuffer(fakePin, ORIGIN, {
    fetchImpl: (async () => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(16));
        },
        cancel() {
          bodyCanceled = true;
        },
      });
      return new Response(body, {
        status: 206,
        headers: {
          'Content-Length': '16',
          'Content-Range': `bytes 0-15/${fakePin.bytes + 1}`,
        },
      });
    }) as typeof fetch,
  });
  await assert.rejects(async () => await mismatchBuf.slice(0, 16), /disagreed with pinned bytes/);
  assert.equal(bodyCanceled, true, 'Expected Content-Range mismatch to discard response body before throwing');
});

test('formatEntitiesErrorForReader preserves every branch through sanitizeUserErrorText and EntityDossierView renders loading while manifest loads', () => {
  const cases: Array<[string, Error, string]> = [
    ['browser limit', new Error('Shard exceeds browser limit (20 MiB)'), 'shortest paths'],
    ['family limit', new Error('graph(lobbying_fara): exceeds browser limit'), 'shortest paths'],
    ['shared nodes limit', new Error('graph_nodes(all): shard (104.3 MiB) exceeds browser limit (20.0 MiB)'), 'shortest paths'],
    ['missing CSR graph', new Error('Release does not include CSR graph shards'), 'shortest paths'],
    ['invalid ID', new Error('Invalid SpicyEntities ID: bad_token'), 'this entity profile'],
    ['privacy refusal', new Error('Refused due to privacy failure'), 'the public entity release'],
    ['SHA-256 mismatch', new Error('SHA-256 mismatch on manifest'), 'this entity profile'],
    ['row count mismatch', new Error('row count mismatch on shard'), 'this entity profile'],
    ['byte length mismatch', new Error('byte length mismatch on shard'), 'this entity profile'],
    ['worker shard expired', new Error('Graph shard "seed-v71:all" is not loaded.'), 'shortest paths'],
    ['fallback network error', new TypeError('Failed to fetch'), 'this entity profile'],
  ];

  for (const [label, err, subject] of cases) {
    const formatted = formatEntitiesErrorForReader(err, subject);
    assert.equal(
      sanitizeUserErrorText(formatted, subject),
      formatted,
      `Expected sanitizeUserErrorText to preserve "${label}" message: ${formatted}`
    );
  }

  const deepLinkLoadingHtml = renderToStaticMarkup(
    React.createElement(EntityDossierView, {
      manifest: null,
      manifestError: null,
      entityId: 'org:apple_inc',
      examples: [],
      onNavigateEntity: () => undefined,
      onOpenSixDegrees: () => undefined,
    })
  );
  assert.match(deepLinkLoadingHtml, /Loading public records/);

  const comboboxHtml = renderToStaticMarkup(
    React.createElement(SixDegreesView, {
      manifest: null,
      srcEntityId: '',
      dstEntityId: '',
      examples: [
        {
          entityId: 'org:apple_inc',
          canonicalName: 'Apple Inc.',
          entityKind: 'organization',
          strictDegree: 4,
          isTier2Ref: false,
        },
      ],
      onUpdateQuery: () => undefined,
    })
  );
  assert.doesNotMatch(comboboxHtml, /aria-controls=/);
});

test('a company page reads its rows by byte range, and the search files find names by the start of their words', async (t) => {
  const { tables, urlMap } = makeTableManifestFromGroup(fixtures);
  const manifest = parsePublicationV2(buildValidManifest({ tables, derivedTables: undefined }), MANIFEST_URL);
  let wholeFiles = 0;
  const rangeFetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
    const body = urlMap.get(String(url));
    if (!body) return new Response('', { status: 404 });
    const range = /^bytes=(\d+)-(\d+)$/.exec((init?.headers as Record<string, string> | undefined)?.Range ?? '');
    if (!range) {
      wholeFiles++;
      return new Response(new Uint8Array(body));
    }
    const bytes = body.subarray(Number(range[1]), Number(range[2]) + 1);
    return new Response(new Uint8Array(bytes), {
      status: 206,
      headers: { 'Content-Range': `bytes ${range[1]}-${range[2]}/${body.byteLength}` },
    });
  }) as typeof fetch;
  await serveConnections(t, manifest, rangeFetch);
  wholeFiles = 0;
  const options = { fetchImpl: rangeFetch, maxParquetBytes: 1 };
  const dossier = await loadEntityDossier(manifest, 'ref_org:ct_0001234', options);
  assert.equal(wholeFiles, 0);
  assert.deepEqual(dossier.warnings, []);
  assert.equal(dossier.resolvedEntityId, 'org:acme_corp');
  assert.equal(dossier.crosswalk.length, 3);
  const names = await loadOtherNames(manifest, 'org:acme_corp', dossier.canonicalName, options);
  assert.deepEqual(names.map(({ label }) => label), ['Acme Industrial Co.']);
  assert.equal(dossier.ownershipTree.parents[0].canonicalName, 'Acme Holding Shell LLC');
  assert.equal((await loadEdgeReceipts(manifest, 'org:holding_shell', 'org:acme_corp', 'subsidiary_of', options)).length, 1);
  // A column that is left out is not in the row. Every other one is, so what hides a record still counts.
  const [status] = await readRowsOfEntity(manifest, 'entity_resolution', 'ref_org:res_redirect_old', ['entity_id'], options, undefined, ['current_entity_id']);
  assert.deepEqual(Object.keys(status).sort(), ['audience', 'current_successor_entity_ids', 'entity_id', 'resolution_status']);

  const idsFor = async (query: string) => (await searchEntityNames(query)).map(({ entityId }) => entityId);
  assert.deepEqual(await idsFor('acme'), ['org:acme_corp', 'org:holding_shell']);
  assert.deepEqual(await idsFor('hold acm'), ['org:holding_shell']);
  assert.deepEqual(await idsFor('advocacy'), ['org:lobby_firm']);
  assert.deepEqual(await idsFor('nothing like it'), []);
});

test('a full legal name is found by its first words, and a name typed from its middle by any of them', async (t) => {
  const names = new Map([['org:bony', 'The Bank of New York Mellon Corporation'], ['org:wells', 'Wells Fargo Bank, National Association'], ['org:bcbs', 'Blue Cross Blue Shield Association']]);
  const table = createConnectionTable(names, 2);
  for (const id of ['org:wells', 'org:bcbs']) {
    table.addConnection({ relationship_type: 'gleif_direct_parent', subject_entity_id: id, object_entity_id: 'org:bony', is_current: true, audience: 'publishable' });
  }
  serveFiles(t, new Map(table.searchFiles()));
  const idsFor = async (query: string) => (await searchEntityNames(query)).map(({ entityId }) => entityId);
  assert.deepEqual(await idsFor('Bank of New York Mellon Corporation'), ['org:bony']);
  assert.deepEqual(await idsFor('Wells Fargo Bank National Association'), ['org:wells']);
  assert.deepEqual(await idsFor('Blue Cross Blue Shield Association'), ['org:bcbs']);
  assert.deepEqual(await idsFor('corporation mellon association york'), []);
  assert.deepEqual(await idsFor('mellon corporation the york'), ['org:bony']);
});

test('a name with many connections files the first ones of each kind and counts them all', async (t) => {
  const names = new Map([['org:owner', 'Owner Inc']]);
  for (let i = 0; i < 100; i++) names.set(`org:c${i}`, `Company ${String(i).padStart(3, '0')}`);
  const table = createConnectionTable(names, 101);
  for (let i = 99; i >= 0; i--) {
    table.addConnection({
      relationship_type: 'gleif_direct_parent',
      subject_entity_id: `org:c${i}`,
      object_entity_id: 'org:owner',
      is_current: i % 10 !== 0,
      audience: 'publishable',
    });
  }
  const hidden = { relationship_type: 'gleif_direct_parent', subject_entity_id: 'org:secret', object_entity_id: 'org:owner', audience: 'publishable' };
  assert.equal(table.addConnection(hidden), false);
  serveFiles(t, new Map(table.connectionFiles('r1')));
  const [group] = (await loadFiledEntity('org:owner')).entity!.groups;
  assert.equal(group.direction, 'incoming');
  assert.deepEqual(group.counts, [10, 90, 0, 0]);
  assert.equal(group.rows.length, MOST_CONNECTIONS_FILED + 10);
  assert.equal(group.rows[0].otherName, 'Company 000');
});

test('names with few connections find what their file leaves out in the file of the other name', async (t) => {
  const names = new Map([['org:funder', 'Funder'], ['org:a', 'A'], ['org:b', 'B'], ['org:self', 'Self']]);
  for (let i = 0; i < 200; i++) names.set(`org:g${i}`, `Grantee ${String(i).padStart(3, '0')}`);
  const table = createConnectionTable(names, 203);
  const add = (type: string, subject: string, object: string, more = {}) =>
    assert.equal(
      table.addConnection({ relationship_type: type, subject_entity_id: subject, object_entity_id: object, audience: 'publishable', ...more }),
      true
    );
  for (let i = 0; i < 200; i++) {
    add('granted_to', 'org:funder', `org:g${i}`, {
      role_detail: `tax_year=2024;total_cash_usd=${1000 + i};grant_count=1;filing_id=20254318934930${i}`,
      valid_from: '2024-01-01',
      episode_count: 2,
      asserted_by: 'irs990:schedule-i-grants',
      conflict: i === 1,
    });
  }
  add('lobbies_for', 'org:a', 'org:b', { valid_through: '2020-12-31', is_current: true });
  add('gleif_direct_parent', 'org:b', 'org:g7', { role_detail: '{"fraction_owned":0.5}' });
  add('lobbies_for', 'org:self', 'org:self', { role_detail: 'in_house' });
  serveFiles(t, new Map(table.connectionFiles('r1')));

  const groupsOf = async (id: string) => (await loadFiledEntity(id)).entity!.groups;
  // The funder lists 60 of its grants, so one grantee's file leads there and the other's says it all.
  for (const [n, money] of [[1, '$1,001'], [150, '$1,150']] as const) {
    const [group] = await groupsOf(`org:g${n}`);
    assert.deepEqual([group.type, group.direction, group.counts], ['granted_to', 'incoming', [1, 0, 0, 0]]);
    assert.deepEqual(group.rows, [
      {
        otherId: 'org:funder',
        otherName: 'Funder',
        state: n === 1 ? 4 : 0,
        validFrom: '2024-01-01',
        validThrough: null,
        episodeCount: 2,
        datePrecision: null,
        detail: `${money} in tax year 2024`,
        assertedBy: 'irs990:schedule-i-grants',
      },
    ]);
  }
  const [lobbied, owner] = await groupsOf('org:b');
  assert.deepEqual([lobbied, owner].map(({ type, direction, rows }) => [type, direction, rows[0].otherId, rows[0].detail]).sort(), [
    ['gleif_direct_parent', 'outgoing', 'org:g7', '50% owned'],
    ['lobbies_for', 'incoming', 'org:a', null],
  ]);
  assert.equal((await groupsOf('org:a'))[0].rows[0].validThrough, '2020-12-31');
  assert.deepEqual((await groupsOf('org:g7')).map(({ rows }) => rows[0].otherName).sort(), ['B', 'Funder']);
  assert.deepEqual((await groupsOf('org:self')).map(({ rows }) => [rows[0].otherId, rows[0].detail]), [
    ['org:self', 'Own staff'],
    ['org:self', 'Own staff'],
  ]);
  assert.equal((await loadFiledEntity('org:nobody')).entity, undefined);
});

test('a page whose grants are all of past years lists them, and a crowded name file keeps the most connected', async (t) => {
  const names = new Map([['ref_org:funder', 'Fordham Fund']]);
  for (let i = 0; i < 1600; i++) names.set(`org:g${i}`, `Forest ${i}`);
  const table = createConnectionTable(names, 1600);
  for (let i = 0; i < 1600; i++) {
    table.addConnection({ relationship_type: 'granted_to', subject_entity_id: 'ref_org:funder', object_entity_id: `org:g${i}`, valid_through: '2023-12-31', is_current: false, audience: 'publishable' });
  }
  serveFiles(t, new Map<string, unknown>([...table.connectionFiles('r1'), ...table.searchFiles()]));
  const manifest = { ...parsePublicationV2(buildValidManifest(), MANIFEST_URL), tables: {}, derivedTables: undefined };
  const dossier = await loadEntityDossier(manifest, 'org:g1', {});
  assert.deepEqual([dossier.totals.grants, dossier.hidden.grants], [undefined, 1]);
  assert.equal(dossier.relationships.grants![0].counterpartyName, 'Fordham Fund');
  assert.equal((await searchEntityNames('fordham'))[0].entityId, 'ref_org:funder');
});

test('seed-v72 Grants & Payments section, directional labels, spicy-regs receipts, oversized graph notice, and dynamic release counts', () => {
  // 1. Directional phrasing never inverts incoming relationships (including Finding 2 & P2 #7 pairs)
  assert.equal(formatEntityRelLabel('granted_to', 'subject'), 'Awarded grant to');
  assert.equal(formatEntityRelLabel('granted_to', 'object'), 'Received grant from');
  assert.equal(formatEntityRelLabel('paid_vendor', 'subject'), 'Paid vendor');
  assert.equal(formatEntityRelLabel('paid_vendor', 'object'), 'Paid as vendor by');
  assert.equal(formatEntityRelLabel('election_vendor_paid_by', 'subject'), 'Paid by election office');
  assert.equal(formatEntityRelLabel('election_vendor_paid_by', 'object'), 'Paid election vendor');
  assert.equal(formatEntityRelLabel('manufactures_covered_drug', 'subject'), 'Manufactures covered drug');
  assert.equal(formatEntityRelLabel('manufactures_covered_drug', 'object'), 'Covered drug manufacturer');
  assert.equal(formatEntityRelLabel('epa_tri_parent_of', 'subject'), 'EPA TRI facility of parent');
  assert.equal(formatEntityRelLabel('epa_tri_parent_of', 'object'), 'Site that reports to the EPA');
  assert.equal(formatEntityRelLabel('cms_ma_parent_of', 'subject'), 'CMS Medicare Advantage plan of');
  assert.equal(formatEntityRelLabel('cms_ma_parent_of', 'object'), 'CMS Medicare Advantage plan');
  assert.equal(formatEntityRelLabel('ror_parent_of', 'subject'), 'Parent organization');
  assert.equal(formatEntityRelLabel('ror_parent_of', 'object'), 'Part of this organization');
  assert.equal(formatEntityRelLabel('ror_successor_of', 'subject'), 'Succeeded (ROR) by');
  assert.equal(formatEntityRelLabel('ror_successor_of', 'object'), 'ROR successor of');
  assert.equal(formatEntityRelLabel('sec_ncen_adviser_of', 'subject'), 'SEC N-CEN advised by');
  assert.equal(formatEntityRelLabel('sec_ncen_adviser_of', 'object'), 'SEC N-CEN adviser to');
  assert.equal(formatEntityRelLabel('sec_13f_manager_of', 'subject'), 'SEC 13F co-manager');
  assert.equal(formatEntityRelLabel('sec_13f_manager_of', 'object'), 'SEC 13F filing manager');
  assert.equal(formatEntityRelLabel('lobbyist_connected_pac', 'subject'), 'Lobbyist-connected PAC registered with');
  assert.equal(formatEntityRelLabel('lobbyist_connected_pac', 'object'), 'Lobbyist-connected PAC');
  assert.equal(formatEntityRelLabel('lobbied_agency', 'subject'), 'Lobbied federal agency');
  assert.equal(formatEntityRelLabel('lobbied_agency', 'object'), 'Lobbied by');
  assert.equal(formatEntityRelLabel('commented_on_agency', 'subject'), 'Submitted public comment to');
  assert.equal(formatEntityRelLabel('commented_on_agency', 'object'), 'Received public comment from');
  assert.equal(formatEntityRelLabel('panel_colleague_of', 'subject'), 'Served on a court panel with');
  assert.equal(formatEntityRelLabel('panel_colleague_of', 'object'), 'Served on a court panel with');
  assert.equal(formatEntityRelLabel('educated_at', 'subject'), 'Educated at');
  assert.equal(formatEntityRelLabel('educated_at', 'object'), 'Graduate');
  assert.equal(formatEntityRelLabel('supports_candidate', 'subject'), 'Spent supporting candidate');
  assert.equal(formatEntityRelLabel('supports_candidate', 'object'), 'Supported by outside spending from');
  assert.equal(formatEntityRelLabel('opposes_candidate', 'subject'), 'Spent opposing candidate');
  assert.equal(formatEntityRelLabel('opposes_candidate', 'object'), 'Opposed by outside spending from');
  assert.equal(formatEntityRelLabel('state_charter_merged_into', 'subject'), 'Merged into (state charter)');
  assert.equal(
    formatEntityRelLabel('state_charter_merged_into', 'object'),
    'Absorbed predecessor in state charter merger'
  );
  for (const ownPred of [
    'gleif_direct_parent',
    'gleif_ultimate_parent',
    'ultimate_parent',
    'subsidiary_of',
    'owned_by',
    'majority_owned_by',
    'controlled_by_exempt_org',
    'parent_of',
    'cms_direct_owner_of',
    'cms_indirect_owner_of',
    'sec_adv_direct_owner_of',
    'sec_adv_indirect_owner_of',
  ]) {
    const inv = formatEntityRelLabel(ownPred, 'object');
    assert.ok(inv.length > 0 && !inv.includes('(incoming)'), `Ownership predicate ${ownPred} missing clean inverse`);
  }
  assert.equal(RELATIONSHIP_FAMILY_PREDICATES.grants_payments.size, 5);

  // 2. Grants, vendors and funding section renders incoming granted_to as "Received grant from"
  const grantDossier: EntityDossier = {
    found: true,
    requestedEntityId: 'org:recipient_school',
    resolvedEntityId: 'org:recipient_school',
    entityKind: 'organization',
    isTier2Ref: false,
    canonicalName: 'Triangle School of Theology',
    resolution: { status: 'canonical', redirectedFrom: [], redirectReason: null, splitSuccessors: [] },
    crosswalk: [],
    lifecycleEvents: [],
    ownershipTree: { parents: [], subsidiaries: [] },
    derivedUltimateController: null,
    relationships: { grants: [
      {
        direction: 'incoming',
        relationshipType: 'granted_to',
        family: 'ownership_control',
        counterpartyId: 'org:ford_foundation',
        counterpartyName: 'Ford Foundation',
        counterpartyKind: 'organization',
        roleDetail: '$500,000 general support',
        validFrom: '2024-01-01',
        validThrough: null,
        isCurrent: true,
        assumedOpen: false,
        conflict: false,
        assertedBy: 'irs990:schedule-i-grants',
        episodeCount: 1,
        datePrecision: 'year',
      },
    ] },
    totals: { grants: 1 },
    hidden: {},
    connectionsReleaseId: null,
    warnings: [],
    provenance: {
      releaseId: 'urn:spicyentities:release:seed-v72:a90058ffe9e0',
      lockSha256: 'a'.repeat(64),
      publishedAt: '2026-12-24T18:00:00Z',
      statutoryNotice: 'Publishable only.',
    },
  };
  const grantHtml = renderToStaticMarkup(
    React.createElement(EntityDossierView, {
      manifest: null,
      manifestError: null,
      entityId: 'org:recipient_school',
      examples: [],
      initialDossier: grantDossier,
      onNavigateEntity: () => undefined,
      onOpenSixDegrees: () => undefined,
    })
  );
  assert.match(grantHtml, /Grants, vendors and funding/);
  assert.match(grantHtml, /Received grant from/);
  assert.doesNotMatch(grantHtml, /Awarded grant to/);
  assert.match(grantHtml, /Ford Foundation/);

  // 3. spicy-regs:<dataset>@... and new PREFIX_RECEIPT_RULES parsing
  const receiptCases: Array<[string, string]> = [
    ['spicy-regs:irs_form990_grants@sha256:' + 'a'.repeat(64), 'IRS 990 Grants'],
    ['spicy-regs:irs990_grants@sha256:' + 'a'.repeat(64), 'IRS 990 Grants'],
    ['spicy-regs:state_lobbying@sha256:' + 'a'.repeat(64), 'State or Canadian lobbying'],
    ['spicy-regs:state_lobbying@sha256:' + 'a'.repeat(64) + '#{"jurisdiction":"CA-FED","reg_id":"1"}', 'Canadian lobbying'],
    ['spicy-regs:fec_disbursements@sha256:' + 'a'.repeat(64), 'FEC'],
    ['spicy-regs:courtlistener_panels@sha256:' + 'a'.repeat(64), 'CourtListener'],
    ['spicy-regs:court_opinion_cluster_panels@sha256:' + 'a'.repeat(64), 'CourtListener'],
    ['spicy-regs:regulations_comments@sha256:' + 'a'.repeat(64), 'Regulations.gov'],
    ['spicy-regs:comments@sha256:' + 'a'.repeat(64), 'Regulations.gov'],
    ['spicy-regs:epa_tri_facilities@sha256:' + 'a'.repeat(64), 'EPA'],
    ['spicy-regs:cms_provider_chows@sha256:' + 'a'.repeat(64), 'Medicare'],
    ['spicy-regs:lobbying_activities@sha256:' + 'a'.repeat(64), 'Senate'],
    ['spicy-regs:fcc_filings@sha256:' + 'a'.repeat(64), 'FCC'],
    ['spicy-regs:gao_bid_protests@sha256:' + 'a'.repeat(64), 'GAO'],
    ['spicy-regs:sec_dera_13f_managers@sha256:' + 'a'.repeat(64), 'SEC'],
    ['spicy-regs:gleif_relationships@sha256:' + 'a'.repeat(64), 'GLEIF'],
    ['spicy-regs:opm_plum_positions@sha256:' + 'a'.repeat(64), 'OPM'],
    ['spicy-regs:state_charter_mergers@sha256:' + 'a'.repeat(64), 'State registry'],
    ['spicy-regs:usac_erate@sha256:' + 'a'.repeat(64), 'USAC'],
    ['spicy-regs:openstates_roles@sha256:' + 'a'.repeat(64), 'Open States'],
    ['spicy-regs:cisa_dotgov@sha256:' + 'a'.repeat(64), 'CISA .gov'],
    ['courtlistener:opinion-123', 'CourtListener'],
    ['regulations:EPA-HQ-2025-0001', 'Regulations.gov'],
    ['openstates:ocd-person/123', 'OpenStates'],
    ['usac:ben-999', 'USAC'],
    ['gao:B-420001', 'GAO'],
    ['cisa:nasa.gov', 'CISA .gov'],
    ['fdic:3510', 'FDIC'],
    ['ror:03vek6s52', 'ROR'],
    ['state_lobbying:ca:12345', 'State or Canadian lobbying'],
    ['sec-dera:insider_transactions_form345@sha256:' + 'a'.repeat(64), 'SEC'],
  ];
  for (const [loc, expectedTag] of receiptCases) {
    assert.equal(parseEvidenceLocator(loc).sourceTag, expectedTag, loc);
  }

  // 4. Oversized graph artifacts: small family shard fits via lazy openNameFile; exceeds-RAM release shows calm notice
  const v72PartialGraph = parsePublicationV2(
    {
      ...buildValidManifest(),
      graphArtifacts: {
        audience: 'publishable',
        nodes: {
          path: 'releases/seed-v72/graph_nodes.parquet',
          url: `${ORIGIN}/spicyentities/releases/seed-v72/graph_nodes.parquet`,
          sha256: 'b'.repeat(64),
          bytes: 109_402_869,
          rows: 3_479_518,
        },
        topology: {
          path: 'releases/seed-v72/graph_topology.parquet',
          url: `${ORIGIN}/spicyentities/releases/seed-v72/graph_topology.parquet`,
          sha256: 'c'.repeat(64),
          bytes: 30_608_764,
          rows: 5_934_524,
        },
        familyShards: {
          sanctions_exclusions: {
            path: 'releases/seed-v72/graph/graph_topology_sanctions_exclusions.parquet',
            url: `${ORIGIN}/spicyentities/releases/seed-v72/graph/graph_topology_sanctions_exclusions.parquet`,
            sha256: 'd'.repeat(64),
            bytes: 187_020,
            rows: 34_961,
          },
        },
      },
    },
    MANIFEST_URL
  );
  assert.equal(hasBrowserLoadableGraphShard(v72PartialGraph), true);

  const tooBigGraph = parsePublicationV2(
    {
      ...buildValidManifest(),
      graphArtifacts: {
        audience: 'publishable',
        nodes: {
          path: 'releases/seed-v72/graph_nodes.parquet',
          url: `${ORIGIN}/spicyentities/releases/seed-v72/graph_nodes.parquet`,
          sha256: 'b'.repeat(64),
          bytes: 140_000_000,
          rows: 4_500_000,
        },
        topology: {
          path: 'releases/seed-v72/graph_topology.parquet',
          url: `${ORIGIN}/spicyentities/releases/seed-v72/graph_topology.parquet`,
          sha256: 'c'.repeat(64),
          bytes: 30_608_764,
          rows: 5_934_524,
        },
        familyShards: {
          sanctions_exclusions: {
            path: 'releases/seed-v72/graph/graph_topology_sanctions_exclusions.parquet',
            url: `${ORIGIN}/spicyentities/releases/seed-v72/graph/graph_topology_sanctions_exclusions.parquet`,
            sha256: 'd'.repeat(64),
            bytes: 30_608_764,
            rows: 5_934_524,
          },
        },
      },
    },
    MANIFEST_URL
  );
  assert.equal(hasBrowserLoadableGraphShard(tooBigGraph), false);
  const egoNoticeHtml = renderToStaticMarkup(
    React.createElement(EgoNetworkPanel, {
      manifest: tooBigGraph,
      entityId: 'org:acme_corp',
      includeAssumedOpen: false,
    })
  );
  assert.match(egoNoticeHtml, /too large to search shared connections inside a browser/);
  const sixNoticeHtml = renderToStaticMarkup(
    React.createElement(SixDegreesView, {
      manifest: tooBigGraph,
      srcEntityId: '',
      dstEntityId: '',
      examples: [],
      onUpdateQuery: () => undefined,
    })
  );
  assert.match(sixNoticeHtml, /too large for browser search/);

  // 5. Dynamic release summary bar counts (Point, don't count)
  const manifest = parsePublicationV2(buildValidManifest(), MANIFEST_URL);
  const v72CountsManifest = {
    ...manifest,
    tables: {
      ...manifest.tables,
      organizations: { ...manifest.tables.organizations, rows: 21_185_389 },
      people: { ...manifest.tables.people, rows: 309_834 },
      projected_relationships: { ...manifest.tables.projected_relationships, rows: 5_934_524 },
    },
  };
  assert.deepEqual(formatEntitiesReleaseCounts(v72CountsManifest), [
    '21.2M organizations',
    '309.8K public people',
    '5.9M connections',
  ]);
});

test('classifyRowGroupForKeys handles multi-col partial stats, UTF-8 byte order, legacy signed stats, and BigInt null_count', () => {
  const makeRg = (
    numRows: bigint,
    cols: Array<{ name: string; stats?: Record<string, unknown> }>
  ): RowGroup =>
    ({
      num_rows: numRows,
      total_byte_size: BigInt(1024),
      columns: cols.map((c) => ({
        file_offset: BigInt(0),
        meta_data: {
          path_in_schema: [c.name],
          total_compressed_size: BigInt(256),
          statistics: c.stats,
        },
      })),
    }) as unknown as RowGroup;

  const partialStatsRg = makeRg(BigInt(100), [
    { name: 'org_id', stats: { min_value: 'org:a', max_value: 'org:b', null_count: BigInt(0) } },
    { name: 'entity_id', stats: { null_count: BigInt(0) } },
  ]);
  assert.equal(
    classifyRowGroupForKeys(partialStatsRg, new Set(['org_id', 'entity_id']), ['org:z']),
    'unprunable'
  );

  const nullSecondColRg = makeRg(BigInt(100), [
    { name: 'org_id', stats: { min_value: 'org:a', max_value: 'org:b', null_count: BigInt(0) } },
    { name: 'entity_id', stats: { null_count: BigInt(100) } },
  ]);
  assert.equal(
    classifyRowGroupForKeys(nullSecondColRg, new Set(['org_id', 'entity_id']), ['org:z']),
    'skip'
  );

  const unicodeRg = makeRg(BigInt(10), [
    { name: 'org_id', stats: { min_value: '\uE000', max_value: '\u{10FFFF}', null_count: BigInt(0) } },
  ]);
  assert.equal(classifyRowGroupForKeys(unicodeRg, new Set(['org_id']), ['\u{10000}']), 'match');

  const legacyNonAsciiRg = makeRg(BigInt(10), [
    { name: 'org_id', stats: { min: '\u00E9', max: '\u00FF', null_count: BigInt(0) } },
  ]);
  assert.equal(classifyRowGroupForKeys(legacyNonAsciiRg, new Set(['org_id']), ['org:a']), 'unprunable');

  const legacyAsciiRg = makeRg(BigInt(10), [
    { name: 'org_id', stats: { min: 'org:a', max: 'org:c', null_count: BigInt(0) } },
  ]);
  assert.equal(classifyRowGroupForKeys(legacyAsciiRg, new Set(['org_id']), ['org:b']), 'match');
  assert.equal(classifyRowGroupForKeys(legacyAsciiRg, new Set(['org_id']), ['org:z']), 'skip');
  assert.equal(classifyRowGroupForKeys(legacyAsciiRg, new Set(['org_id']), ['']), 'skip');
  const emptyMaxRg = makeRg(BigInt(10), [
    { name: 'org_id', stats: { min_value: '', max_value: '', null_count: BigInt(0) } },
  ]);
  assert.equal(classifyRowGroupForKeys(emptyMaxRg, new Set(['org_id']), ['org:a']), 'skip');
});

test('readPublishableTableRows and live-Parquet fallback enforce fail-closed re-throw, ownership-scoped derived verification, oversized incoming warnings, and per-predicate Ego labels', async (t) => {
  const realFetch = globalThis.fetch;
  forgetSiteFiles();
  globalThis.fetch = (async () => new Response('', { status: 404 })) as typeof fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
    forgetSiteFiles();
  });

  const manifest = parsePublicationV2(buildValidManifest(), MANIFEST_URL);
  const urlMap = new Map<string, Buffer>();
  for (const [name, table] of Object.entries(manifest.tables)) {
    urlMap.set(table.parts[0].url, fixtures[name].buf);
  }
  urlMap.set(manifest.derivedTables!.ultimate_controllers!.url, fixtures.derived_ultimate_controllers.buf);

  const makeRangeFetch = (override?: (url: string, rangeHdr?: string) => Response | Promise<Response>) =>
    (async (url: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = String(url);
      const hdrs = init?.headers as Record<string, string> | undefined;
      const rh = hdrs?.Range ?? hdrs?.range;
      if (override) {
        const custom = await override(urlStr, rh);
        if (custom) return custom;
      }
      const buf = urlMap.get(urlStr);
      if (!buf) return new Response('404', { status: 404 });
      if (rh) {
        const m = /^bytes=(\d+)-(\d+)$/.exec(rh);
        const start = Number(m![1]);
        const end = Math.min(buf.byteLength - 1, Number(m![2]));
        const slice = buf.subarray(start, end + 1);
        return new Response(new Uint8Array(slice), {
          status: 206,
          headers: {
            'Content-Length': String(slice.byteLength),
            'Content-Range': `bytes ${start}-${end}/${buf.byteLength}`,
          },
        });
      }
      return new Response(new Uint8Array(buf), {
        status: 200,
        headers: { 'Content-Length': String(buf.byteLength) },
      });
    }) as typeof fetch;

  // 1. Column projection union: requesting only ['canonical_name'] unions key col & 'audience'
  const projected = await readPublishableTableRows(manifest, 'organizations', {
    fetchImpl: makeRangeFetch(),
    maxParquetBytes: 512,
    columns: ['canonical_name'],
    keyLookup: { columns: ['org_id'], values: new Set(['org:acme_corp']) },
  });
  assert.equal(projected.length, 1);
  assert.equal(projected[0].canonical_name, 'Acme Corporation');
  assert.equal(projected[0].audience, 'publishable');

  // 2. Fail-closed re-throw on redirect, Content-Range mismatch, num_rows mismatch, and AbortError
  await assert.rejects(
    readPublishableTableRows(manifest, 'organizations', {
      fetchImpl: (async () =>
        new Response(null, { status: 302, headers: { Location: 'https://evil.example/' } })) as typeof fetch,
      maxParquetBytes: 512,
      keyLookup: { columns: ['org_id'], values: new Set(['org:acme_corp']) },
    }),
    /redirects are refused/
  );
  await assert.rejects(
    readPublishableTableRows(manifest, 'organizations', {
      fetchImpl: (async () =>
        new Response(new Uint8Array(16), {
          status: 206,
          headers: { 'Content-Length': '16', 'Content-Range': 'bytes 0-15/999999' },
        })) as typeof fetch,
      maxParquetBytes: 512,
      keyLookup: { columns: ['org_id'], values: new Set(['org:acme_corp']) },
    }),
    /disagreed with pinned bytes/
  );
  const badRowManifest = parsePublicationV2(buildValidManifest(), MANIFEST_URL);
  badRowManifest.tables.organizations.parts[0] = {
    ...badRowManifest.tables.organizations.parts[0],
    rows: badRowManifest.tables.organizations.parts[0].rows + 1,
  };
  await assert.rejects(
    readPublishableTableRows(badRowManifest, 'organizations', {
      fetchImpl: makeRangeFetch(),
      maxParquetBytes: 512,
      keyLookup: { columns: ['org_id'], values: new Set(['org:acme_corp']) },
    }),
    /row count mismatch/
  );
  const ac = new AbortController();
  ac.abort(new DOMException('Cancelled', 'AbortError'));
  await assert.rejects(
    readPublishableTableRows(manifest, 'organizations', {
      fetchImpl: makeRangeFetch(),
      maxParquetBytes: 512,
      signal: ac.signal,
      keyLookup: { columns: ['org_id'], values: new Set(['org:acme_corp']) },
    }),
    /Abort|Cancelled/
  );

  // 3. Expected Range fallback (HTTP 416) degrades cleanly with warning
  const fallbackWarnings: string[] = [];
  const fallbackRows = await readPublishableTableRows(manifest, 'organizations', {
    fetchImpl: (async () => new Response('range not satisfiable', { status: 416 })) as typeof fetch,
    maxParquetBytes: 512,
    keyLookup: { columns: ['org_id'], values: new Set(['org:acme_corp']) },
    warnings: fallbackWarnings,
  });
  assert.equal(fallbackRows.length, 0);
  assert.equal(fallbackWarnings.length, 1);

  // 4. Multi-row-group skipping vs matching, 'too_large' cap, and audience === 'publishable' exclusion
  const rangeOrg = rangeFixtures.organizations;
  const rangeRel = rangeFixtures.projected_relationships;
  const rangeDuc = rangeFixtures.derived_ultimate_controllers;
  const rangeOrgUrl = `${ORIGIN}/spicyentities/releases/seed-v72/organizations/part-range.parquet`;
  const rangeRelUrl = `${ORIGIN}/spicyentities/releases/seed-v72/projected_relationships/part-range.parquet`;
  const rangeDucUrl = `${ORIGIN}/spicyentities/releases/seed-v72/derived_ultimate_controllers.parquet`;

  const rangeManifest = parsePublicationV2(
    buildValidManifest({
      tables: {
        organizations: {
          audience: 'publishable',
          rows: rangeOrg.rows,
          bytes: rangeOrg.bytes,
          partitionKeys: [],
          parts: [
            {
              partId: 'part-range',
              path: 'releases/seed-v72/organizations/part-range.parquet',
              url: rangeOrgUrl,
              sha256: rangeOrg.sha256,
              bytes: rangeOrg.bytes,
              rows: rangeOrg.rows,
              partitionValues: {},
            },
          ],
        },
        projected_relationships: {
          audience: 'publishable',
          rows: rangeRel.rows,
          bytes: rangeRel.bytes,
          partitionKeys: [],
          parts: [
            {
              partId: 'part-range',
              path: 'releases/seed-v72/projected_relationships/part-range.parquet',
              url: rangeRelUrl,
              sha256: rangeRel.sha256,
              bytes: rangeRel.bytes,
              rows: rangeRel.rows,
              partitionValues: {},
            },
          ],
        },
      },
      derivedTables: {
        audience: 'publishable',
        ultimate_controllers: {
          assertionBasis: 'derived',
          methodVersion: 'alpha-icon@v1',
          path: 'releases/seed-v72/derived_ultimate_controllers.parquet',
          url: rangeDucUrl,
          sha256: rangeDuc.sha256,
          bytes: rangeDuc.bytes,
          rows: rangeDuc.rows,
        },
      },
    }),
    MANIFEST_URL
  );
  const rangeUrlMap = new Map<string, Buffer>([
    [rangeOrgUrl, rangeOrg.buf],
    [rangeRelUrl, rangeRel.buf],
    [rangeDucUrl, rangeDuc.buf],
  ]);
  const makeRangeFixtureFetch = (override?: (url: string, rh?: string) => Response | undefined) =>
    (async (url: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = String(url);
      const hdrs = init?.headers as Record<string, string> | undefined;
      const rh = hdrs?.Range ?? hdrs?.range;
      const custom = override?.(urlStr, rh);
      if (custom) return custom;
      const buf = rangeUrlMap.get(urlStr);
      if (!buf) return new Response('404', { status: 404 });
      if (rh) {
        const m = /^bytes=(\d+)-(\d+)$/.exec(rh);
        const start = Number(m![1]);
        const end = Math.min(buf.byteLength - 1, Number(m![2]));
        const slice = buf.subarray(start, end + 1);
        return new Response(new Uint8Array(slice), {
          status: 206,
          headers: {
            'Content-Length': String(slice.byteLength),
            'Content-Range': `bytes ${start}-${end}/${buf.byteLength}`,
          },
        });
      }
      return new Response(new Uint8Array(buf), {
        status: 200,
        headers: { 'Content-Length': String(buf.byteLength) },
      });
    }) as typeof fetch;

  const onlyRg1 = await readBoundedMatchingParquetRows(
    rangeManifest.tables.organizations.parts[0],
    ORIGIN,
    {
      fetchImpl: makeRangeFixtureFetch(),
      keyLookup: { columns: ['org_id'], values: new Set(['org:zz_ultimate']) },
      maxMatchingRowGroups: 1,
    }
  );
  assert.equal(onlyRg1.status, 'ok');
  assert.equal(onlyRg1.rows.length, 1);
  assert.equal(onlyRg1.rows[0].canonical_name, 'Zeta Ultimate Holdings');

  const tooManyGroups = await readBoundedMatchingParquetRows(
    rangeManifest.tables.organizations.parts[0],
    ORIGIN,
    {
      fetchImpl: makeRangeFixtureFetch(),
      keyLookup: { columns: ['org_id'], values: new Set(['org:acme_corp', 'org:zz_ultimate']) },
      maxMatchingRowGroups: 1,
    }
  );
  assert.equal(tooManyGroups.status, 'too_large');

  const hiddenOrgRows = await readPublishableTableRows(rangeManifest, 'organizations', {
    fetchImpl: makeRangeFixtureFetch(),
    maxParquetBytes: 6000,
    keyLookup: { columns: ['org_id'], values: new Set(['org:private_hidden']) },
  });
  assert.equal(hiddenOrgRows.length, 0);

  // 5. Full loadEntityDossier live-Parquet fallback with oversized orgs + projected_relationships
  const multiHopDossier = await loadEntityDossier(rangeManifest, 'org:acme_corp', {
    fetchImpl: makeRangeFixtureFetch(),
    maxParquetBytes: 6000,
  });
  assert.equal(multiHopDossier.found, true);
  assert.equal(multiHopDossier.warnings.length, 0, JSON.stringify(multiHopDossier.warnings));
  assert.equal(multiHopDossier.derivedUltimateController?.ultimateControllerEntityId, 'org:zz_ultimate');
  assert.equal(multiHopDossier.derivedUltimateController?.ultimateControllerName, 'Zeta Ultimate Holdings');
  assert.deepEqual(multiHopDossier.derivedUltimateController?.conduitEntityIds, ['org:holding_shell']);
  assert.equal(multiHopDossier.derivedUltimateController?.conduitNames['org:holding_shell'], 'Acme Holding Shell LLC');
  assert.equal(multiHopDossier.relationships.grants!.length, 1);
  assert.equal(multiHopDossier.relationships.grants![0].direction, 'incoming');
  assert.equal(multiHopDossier.relationships.grants![0].counterpartyName, 'Civic Grant Foundation');
  assert.equal(multiHopDossier.ownershipTree.parents.length, 1);
  assert.equal(multiHopDossier.ownershipTree.parents[0].entityId, 'org:holding_shell');

  // 5b. When incoming object_entity_id Range lookup fails (416), outgoing edges still load + explicit warning
  // Count Parquet footer/tail opens (ending at the final byte) rather than raw Range calls:
  // row-group chunk reads inside the outgoing lookup can issue extra Range calls before the
  // incoming lookup opens the shard (e.g. shards > 64 KiB initialFetchSize or hyparquet < 1.35.2).
  let relFooterOpens = 0;
  const tailEndSuffix = `-${rangeRel.bytes - 1}`;
  const incomingFailFetch = makeRangeFixtureFetch((urlStr, rh) => {
    if (urlStr === rangeRelUrl && rh && rh.endsWith(tailEndSuffix)) {
      relFooterOpens++;
      if (relFooterOpens === 2) return new Response('range not satisfiable', { status: 416 });
    }
    return undefined;
  });
  const partialRelDossier = await loadEntityDossier(rangeManifest, 'org:acme_corp', {
    fetchImpl: incomingFailFetch,
    maxParquetBytes: 6000,
  });
  assert.ok(relFooterOpens >= 2, `Expected >= 2 projected_relationships footer opens, got ${relFooterOpens}`);
  assert.equal(partialRelDossier.found, true);
  assert.equal(partialRelDossier.ownershipTree.parents.length, 1);
  assert.equal(partialRelDossier.relationships.grants, undefined);
  assert.ok(
    partialRelDossier.warnings.some((w) => /loaded outgoing connections only; incoming connections exceed/i.test(w)),
    `Expected explicit incoming-omitted warning, got: ${JSON.stringify(partialRelDossier.warnings)}`
  );

  // 5c. When oversized projected_relationships fails all Range reads (416 or transient 503), derived controller omits cleanly with warning
  for (const status of [416, 503]) {
    const relBlockedFetch = makeRangeFixtureFetch((urlStr, rh) => {
      if (urlStr === rangeRelUrl && rh) return new Response('unavailable', { status });
      return undefined;
    });
    const omittedDucDossier = await loadEntityDossier(rangeManifest, 'org:acme_corp', {
      fetchImpl: relBlockedFetch,
      maxParquetBytes: 6000,
    });
    assert.equal(omittedDucDossier.found, true);
    assert.equal(omittedDucDossier.derivedUltimateController, null);
    assert.ok(
      omittedDucDossier.warnings.some((w) => /Computed ultimate controller omitted/i.test(w)),
      `Expected derived-controller omission warning on HTTP ${status}, got: ${JSON.stringify(omittedDucDossier.warnings)}`
    );
  }

  // 5c-2. Transient HTTP 503 on Range-backed entity_identifiers degrades via orWarn without crashing dossier;
  //       whereas 206 Content-Range mismatch and 302 redirect still fail closed through loadEntityDossier
  const idPartUrl = manifest.tables.entity_identifiers.parts[0].url;
  const id503Dossier = await loadEntityDossier(manifest, 'org:acme_corp', {
    maxParquetBytes: 1,
    fetchImpl: makeRangeFetch((urlStr, rh) => {
      if (urlStr === idPartUrl && rh) return new Response('service unavailable', { status: 503 });
      return undefined as unknown as Response;
    }),
  });
  assert.equal(id503Dossier.found, true);
  assert.ok(id503Dossier.warnings.includes('ID numbers'), JSON.stringify(id503Dossier.warnings));
  assert.deepEqual(id503Dossier.crosswalk, []);

  await assert.rejects(
    loadEntityDossier(manifest, 'org:acme_corp', {
      maxParquetBytes: 1,
      fetchImpl: makeRangeFetch((urlStr, rh) => {
        if (urlStr === idPartUrl && rh) {
          return new Response(new Uint8Array(16), {
            status: 206,
            headers: { 'Content-Length': '16', 'Content-Range': 'bytes 0-15/999999' },
          });
        }
        return undefined as unknown as Response;
      }),
    }),
    /disagreed with pinned bytes/
  );
  await assert.rejects(
    loadEntityDossier(manifest, 'org:acme_corp', {
      maxParquetBytes: 1,
      fetchImpl: makeRangeFetch((urlStr, rh) => {
        if (urlStr === idPartUrl && rh) {
          return new Response(null, { status: 302, headers: { Location: 'https://evil.example/' } });
        }
        return undefined as unknown as Response;
      }),
    }),
    /redirects are refused/
  );
  // Non-publishable derived_ultimate_controllers row still fails closed even through orWarn
  const ducBadAud = fixtures.duc_bad_controller;
  const badAudManifest = parsePublicationV2(
    buildValidManifest({
      derivedTables: {
        audience: 'publishable',
        ultimate_controllers: {
          assertionBasis: 'derived',
          methodVersion: 'alpha-icon@v1',
          path: 'releases/seed-v71/derived_ultimate_controllers.parquet',
          url: `${ORIGIN}/spicyentities/releases/seed-v71/derived_ultimate_controllers.parquet`,
          sha256: ducBadAud.sha256,
          bytes: ducBadAud.bytes,
          rows: ducBadAud.rows,
        },
      },
    }),
    MANIFEST_URL
  );
  await assert.rejects(
    loadEntityDossier(badAudManifest, 'org:acme_corp', {
      fetchImpl: makeRangeFetch((urlStr) =>
        urlStr === badAudManifest.derivedTables!.ultimate_controllers!.url
          ? new Response(new Uint8Array(ducBadAud.buf), {
              status: 200,
              headers: { 'Content-Length': String(ducBadAud.bytes) },
            })
          : (undefined as unknown as Response)
      ),
    }),
    /org:internal_only/
  );
  assert.throws(
    () => parseDerivedUltimateControllerRow({ assertion_basis: 'derived', audience: 'internal_evidence_only' }, 'org:acme_corp'),
    (err: unknown) => err instanceof Error && 'code' in err && (err as { code: string }).code === 'security'
  );
  assert.throws(
    () => parseDerivedUltimateControllerRow({ assertion_basis: 'primary', audience: 'publishable' }, 'org:acme_corp'),
    (err: unknown) => err instanceof Error && 'code' in err && (err as { code: string }).code === 'integrity'
  );

  // 5c-3. P2: readPublishableTableRows always unions 'audience' even for tables outside AUDIENCE_REQUIRED_TABLES
  const extraAudManifest = parsePublicationV2(
    buildValidManifest({
      tables: {
        ...buildValidManifest().tables,
        entity_lifecycle_events: {
          ...buildValidManifest().tables.organizations,
          parts: [
            {
              ...buildValidManifest().tables.organizations.parts[0],
              url: manifest.tables.organizations.parts[0].url,
            },
          ],
        },
      },
    }),
    MANIFEST_URL
  );
  const nonReqRows = await readPublishableTableRows(extraAudManifest, 'entity_lifecycle_events', {
    fetchImpl: makeRangeFetch(),
    columns: ['canonical_name'],
  });
  assert.ok(nonReqRows.length > 0);
  assert.equal(nonReqRows.every((r) => r.audience === 'publishable'), true);

  // 5d. NIT 1: An unrelated oversized granted_to partition failing 416 must NOT mask a missing ownership supporting key
  const badDuc = fixtures.duc_bad_rel;
  const nit1GrantUrl = `${ORIGIN}/spicyentities/releases/seed-v72/projected_relationships/relationship_type=granted_to/part-big.parquet`;
  const nit1OwnUrl = `${ORIGIN}/spicyentities/releases/seed-v72/projected_relationships/relationship_type=subsidiary_of/part-small.parquet`;
  const nit1Manifest = parsePublicationV2(
    buildValidManifest({
      tables: {
        organizations: buildValidManifest().tables.organizations,
        projected_relationships: {
          audience: 'publishable',
          rows: fixtures.projected_relationships.rows + rangeRel.rows,
          bytes: fixtures.projected_relationships.bytes + rangeRel.bytes,
          partitionKeys: ['relationship_type'],
          parts: [
            {
              partId: 'relationship_type=subsidiary_of',
              path: 'releases/seed-v72/projected_relationships/relationship_type=subsidiary_of/part-small.parquet',
              url: nit1OwnUrl,
              sha256: fixtures.projected_relationships.sha256,
              bytes: fixtures.projected_relationships.bytes,
              rows: fixtures.projected_relationships.rows,
              partitionValues: { relationship_type: 'subsidiary_of' },
            },
            {
              partId: 'relationship_type=granted_to',
              path: 'releases/seed-v72/projected_relationships/relationship_type=granted_to/part-big.parquet',
              url: nit1GrantUrl,
              sha256: rangeRel.sha256,
              bytes: rangeRel.bytes,
              rows: rangeRel.rows,
              partitionValues: { relationship_type: 'granted_to' },
            },
          ],
        },
      },
      derivedTables: {
        audience: 'publishable',
        ultimate_controllers: {
          assertionBasis: 'derived',
          methodVersion: 'alpha-icon@v1',
          path: 'releases/seed-v72/derived_ultimate_controllers.parquet',
          url: rangeDucUrl,
          sha256: badDuc.sha256,
          bytes: badDuc.bytes,
          rows: badDuc.rows,
        },
      },
    }),
    MANIFEST_URL
  );
  assert.ok(rangeRel.bytes > Math.max(fixtures.organizations.bytes, fixtures.projected_relationships.bytes, badDuc.bytes));
  await assert.rejects(
    loadEntityDossier(nit1Manifest, 'org:acme_corp', {
      maxParquetBytes: Math.max(fixtures.organizations.bytes, fixtures.projected_relationships.bytes, badDuc.bytes),
      fetchImpl: (async (url: RequestInfo | URL) => {
        const u = String(url);
        if (u === nit1GrantUrl) return new Response('range not satisfiable', { status: 416 });
        if (u === nit1OwnUrl) return new Response(new Uint8Array(fixtures.projected_relationships.buf), { status: 200 });
        if (u === rangeDucUrl) return new Response(new Uint8Array(badDuc.buf), { status: 200 });
        if (u === nit1Manifest.tables.organizations.parts[0].url) {
          return new Response(new Uint8Array(fixtures.organizations.buf), { status: 200 });
        }
        return new Response('404', { status: 404 });
      }) as typeof fetch,
    }),
    /rk_internal_edge/
  );

  // 5d-2. NIT 2: cappedMissingOrgIds deduplicates repeated counterparties beyond the hydration cap
  const partitioned = partitionMissingOrgIds(
    ['org:a', 'org:b', 'org:a', 'org:c', 'org:c', 'org:d', 'org:c'],
    2
  );
  assert.deepEqual([...partitioned.toHydrate], ['org:a', 'org:b']);
  assert.deepEqual([...partitioned.capped], ['org:c', 'org:d']);

  // 5e. Per-type episode partition scoping in loadReceiptsByKeys skips untouched partitions
  const epBuf = fixtures.relationship_episodes.buf;
  const epSubUrl = `${ORIGIN}/spicyentities/releases/seed-v72/relationship_episodes/relationship_type=subsidiary_of/part-0.parquet`;
  const epGrantUrl = `${ORIGIN}/spicyentities/releases/seed-v72/relationship_episodes/relationship_type=granted_to/part-0.parquet`;
  const epManifest = parsePublicationV2(
    buildValidManifest({
      tables: {
        ...buildValidManifest().tables,
        relationship_episodes: {
          audience: 'publishable',
          rows: fixtures.relationship_episodes.rows * 2,
          bytes: epBuf.byteLength * 2,
          partitionKeys: ['relationship_type'],
          parts: [
            {
              partId: 'relationship_type=subsidiary_of',
              path: 'releases/seed-v72/relationship_episodes/relationship_type=subsidiary_of/part-0.parquet',
              url: epSubUrl,
              sha256: fixtures.relationship_episodes.sha256,
              bytes: epBuf.byteLength,
              rows: fixtures.relationship_episodes.rows,
              partitionValues: { relationship_type: 'subsidiary_of' },
            },
            {
              partId: 'relationship_type=granted_to',
              path: 'releases/seed-v72/relationship_episodes/relationship_type=granted_to/part-0.parquet',
              url: epGrantUrl,
              sha256: fixtures.relationship_episodes.sha256,
              bytes: epBuf.byteLength,
              rows: fixtures.relationship_episodes.rows,
              partitionValues: { relationship_type: 'granted_to' },
            },
          ],
        },
      },
    }),
    MANIFEST_URL
  );
  const fetchedEpUrls: string[] = [];
  await loadReceiptsByKeys(epManifest, ['subsidiary_of|rk_own_1'], {
    fetchImpl: (async (url: RequestInfo | URL) => {
      fetchedEpUrls.push(String(url));
      return new Response(new Uint8Array(epBuf), {
        status: 200,
        headers: { 'Content-Length': String(epBuf.byteLength) },
      });
    }) as typeof fetch,
  });
  assert.deepEqual(fetchedEpUrls, [epSubUrl]);

  // 6. EgoNetworkPanel renders per-predicate direction cleanly when nb.direction === 'both'
  const mixedEgoHtml = renderToStaticMarkup(
    React.createElement(EgoNetworkPanel, {
      manifest: null,
      entityId: 'org:center',
      includeAssumedOpen: false,
      initialEgoNetwork: {
        found: true,
        centerEntityId: 'org:center',
        centerName: 'Center Org',
        centerKind: 'organization',
        totalDirectNeighbors: 1,
        hubCap: 250,
        hubNeighborsSkippedForShared: 0,
        sharedPeersTruncated: false,
        mode: 'strict_links',
        relationshipFamilies: [],
        elapsedMs: 0.5,
        clusters: [
          {
            group: 'grants',
            totalCount: 1,
            neighbors: [
              {
                entityId: 'org:peer',
                canonicalName: 'Peer Org',
                entityKind: 'organization',
                isTier2Ref: false,
                relationshipTypes: ['granted_to', 'lobbied_agency'],
                relationshipDirections: { granted_to: 'outgoing', lobbied_agency: 'incoming' },
                groups: ['grants', 'lobbying_domestic'],
                direction: 'both',
                degree: 3,
                assumedOpenOnly: false,
              },
            ],
          },
        ],
        sharedPeers: [],
      },
    })
  );
  assert.match(mixedEgoHtml, /Awarded grant to, Lobbied by/);
  assert.doesNotMatch(mixedEgoHtml, /Lobbied federal agency/);
});

test('v73 manifest graphArtifacts.active, grants_payments shard, 12 new predicate labels, and bounded/spilled entityConnections parity', async (t) => {
  const validPin = (relPath: string, bytes = 1024, rows = 10) => ({
    path: relPath,
    url: `${ORIGIN}/spicyentities/${relPath}`,
    sha256: 'c'.repeat(64),
    bytes,
    rows,
  });

  // 1. Optional graphArtifacts.active + grants_payments family shard parse cleanly and fail closed on unsafe inputs
  const withActive = parsePublicationV2(
    {
      ...buildValidManifest(),
      graphArtifacts: {
        audience: 'publishable',
        topology: validPin('releases/seed-v73/graph_topology.parquet', 30_000_000, 5_900_000),
        nodes: validPin('releases/seed-v73/graph_nodes.parquet', 100_000_000, 3_400_000),
        active: {
          topology: validPin('releases/seed-v73/graph/graph_topology_active.parquet', 3_344_957, 674_125),
          nodes: validPin('releases/seed-v73/graph/graph_nodes_active.parquet', 11_597_251, 504_373),
        },
        familyShards: {
          grants_payments: validPin('releases/seed-v73/graph/graph_topology_grants_payments.parquet', 8_200_000, 2_450_000),
        },
      },
    },
    MANIFEST_URL
  );
  assert.equal(withActive.graphArtifacts?.active?.nodes.rows, 504_373);
  assert.equal(withActive.graphArtifacts?.active?.topology.rows, 674_125);
  assert.equal(withActive.graphArtifacts?.familyShards.grants_payments?.family, 'grants_payments');

  const withoutActive = parsePublicationV2(
    {
      ...buildValidManifest(),
      graphArtifacts: {
        audience: 'publishable',
        topology: validPin('releases/seed-v72/graph_topology.parquet'),
        nodes: validPin('releases/seed-v72/graph_nodes.parquet'),
      },
    },
    MANIFEST_URL
  );
  assert.equal(withoutActive.graphArtifacts?.active, undefined);

  assert.throws(
    () =>
      parsePublicationV2(
        {
          ...buildValidManifest(),
          graphArtifacts: {
            audience: 'publishable',
            topology: validPin('releases/seed-v73/graph_topology.parquet'),
            nodes: validPin('releases/seed-v73/graph_nodes.parquet'),
            active: {
              topology: { ...validPin('releases/seed-v73/graph_topology_active.parquet'), path: '../escape.parquet' },
              nodes: validPin('releases/seed-v73/graph_nodes_active.parquet'),
            },
          },
        },
        MANIFEST_URL
      ),
    /invalid path segment|unsafe relative path/
  );

  assert.throws(
    () =>
      parsePublicationV2(
        {
          ...buildValidManifest(),
          graphArtifacts: {
            audience: 'publishable',
            topology: validPin('releases/seed-v73/graph_topology.parquet'),
            nodes: validPin('releases/seed-v73/graph_nodes.parquet'),
            active: {
              topology: validPin('releases/seed-v73/graph_topology_active.parquet'),
              nodes: { ...validPin('releases/seed-v73/graph_nodes_active.parquet'), url: 'https://evil.example/nodes.parquet' },
            },
          },
        },
        MANIFEST_URL
      ),
    /cross-origin/
  );

  assert.throws(
    () =>
      parsePublicationV2(
        {
          ...buildValidManifest(),
          graphArtifacts: {
            audience: 'publishable',
            topology: validPin('releases/seed-v73/graph_topology.parquet'),
            nodes: validPin('releases/seed-v73/graph_nodes.parquet'),
            active: {
              audience: 'internal_evidence_only',
              topology: validPin('releases/seed-v73/graph_topology_active.parquet'),
              nodes: validPin('releases/seed-v73/graph_nodes_active.parquet'),
            },
          },
        },
        MANIFEST_URL
      ),
    /privacy refusal/
  );

  assert.throws(
    () =>
      parsePublicationV2(
        {
          ...buildValidManifest(),
          graphArtifacts: {
            audience: 'publishable',
            topology: validPin('releases/seed-v73/graph_topology.parquet'),
            nodes: validPin('releases/seed-v73/graph_nodes.parquet'),
            active: {
              audience: 'publishable',
              topology: validPin('releases/seed-v73/graph_topology_active.parquet'),
              nodes: validPin('releases/seed-v73/graph_nodes_active.parquet'),
              unexpectedExtra: true,
            },
          },
        },
        MANIFEST_URL
      ),
    /Disallowed graphArtifacts\.active key "unexpectedExtra"/
  );

  // 2. All 12 new v73 predicates have plain directional and neutral labels
  const v73Labels: Array<[string, string, string, string]> = [
    ['bank_holding_subsidiary_of', 'Bank holding company', 'Subsidiary bank', 'Owned by bank holding company'],
    ['telecom_holding_subsidiary_of', 'Telecom parent company', 'Telecom subsidiary', 'Owned by telecom parent'],
    ['broadcast_licensee_of', 'Broadcast station licensed', 'Broadcast licensee', 'Broadcast licensee of'],
    ['nuclear_licensee_of', 'Nuclear plant licensed', 'Nuclear plant licensee', 'Nuclear licensee of'],
    ['utility_interlock_director_of', 'Interlocking utility board seat', 'Interlocking utility director', 'Interlocking utility director of'],
    ['fed_reserve_director_of', 'Federal Reserve board seat', 'Federal Reserve director', 'Federal Reserve director of'],
    ['university_president_of', 'University led as president', 'University president', 'University president of'],
    ['audited_by', 'Audited by', 'Audit client', 'Audited by'],
    ['plan_service_provider_for', 'Benefit plan served', 'Benefit plan service provider', 'Benefit plan service provider for'],
    ['union_persuader_for', 'Employer client (labor consultant)', 'Hired labor consultant', 'Labor consultant for'],
    ['faca_committee_member_of', 'Federal advisory committee served on', 'Federal advisory committee member', 'Federal advisory committee member of'],
    ['enforcement_action_against', 'Enforcement action against', 'Subject of enforcement action by', 'Enforcement action against'],
  ];
  for (const [pred, subj, obj, neutral] of v73Labels) {
    assert.equal(formatEntityRelLabel(pred, 'subject'), subj, `${pred} subject`);
    assert.equal(formatEntityRelLabel(pred, 'object'), obj, `${pred} object`);
    assert.equal(formatEntityRelLabel(pred), neutral, `${pred} neutral`);
  }

  // 3. P1-2: Bounded Top-K createConnectionTable handles high-degree grant hub without giant Int32Arrays
  const hubNames = new Map<string, string>([['org:grant_hub', 'Grant Hub']]);
  for (let i = 0; i < 400; i++) hubNames.set(`org:rec_${i}`, `Recipient ${String(i).padStart(4, '0')}`);
  const boundedTable = createConnectionTable(hubNames);
  for (let i = 399; i >= 0; i--) {
    boundedTable.addConnection({
      relationship_type: 'granted_to',
      subject_entity_id: 'org:grant_hub',
      object_entity_id: `org:rec_${i}`,
      is_current: true,
      role_detail: `$${i * 100} unique grant purpose`,
      audience: 'publishable',
    });
  }
  serveFiles(t, new Map(boundedTable.connectionFiles('r1')));
  const hubGroup = (await loadFiledEntity('org:grant_hub')).entity!.groups[0];
  assert.deepEqual(hubGroup.counts, [0, 400, 0, 0]);
  assert.equal(hubGroup.rows.length, MOST_CONNECTIONS_FILED);
  assert.equal(hubGroup.rows[0].otherName, 'Recipient 0000');
  assert.equal(hubGroup.rows[MOST_CONNECTIONS_FILED - 1].otherName, 'Recipient 0059');
  // Verify grantee #0 (kept in hub's Top-60) and grantee #350 (evicted from hub's Top-60) both resolve cleanly via places/packed
  const rec0 = (await loadFiledEntity('org:rec_0')).entity!.groups[0].rows[0];
  const rec350 = (await loadFiledEntity('org:rec_350')).entity!.groups[0].rows[0];
  assert.equal(rec0.otherName, 'Grant Hub');
  assert.equal(rec350.otherName, 'Grant Hub');
  assert.equal(rec350.detail, '$35000 unique grant purpose');

  // 4. P1-2: Bucket-spilled streaming fileConnections produces 100% identical pages to in-memory bounded mode
  const manifest = parsePublicationV2(buildValidManifest(), MANIFEST_URL);
  const urlMap = new Map<string, Buffer>();
  for (const [name, table] of Object.entries(manifest.tables)) {
    urlMap.set(table.parts[0].url, fixtures[name].buf);
  }
  urlMap.set(manifest.derivedTables!.ultimate_controllers!.url, fixtures.derived_ultimate_controllers.buf);
  const mockFetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
    const body = urlMap.get(String(url));
    if (!body) return new Response('not found', { status: 404 });
    const rh = (init?.headers as Record<string, string> | undefined)?.Range;
    if (rh) {
      const m = /^bytes=(\d+)-(\d+)$/.exec(rh);
      const start = Number(m![1]);
      const end = Math.min(body.byteLength - 1, Number(m![2]));
      const slice = body.subarray(start, end + 1);
      return new Response(new Uint8Array(slice), {
        status: 206,
        headers: { 'Content-Length': String(slice.byteLength), 'Content-Range': `bytes ${start}-${end}/${body.byteLength}` },
      });
    }
    return new Response(new Uint8Array(body), { status: 200, headers: { 'Content-Length': String(body.byteLength) } });
  }) as typeof fetch;

  const pubNames = new Map<string, string>();
  for (const [table, idColumn] of [['organizations', 'org_id'], ['people', 'person_id']]) {
    for (const part of manifest.tables[table].parts) {
      for (const row of (await readVerifiedParquet(part, manifest.origin, { fetchImpl: mockFetch })).rows) {
        if (row.audience === 'publishable') pubNames.set(String(row[idColumn]), String(row.canonical_name));
      }
    }
  }
  const listSpillTmpDirs = () =>
    readdirSync(os.tmpdir()).filter((entry) => entry.startsWith('spicydash-entity-conn-'));
  const spillDirsBefore = new Set(listSpillTmpDirs());

  const inMemPages = new Map<string, unknown>();
  const spilledPages = new Map<string, unknown>();
  await fileConnections({ addPage: async (n, c) => void inMemPages.set(n, c) }, manifest, pubNames, {
    fetchImpl: mockFetch,
    spillThresholdRows: 10_000_000,
  });
  await fileConnections({ addPage: async (n, c) => void spilledPages.set(n, c) }, manifest, pubNames, {
    fetchImpl: mockFetch,
    spillThresholdRows: 0,
    spillBuckets: 4,
  });
  assert.deepEqual([...spilledPages.keys()].sort(), [...inMemPages.keys()].sort());
  for (const [pageName, expected] of inMemPages) {
    assert.deepEqual(spilledPages.get(pageName), expected, `Spilled mismatch on ${pageName}`);
  }
  assert.deepEqual(
    listSpillTmpDirs().filter((d) => !spillDirsBefore.has(d)),
    [],
    'Spilled fileConnections must remove its temporary directory on completion'
  );

  // 4b. Spilled mode also fails closed on invalid derived controller before emitting any pages
  const badDuc = fixtures.duc_bad_rel;
  const badDucRaw = buildValidManifest();
  badDucRaw.derivedTables!.ultimate_controllers.sha256 = badDuc.sha256;
  badDucRaw.derivedTables!.ultimate_controllers.bytes = badDuc.bytes;
  badDucRaw.derivedTables!.ultimate_controllers.rows = badDuc.rows;
  const badDucManifest = parsePublicationV2(badDucRaw, MANIFEST_URL);
  const badUrlMap = new Map(urlMap);
  badUrlMap.set(badDucManifest.derivedTables!.ultimate_controllers!.url, badDuc.buf);
  const badDucFetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
    const body = badUrlMap.get(String(url));
    if (!body) return new Response('not found', { status: 404 });
    const rh = (init?.headers as Record<string, string> | undefined)?.Range;
    if (rh) {
      const m = /^bytes=(\d+)-(\d+)$/.exec(rh);
      const start = Number(m![1]);
      const end = Math.min(body.byteLength - 1, Number(m![2]));
      const slice = body.subarray(start, end + 1);
      return new Response(new Uint8Array(slice), {
        status: 206,
        headers: { 'Content-Length': String(slice.byteLength), 'Content-Range': `bytes ${start}-${end}/${body.byteLength}` },
      });
    }
    return new Response(new Uint8Array(body), { status: 200, headers: { 'Content-Length': String(body.byteLength) } });
  }) as typeof fetch;
  let pagesEmittedOnBadDuc = 0;
  await assert.rejects(
    fileConnections({ addPage: async () => void pagesEmittedOnBadDuc++ }, badDucManifest, pubNames, {
      fetchImpl: badDucFetch,
      spillThresholdRows: 0,
      spillBuckets: 4,
    }),
    /rk_internal_edge/
  );
  assert.equal(pagesEmittedOnBadDuc, 0);
  assert.deepEqual(
    listSpillTmpDirs().filter((d) => !spillDirsBefore.has(d)),
    [],
    'Spilled fileConnections must remove its temporary directory even after fail-closed rejection'
  );

  // 5. buildEntityConnectionFiles reads FULL graphArtifacts.nodes (never active-only) so historical names stay intact
  const workerNodesBuf = Buffer.from(rawFixtures.worker.nodes.b64, 'base64');
  const workerTopoBuf = Buffer.from(rawFixtures.worker.topo.b64, 'base64');
  const fullNodesUrl = `${ORIGIN}/spicyentities/releases/seed-v73/graph_nodes.parquet`;
  const activeNodesUrl = `${ORIGIN}/spicyentities/releases/seed-v73/graph/graph_nodes_active.parquet`;
  const fullManifestJson = {
    ...buildValidManifest({ derivedTables: undefined }),
    graphArtifacts: {
      audience: 'publishable',
      nodes: {
        path: 'releases/seed-v73/graph_nodes.parquet',
        url: fullNodesUrl,
        sha256: sha256(workerNodesBuf),
        bytes: workerNodesBuf.byteLength,
        rows: 3,
      },
      topology: {
        path: 'releases/seed-v73/graph_topology.parquet',
        url: `${ORIGIN}/spicyentities/releases/seed-v73/graph_topology.parquet`,
        sha256: sha256(workerTopoBuf),
        bytes: workerTopoBuf.byteLength,
        rows: 2,
      },
      active: {
        nodes: {
          path: 'releases/seed-v73/graph/graph_nodes_active.parquet',
          url: activeNodesUrl,
          sha256: 'd'.repeat(64),
          bytes: 128,
          rows: 1,
        },
        topology: {
          path: 'releases/seed-v73/graph/graph_topology_active.parquet',
          url: `${ORIGIN}/spicyentities/releases/seed-v73/graph/graph_topology_active.parquet`,
          sha256: sha256(workerTopoBuf),
          bytes: workerTopoBuf.byteLength,
          rows: 2,
        },
      },
    },
  };
  const fetchedUrls = new Set<string>();
  const fullOnlyFetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
    const u = String(url);
    fetchedUrls.add(u);
    if (u === MANIFEST_URL) {
      const text = JSON.stringify(fullManifestJson);
      return new Response(text, { status: 200, headers: { 'Content-Length': String(Buffer.byteLength(text)) } });
    }
    if (u === activeNodesUrl) {
      assert.fail('buildEntityConnectionFiles must read full graphArtifacts.nodes, never graphArtifacts.active.nodes');
    }
    const buf = u === fullNodesUrl ? workerNodesBuf : urlMap.get(u);
    if (!buf) return new Response('404', { status: 404 });
    const rh = (init?.headers as Record<string, string> | undefined)?.Range;
    if (rh) {
      const m = /^bytes=(\d+)-(\d+)$/.exec(rh);
      const start = Number(m![1]);
      const end = Math.min(buf.byteLength - 1, Number(m![2]));
      const slice = buf.subarray(start, end + 1);
      return new Response(new Uint8Array(slice), {
        status: 206,
        headers: { 'Content-Length': String(slice.byteLength), 'Content-Range': `bytes ${start}-${end}/${buf.byteLength}` },
      });
    }
    return new Response(new Uint8Array(buf), { status: 200, headers: { 'Content-Length': String(buf.byteLength) } });
  }) as typeof fetch;

  // Use a tiny projected_relationships fixture whose endpoints exist in workerNodesBuf (org:alpha -> org:omega)
  // Expect Error('None of the connections could be filed') because core fixtures use org:acme_corp, proving full nodes were read
  await assert.rejects(
    buildEntityConnectionFiles({ addPage: async () => undefined }, MANIFEST_URL, { fetchImpl: fullOnlyFetch }),
    /None of the connections could be filed/
  );
  assert.equal(fetchedUrls.has(fullNodesUrl), true);
  assert.equal(fetchedUrls.has(activeNodesUrl), false);
});

interface SchemaContractFamilyJson {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
}

interface SchemaContractPredicateJson {
  family: string;
  temporality: string;
  ownershipOrientation: string | null;
  includeInOwnershipScc: boolean;
  dossierBucket: string;
  introducedIn: string;
  deprecatedAliases?: string[];
}

interface SchemaContractJson {
  schemaVersion: string;
  relationshipFamilies: Record<string, SchemaContractFamilyJson>;
  predicates: Record<string, SchemaContractPredicateJson>;
  legacyDisplayAliases?: Array<{ name: string; family: string; dossierBucket: string }>;
  hubClasses: string[];
  conduitHubClasses: string[];
  hubClassCodes?: Record<string, number>;
  conduitHubClassLabels?: Record<string, string>;
  edgeFlags: {
    bits: Record<string, number>;
    conflictMask: number;
    reservedBit7Mask: number;
    hardNeverTraverseMask: number;
  };
  forbiddenInternalTables: string[];
  forbiddenTablePrefixes: string[];
}

const SCHEMA_FILE = 'src/spicyentities/data/schema_contract.v1.json';

/** Use the sibling's local file for development. If its clean main branch is strictly
 * behind, check the newer, already fetched schema without updating the checkout. */
function readSiblingSchema(root: string, t: TestContext): string {
  const local = () => readFileSync(path.join(root, SCHEMA_FILE), 'utf8');
  if (!existsSync(path.join(root, '.git'))) return local();
  const status = spawnSync('git', [
    '--no-optional-locks', 'status', '--porcelain=v2', '--branch', '--', SCHEMA_FILE,
  ], { cwd: root, encoding: 'utf8' });
  if (status.status !== 0) return local();
  const lines = status.stdout.trimEnd().split('\n');
  if (!lines.includes('# branch.head main') || !lines.includes('# branch.upstream origin/main') ||
      !lines.some((line) => /^# branch\.ab \+0 -[1-9]\d*$/.test(line)) ||
      lines.some((line) => !line.startsWith('# '))) return local();

  t.diagnostic('SpicyEntities main is behind with no schema edits. Checking the fetched origin/main schema.');
  return execFileSync('git', ['show', `refs/remotes/origin/main:${SCHEMA_FILE}`], { cwd: root, encoding: 'utf8' });
}

test('schema_contract.v1.json offline drift gate (and live sibling parity when available)', (t) => {
  // 1. Canonical 6 relationship families in exact display order
  assert.deepEqual(
    RELATIONSHIP_FAMILIES.map((f) => f.id),
    [
      'lobbying_fara',
      'boards_leadership',
      'ownership_control',
      'grants_payments',
      'sanctions_exclusions',
      'revolving_door_hearings',
    ]
  );

  // 2. Exact 102 canonical predicates mapped to canonical families (and zero retired holding aliases)
  const canonicalPredicateFamilies: Record<string, keyof typeof RELATIONSHIP_FAMILY_PREDICATES> = {
    affiliated_committee: 'boards_leadership',
    affiliated_exempt_org: 'ownership_control',
    affiliated_organization: 'lobbying_fara',
    appointed_by: 'revolving_door_hearings',
    appointed_to: 'revolving_door_hearings',
    audited_by: 'boards_leadership',
    authorized_committee: 'boards_leadership',
    bank_holding_subsidiary_of: 'ownership_control',
    broadcast_licensee_of: 'ownership_control',
    cms_chow_successor_of: 'ownership_control',
    cms_direct_owner_of: 'ownership_control',
    cms_indirect_owner_of: 'ownership_control',
    cms_ma_parent_of: 'ownership_control',
    cms_managing_control_of: 'boards_leadership',
    commented_on_agency: 'lobbying_fara',
    committee_member: 'revolving_door_hearings',
    connected_organization: 'boards_leadership',
    controlled_by_exempt_org: 'ownership_control',
    director_of: 'boards_leadership',
    educated_at: 'revolving_door_hearings',
    election_vendor_paid_by: 'grants_payments',
    electioneering_about_candidate: 'boards_leadership',
    employed_by: 'boards_leadership',
    enforcement_action_against: 'sanctions_exclusions',
    epa_tri_parent_of: 'ownership_control',
    excluded_by_agency: 'sanctions_exclusions',
    faca_committee_member_of: 'revolving_door_hearings',
    fara_agent_at: 'lobbying_fara',
    fara_represents_principal: 'lobbying_fara',
    fec_enforcement_respondent: 'sanctions_exclusions',
    fed_reserve_director_of: 'boards_leadership',
    fiduciary_of: 'boards_leadership',
    filed_at_fcc: 'lobbying_fara',
    fiscally_sponsored_by: 'ownership_control',
    foreign_entity_interest: 'lobbying_fara',
    former_insider_role_of: 'boards_leadership',
    former_official_of: 'revolving_door_hearings',
    gleif_direct_parent: 'ownership_control',
    gleif_fund_managed_by: 'ownership_control',
    gleif_subfund_of: 'ownership_control',
    gleif_ultimate_parent: 'ownership_control',
    granted_to: 'grants_payments',
    insider_other_role_of: 'boards_leadership',
    joint_fundraising_participant: 'boards_leadership',
    judge_of: 'revolving_door_hearings',
    law_firm_appeared_in_court: 'revolving_door_hearings',
    leadership_pac_sponsor: 'boards_leadership',
    leases_facility_from: 'revolving_door_hearings',
    linked_candidate_committee: 'boards_leadership',
    listed_affiliation_at_hearing: 'revolving_door_hearings',
    litigated_in_court: 'revolving_door_hearings',
    lobbied_agency: 'lobbying_fara',
    lobbied_bill_sponsored_by: 'lobbying_fara',
    lobbied_for: 'lobbying_fara',
    lobbies_for: 'lobbying_fara',
    lobbyist_at: 'lobbying_fara',
    lobbyist_connected_pac: 'lobbying_fara',
    lobbyist_conviction_recorded: 'lobbying_fara',
    manufactures_covered_drug: 'grants_payments',
    nonprofit_officer_or_director_of: 'boards_leadership',
    nuclear_licensee_of: 'ownership_control',
    ofac_related_to: 'sanctions_exclusions',
    officer_of: 'boards_leadership',
    oira_meeting_with: 'lobbying_fara',
    opposes_candidate: 'boards_leadership',
    paid_vendor: 'grants_payments',
    panel_colleague_of: 'revolving_door_hearings',
    pharma_payment_to_hospital: 'grants_payments',
    plan_service_provider_for: 'boards_leadership',
    political_org_director_of: 'boards_leadership',
    principal_campaign_committee: 'boards_leadership',
    protested_procurement_at: 'sanctions_exclusions',
    pudl_ex21_subsidiary_of: 'ownership_control',
    related_taxable_org: 'ownership_control',
    represented_before_fcc: 'lobbying_fara',
    represented_commenter: 'lobbying_fara',
    ror_parent_of: 'ownership_control',
    ror_successor_of: 'ownership_control',
    sec_13f_manager_of: 'boards_leadership',
    sec_adv_direct_owner_of: 'ownership_control',
    sec_adv_indirect_owner_of: 'ownership_control',
    sec_ncen_adviser_of: 'boards_leadership',
    sponsored_official_travel: 'lobbying_fara',
    state_chamber_of: 'revolving_door_hearings',
    state_charter_merged_into: 'ownership_control',
    state_corporate_manager_of: 'boards_leadership',
    state_legislator_in: 'revolving_door_hearings',
    state_lobbied_bill: 'lobbying_fara',
    canada_lobbied_institution: 'lobbying_fara',
    canada_lobbies_for: 'lobbying_fara',
    canada_lobbyist_at: 'lobbying_fara',
    state_lobbies_for: 'lobbying_fara',
    state_lobbyist_at: 'lobbying_fara',
    state_official_dual_employment: 'revolving_door_hearings',
    supports_candidate: 'boards_leadership',
    telecom_holding_subsidiary_of: 'ownership_control',
    ten_percent_owner_of: 'ownership_control',
    testified_representing: 'revolving_door_hearings',
    ultimate_parent: 'ownership_control',
    union_persuader_for: 'lobbying_fara',
    university_president_of: 'boards_leadership',
    utility_interlock_director_of: 'boards_leadership',
  };
  assert.equal(Object.keys(canonicalPredicateFamilies).length, 102);
  for (const [pred, fam] of Object.entries(canonicalPredicateFamilies)) {
    assert.equal(RELATIONSHIP_FAMILY_PREDICATES[fam].has(pred), true, `${pred} missing from ${fam}`);
  }
  for (const retired of ['bank_holding_parent_of', 'telecom_holding_parent_of']) {
    for (const [fam, members] of Object.entries(RELATIONSHIP_FAMILY_PREDICATES)) {
      assert.equal(members.has(retired), false, `Retired predicate ${retired} leaked into ${fam}`);
    }
    assert.equal(OWNERSHIP_CHILD_TO_PARENT.has(retired), false, `${retired} leaked into OWNERSHIP_CHILD_TO_PARENT`);
    assert.equal(OWNERSHIP_PARENT_TO_CHILD.has(retired), false, `${retired} leaked into OWNERSHIP_PARENT_TO_CHILD`);
  }

  // 3. Exact 18 verified ownership/succession orientations (keeping cms_managing_control_of out!)
  const canonicalChildToParent = [
    'bank_holding_subsidiary_of',
    'cms_ma_parent_of',
    'controlled_by_exempt_org',
    'epa_tri_parent_of',
    'gleif_direct_parent',
    'gleif_subfund_of',
    'gleif_ultimate_parent',
    'pudl_ex21_subsidiary_of',
    'ror_parent_of',
    'telecom_holding_subsidiary_of',
    'ultimate_parent',
  ];
  const canonicalParentToChild = [
    'cms_direct_owner_of',
    'cms_indirect_owner_of',
    'sec_adv_direct_owner_of',
    'sec_adv_indirect_owner_of',
  ];
  const canonicalPredToSucc = ['ror_successor_of', 'state_charter_merged_into'];
  const canonicalSuccToPred = ['cms_chow_successor_of'];
  assert.equal(
    canonicalChildToParent.length +
      canonicalParentToChild.length +
      canonicalPredToSucc.length +
      canonicalSuccToPred.length,
    18
  );
  for (const p of canonicalChildToParent) assert.equal(OWNERSHIP_CHILD_TO_PARENT.has(p), true, p);
  for (const p of canonicalParentToChild) assert.equal(OWNERSHIP_PARENT_TO_CHILD.has(p), true, p);
  assert.deepEqual([...OWNERSHIP_PREDECESSOR_TO_SUCCESSOR].sort(), canonicalPredToSucc);
  assert.deepEqual([...OWNERSHIP_SUCCESSOR_TO_PREDECESSOR].sort(), canonicalSuccToPred);
  assert.equal(OWNERSHIP_PARENT_TO_CHILD.has('cms_managing_control_of'), false);
  assert.equal(OWNERSHIP_CHILD_TO_PARENT.has('cms_managing_control_of'), false);

  // 4. Hub classes, edge flag bits/masks, and exact 26 forbiddenInternalTables
  assert.deepEqual([...HUB_CLASSES], ['none', 'daf_conduit', 'gov_chamber', 'registered_agent', 'fund_custodian']);
  assert.deepEqual([...CONDUIT_HUB_CLASSES], ['daf_conduit', 'gov_chamber', 'registered_agent', 'fund_custodian']);
  assert.deepEqual(CONDUIT_HUB_CLASS_CODES, {
    daf_conduit: 1,
    gov_chamber: 2,
    registered_agent: 3,
    fund_custodian: 4,
  });
  assert.deepEqual([...CONDUIT_HUB_CLASS_FROM_CODE], [null, 'daf_conduit', 'gov_chamber', 'registered_agent', 'fund_custodian']);
  assert.equal(FLAG_IS_CURRENT, 1);
  assert.equal(FLAG_ASSUMED_OPEN, 2);
  assert.equal(FLAG_SOURCE_CONFLICT, 4);
  assert.equal(FLAG_CYCLE_QUARANTINED, 8);
  assert.equal(FLAG_CONFLICT, 16);
  assert.equal(FLAG_IS_LINK, 32);
  assert.equal(FLAG_IS_STRICT_LINK, 64);
  assert.equal(FLAG_RESERVED_BIT7, 128);
  assert.equal(CONFLICT_MASK, 28);
  assert.equal(HARD_NEVER_TRAVERSE_MASK, 156);
  assert.equal(FORBIDDEN_INTERNAL_TABLES.size, 26);
  assert.deepEqual([...FORBIDDEN_TABLE_PREFIXES], ['quarantine']);

  // 5. Live 100% parity against local sibling spicyentities/src/spicyentities/data/schema_contract.v1.json when present
  const sibling = ['../spicyentities', '../../spicyentities'].find((root) => existsSync(path.join(root, SCHEMA_FILE)));
  if (sibling) {
    const contract = JSON.parse(readSiblingSchema(sibling, t)) as SchemaContractJson;
    assert.equal(contract.schemaVersion, 'spicyentities.schema_contract.v1');
    assert.deepEqual(
      RELATIONSHIP_FAMILIES.map((f) => ({
        id: f.id,
        label: f.label,
        shortLabel: f.shortLabel,
        description: f.description,
      })),
      Object.values(contract.relationshipFamilies)
    );
    const liveChildToParent: string[] = [];
    const liveParentToChild: string[] = [];
    const livePredToSucc: string[] = [];
    const liveSuccToPred: string[] = [];
    for (const [pred, meta] of Object.entries(contract.predicates)) {
      const fam = meta.family as keyof typeof RELATIONSHIP_FAMILY_PREDICATES;
      assert.equal(
        RELATIONSHIP_FAMILY_PREDICATES[fam].has(pred),
        true,
        `Live contract drift: ${pred} missing from RELATIONSHIP_FAMILY_PREDICATES.${fam}`
      );
      for (const alias of meta.deprecatedAliases ?? []) {
        for (const [fKey, members] of Object.entries(RELATIONSHIP_FAMILY_PREDICATES)) {
          assert.equal(members.has(alias), false, `Deprecated alias ${alias} must not appear in ${fKey}`);
        }
        assert.equal(OWNERSHIP_CHILD_TO_PARENT.has(alias), false);
        assert.equal(OWNERSHIP_PARENT_TO_CHILD.has(alias), false);
      }
      if (meta.ownershipOrientation === 'child_to_parent') liveChildToParent.push(pred);
      if (meta.ownershipOrientation === 'parent_to_child') liveParentToChild.push(pred);
      if (meta.ownershipOrientation === 'predecessor_to_successor') livePredToSucc.push(pred);
      if (meta.ownershipOrientation === 'successor_to_predecessor') liveSuccToPred.push(pred);
    }
    for (const p of liveChildToParent) assert.equal(OWNERSHIP_CHILD_TO_PARENT.has(p), true, p);
    for (const p of liveParentToChild) assert.equal(OWNERSHIP_PARENT_TO_CHILD.has(p), true, p);
    assert.deepEqual([...OWNERSHIP_PREDECESSOR_TO_SUCCESSOR].sort(), livePredToSucc.sort());
    assert.deepEqual([...OWNERSHIP_SUCCESSOR_TO_PREDECESSOR].sort(), liveSuccToPred.sort());
    // No canonical predicate with null/succession orientation leaks into tree sets
    for (const [pred, meta] of Object.entries(contract.predicates)) {
      if (meta.ownershipOrientation !== 'child_to_parent') {
        assert.equal(OWNERSHIP_CHILD_TO_PARENT.has(pred), false, `${pred} must not be in OWNERSHIP_CHILD_TO_PARENT`);
      }
      if (meta.ownershipOrientation !== 'parent_to_child') {
        assert.equal(OWNERSHIP_PARENT_TO_CHILD.has(pred), false, `${pred} must not be in OWNERSHIP_PARENT_TO_CHILD`);
      }
    }
    for (const alias of contract.legacyDisplayAliases ?? []) {
      const fam = alias.family as keyof typeof RELATIONSHIP_FAMILY_PREDICATES;
      assert.equal(RELATIONSHIP_FAMILY_PREDICATES[fam].has(alias.name), true, alias.name);
    }
    assert.deepEqual([...HUB_CLASSES], contract.hubClasses);
    assert.deepEqual([...CONDUIT_HUB_CLASSES], contract.conduitHubClasses);
    if (contract.hubClassCodes) {
      for (const cls of CONDUIT_HUB_CLASSES) {
        assert.equal(CONDUIT_HUB_CLASS_CODES[cls], contract.hubClassCodes[cls]);
      }
    }
    if (contract.conduitHubClassLabels) {
      assert.deepEqual(CONDUIT_HUB_CLASS_LABELS, contract.conduitHubClassLabels);
    }
    assert.equal(FLAG_IS_CURRENT, contract.edgeFlags.bits.is_current);
    assert.equal(FLAG_ASSUMED_OPEN, contract.edgeFlags.bits.assumed_open);
    assert.equal(FLAG_SOURCE_CONFLICT, contract.edgeFlags.bits.source_conflict);
    assert.equal(FLAG_CYCLE_QUARANTINED, contract.edgeFlags.bits.cycle_quarantined);
    assert.equal(FLAG_CONFLICT, contract.edgeFlags.bits.conflict);
    assert.equal(FLAG_IS_LINK, contract.edgeFlags.bits.is_link);
    assert.equal(FLAG_IS_STRICT_LINK, contract.edgeFlags.bits.is_strict_link);
    assert.equal(FLAG_RESERVED_BIT7, contract.edgeFlags.bits.forbidden_reserved);
    assert.equal(CONFLICT_MASK, contract.edgeFlags.conflictMask);
    assert.equal(FLAG_RESERVED_BIT7, contract.edgeFlags.reservedBit7Mask);
    assert.equal(HARD_NEVER_TRAVERSE_MASK, contract.edgeFlags.hardNeverTraverseMask);
    assert.deepEqual([...FORBIDDEN_INTERNAL_TABLES].sort(), [...contract.forbiddenInternalTables].sort());
    assert.deepEqual([...FORBIDDEN_TABLE_PREFIXES], contract.forbiddenTablePrefixes);
  }
});
