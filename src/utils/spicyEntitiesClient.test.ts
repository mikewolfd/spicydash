import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test, { type TestContext } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EgoNetworkPanel } from '../components/entities/EgoNetworkPanel.tsx';
import { EntityDossierView } from '../components/entities/EntityDossierView.tsx';
import { EvidenceReceiptList } from '../components/entities/EvidenceReceiptList.tsx';
import { PowerDiffView } from '../components/entities/PowerDiffView.tsx';
import { SixDegreesView } from '../components/entities/SixDegreesView.tsx';
import {
  CROSSWALK_SYSTEM_META,
  OWNERSHIP_CHILD_TO_PARENT,
  OWNERSHIP_PARENT_TO_CHILD,
} from '../data/spicyEntitiesMeta.ts';
import type { EntityDossier, PublicationV2Manifest } from '../types/spicyEntities.ts';
import { createConnectionTable, fileConnections } from '../server/publish/entityConnections.ts';
import { entityConnectionFileOf, MOST_CONNECTIONS_FILED, searchEntityNames } from './entities/connectionFiles.ts';
import { loadEdgeReceipts, loadEntityDossier, loadOtherNames, loadReceiptsByKeys } from './entities/dossier.ts';
import { loadEntityJudgements } from './entities/dossierHelpers.ts';
import { formatEntitiesErrorForReader } from './entities/format.ts';
import {
  parseDerivedUltimateControllerRow,
  parsePublicationV2,
} from './entities/manifest.ts';
import {
  parsePowerDiffIndex,
  parsePowerDiffV1,
} from './entities/powerDiff.ts';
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
  core: Record<string, RawFixtureEntry>;
  ownership: Record<string, RawFixtureEntry>;
  dark: Record<string, RawFixtureEntry>;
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
    for (const [id, name] of names) {
      files.set(entityConnectionFileOf(id), { releaseId: manifest.releaseId, entities: { [id]: { name, groups: [] } } });
    }
  }
  const realFetch = globalThis.fetch;
  forgetSiteFiles();
  globalThis.fetch = (async (url: string) => {
    const name = url.replace(/^data\/|\.json\.gz$/g, '');
    const content = files.get(name) ?? (name.startsWith('entity-connections/') && { releaseId: manifest.releaseId, entities: {} });
    return content ? Response.json(content) : new Response('', { status: 404 });
  }) as typeof fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
    forgetSiteFiles();
  });
  return files;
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
    strictDossier.leadershipAndRoles.some((r) => r.counterpartyId === 'person:private_member'),
    false
  );
  assert.equal(strictDossier.leadershipAndRoles.length, 1);
  assert.equal(strictDossier.leadershipAndRoles[0].relationshipType, 'director_of');
  assert.equal(strictDossier.leadershipAndRoles[0].assumedOpen, false);

  assert.equal(strictDossier.lobbyingAndFara.length, 1);
  const [lobbying] = await loadEdgeReceipts(manifest, 'org:acme_corp', 'org:lobby_firm', 'lobbies_for', { fetchImpl: mockFetch });
  assert.equal(lobbying.sourceTag, 'Senate LDA');
  assert.equal(strictDossier.sanctionsAndExclusions.length, 1);
  const { counterpartyId: bank, relationshipType: ban } = strictDossier.sanctionsAndExclusions[0];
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
  assert.equal(openDossier.leadershipAndRoles.length, 2);
  assert.ok(openDossier.leadershipAndRoles.some((r) => r.relationshipType === 'officer_of' && r.assumedOpen));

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
  assert.match(populatedHtml.replace(/<[^>]+>/g, ''), /Worked out by SpicyGov/);
  assert.match(populatedHtml, /64\.2%/);
  assert.match(populatedHtml, /through a loop/);
  assert.match(populatedHtml, /Acme Holding Shell LLC/);
  assert.match(populatedHtml, /Official filing/);
  assert.match(populatedHtml, /Sanction or ban/);
  // An explained word is a button, so it must not sit inside a link or another button
  assert.doesNotMatch(populatedHtml, /<(?:a|button)\b(?:(?!<\/(?:a|button)>).)*<button\b/s);
  assert.match(populatedHtml, /<h2[^>]*>Acme Corporation<\/h2>/);
  assert.doesNotMatch(populatedHtml, /<h1[^>]*>Acme Corporation<\/h1>/);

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
  assert.ok(archive.href?.startsWith('https://data.spicygov.ai/spicyregs/raw/'));

  const rowOf = (table: string, key: string) => parseEvidenceLocator(`${table}@sha256:${'a'.repeat(64)}#${key}`);
  const subsidiary = rowOf('spicy-regs:pudl_ex21_subsidiaries', '{"child":"x","filing":"4904/0000004904-08-000022"}');
  assert.equal(subsidiary.label, 'List of subsidiaries in an annual report, filing 0000004904-08-000022');
  assert.equal(subsidiary.href, 'https://www.sec.gov/Archives/edgar/data/4904/000000490408000022/0000004904-08-000022-index.htm');
  assert.equal(rowOf('sec-dera:sec_dera_13f_managers', '{"accession_number":"0002085853-26-001042"}').href, undefined);
  assert.equal(rowOf('gleif:gleif_relationships', '{"child_lei":"529900MK41ZVLIL4E204"}').href, 'https://search.gleif.org/#/record/529900MK41ZVLIL4E204');
  assert.equal(rowOf('spicy-regs:nominations', '111-pn-839').href, 'https://www.congress.gov/nomination/111th-congress/839');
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
  assert.equal((sanitizedHtml.match(/good-https/g) ?? []).length, 1);
  assert.doesNotMatch(sanitizedHtml, /Duplicate filing/);

  const primaryHtml = renderToStaticMarkup(
    React.createElement(EvidenceReceiptList, {
      locators: ['sec:0000123456-25-000042'],
      basis: 'primary',
      defaultOpen: true,
    })
  );
  assert.match(primaryHtml, /Official source/);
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
      manifestError: null,
      srcEntityId: '',
      dstEntityId: '',
      examples: [],
      onUpdateQuery: () => undefined,
      onNavigateEntity: () => undefined,
    })
  );
  for (const label of [
    'Lobbying and foreign agents',
    'Boards and officers',
    'Ownership',
    'Sanctions and contract bans',
    'Government jobs and hearings',
  ]) {
    assert.ok(sixHtml.replace(/<[^>]+>/g, '').includes(label), `SixDegreesView missing family chip ${label}`);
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
  assert.match(profileHtml, /See who owns a company/);
  assert.match(profileHtml.replace(/<[^>]+>/g, ''), /with the filing behind each one/);

  const diffHtml = renderToStaticMarkup(
    React.createElement(PowerDiffView, {
      manifest: null,
      onNavigateEntity: () => undefined,
    })
  );
  assert.match(diffHtml, /What changed since the last version/);
});

