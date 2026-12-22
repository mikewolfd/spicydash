/**
 * The Federal Register republishes some executive orders as corrections or reprints,
 * numbered C1-2009-31418 or R1-2026-03829. They are not separate orders.
 */
export function isFrCorrectionDocument(documentNumber: string): boolean {
  return /^[CR]\d+-/i.test(documentNumber.trim());
}

interface OrderDocument {
  eoNumber: string;
  documentNumber: string;
  publicationDate: string;
}

/**
 * Joins documents that carry the same order number into one entry: the original
 * document with its corrections. Documents without an order number stay as they are.
 */
export function groupOrderDocuments<T extends OrderDocument>(
  documents: T[]
): { original: T; corrections: T[] }[] {
  const groups = new Map<string, T[]>();
  documents.forEach((doc, index) => {
    const key = doc.eoNumber ? `eo:${doc.eoNumber}` : `row:${index}`;
    groups.set(key, [...(groups.get(key) ?? []), doc]);
  });
  return Array.from(groups.values(), (docs) => {
    const ordered = [...docs].sort(
      (a, b) =>
        Number(isFrCorrectionDocument(a.documentNumber)) -
          Number(isFrCorrectionDocument(b.documentNumber)) ||
        a.publicationDate.localeCompare(b.publicationDate)
    );
    return { original: ordered[0], corrections: ordered.slice(1) };
  });
}
