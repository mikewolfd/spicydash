import { CORE_INSIGHT_IDS, DASHBOARD_DIRECTORY_30 } from './dashboardDirectory.ts';
import type { DataTableSection } from '../types/visualizations.ts';

// Graph views provide rows at query time. A layout cannot supply example
// figures, narrative, links or default rows to a live dashboard.
const graphTables: Record<string, Omit<DataTableSection, 'rows'>> = {
  'insight-agency-lineage': {
    id: 'agency-succession-table',
    title: 'Agency changes',
    subtitle: 'Recorded transfers, mergers and name changes by effective date.',
    sourceTable: 'refspec.agency-registry-events',
    columns: [
      { key: 'date', label: 'Effective date', mono: true },
      { key: 'from', label: 'Former agency' },
      { key: 'to', label: 'Successor agency' },
      { key: 'basis', label: 'Source notes on the effective date', fullWidth: true },
    ],
  },
  'insight-corporate-shadow-footprint': {
    id: 'corporate-parent-top-table',
    title: 'Organizations by number of recorded links',
    subtitle: 'Each row counts one relationship type, including historical links. A data flag identifies a source disagreement.',
    sourceTable: 'spicyentities.projected-relationships',
    columns: [
      { key: 'entity', label: 'Parent organization' },
      { key: 'type', label: 'Connection type' },
      { key: 'edges', label: 'Recorded links', align: 'right', mono: true },
      { key: 'conflicts', label: 'Data flags', align: 'right', mono: true },
    ],
  },
  'insight-ownership-interlocks': {
    id: 'ownership-hubs-table',
    title: 'Ownership and board links by reported role',
    subtitle: 'Counts include historical records. A person or organization may appear in several roles.',
    sourceTable: 'spicyentities.projected-relationships',
    columns: [
      { key: 'subject', label: 'Person or organization' },
      { key: 'relType', label: 'Governance role' },
      { key: 'targets', label: 'Recorded links', align: 'right', mono: true },
      { key: 'sample', label: 'Example organization' },
    ],
  },
  'insight-jfc-coalitions': {
    id: 'jfc-top-hubs-table',
    title: 'Joint fundraising and sponsorship records',
    subtitle: 'Ranked by the number of reported relationships. Current links are a subset of the total.',
    sourceTable: 'spicyentities.projected-relationships',
    columns: [
      { key: 'committee', label: 'Coalition or sponsor' },
      { key: 'role', label: 'Coalition role' },
      { key: 'members', label: 'Recorded links', align: 'right', mono: true },
      { key: 'status', label: 'Active links', align: 'right', mono: true },
    ],
  },
  'insight-pre-flagged-conflicts': {
    id: 'live-conflict-edges-table',
    title: 'Data flags and former officials',
    subtitle: 'Source disagreements and former official roles are separate categories.',
    sourceTable: 'spicyentities.projected-relationships',
    columns: [
      { key: 'subject', label: 'Person or entity' },
      { key: 'relType', label: 'Role or relationship' },
      { key: 'object', label: 'Agency or organization' },
      { key: 'status', label: 'Review flag' },
    ],
  },
  'insight-hearing-intelligence': {
    id: 'hearing-witness-top-table',
    title: 'Organizations named in testimony records',
    subtitle: 'Ranks organizations by recorded testimony links. An appearance can create more than one link.',
    sourceTable: 'spicyentities.projected-relationships',
    columns: [
      { key: 'org', label: 'Organization' },
      { key: 'appearances', label: 'Testimony links', align: 'right', mono: true },
      { key: 'current', label: 'Current links', align: 'right', mono: true },
      { key: 'role', label: 'Example role' },
    ],
  },
  'insight-popular-act-churn': {
    id: 'popular-acts-sample-table',
    title: 'Popular names and citations',
    subtitle: 'Entries from the U.S. House Popular Name Table.',
    sourceTable: 'refspec.usc-popular-names',
    columns: [
      { key: 'name', label: 'Popular Act name' },
      { key: 'usc', label: 'U.S. Code citation', mono: true },
      { key: 'pubLaw', label: 'Public law reference', mono: true },
      { key: 'stat', label: 'Statutes at Large', mono: true },
    ],
  },
  'insight-topic-atlas': {
    id: 'atlas-schemes-table',
    title: 'Government subject vocabularies',
    subtitle: 'Entries grouped by their source classification system.',
    sourceTable: 'refspec.atlas-schemes',
    columns: [
      { key: 'scheme', label: 'Classification system' },
      { key: 'branch', label: 'Government domain' },
      { key: 'concepts', label: 'Topics', align: 'right', mono: true },
    ],
  },
  'insight-catalog-integrity': {
    id: 'catalog-lifecycle-table',
    title: 'Recent changes to public identifiers',
    subtitle: 'Changes ordered by effective date. The evidence column shows the recorded reason.',
    sourceTable: 'spicyentities.entity-lifecycle-events',
    columns: [
      { key: 'date', label: 'Effective date', mono: true },
      { key: 'entity', label: 'Organization or official' },
      { key: 'event', label: 'Status change' },
      { key: 'evidence', label: 'Evidence' },
    ],
  },
};

export const EXPANDED_24_INSIGHTS = DASHBOARD_DIRECTORY_30
  .filter(d => !CORE_INSIGHT_IDS.has(d.id))
  .map(d => {
    const table = graphTables[d.id];
    return table ? { ...d, tables: [{ ...table, rows: [] }] } : d;
  });
