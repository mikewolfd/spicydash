/** SEC cases and trading suspensions that name a company. The SEC gives no company number, so names are matched. */
import type { CoverageState } from '../../../types/coverage.ts';
import type { DdkTableRef } from '../../../types/navigation.ts';
import type { DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import { asString as s } from '../../../utils/civicPrimitives.ts';
import { countOf } from '../../../utils/joinNames.ts';
import { kindKey, type FiledTable } from '../../core/lookupFiles.ts';
import {
  companiesNamed,
  describeSecAction,
  readSecActions,
  SEC_ACTION_TABLE_COLUMNS,
  SEC_ENFORCEMENT_COLUMNS,
  SEC_ENFORCEMENT_TABLE,
  SEC_NAMING_NOTE,
} from '../../secEnforcement.ts';
import { readFiledRows } from '../keyedReads.ts';
import { normalizeLegalName } from './legalNames.ts';

const MAX_ROWS_SHOWN = 30;
const SECTION_ID = 'corp-sec-enforcement';

const companyKey = (name: string): string => kindKey('org', normalizeLegalName(name));

export const SEC_ENFORCEMENT_BY_COMPANY: FiledTable = {
  table: SEC_ENFORCEMENT_TABLE,
  keyColumn: 'company-name',
  columns: SEC_ENFORCEMENT_COLUMNS,
  keysOf: (row) => companiesNamed(s(row.respondents)).map(companyKey),
  rowsPerFile: 50,
};

interface CompanyEnforcementSection {
  tables: DataTableSection[];
  stats: KeyStat[];
  ddkTables: DdkTableRef[];
}

export function buildCompanyEnforcement(
  rows: readonly Record<string, unknown>[],
  coverage?: CoverageState
): CompanyEnforcementSection | undefined {
  const actions = readSecActions(rows);
  if (actions.length === 0) return undefined;
  const shown =
    actions.length > MAX_ROWS_SHOWN
      ? `Showing the newest ${MAX_ROWS_SHOWN} of ${actions.length.toLocaleString('en-US')} releases. `
      : '';
  return {
    tables: [
      {
        id: SECTION_ID,
        title: 'SEC cases and trading suspensions',
        subtitle: `Releases since 1995 in which the SEC names a company with this name. ${SEC_NAMING_NOTE}`,
        sourceTable: SEC_ENFORCEMENT_TABLE,
        totalMatches: actions.length,
        scopeNote: `${shown}The SEC’s lists have names but no company numbers. Cases under another spelling, an older name or a subsidiary’s name are not here. One case can have several releases.`,
        ...(coverage ? { coverage } : {}),
        columns: SEC_ACTION_TABLE_COLUMNS,
        rows: actions.slice(0, MAX_ROWS_SHOWN).map((action) => ({
          id: action.id,
          ...describeSecAction(action),
          sortValues: { date: action.date },
        })),
      },
    ],
    stats: [
      {
        key: 'sec-enforcement',
        label: 'SEC enforcement releases',
        value: countOf(actions.length, 'release', 'releases'),
        scopeNote: 'Since 1995, matched by name',
        targetSectionId: SECTION_ID,
        plainNote: 'SEC court cases, proceedings and trading suspensions that name a company with this name.',
        stafferNote: `${SEC_ENFORCEMENT_TABLE} by normalized legal name in respondents.`,
      },
    ],
    ddkTables: [{ tableName: SEC_ENFORCEMENT_TABLE, plainRole: 'SEC cases and trading suspensions, matched by name' }],
  };
}

export async function readCompanyEnforcement(name: string): Promise<CompanyEnforcementSection | undefined> {
  const { rows, coverage } = await readFiledRows(SEC_ENFORCEMENT_BY_COMPANY, [companyKey(name)]);
  return buildCompanyEnforcement(rows, coverage);
}
