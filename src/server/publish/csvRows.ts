/** Splits a CSV file into rows as its parts arrive, for files too large to hold in memory. */
const [QUOTE, COMMA, NEWLINE, RETURN] = [34, 44, 10, 13];

/** Reads one field of the current row. It is only valid until the reader goes on. */
export type ReadCsvField = (index: number) => string;

export interface CsvRowReader {
  add(part: Buffer): void;
  /** For the last row, when no line break ends it. */
  end(): void;
}

export function createCsvRowReader(onRow: (field: ReadCsvField, count: number) => void): CsvRowReader {
  let rest: Buffer = Buffer.alloc(0);
  const edges: number[] = [];

  /** Reads the complete rows, and returns where the first incomplete one starts. */
  const readRows = (text: Buffer): number => {
    const field: ReadCsvField = (index) => {
      const [from, to] = [edges[index] + 1, edges[index + 1]];
      if (from === undefined || to === undefined) return '';
      if (text[from] !== QUOTE) return text.toString('utf8', from, to);
      return text.toString('utf8', from + 1, to - 1).replaceAll('""', '"');
    };
    let rowStart = 0;
    let quoted = false;
    edges.length = 0;
    edges.push(-1);
    for (let i = 0; i < text.length; i++) {
      const byte = text[i];
      // Two quotes in a row stand for one, and leave this as it was.
      if (byte === QUOTE) quoted = !quoted;
      else if (quoted) continue;
      else if (byte === COMMA) edges.push(i);
      else if (byte === NEWLINE) {
        edges.push(text[i - 1] === RETURN ? i - 1 : i);
        onRow(field, edges.length - 1);
        rowStart = i + 1;
        edges.length = 0;
        edges.push(i);
      }
    }
    return rowStart;
  };

  return {
    add(part) {
      const text = rest.length > 0 ? Buffer.concat([rest, part]) : part;
      rest = Buffer.from(text.subarray(readRows(text)));
    },
    end() {
      if (rest.length > 0) readRows(Buffer.concat([rest, Buffer.from('\n')]));
      rest = Buffer.alloc(0);
    },
  };
}
