/** Live publication checks. The normal unit suite requires no network access. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DAD_POINTER_URL, SITE_PUBLIC_ORIGIN } from '../src/config/catalogUrls.ts';
import { DASHBOARD_DIRECTORY_BY_ID } from '../src/data/dashboardDirectory.ts';
import { buildExtendedLiveInsight } from '../src/server/insights/extended/registry.ts';
import { getLiveManifest } from '../src/server/manifestService.ts';
import { ddkFetch } from '../src/utils/ddkFetch.ts';
import { fetchPublicationV2 } from '../src/utils/entities/manifest.ts';
import { fetchPowerDiff, powerDiffChoices } from '../src/utils/entities/powerDiff.ts';

test('the election catalog permits browser reads from the public site', async () => {
  const response = await ddkFetch(DAD_POINTER_URL, { headers: { Origin: SITE_PUBLIC_ORIGIN } });
  assert.equal(response.status, 200);
  const cors = response.headers.get('access-control-allow-origin');
  assert.ok(cors === '*' || cors === SITE_PUBLIC_ORIGIN, 'Election catalog did not permit this origin');
  const pointer = await response.json();
  assert.equal(pointer.dataset, 'eavs-clc');
  assert.ok(Array.isArray(pointer.iceberg_snapshots) && pointer.iceberg_snapshots.length);
});

test('the public change feed resolves to a digest-verified comparison for this release', async (t) => {
  const signal = AbortSignal.timeout(30_000);
  const { powerDiff, origin, releaseId } = await fetchPublicationV2(undefined, { signal });
  assert.ok(powerDiff?.latestUrl && powerDiff.latestSha256);
  const { entries, selectedUrl } = await powerDiffChoices(powerDiff, origin, { signal });
  assert.equal(selectedUrl, powerDiff.latestUrl);
  if (entries[0]?.sha256) assert.equal(entries[0].sha256, powerDiff.latestSha256);
  const diff = await fetchPowerDiff(selectedUrl, origin, { signal, expectedSha256: powerDiff.latestSha256 });
  assert.equal(diff.curr_release.release_id, releaseId);
  t.diagnostic(`${releaseId} via ${entries.length ? 'published index' : 'manifest fallback'}`);
});

test('SEC report and correction counts on the dashboard reconcile with the live catalog', async (t) => {
  const base = DASHBOARD_DIRECTORY_BY_ID.get('insight-corporate-distress');
  assert.ok(base);
  const manifest = await getLiveManifest(true);
  const result = await buildExtendedLiveInsight(base, manifest);
  const total = manifest.tableRowCounts.sec_filings;
  const forms = result.tables.find((table) => table.id === 'sec-filing-coverage');
  assert.ok(forms && forms.rows.length);
  assert.equal(result.stats.find((stat) => stat.key === 'sec-filings')?.numericValue, total);
  assert.equal(forms.rows.reduce((n, row) =>
    n + Number(row.sortValues?.count) + Number(row.sortValues?.amendments), 0), total);
  assert.equal(result.comparisonChart.points.reduce((n, point) =>
    n + point.primaryValue + (point.secondaryValue ?? 0), 0), total);
  t.diagnostic(`${manifest.releaseShortId} · ${total} filings across ${forms.rows.length} forms`);
});
