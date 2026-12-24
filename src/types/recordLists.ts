export interface ListedRecord {
  key: string;
  title: string;
  detail: string;
}

/** What the page of a whole record type shows (`#/records/<type>`). */
export interface RecordList {
  /** How the list is ordered, in words. */
  order: string;
  records: ListedRecord[];
  /** How many records the source has, when the list is only the first of them. */
  total?: number;
}