test('OWNERSHIP_PARENT_TO_CHILD (5) and OWNERSHIP_CHILD_TO_PARENT (11) match canonical spicyentities edge directions', async (t) => {
  const expectedParentToChild5 = [
    'parent_of',
    'cms_direct_owner_of',
    'cms_indirect_owner_of',
    'sec_adv_direct_owner_of',
    'sec_adv_indirect_owner_of',
  ];
  const expectedChildToParent11 = [
    'ultimate_parent',
    'subsidiary_of',
    'owned_by',
    'majority_owned_by',
    'gleif_direct_parent',
    'gleif_ultimate_parent',
    'ror_parent_of',
    'pudl_ex21_subsidiary_of',
    'controlled_by_exempt_org',
    'cms_ma_parent_of',
    'epa_tri_parent_of',
  ];
  assert.equal(OWNERSHIP_PARENT_TO_CHILD.size, 5);
  for (const pred of expectedParentToChild5) {
    assert.equal(OWNERSHIP_PARENT_TO_CHILD.has(pred), true, `Missing parent->child predicate ${pred}`);
  }
  assert.equal(OWNERSHIP_CHILD_TO_PARENT.size, 11);
  for (const pred of expectedChildToParent11) {
    assert.equal(OWNERSHIP_CHILD_TO_PARENT.has(pred), true, `Missing child->parent predicate ${pred}`);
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
      ['org:parent_epa', 'epa_tri_parent_of'],
    ]
  );
  assert.deepEqual(
    dossier.ownershipTree.subsidiaries.map((s) => [s.entityId, s.relationshipType]).sort(),
    [
      ['org:sub_adv_ind', 'sec_adv_indirect_owner_of'],
      ['org:sub_cms_dir', 'cms_direct_owner_of'],
      ['org:sub_cms_ind', 'cms_indirect_owner_of'],
      ['org:sub_epa_fac', 'epa_tri_parent_of'],
    ]
  );
  assert.equal(dossier.otherRelationships.length, 0);

  const facDossier = await loadEntityDossier(manifest, 'org:sub_epa_fac', { fetchImpl: mockFetch });
  assert.deepEqual(
    facDossier.ownershipTree.parents.map((p) => [p.entityId, p.relationshipType]),
    [['org:root_co', 'epa_tri_parent_of']]
  );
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

test('CROSSWALK_SYSTEM_META covers all 77 canonical seed-v71 identifier schemes and URL hardening', () => {
  const canonical77 = [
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
  ];
  assert.equal(canonical77.length, 77);
  for (const scheme of canonical77) {
    const meta = CROSSWALK_SYSTEM_META[scheme];
    assert.ok(meta && meta.label.length > 0, `Missing CROSSWALK_SYSTEM_META entry for ${scheme}`);
  }
  assert.equal(CROSSWALK_SYSTEM_META.fara_reg.label, 'FARA Reg');
  assert.equal(CROSSWALK_SYSTEM_META.ofac_uid.label, 'OFAC SDN UID');
  assert.equal(CROSSWALK_SYSTEM_META.pudl_ex21_sub.label, 'SEC Ex. 21 Sub');
  assert.equal(CROSSWALK_SYSTEM_META.fcc_frn.label, 'FCC FRN');
  assert.equal(CROSSWALK_SYSTEM_META.opm_plum_appointee.label, 'OPM Plum Appointee');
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
            family: 'ownership_control',
            label: 'Ownership & Control',
            totalCount: 1,
            neighbors: [
              {
                entityId: 'org:successor_agency',
                canonicalName: 'Department of Clean Energy',
                entityKind: 'organization',
                isTier2Ref: false,
                relationshipTypes: ['parent_of'],
                families: ['ownership_control'],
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
            sharedFamilies: ['ownership_control'],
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
      onNavigateEntity: () => undefined,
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
      manifestError: null,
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
      onNavigateEntity: () => undefined,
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

  const idsFor = async (query: string) => (await searchEntityNames(query)).map(({ entityId }) => entityId);
  assert.deepEqual(await idsFor('acme'), ['org:acme_corp', 'org:holding_shell']);
  assert.deepEqual(await idsFor('hold acm'), ['org:holding_shell']);
  assert.deepEqual(await idsFor('advocacy'), ['org:lobby_firm']);
  assert.deepEqual(await idsFor('nothing like it'), []);
});

test('a name with many connections files the first ones of each kind and counts them all', () => {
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
  const [group] = table.entityOf('org:owner')!.groups;
  assert.equal(group.direction, 'incoming');
  assert.deepEqual(group.counts, [10, 90, 0, 0]);
  assert.equal(group.rows.length, MOST_CONNECTIONS_FILED + 10);
  assert.equal(group.rows[0][1], 'Company 000');
  // A company with one connection finds the other name in the file of its owner.
  assert.deepEqual(table.entityOf('org:c1')!.groups[0].rows[0].slice(0, 2), ['org:owner', null]);
});
