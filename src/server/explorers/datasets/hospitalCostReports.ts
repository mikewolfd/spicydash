import { asOptionalNumber, asString as s } from '../../../utils/civicPrimitives.ts';
import { reportedSortValues, type ExplorerRow } from '../explorerCore.ts';
import { NOT_REPORTED, fmtReportedCount, fmtReportedUsd } from '../../reportedText.ts';

/** First two digits of a Medicare hospital number (CCN), as assigned by CMS. */
const CCN_STATES: Record<string, string> = {
  '01': 'Alabama', '02': 'Alaska', '03': 'Arizona', '04': 'Arkansas', '05': 'California',
  '06': 'Colorado', '07': 'Connecticut', '08': 'Delaware', '09': 'District of Columbia', '10': 'Florida',
  '11': 'Georgia', '12': 'Hawaii', '13': 'Idaho', '14': 'Illinois', '15': 'Indiana', '16': 'Iowa',
  '17': 'Kansas', '18': 'Kentucky', '19': 'Louisiana', '20': 'Maine', '21': 'Maryland',
  '22': 'Massachusetts', '23': 'Michigan', '24': 'Minnesota', '25': 'Mississippi', '26': 'Missouri',
  '27': 'Montana', '28': 'Nebraska', '29': 'Nevada', '30': 'New Hampshire', '31': 'New Jersey',
  '32': 'New Mexico', '33': 'New York', '34': 'North Carolina', '35': 'North Dakota', '36': 'Ohio',
  '37': 'Oklahoma', '38': 'Oregon', '39': 'Pennsylvania', '40': 'Puerto Rico', '41': 'Rhode Island',
  '42': 'South Carolina', '43': 'South Dakota', '44': 'Tennessee', '45': 'Texas', '46': 'Utah',
  '47': 'Vermont', '48': 'Virgin Islands', '49': 'Virginia', '50': 'Washington', '51': 'West Virginia',
  '52': 'Wisconsin', '53': 'Wyoming', '67': 'Texas',
};

/** CMS cost report status codes. */
const REPORT_STATUS: Record<string, string> = {
  '1': 'As submitted',
  '2': 'Settled without audit',
  '3': 'Settled with audit',
  '4': 'Reopened',
  '5': 'Amended',
};

/** One row per filed cost report, joined to its reported figures by report ID, highest cost first. */
export function transformHospitalCostReportRows(
  reports: Record<string, unknown>[],
  measures: Record<string, unknown>[]
): ExplorerRow[] {
  const byReport = new Map<string, Map<string, number>>();
  for (const m of measures) {
    const value = asOptionalNumber(m.value);
    if (value === null) continue;
    const reportId = s(m.report_id);
    const figures = byReport.get(reportId) ?? new Map<string, number>();
    figures.set(s(m.measure), value);
    byReport.set(reportId, figures);
  }

  return reports
    .map((r, i) => {
      const ccn = s(r.ccn);
      const figures = byReport.get(s(r.report_id));
      const costs = figures?.get('total_costs') ?? null;
      const revenue = figures?.get('net_patient_revenue') ?? null;
      const beds = figures?.get('hospital_beds') ?? null;
      const state = CCN_STATES[ccn.slice(0, 2)] ?? NOT_REPORTED;
      const begin = s(r.fiscal_begin).slice(0, 10);
      const end = s(r.fiscal_end).slice(0, 10);
      const row: ExplorerRow = {
        id: `hosp-${s(r.report_id) || i}`,
        _filterVal: state,
        cells: {
          ccn: ccn || NOT_REPORTED,
          state,
          costs: fmtReportedUsd(costs),
          revenue: fmtReportedUsd(revenue),
          beds: fmtReportedCount(beds),
          period: begin && end ? `${begin} to ${end}` : NOT_REPORTED,
          status: REPORT_STATUS[s(r.report_status_raw)] ?? NOT_REPORTED,
        },
        cellDestinations: ccn
          ? { ccn: { kind: 'archetype', archetype: 'hospital-research', key: ccn } }
          : undefined,
        sortValues: reportedSortValues({ costs, revenue, beds, period: begin }),
      };
      return { row, costs };
    })
    .sort((a, b) => (b.costs ?? -Infinity) - (a.costs ?? -Infinity))
    .map((x) => x.row);
}
