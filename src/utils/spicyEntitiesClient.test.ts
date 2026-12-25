import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EgoNetworkPanel } from '../components/entities/EgoNetworkPanel.tsx';
import { EntityDossierView } from '../components/entities/EntityDossierView.tsx';
import { EvidenceReceiptList } from '../components/entities/EvidenceReceiptList.tsx';
import { PowerDiffView } from '../components/entities/PowerDiffView.tsx';
import { SixDegreesView } from '../components/entities/SixDegreesView.tsx';
import {
  CROSSWALK_SYSTEM_META,
  GRANTS_AND_PAYMENTS_PREDICATES,
  ORG_CROSSWALK_COLUMN_SYSTEMS,
  OWNERSHIP_CHILD_TO_PARENT,
  OWNERSHIP_PARENT_TO_CHILD,
  PERSON_CROSSWALK_COLUMN_SYSTEMS,
} from '../data/spicyEntitiesMeta.ts';
import type { EntityDossier } from '../types/spicyEntities.ts';
import {
  loadEntityDirectory,
  loadEntityDossier,
  searchEntityShards,
} from './entities/dossier.ts';
import { readPublishableTableRows } from './entities/dossierHelpers.ts';
import { loadEpisodeReceiptsByKey } from './entities/dossierRelationships.ts';
import {
  formatEntitiesErrorForReader,
  formatEntitiesReleaseCounts,
  formatEntityRelLabel,
} from './entities/format.ts';
import {
  hasBrowserLoadableCsrShard,
  parseDerivedUltimateControllerRow,
  parsePublicationV2,
} from './entities/manifest.ts';
import {
  parsePowerDiffIndex,
  parsePowerDiffV1,
} from './entities/powerDiff.ts';
import {
  classifyRowGroupForKeys,
  createBoundedRangeAsyncBuffer,
  fetchStrictBytes,
  isTier2ReferenceId,
  isValidEntityId,
  MAX_PARQUET_BYTES,
  parseEvidenceLocator,
  readBoundedMatchingParquetRows,
  readVerifiedParquet,
} from './entities/transport.ts';
import type { RowGroup } from 'hyparquet';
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
  search: Record<string, RawFixtureEntry>;
  range: Record<string, RawFixtureEntry>;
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
const searchFixtures = decodeGroup(rawFixtures.search);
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

