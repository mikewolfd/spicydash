/** One public source, described for readers. Written by hand; the figures come from the data. */
export interface SourceGuide {
  /** Last part of the page address, `#/source/<id>`. */
  id: string;
  name: string;
  publisher: string;
  /** Left out when there is no single publisher. */
  officialUrl?: string;
  /** Published references and dated findings, independent of the latest site figures. */
  primarySources?: readonly { label: string; reference: string; url: string; note?: string }[];
  /** Subject group, shared with the dashboards. */
  groupId: string;
  /** What the source holds, in one or two sentences. */
  about: string;
  records: {
    /** The table that holds the records. Its rows are counted, unless `idColumn` is set. */
    table: string;
    /** Set when the table has several rows for some records. Each ID counts once, and rows without one do not. */
    idColumn?: string;
    /** Column that dates each row. Left out when the source has no usable dates. */
    dateColumn?: string;
    singular: string;
    plural: string;
    /** Completes "Each year counts ...". */
    countedBy?: string;
    /** Years before this are typing errors in the source. */
    earliestYear?: number;
    /** Set when the source holds every record, so a year without one had none. */
    isComplete?: true;
  };
  /** Other tables that come from the same source. */
  otherTables: readonly string[];
  /** What a reader should not conclude from these records. */
  knownLimits: readonly string[];
  /**
   * The one limit a reader must know before using the count, added to the opening sentence.
   * For limits that the dates alone do not show, such as "only two companies".
   */
  mainLimit?: string;
  /** Dashboards built on this source. */
  dashboards: readonly string[];
  /** Where else on the site these records appear, in a sentence, with a page that shows them. */
  shownOn?: { text: string; href?: string; linkText?: string };
  /** Staged source whose tables may not yet be in the live catalog; omitted until published. */
  optional?: boolean;
}

/** How far the dates of a source could be read. */
export type SourceDateState = 'dated' | 'no-dates' | 'too-large' | 'unreadable';

export interface YearCount {
  year: number;
  count: number;
}

export interface SourceCoverage {
  id: string;
  /** Records held, or null when they could not be counted. */
  recordCount: number | null;
  dateState: SourceDateState;
  /** Years that hold records, oldest first. Empty unless `dateState` is "dated". */
  years: YearCount[];
  /** Newest usable date: YYYY-MM-DD, or YYYY when the source gives only a year. */
  newest: string | null;
  /** Records whose date is blank, in the future or impossible. */
  unusableDates: number;
  /** When the copy on this site was published (YYYY-MM-DD), or null when not known. */
  publishedOn: string | null;
  /** True when the catalog has published a newer copy than the one this site reads. */
  newerCopyPublished: boolean;
}

export interface SourcesPayload {
  /** The day the figures were worked out (YYYY-MM-DD). */
  asOf: string;
  /** Date of the catalog release, already formatted. Empty when the catalog reports none. */
  updatedDate: string;
  sources: SourceCoverage[];
}

export interface SourceTableDetail {
  tableName: string;
  rowCount: number;
  /** The catalog's own technical note on what the table covers. */
  note: string | null;
}

export interface SourceDetailPayload {
  asOf: string;
  updatedDate: string;
  coverage: SourceCoverage;
  tables: SourceTableDetail[];
}
