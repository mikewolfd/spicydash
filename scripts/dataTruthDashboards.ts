/**
 * Dashboard and topic-level cases for the live data gate (scripts/check-data.ts).
 * Split out of scripts/dataTruthCases.ts to keep both files under the 800-line ceiling.
 */
import { DASHBOARD_CATALOG } from '../src/data/dashboardCatalog.ts';
import { findLeadingCongress } from '../src/server/crsTopicData.ts';
import { TOPIC_SUBJECTS } from '../src/server/topicSubjects.ts';
import { congressOn } from '../src/utils/congressCalendar.ts';
import { isChamberOfCongress } from '../src/utils/organizationNames.ts';
import {
  asText, day, distinct, figure, latest, latestFullYear, listed, printedDay, rowsWhere, rowTotal,
  type SiteView, type SourceView, type TruthCase,
} from './truthCase.ts';

const dashboardFigure = (slug: string, label: string | RegExp) => async (site: SiteView) =>
  figure((await site.dashboard(slug)).stats, label);

/** The subjects named in topicSubjects.ts, in lower case. */
const chosenSubjects = (list: 'register' | 'gao'): string[] => [
  ...new Set(Object.values(TOPIC_SUBJECTS).flatMap((s) => s[list].map((name) => name.toLowerCase()))),
];

/** Those of `subjects` that at least one row carries. */
async function findUsedSubjects(source: SourceView, table: string, columns: string[], subjects: string[]): Promise<string[]> {
  const used = new Set<string>();
  await source.select(table, columns, (row) => {
    for (const column of columns) for (const subject of listed(row[column])) used.add(subject);
    return false;
  });
  return subjects.filter((s) => used.has(s));
}

