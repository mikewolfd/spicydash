import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { ALL_ARCHETYPES } from '../../data/archetypeRegistry.ts';
import type { EntityArchetypeId } from '../../types/navigation.ts';
import { DDK_ALLOWED_CATALOG_HOST, DDK_POINTER_URL } from '../../config/catalogUrls.ts';
import { getLiveManifest } from '../manifestService.ts';
import { buildBillDiffDossier } from './archetypes/billDiffDossier.ts';
import { buildHealthcareProviderDossier } from './archetypes/healthcareProviderDossier.ts';
import { buildHearingVideoDossier } from './archetypes/hearingVideoDossier.ts';
import { buildHospitalResearchDossier } from './archetypes/hospitalResearchDossier.ts';
import { buildMemberOfCongressDossier } from './archetypes/memberOfCongressDossier.ts';
import { buildNonprofit527Dossier } from './archetypes/nonprofit527Dossier.ts';
import { buildPacCommitteeDossier } from './archetypes/pacCommitteeDossier.ts';
import { buildPlaceDistrictDossier } from './archetypes/placeDistrictDossier.ts';

const TABLES = [
  'hearing_transcripts', 'hospital_cost_reports', 'irs527_form8871', 'fec_committees', 'members',
  'cms_medicare_provider', 'cms_open_payments_summaries', 'fec_election_results', 'gsa_iolp_leases',
  'census_acs_congressional_district_observations', 'congress_bills', 'section_diffs', 'bill_subjects',
];
const specOf = (id: EntityArchetypeId) => ALL_ARCHETYPES.find((a) => a.id === id)!;

describe('a page whose main source cannot be read', () => {
  const originalFetch = globalThis.fetch;
  before(async () => {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url === DDK_POINTER_URL) {
        return Response.json({ release_id: 'broken', release_manifest: { remote_key: 'broken/manifest.json' } });
      }
      if (url.endsWith('manifest.json')) {
        return Response.json({
          release_id: 'broken',
          logical_tables: TABLES.map((table_name) => ({
            table_name,
            members: [{ url: `https://${DDK_ALLOWED_CATALOG_HOST}/${table_name}.parquet`, size: 100, rows: 5 }],
          })),
        });
      }
      return new Response('no such file', { status: 404 });
    }) as typeof fetch;
    await getLiveManifest(true);
  });
  after(() => {
    globalThis.fetch = originalFetch;
  });

  const pages: [EntityArchetypeId, typeof buildHearingVideoDossier, string][] = [
    ['hearing-video', buildHearingVideoDossier, 'CHRG-118hhrg12345'],
    ['hospital-research', buildHospitalResearchDossier, '390001'],
    ['nonprofit-527', buildNonprofit527Dossier, '123456789'],
    ['pac-committee', buildPacCommitteeDossier, 'C00535179'],
    ['member-of-congress', buildMemberOfCongressDossier, 'P000197'],
    ['healthcare-provider', buildHealthcareProviderDossier, '1003000126'],
    ['place-district', buildPlaceDistrictDossier, 'VA'],
    ['bill-diff', buildBillDiffDossier, '118-hr-82'],
  ];
  for (const [archetype, build, key] of pages) {
    it(`says so instead of "not found": ${archetype}`, async () => {
      await assert.rejects(async () => build(specOf(archetype), key, 'legal'), /could not be read/);
    });
  }
});
