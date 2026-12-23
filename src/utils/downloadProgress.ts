/**
 * Counts what the page has downloaded, for every kind of file. A loading message uses it to tell
 * a slow connection, where data keeps coming, from one that has stopped.
 */
let receivedBytes = 0;
let lastArrival = 0;

export interface DownloadProgress {
  receivedBytes: number;
  /** When data last arrived, in milliseconds since 1970, or 0. */
  lastArrival: number;
}

export function noteDownloadedBytes(bytes: number): void {
  receivedBytes += bytes;
  lastArrival = Date.now();
}

export function readDownloadProgress(): DownloadProgress {
  return { receivedBytes, lastArrival };
}