export function buildDashboardTruthCases(
  distinctSubjects: (type: string) => (source: SourceView) => Promise<number>
): TruthCase[] {
  return [
    {
      covers: 'all dashboards',
      what: 'the combined list holds each dashboard of the catalog once and none failed',
      shown: async (site) => ({ kind: 'list', items: await site.allDashboards() }),
      truth: async () => DASHBOARD_CATALOG.map((d) => d.slug),
    },
    {
      covers: 'federal-budget',
      what: 'outlays in the latest fiscal year',
      shown: dashboardFigure('federal-budget', /^FY \d{4} outlays$/),
      truth: async (source) => {
        const rows = (await source.rows('cbo_historical_budget', ['vintage', 'file_type', 'date', 'variable', 'value', 'unit'])).filter(
          (r) => r.variable === 'outlays' && r.file_type === 'annual_fy' && r.unit === 'billions_of_dollars' && r.value != null
        );
        const vintage = latest(rows.map((r) => asText(r.vintage)));
        const inVintage = rows.filter((r) => asText(r.vintage) === vintage);
        const year = latest(inVintage.map((r) => asText(r.date)));
        // Treasury's statement for September totals a fiscal year months before CBO adds it.
        const final = (await source.rows('treasury_statement_periods', ['report_date', 'economic_fiscal_year', 'period_kind', 'budget_outlays_usd'])).filter(
          (r) => r.period_kind === 'fiscal_year_to_date' && day(r.report_date) === `${r.economic_fiscal_year}-09-30` && `FY${r.economic_fiscal_year}` > year
        );
        const newest = final.sort((a, b) => Number(b.economic_fiscal_year) - Number(a.economic_fiscal_year))[0];
        return newest ? Number(newest.budget_outlays_usd) : Number(inVintage.find((r) => asText(r.date) === year)?.value) * 1e9;
      },
    },
    {
      covers: 'awards-and-leases',
      what: 'federal awards of the past 12 months',
      shown: dashboardFigure('awards-and-leases', 'Federal awards, past 12 months'),
      // P is a parent company with its subsidiaries, R a recipient that has neither. C repeats part of a P.
      truth: async (source) =>
        (
          await source.select('usaspending_recipients', ['recipient_level', 'total_award_amount'], (r) =>
            ['P', 'R'].includes(asText(r.recipient_level))
          )
        ).reduce((sum, r) => sum + Number(r.total_award_amount), 0),
    },
    { covers: 'awards-and-leases', what: 'GSA federal leases', shown: dashboardFigure('awards-and-leases', 'GSA federal leases'), truth: rowTotal('gsa_iolp_leases', 'source_record_id') },
    {
      covers: 'foreign-agent-registrations',
      what: 'foreign clients without an end date on file',
      shown: dashboardFigure('foreign-agent-registrations', 'No end date reported'),
      truth: async (source) => (await source.rows('fara_foreign_principals', ['termination_date'])).filter((r) => !day(r.termination_date)).length,
    },
    {
      covers: 'company-ownership-and-boards',
      what: 'different 10% owners',
      shown: dashboardFigure('company-ownership-and-boards', '10% owners'),
      truth: distinctSubjects('ten_percent_owner_of'),
    },
    {
      covers: 'former-officials-and-data-flags',
      what: 'different former officials',
      shown: dashboardFigure('former-officials-and-data-flags', 'Former officials'),
      truth: distinctSubjects('former_official_of'),
    },
    {
      covers: 'hearings-and-witnesses',
      what: 'different people who testified',
      shown: dashboardFigure('hearings-and-witnesses', 'People who testified'),
      truth: distinctSubjects('testified_representing'),
    },
    {
      covers: 'lobbying-and-outside-spending',
      what: 'in-house lobbying expenses in the latest full year',
      shown: dashboardFigure('lobbying-and-outside-spending', /^\d{4} in-house lobbying expenses$/),
      truth: async (source) => {
        const rows = (await source.rows('lobbying_quarterly_profiles', ['filing_year', 'filing_period', 'selection_status', 'expenses'])).filter((r) => r.selection_status === 'selected');
        const year = latestFullYear(rows);
        return rows.filter((r) => Number(r.filing_year) === year).reduce((sum, r) => sum + Number(r.expenses ?? 0), 0);
      },
    },
    {
      covers: 'medicare-medicaid-drugs',
      what: 'Medicare Part D spending in the latest year',
      shown: dashboardFigure('medicare-medicaid-drugs', /^Medicare Part D drugs \(\d{4}\)$/),
      truth: async (source) => {
        const rows = (await source.rows('cms_part_d_drug_spending', ['benefit_year', 'aggregation_level', 'total_spending_usd'])).filter((r) => r.aggregation_level === 'all_manufacturers');
        const year = Math.max(...rows.map((r) => Number(r.benefit_year)));
        return rows.filter((r) => Number(r.benefit_year) === year).reduce((sum, r) => sum + Number(r.total_spending_usd ?? 0), 0);
      },
    },
    {
      covers: 'popular-acts-and-us-code',
      what: 'index entries with a U.S. Code section',
      shown: dashboardFigure('popular-acts-and-us-code', 'Entries with a U.S. Code section'),
      truth: async (source) => (await source.rows('usc-popular-names', ['usc_title', 'usc_section'], 'refspec')).filter((r) => asText(r.usc_title) && asText(r.usc_section)).length,
    },
    { covers: 'bill-version-changes', what: 'Version comparisons', shown: dashboardFigure('bill-version-changes', 'Version comparisons'), truth: rowTotal('section_diffs', 'bill_id') },
    { covers: 'sec-corporate-reports', what: 'SEC filings', shown: dashboardFigure('sec-corporate-reports', 'SEC filings'), truth: rowTotal('sec_filings', 'accession') },
    {
      covers: 'sec-corporate-reports',
      what: 'reports of insiders buying in the newest 12 months',
      shown: dashboardFigure('sec-corporate-reports', 'Reports of insiders buying'),
      truth: async (source) => {
        const dayByReport = new Map<string, string>();
        let newest = '';
        await source.select('sec_insider_trades', ['accession', 'filing_date', 'trade_code', 'is_restated'], (row) => {
          const d = asText(row.filing_date);
          if (d > newest) newest = d;
          if (row.trade_code === 'P' && row.is_restated !== true) dayByReport.set(asText(row.accession), d);
          return false;
        });
        const sameDayLastYear = `${Number(newest.slice(0, 4)) - 1}${newest.slice(4)}`;
        return [...dayByReport.values()].filter((d) => d > sameDayLastYear).length;
      },
    },
    { covers: 'sec-enforcement-actions', what: 'Trading suspensions', shown: dashboardFigure('sec-enforcement-actions', 'Trading suspensions'), truth: async (source) => (await source.rows('sec_enforcement_actions', ['kind'])).filter((row) => row.kind === 'trading_suspension').length },
    { covers: 'official-financial-disclosures', what: 'Senate transactions', shown: dashboardFigure('official-financial-disclosures', 'Senate transactions'), truth: rowTotal('senate_disclosure_transactions', 'report_id') },
    {
      covers: 'executive-orders-and-statements',
      what: 'Distinct order numbers',
      shown: dashboardFigure('executive-orders-and-statements', /^(?:Executive orders|Distinct order numbers)$/),
      truth: async (source) => distinct((await source.rows('executive_order_observations', ['executive_order_number'])).map((r) => asText(r.executive_order_number))),
    },
    {
      covers: 'federal-rulemaking',
      what: 'Pending OIRA reviews',
      shown: dashboardFigure('federal-rulemaking', 'Pending OIRA reviews'),
      truth: rowsWhere('oira_reviews', 'review_status', 'Under Review'),
    },
    {
      covers: 'fcc-filings',
      what: 'Latest filing',
      shown: async (site) => {
        const shown = await dashboardFigure('fcc-filings', 'Latest filing')(site);
        return shown?.kind === 'figure' ? { kind: 'text', text: printedDay(shown.text) } : null;
      },
      truth: async (source) => latest((await source.rows('fcc_filings', ['date_received'])).map((r) => day(r.date_received))),
    },
    { covers: 'gao-recommendations', what: 'Open matters and recommendations', shown: dashboardFigure('gao-recommendations', 'Open matters and recommendations'), truth: async (source) => (await source.rows('gao_recommendations', ['listed_open'])).filter((r) => r.listed_open === true).length },
    {
      covers: 'gao-recommendations',
      what: 'rows in the record table',
      shown: (site) => site.recordTableTotal('gao-recommendations'),
      truth: rowTotal('gao_recommendations', 'status'),
    },
    {
      covers: 'supreme-court-cases',
      what: 'Altered precedent',
      shown: dashboardFigure('supreme-court-cases', 'Altered precedent'),
      truth: async (source) => (await source.rows('scdb_cases', ['precedent_alteration'])).filter((r) => Number(r.precedent_alteration) === 1).length,
    },
    {
      covers: 'agency-history',
      what: 'Agency records',
      shown: dashboardFigure('agency-history', 'Agency records'),
      // The Federal Register's list also has the House, which is not an agency.
      truth: async (source) =>
        (await source.rows('agency-registry-organizations', ['name'], 'refspec')).filter((r) => !isChamberOfCongress(asText(r.name))).length,
    },
    { covers: 'policy-topic-vocabularies', what: 'Relationships', shown: dashboardFigure('policy-topic-vocabularies', 'Relationships'), truth: rowTotal('atlas-relations', 'statement_id', 'refspec') },
    {
      covers: 'farm-subsidies-and-food-access',
      what: 'federal crop insurance subsidies in the latest settled crop year, or a labeled preliminary year if none has settled',
      shown: async (site) => {
        const dash = await site.dashboard('farm-subsidies-and-food-access');
        return !dash.stats.some((stat) => stat.key === 'rma-subsidies') ? { kind: 'text', text: 'pending' } : figure(dash.stats, /^\d{4} crop insurance subsidies( \(preliminary\))?$/);
      },
      truth: async (source) => {
        if (source.hasTable && !(await source.hasTable('usda_rma_county_year_summary'))) return 'pending';
        const rows = await source.rows('usda_rma_county_year_summary', ['commodity_year', 'subsidy_amount_usd', 'is_settled_crop_year']);
        let latest = 0;
        let settled = 0;
        for (const r of rows) {
          const y = Number(r.commodity_year);
          if (y > latest) latest = y;
          const isSettled = typeof r.is_settled_crop_year === 'boolean' ? r.is_settled_crop_year : y <= 2024;
          if (isSettled && y > settled) settled = y;
        }
        const year = settled || latest;
        return rows.filter((r) => Number(r.commodity_year) === year).reduce((sum, r) => sum + Number(r.subsidy_amount_usd ?? 0), 0);
      },
    },
    {
      covers: 'food-chain-and-rural-housing',
      what: 'Section 515 and 514 units projected to exit from 2026 through 2030',
      shown: async (site) => {
        const dash = await site.dashboard('food-chain-and-rural-housing');
        return !dash.stats.some((stat) => stat.key === 'exits-2026-2030') ? { kind: 'text', text: 'pending' } : figure(dash.stats, 'Units at projected loan exit (2026–2030)');
      },
      truth: async (source) => {
        if (source.hasTable && !(await source.hasTable('usda_rd_mfh_program_exits'))) return 'pending';
        const rows = await source.rows('usda_rd_mfh_program_exits', ['snapshot_date', 'project_mfis_id', 'exit_cohort', 'total_units']);
        let latestSnap = '';
        for (const r of rows) {
          const snap = day(r.snapshot_date);
          if (snap > latestSnap) latestSnap = snap;
        }
        const seen = new Set<string>();
        let total = 0;
        for (const r of rows) {
          if (latestSnap && day(r.snapshot_date) !== latestSnap) continue;
          const id = asText(r.project_mfis_id);
          if (id && seen.has(id)) continue;
          if (id) seen.add(id);
          if (asText(r.exit_cohort) === '2026_2030') total += Number(r.total_units ?? 0);
        }
        return total;
      },
    },
    {
      covers: 'topic health',
      what: 'bills in the Congress that topics lead with',
      shown: (site) => site.topicFigure('health', /Congress bills$/),
      truth: async (source) => {
        const rows = await source.select('congress_bills', ['policy_area', 'congress'], (r) => Number(r.congress) >= congressOn() - 2);
        const { leading } = findLeadingCongress(rows);
        return rows.filter((r) => Number(r.congress) === leading && asText(r.policy_area) === 'Health').length;
      },
    },
    {
      covers: 'topic medicare',
      what: 'rules open for comment',
      shown: (site) => site.topicFigure('medicare', /^Open for comment$/),
      truth: async (source) => {
        const today = new Date().toISOString().slice(0, 10);
        const rows = await source.select(
          'federal_register_documents',
          ['type', 'topics', 'comments_close_on'],
          (r) => /^(?:Proposed )?Rule$/.test(asText(r.type)) && day(r.comments_close_on) >= today && listed(r.topics).includes('medicare')
        );
        return rows.length;
      },
    },
    {
      covers: 'topic subjects',
      what: 'every Federal Register subject chosen for a policy area is in use',
      shown: async () => ({ kind: 'list', items: chosenSubjects('register') }),
      truth: (source) => findUsedSubjects(source, 'federal_register_documents', ['topics'], chosenSubjects('register')),
    },
    {
      covers: 'topic subjects',
      what: 'every GAO subject chosen for a policy area is in use',
      shown: async () => ({ kind: 'list', items: chosenSubjects('gao') }),
      truth: (source) => findUsedSubjects(source, 'gao_reports', ['topics', 'subject_terms'], chosenSubjects('gao')),
    },
  ];
}