test('loadEntityDossier decodes ZSTD Parquet, follows 1-hop redirect, excludes internal rows, enforces strict_links vs assumed_open, and attaches Derived α-ICON v1 receipts', async () => {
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
  assert.equal(strictDossier.leadershipAndRoles[0].relationshipKey, 'rk_board_strict');
  assert.equal(strictDossier.leadershipAndRoles[0].assumedOpen, false);

  assert.equal(strictDossier.lobbyingAndFara.length, 1);
  assert.equal(strictDossier.lobbyingAndFara[0].receipts[0].sourceTag, 'Senate LDA');
  assert.equal(strictDossier.sanctionsAndExclusions.length, 1);
  assert.equal(strictDossier.sanctionsAndExclusions[0].receipts[0].sourceTag, 'OFAC SDN');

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
  assert.equal(uc.supportingReceipts.length, 1);
  assert.equal(uc.supportingReceipts[0].sourceTag, 'SEC EDGAR');

  const openDossier = await loadEntityDossier(manifest, 'org:acme_corp', {
    fetchImpl: mockFetch,
    includeAssumedOpen: true,
  });
  assert.equal(openDossier.leadershipAndRoles.length, 2);
  assert.ok(openDossier.leadershipAndRoles.some((r) => r.relationshipKey === 'rk_board_assumed' && r.assumedOpen));

  const populatedHtml = renderToStaticMarkup(
    React.createElement(EntityDossierView, {
      manifest: null,
      manifestError: null,
      entityId: strictDossier.requestedEntityId,
      directory: [],
      initialDossier: strictDossier,
      onNavigateEntity: () => undefined,
      onOpenSixDegrees: () => undefined,
    })
  );
  assert.match(populatedHtml, /Redirected \(1-hop canonical resolution\)/);
  assert.match(populatedHtml, /ref_org:ct_0001234/);
  assert.match(populatedHtml, /data-assertion-basis="derived"/);
  assert.match(populatedHtml, /Derived \(α-ICON v1\)/);
  assert.match(populatedHtml, /64\.2%/);
  assert.match(populatedHtml, /Cycle-solved majority/);
  assert.match(populatedHtml, /Acme Holding Shell LLC/);
  assert.match(populatedHtml, /Primary source/);
  assert.match(populatedHtml, /Sanction \/ Exclusion/);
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
    ['duc_bad_rel', /supporting_relationship_key/],
    ['duc_bad_controller', /ultimate_controller_entity_id/],
    ['duc_bad_conduit', /conduit_entity_id/],
  ] as const) {
    const badDuc = fixtures[fixtureKey];
    const badManifestRaw = buildValidManifest();
    badManifestRaw.derivedTables!.ultimate_controllers.sha256 = badDuc.sha256;
    badManifestRaw.derivedTables!.ultimate_controllers.bytes = badDuc.bytes;
    badManifestRaw.derivedTables!.ultimate_controllers.rows = badDuc.rows;
    const badManifest = parsePublicationV2(badManifestRaw, MANIFEST_URL);
    const badUrlMap = new Map(urlMap);
    badUrlMap.set(badManifest.derivedTables!.ultimate_controllers!.url, badDuc.buf);
    await assert.rejects(
      loadEntityDossier(badManifest, 'org:acme_corp', {
        fetchImpl: (async (url: RequestInfo | URL) => {
          const body = badUrlMap.get(String(url));
          return body
            ? new Response(new Uint8Array(body), {
                status: 200,
                headers: { 'Content-Length': String(body.byteLength) },
              })
            : new Response('not found', { status: 404 });
        }) as typeof fetch,
      }),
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
      directory: [],
      initialDossier: tier2Dossier,
      onNavigateEntity: () => undefined,
      onOpenSixDegrees: () => undefined,
    })
  );
  assert.match(tier2Html, /Tier-2 Reference/);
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
  assert.match(sanitizedHtml, /4 filing receipts/);
  assert.equal((sanitizedHtml.match(/good-https/g) ?? []).length, 2);

  const primaryHtml = renderToStaticMarkup(
    React.createElement(EvidenceReceiptList, {
      locators: ['sec:0000123456-25-000042'],
      basis: 'primary',
      defaultOpen: true,
    })
  );
  assert.match(primaryHtml, /Primary source/);
  assert.match(primaryHtml, /SEC EDGAR/);

  const derivedHtml = renderToStaticMarkup(
    React.createElement(EvidenceReceiptList, {
      locators: ['sec:0000123456-25-000042'],
      basis: 'derived',
      defaultOpen: true,
    })
  );
  assert.match(derivedHtml, /Supporting primary filings/);

  const sixHtml = renderToStaticMarkup(
    React.createElement(SixDegreesView, {
      manifest: null,
      manifestError: null,
      srcEntityId: '',
      dstEntityId: '',
      directory: [],
      onUpdateQuery: () => undefined,
      onNavigateEntity: () => undefined,
    })
  );
  for (const label of [
    'Lobbying &amp; FARA',
    'Boards &amp; Leadership',
    'Ownership &amp; Control',
    'Sanctions &amp; Exclusions',
    'Revolving Door &amp; Hearings',
  ]) {
    assert.ok(sixHtml.includes(label), `SixDegreesView missing family chip ${label}`);
  }
  assert.match(sixHtml, /Conflicts &amp; quarantined cycles never traversed/);
  assert.doesNotMatch(sixHtml, /type="checkbox"[^>]*checked=""/);

  const profileHtml = renderToStaticMarkup(
    React.createElement(EntityDossierView, {
      manifest: null,
      manifestError: null,
      entityId: '',
      directory: [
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
  assert.match(profileHtml, /Public Entity Profile/);
  assert.match(profileHtml, /derived α-ICON ultimate/);

  const diffHtml = renderToStaticMarkup(
    React.createElement(PowerDiffView, {
      manifest: null,
      onNavigateEntity: () => undefined,
    })
  );
  assert.match(diffHtml, /Weekly Power-Diff/);
});

test('OWNERSHIP_PARENT_TO_CHILD (5) and OWNERSHIP_CHILD_TO_PARENT (12) match canonical seed-v72 edge directions', async () => {
  const expectedParentToChild5 = [
    'parent_of',
    'cms_direct_owner_of',
    'cms_indirect_owner_of',
    'sec_adv_direct_owner_of',
    'sec_adv_indirect_owner_of',
  ];
  const expectedChildToParent12 = [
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
  ];
  assert.equal(OWNERSHIP_PARENT_TO_CHILD.size, 5);
  for (const pred of expectedParentToChild5) {
    assert.equal(OWNERSHIP_PARENT_TO_CHILD.has(pred), true, `Missing parent->child predicate ${pred}`);
  }
  assert.equal(OWNERSHIP_CHILD_TO_PARENT.size, 12);
  for (const pred of expectedChildToParent12) {
    assert.equal(OWNERSHIP_CHILD_TO_PARENT.has(pred), true, `Missing child->parent predicate ${pred}`);
  }
  for (const excluded of [
    'granted_to',
    'paid_vendor',
    'election_vendor_paid_by',
    'pharma_payment_to_hospital',
    'manufactures_covered_drug',
    'gleif_fund_managed_by',
    'state_charter_merged_into',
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

  const cmsInd = dossier.ownershipTree.subsidiaries.find((s) => s.relationshipKey === 'rk_1');
  assert.ok(cmsInd);
  assert.equal(cmsInd.episodeCount, 3);
  assert.equal(cmsInd.datePrecision, 'day');
  assert.equal(cmsInd.dateBasis, 'filing_effective_date');
  assert.equal(cmsInd.endKind, 'open_reported');
  assert.equal(cmsInd.observedAt, '2026-12-15');
  assert.equal(cmsInd.receipts[0].dateBasis, 'filing_effective_date');
  assert.equal(cmsInd.receipts[0].observedAt, '2026-12-15');
});

test('CROSSWALK_SYSTEM_META covers all 90 live seed-v72 identifier schemes, crosswalk columns, and URL hardening', () => {
  const canonical90 = [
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
    // 15 seed-v72 schemes (covering all 90 live source_systems plus legacy schemes)
    'irs990_grant_org', 'state_lobbying_client', 'sec_adv_owner', 'state_lobbying_firm',
    'state_lobbyist', 'irs_eo_bmf', 'gem_entity_id', 'cms_open_payments_entity',
    'cms_open_payments_hospital', 'courtlistener_school', 'cms_ma_plan',
    'scorecard_publisher', 'election_jurisdiction', 'election_vendor_org', 'irs527_org',
  ];
  assert.equal(canonical90.length, 92);
  for (const scheme of canonical90) {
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

test('dark seed-v71 tables (entity_judgements, entity_lifecycle_events, full entity_labels) load fail-closed and render on EntityDossierView', async () => {
  const { tables, urlMap } = makeTableManifestFromGroup(darkFixtures);
  const manifest = parsePublicationV2(
    buildValidManifest({ tables, derivedTables: undefined }),
    MANIFEST_URL
  );
  const dossier = await loadEntityDossier(manifest, 'org:target_agency', {
    fetchImpl: (async (url: RequestInfo | URL) => {
      const body = urlMap.get(String(url));
      return body
        ? new Response(new Uint8Array(body), {
            status: 200,
            headers: { 'Content-Length': String(body.byteLength) },
          })
        : new Response('404', { status: 404 });
    }) as typeof fetch,
  });

  assert.equal(dossier.judgements.length, 2);
  assert.deepEqual(dossier.judgements.map((j) => j.evidenceGrade), ['E1', 'E3']);
  assert.equal(dossier.judgements.some((j) => j.rationale?.includes('MUST NOT LEAK')), false);
  const faraChip = dossier.crosswalk.find((c) => c.system === 'fara_reg');
  assert.equal(faraChip?.evidenceGrade, 'E1');
  assert.equal(faraChip?.methodVersion, 'anchor:direct@v1');
  const ofacChip = dossier.crosswalk.find((c) => c.system === 'ofac_uid');
  assert.equal(ofacChip?.evidenceGrade, 'E3');

  assert.ok(dossier.crosswalk.some((c) => c.system === 'sam' && c.value === 'ABC123456789'));
  for (const metaCol of ['status', 'state', 'country', 'parent_org', 'identifier_count', 'affiliated_person_count']) {
    assert.equal(dossier.crosswalk.some((c) => c.system === metaCol), false, `Unexpected metadata chip ${metaCol}`);
  }

  assert.equal(dossier.lifecycleEvents.length, 3);
  assert.equal(dossier.lifecycleEvents[0].eventKind, 'renamed');
  assert.equal(dossier.lifecycleEvents[0].effectiveOn, '2018-04-01');
  assert.equal(dossier.lifecycleEvents[1].relatedEntityId, 'org:successor_agency');
  assert.equal(dossier.lifecycleEvents[1].relatedEntityName, 'Department of Clean Energy');
  assert.equal(dossier.lifecycleEvents[1].receipt?.sourceTag, 'SEC EDGAR');
  assert.equal(dossier.lifecycleEvents[2].relatedEntityId, null);

  assert.equal(dossier.labels.length, 10);
  assert.equal(dossier.labels.some((l) => l.label === 'secret_matching_token'), false);
  assert.ok(dossier.labels.some((l) => l.label === 'Historical Alias 10' && l.validFrom === '2010-01-01'));

  const html = renderToStaticMarkup(
    React.createElement(EntityDossierView, {
      manifest: null,
      manifestError: null,
      entityId: 'org:target_agency',
      directory: [],
      initialDossier: dossier,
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
  assert.match(html, /Lifecycle Timeline/);
  assert.match(html, /2018-04-01/);
  assert.match(html, /Department of Clean Energy/);
  assert.match(html, /Historical Alias 10/);
  assert.match(html, /2010-01-01 – 2018-03-31/);
  assert.doesNotMatch(html, /secret_matching_token/);
  assert.match(html, /Ego Network &amp; Shared Neighbors/);
  assert.match(html, /Grid Oversight Corp/);
  assert.match(html, /2 shared/);

  const unsafeChipHtml = renderToStaticMarkup(
    React.createElement(EntityDossierView, {
      manifest: null,
      manifestError: null,
      entityId: 'org:target_agency',
      directory: [],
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

test('sharded v2 searchEntities gracefully loads via bounded HTTP Byte-Range reads with matching_alias exclusion and 16-entry LRU cache', async () => {
  const orgEntry = searchFixtures.org;
  const lblEntry = searchFixtures.lbl;
  const orgPath = 'releases/seed-v71/search_entities/source_id=organizations/shard_bucket=00/part-0.parquet';
  const lblPath = 'releases/seed-v71/search_entities/source_id=entity_labels/shard_bucket=00/part-0.parquet';
  const orgUrl = `${ORIGIN}/spicyentities/${orgPath}`;
  const lblUrl = `${ORIGIN}/spicyentities/${lblPath}`;

  const manifest = parsePublicationV2(
    buildValidManifest({
      searchEntities: {
        audience: 'publishable',
        rows: orgEntry.rows + lblEntry.rows,
        bytes: orgEntry.bytes + lblEntry.bytes,
        partitionKeys: ['source_id', 'shard_bucket'],
        parts: [
          {
            partId: 'source_id=organizations/shard_bucket=00',
            path: orgPath,
            url: orgUrl,
            sha256: orgEntry.sha256,
            bytes: orgEntry.bytes,
            rows: orgEntry.rows,
            partitionValues: { source_id: 'organizations', shard_bucket: '00' },
          },
          {
            partId: 'source_id=entity_labels/shard_bucket=00',
            path: lblPath,
            url: lblUrl,
            sha256: lblEntry.sha256,
            bytes: lblEntry.bytes,
            rows: lblEntry.rows,
            partitionValues: { source_id: 'entity_labels', shard_bucket: '00' },
          },
        ],
      },
    }),
    MANIFEST_URL
  );

  const rangeBuffers = new Map<string, Buffer>([
    [orgUrl, orgEntry.buf],
    [lblUrl, lblEntry.buf],
  ]);
  let rangeCalls = 0;
  const rangeFetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(init?.redirect, 'error');
    const buf = rangeBuffers.get(String(url));
    if (!buf) return new Response('not found', { status: 404 });
    const headers = init?.headers as Record<string, string> | undefined;
    const rangeHdr = headers?.Range ?? headers?.range;
    if (rangeHdr) {
      rangeCalls++;
      const m = /^bytes=(\d+)-(\d+)$/.exec(rangeHdr);
      assert.ok(m, `Unexpected Range header ${rangeHdr}`);
      const start = Number(m[1]);
      const end = Math.min(buf.byteLength - 1, Number(m[2]));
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

  const directory = await loadEntityDirectory(manifest, {
    fetchImpl: rangeFetch,
    maxParquetBytes: 512,
  });
  assert.ok(rangeCalls > 0, 'Expected bounded HTTP Range requests on oversized search_entities shards');
  assert.deepEqual(
    directory.map((d) => d.entityId),
    ['org:solar_grid', 'org:wind_power']
  );
  assert.equal(directory.some((d) => d.entityId === 'org:internal_skip'), false);

  const callsBeforeSearch = rangeCalls;
  const hits = await searchEntityShards(manifest, 'SunGrid', {
    fetchImpl: rangeFetch,
    maxParquetBytes: 512,
  });
  assert.equal(hits.length, 1);
  assert.equal(hits[0].entityId, 'org:solar_grid');
  assert.equal(hits[0].matchedLabel, 'SunGrid DBA');
  assert.ok(rangeCalls > callsBeforeSearch);

  const callsBeforeCachedSearch = rangeCalls;
  const aliasLeakHits = await searchEntityShards(manifest, 'hidden_matching_token_xyz', {
    fetchImpl: rangeFetch,
    maxParquetBytes: 512,
  });
  assert.equal(aliasLeakHits.length, 0);
  assert.equal(rangeCalls, callsBeforeCachedSearch);

  const fakePin = {
    path: orgPath,
    url: orgUrl,
    sha256: orgEntry.sha256,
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
  assert.match(
    formatEntitiesErrorForReader(
      new Error('graph_nodes(all): shard (104.3 MiB) exceeds browser limit (20.0 MiB)'),
      'shortest paths'
    ),
    /shared network index is larger than the 20 MB in-browser limit/
  );

  const deepLinkLoadingHtml = renderToStaticMarkup(
    React.createElement(EntityDossierView, {
      manifest: null,
      manifestError: null,
      entityId: 'org:apple_inc',
      directory: [],
      onNavigateEntity: () => undefined,
      onOpenSixDegrees: () => undefined,
    })
  );
  assert.match(deepLinkLoadingHtml, /Verifying publication shards/);

  const comboboxHtml = renderToStaticMarkup(
    React.createElement(SixDegreesView, {
      manifest: null,
      manifestError: null,
      srcEntityId: '',
      dstEntityId: '',
      directory: [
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

test('seed-v72 Grants & Payments section, directional labels, spicy-regs receipts, oversized CSR notice, and bounded Range table lookup', async () => {
  // 1. Directional phrasing never inverts incoming relationships (including Finding 2 & P2 #7 pairs)
  assert.equal(formatEntityRelLabel('granted_to', 'outgoing'), 'Awarded grant to');
  assert.equal(formatEntityRelLabel('granted_to', 'incoming'), 'Received grant from');
  assert.equal(formatEntityRelLabel('paid_vendor', 'outgoing'), 'Paid vendor');
  assert.equal(formatEntityRelLabel('paid_vendor', 'incoming'), 'Paid as vendor by');
  assert.equal(formatEntityRelLabel('election_vendor_paid_by', 'outgoing'), 'Election vendor paid by');
  assert.equal(formatEntityRelLabel('election_vendor_paid_by', 'incoming'), 'Paid election vendor');
  assert.equal(formatEntityRelLabel('manufactures_covered_drug', 'outgoing'), 'Manufactures covered drug');
  assert.equal(formatEntityRelLabel('manufactures_covered_drug', 'incoming'), 'Covered drug manufacturer');
  assert.equal(formatEntityRelLabel('epa_tri_parent_of', 'outgoing'), 'EPA TRI facility of parent');
  assert.equal(formatEntityRelLabel('epa_tri_parent_of', 'incoming'), 'EPA TRI facility');
  assert.equal(formatEntityRelLabel('cms_ma_parent_of', 'outgoing'), 'CMS Medicare Advantage plan of');
  assert.equal(formatEntityRelLabel('cms_ma_parent_of', 'incoming'), 'CMS Medicare Advantage plan');
  assert.equal(formatEntityRelLabel('ror_parent_of', 'outgoing'), 'ROR child of');
  assert.equal(formatEntityRelLabel('ror_parent_of', 'incoming'), 'ROR child organization');
  assert.equal(formatEntityRelLabel('ror_successor_of', 'outgoing'), 'Succeeded (ROR) by');
  assert.equal(formatEntityRelLabel('ror_successor_of', 'incoming'), 'ROR successor of');
  assert.equal(formatEntityRelLabel('sec_ncen_adviser_of', 'outgoing'), 'SEC N-CEN advised by');
  assert.equal(formatEntityRelLabel('sec_ncen_adviser_of', 'incoming'), 'SEC N-CEN adviser to');
  assert.equal(formatEntityRelLabel('lobbyist_connected_pac', 'outgoing'), 'Lobbyist-connected PAC registered with');
  assert.equal(formatEntityRelLabel('lobbyist_connected_pac', 'incoming'), 'Lobbyist-connected PAC');
  assert.equal(formatEntityRelLabel('lobbied_agency', 'outgoing'), 'Lobbied federal agency');
  assert.equal(formatEntityRelLabel('lobbied_agency', 'incoming'), 'Lobbied by');
  assert.equal(formatEntityRelLabel('commented_on_agency', 'outgoing'), 'Submitted public comment to');
  assert.equal(formatEntityRelLabel('commented_on_agency', 'incoming'), 'Received public comment from');
  assert.equal(formatEntityRelLabel('panel_colleague_of', 'outgoing'), 'Served on judicial panel with');
  assert.equal(formatEntityRelLabel('panel_colleague_of', 'incoming'), 'Served on judicial panel with');
  assert.equal(formatEntityRelLabel('educated_at', 'outgoing'), 'Educated at');
  assert.equal(formatEntityRelLabel('educated_at', 'incoming'), 'Alumnus');
  assert.equal(formatEntityRelLabel('supports_candidate', 'outgoing'), 'Spent supporting candidate');
  assert.equal(formatEntityRelLabel('supports_candidate', 'incoming'), 'Supported by independent spending from');
  assert.equal(formatEntityRelLabel('opposes_candidate', 'outgoing'), 'Spent opposing candidate');
  assert.equal(formatEntityRelLabel('opposes_candidate', 'incoming'), 'Opposed by independent spending from');
  assert.equal(formatEntityRelLabel('pudl_ex21_subsidiary_of', 'outgoing'), 'SEC Ex. 21 subsidiary of');
  assert.equal(formatEntityRelLabel('gleif_subfund_of', 'outgoing'), 'GLEIF sub-fund of');
  assert.equal(formatEntityRelLabel('state_charter_merged_into', 'outgoing'), 'State charter merged into');
  assert.equal(
    formatEntityRelLabel('state_charter_merged_into', 'incoming'),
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
    const inv = formatEntityRelLabel(ownPred, 'incoming');
    assert.doesNotMatch(inv, /\(incoming\)/, `Ownership predicate ${ownPred} missing clean inverse`);
  }
  assert.equal(GRANTS_AND_PAYMENTS_PREDICATES.size, 5);

  // 2. Grants, Vendors & Funding section renders incoming granted_to as "Received grant from"
  const grantDossier: EntityDossier = {
    found: true,
    requestedEntityId: 'org:recipient_school',
    resolvedEntityId: 'org:recipient_school',
    entityKind: 'organization',
    isTier2Ref: false,
    canonicalName: 'Triangle School of Theology',
    status: 'active',
    roleOrKind: 'irs990_grant_recipient',
    asOf: '2026-12-24',
    resolution: { status: 'canonical', redirectedFrom: [], redirectReason: null, splitSuccessors: [] },
    crosswalk: [],
    judgements: [],
    lifecycleEvents: [],
    labels: [],
    ownershipTree: { parents: [], subsidiaries: [] },
    derivedUltimateController: null,
    grantsAndPayments: [
      {
        direction: 'incoming',
        relationshipKey: 'rk_grant_1',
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
        dateBasis: null,
        endKind: null,
        observedAt: null,
        receipts: [parseEvidenceLocator('spicy-regs:irs_form990_grants@sha256:' + 'a'.repeat(64))],
      },
    ],
    leadershipAndRoles: [],
    lobbyingAndFara: [],
    sanctionsAndExclusions: [],
    otherRelationships: [
      {
        direction: 'outgoing',
        relationshipKey: 'rk_merger_1',
        relationshipType: 'state_charter_merged_into',
        family: 'ownership_control',
        counterpartyId: 'org:sunoco',
        counterpartyName: 'Sunoco LLC',
        counterpartyKind: 'organization',
        roleDetail: null,
        validFrom: '2023-06-01',
        validThrough: null,
        isCurrent: true,
        assumedOpen: false,
        conflict: false,
        assertedBy: 'state-charter:mergers',
        episodeCount: 1,
        datePrecision: 'day',
        dateBasis: null,
        endKind: null,
        observedAt: null,
        receipts: [],
      },
    ],
    allReceipts: [],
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
      directory: [],
      initialDossier: grantDossier,
      onNavigateEntity: () => undefined,
      onOpenSixDegrees: () => undefined,
    })
  );
  assert.match(grantHtml, /Grants, Vendors &amp; Funding/);
  assert.match(grantHtml, /Received grant from/);
  assert.doesNotMatch(grantHtml, /Awarded grant to/);
  assert.match(grantHtml, /Ford Foundation/);
  assert.match(grantHtml, /Leadership, Boards, Elections &amp; Revolving Door/);
  assert.match(grantHtml, /Lobbying, Rulemaking &amp; Foreign Agents \(FARA\)/);
  assert.match(grantHtml, /Sanctions, Exclusions &amp; Enforcement/);
  assert.match(grantHtml, /Corporate Events &amp; Institutional Ties/);

  // 3. spicy-regs:<dataset>@... and new PREFIX_RECEIPT_RULES parsing
  const receiptCases: Array<[string, string]> = [
    ['spicy-regs:irs_form990_grants@sha256:' + 'a'.repeat(64), 'IRS 990 Grants'],
    ['spicy-regs:irs990_grants@sha256:' + 'a'.repeat(64), 'IRS 990 Grants'],
    ['spicy-regs:state_lobbying@sha256:' + 'a'.repeat(64), 'State Lobbying'],
    ['spicy-regs:fec_disbursements@sha256:' + 'a'.repeat(64), 'FEC'],
    ['spicy-regs:courtlistener_panels@sha256:' + 'a'.repeat(64), 'CourtListener'],
    ['spicy-regs:court_opinion_cluster_panels@sha256:' + 'a'.repeat(64), 'CourtListener'],
    ['spicy-regs:regulations_comments@sha256:' + 'a'.repeat(64), 'Regulations.gov'],
    ['spicy-regs:comments@sha256:' + 'a'.repeat(64), 'Regulations.gov'],
    ['spicy-regs:epa_tri_facilities@sha256:' + 'a'.repeat(64), 'EPA TRI'],
    ['spicy-regs:cms_provider_chows@sha256:' + 'a'.repeat(64), 'CMS'],
    ['spicy-regs:lda_filings@sha256:' + 'a'.repeat(64), 'Senate LDA'],
    ['spicy-regs:lobbying_activities@sha256:' + 'a'.repeat(64), 'Senate LDA'],
    ['spicy-regs:fcc_filings@sha256:' + 'a'.repeat(64), 'FCC'],
    ['spicy-regs:gao_bid_protests@sha256:' + 'a'.repeat(64), 'GAO'],
    ['spicy-regs:sec_dera_13f_managers@sha256:' + 'a'.repeat(64), 'SEC EDGAR'],
    ['spicy-regs:gleif_relationships@sha256:' + 'a'.repeat(64), 'GLEIF'],
    ['spicy-regs:opm_plum_positions@sha256:' + 'a'.repeat(64), 'OPM Plum'],
    ['spicy-regs:state_charter_mergers@sha256:' + 'a'.repeat(64), 'State Charter'],
    ['spicy-regs:usac_erate@sha256:' + 'a'.repeat(64), 'USAC'],
    ['spicy-regs:openstates_roles@sha256:' + 'a'.repeat(64), 'OpenStates'],
    ['spicy-regs:cisa_dotgov@sha256:' + 'a'.repeat(64), 'CISA .gov'],
    ['courtlistener:opinion-123', 'CourtListener'],
    ['regulations:EPA-HQ-2025-0001', 'Regulations.gov'],
    ['openstates:ocd-person/123', 'OpenStates'],
    ['usac:ben-999', 'USAC'],
    ['gao:B-420001', 'GAO'],
    ['cisa:nasa.gov', 'CISA .gov'],
    ['fdic:3510', 'FDIC'],
    ['ror:03vek6s52', 'ROR'],
    ['state_lobbying:ca:12345', 'State Lobbying'],
    ['sec-dera:insider_transactions_form345@sha256:' + 'a'.repeat(64), 'SEC EDGAR'],
  ];
  for (const [loc, expectedTag] of receiptCases) {
    assert.equal(parseEvidenceLocator(loc).sourceTag, expectedTag, loc);
  }

  // 4. Oversized graph_nodes (104.3 MiB) gracefully disables browser CSR loop and shows calm notice
  const bigCsrRaw = {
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
  };
  const bigCsrManifest = parsePublicationV2(bigCsrRaw, MANIFEST_URL);
  assert.equal(hasBrowserLoadableCsrShard(bigCsrManifest), false);
  const egoNoticeHtml = renderToStaticMarkup(
    React.createElement(EgoNetworkPanel, {
      manifest: bigCsrManifest,
      entityId: 'org:acme_corp',
      includeAssumedOpen: false,
      onNavigateEntity: () => undefined,
    })
  );
  assert.match(egoNoticeHtml, /In-browser neighborhood preview unavailable for this release/);
  const sixNoticeHtml = renderToStaticMarkup(
    React.createElement(SixDegreesView, {
      manifest: bigCsrManifest,
      manifestError: null,
      srcEntityId: '',
      dstEntityId: '',
      directory: [],
      onUpdateQuery: () => undefined,
      onNavigateEntity: () => undefined,
    })
  );
  assert.match(sixNoticeHtml, /Browser path search requires a server proxy for this release/);

  // 5. readPublishableTableRows uses bounded row-group Range lookup when part.bytes > maxParquetBytes (<= 64 MiB)
  const orgBuf = fixtures.organizations.buf;
  const manifest = parsePublicationV2(buildValidManifest(), MANIFEST_URL);
  let rangeCount = 0;
  const rangeFetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(String(url), manifest.tables.organizations.parts[0].url);
    const hdrs = init?.headers as Record<string, string> | undefined;
    const rh = hdrs?.Range ?? hdrs?.range;
    assert.ok(rh, 'Expected HTTP Range request on oversized table shard');
    rangeCount++;
    const m = /^bytes=(\d+)-(\d+)$/.exec(rh);
    const start = Number(m![1]);
    const end = Math.min(orgBuf.byteLength - 1, Number(m![2]));
    const slice = orgBuf.subarray(start, end + 1);
    return new Response(new Uint8Array(slice), {
      status: 206,
      headers: {
        'Content-Length': String(slice.byteLength),
        'Content-Range': `bytes ${start}-${end}/${orgBuf.byteLength}`,
      },
    });
  }) as typeof fetch;
  const warnings: string[] = [];
  const matched = await readPublishableTableRows(manifest, 'organizations', {
    fetchImpl: rangeFetch,
    maxParquetBytes: 512, // force Range path on fixture > 512 B
    keyLookup: { columns: ['org_id'], values: new Set(['org:acme_corp']) },
    warnings,
  });
  assert.ok(rangeCount > 0);
  assert.equal(warnings.length, 0);
  assert.equal(matched.length, 1);
  assert.equal(matched[0].org_id, 'org:acme_corp');

  // 6. Dynamic release summary bar counts (Point, don't count)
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
    '5.9M relationships',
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

  // Multi-column partial stats: col A misses, col B is non-null without stats => MUST be unprunable (never false skip!)
  const partialStatsRg = makeRg(BigInt(100), [
    { name: 'org_id', stats: { min_value: 'org:a', max_value: 'org:b', null_count: BigInt(0) } },
    { name: 'entity_id', stats: { null_count: BigInt(0) } },
  ]);
  assert.equal(
    classifyRowGroupForKeys(partialStatsRg, new Set(['org_id', 'entity_id']), ['org:z']),
    'unprunable'
  );

  // Col A misses, col B is 100% null (BigInt === BigInt) => safe to skip
  const nullSecondColRg = makeRg(BigInt(100), [
    { name: 'org_id', stats: { min_value: 'org:a', max_value: 'org:b', null_count: BigInt(0) } },
    { name: 'entity_id', stats: { null_count: BigInt(100) } },
  ]);
  assert.equal(
    classifyRowGroupForKeys(nullSecondColRg, new Set(['org_id', 'entity_id']), ['org:z']),
    'skip'
  );

  // UTF-8 unsigned byte order vs UTF-16: '\uE000' (0xEE) < '\u{10000}' (0xF0) in UTF-8, opposite of UTF-16!
  const unicodeRg = makeRg(BigInt(10), [
    { name: 'org_id', stats: { min_value: '\uE000', max_value: '\u{10FFFF}', null_count: BigInt(0) } },
  ]);
  assert.equal(classifyRowGroupForKeys(unicodeRg, new Set(['org_id']), ['\u{10000}']), 'match');

  // Legacy min/max with non-ASCII bytes refused as unprunable (legacy signed-byte ambiguity)
  const legacyNonAsciiRg = makeRg(BigInt(10), [
    { name: 'org_id', stats: { min: '\u00E9', max: '\u00FF', null_count: BigInt(0) } },
  ]);
  assert.equal(classifyRowGroupForKeys(legacyNonAsciiRg, new Set(['org_id']), ['org:a']), 'unprunable');

  // Legacy min/max with ASCII-only bytes prunes cleanly (including empty-string bounds)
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

test('readPublishableTableRows enforces fail-closed re-throw, column projection union, oversized incoming warnings, and multi-hop derived controller hydration', async () => {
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

  // 1. Column projection union: requesting only ['canonical_name'] still unions key col & 'audience' and excludes non-publishable rows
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

  // 3. Expected Range fallback (HTTP 416) degrades cleanly with warning instead of crashing
  const fallbackWarnings: string[] = [];
  const fallbackRows = await readPublishableTableRows(manifest, 'organizations', {
    fetchImpl: (async () => new Response('range not satisfiable', { status: 416 })) as typeof fetch,
    maxParquetBytes: 512,
    keyLookup: { columns: ['org_id'], values: new Set(['org:acme_corp']) },
    warnings: fallbackWarnings,
  });
  assert.equal(fallbackRows.length, 0);
  assert.equal(fallbackWarnings.length, 1);

  // 4. Multi-row-group skipping vs matching, 'too_large' cap, and audience === 'publishable' exclusion on Range rows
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

  // Multi-RG matching vs skipping: querying org:zz_ultimate matches RG 1 only; org:private_hidden is excluded by audience filter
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

  // 'too_large' when matching keys span 2 row groups with maxMatchingRowGroups=1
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

  // audience === 'publishable' exclusion on Range-returned rows
  const hiddenOrgRows = await readPublishableTableRows(rangeManifest, 'organizations', {
    fetchImpl: makeRangeFixtureFetch(),
    maxParquetBytes: 6000,
    keyLookup: { columns: ['org_id'], values: new Set(['org:private_hidden']) },
  });
  assert.equal(hiddenOrgRows.length, 0);

  // 5. Full loadEntityDossier with oversized organizations (14.8 KB > 6 KB) + projected_relationships (14.8 KB > 6 KB):
  //    hydrates multi-hop controller (org:zz_ultimate), conduit (org:holding_shell), incoming grant (org:grant_donor),
  //    verifies multi-hop supporting edge rk_hop2, excludes internal rk_priv_edge, with ZERO warnings!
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
  assert.equal(multiHopDossier.grantsAndPayments.length, 1);
  assert.equal(multiHopDossier.grantsAndPayments[0].direction, 'incoming');
  assert.equal(multiHopDossier.grantsAndPayments[0].counterpartyName, 'Civic Grant Foundation');
  assert.equal(multiHopDossier.ownershipTree.parents.length, 1);
  assert.equal(multiHopDossier.ownershipTree.parents[0].entityId, 'org:holding_shell');

  // 5b. When incoming object_entity_id Range lookup fails on oversized projected_relationships (416),
  //     outgoing edges still load AND explicit incoming-omitted warning is emitted!
  let relRangeCalls = 0;
  const incomingFailFetch = makeRangeFixtureFetch((urlStr, rh) => {
    if (urlStr === rangeRelUrl && rh) {
      relRangeCalls++;
      // Calls 1-2: outgoing subject_entity_id (footer + RG 0); calls 3+: fail incoming object_entity_id with 416
      if (relRangeCalls >= 3 && relRangeCalls <= 4) {
        return new Response('range not satisfiable', { status: 416 });
      }
    }
    return undefined;
  });
  const partialRelDossier = await loadEntityDossier(rangeManifest, 'org:acme_corp', {
    fetchImpl: incomingFailFetch,
    maxParquetBytes: 6000,
  });
  assert.equal(partialRelDossier.found, true);
  assert.equal(partialRelDossier.ownershipTree.parents.length, 1);
  assert.ok(
    partialRelDossier.warnings.some((w) => /loaded outgoing relationships only; incoming relationships exceed/i.test(w)),
    `Expected explicit incoming-omitted warning, got: ${JSON.stringify(partialRelDossier.warnings)}`
  );

  // 5c. When oversized projected_relationships fails all Range reads (416), multi-hop derived controller omits cleanly with warning (never crashes dossier!)
  const relBlockedFetch = makeRangeFixtureFetch((urlStr, rh) => {
    if (urlStr === rangeRelUrl && rh) return new Response('range not satisfiable', { status: 416 });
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
    `Expected derived-controller omission warning, got: ${JSON.stringify(omittedDucDossier.warnings)}`
  );

  // 5d. Per-type episode partition scoping in loadEpisodeReceiptsByKey skips untouched partitions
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
  await loadEpisodeReceiptsByKey(
    epManifest,
    new Set(['rk_own_1']),
    {
      fetchImpl: (async (url: RequestInfo | URL) => {
        fetchedEpUrls.push(String(url));
        return new Response(new Uint8Array(epBuf), {
          status: 200,
          headers: { 'Content-Length': String(epBuf.byteLength) },
        });
      }) as typeof fetch,
    },
    [],
    new Set(['subsidiary_of']),
    new Map([['subsidiary_of', new Set(['rk_own_1'])]])
  );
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
            family: 'ownership_control',
            label: 'Ownership & Control',
            totalCount: 1,
            neighbors: [
              {
                entityId: 'org:peer',
                canonicalName: 'Peer Org',
                entityKind: 'organization',
                isTier2Ref: false,
                relationshipTypes: ['granted_to', 'lobbied_agency'],
                relationshipDirections: { granted_to: 'outgoing', lobbied_agency: 'incoming' },
                families: ['ownership_control', 'lobbying_fara'],
                direction: 'both',
                degree: 3,
                assumedOpenOnly: false,
              },
            ],
          },
        ],
        sharedPeers: [],
      },
      onNavigateEntity: () => undefined,
    })
  );
  assert.match(mixedEgoHtml, /Awarded grant to, Lobbied by/);
  assert.doesNotMatch(mixedEgoHtml, /Lobbied federal agency/);
});
