/** What became of an agency's work, for the history section of its page. */
export interface HistoryAgency {
  name: string;
  shortName?: string;
  /** Key of its page. Left out when the directory does not list the agency. */
  key?: string;
}

export interface AgencyHistoryChange {
  /** ISO date. */
  date: string;
  from: string[];
  to: string[];
  /** The law, order or notice that dates the change. */
  record?: { citation: string; url: string };
}

export interface AgencyHistory {
  /** Who did the work, oldest first. The first period has no known start. */
  periods: { since?: string; agencies: HistoryAgency[] }[];
  /** Oldest first. */
  changes: AgencyHistoryChange[];
}
