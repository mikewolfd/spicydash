import type { ClientRequestOptions, PublicationArtifactPin } from '../../types/spicyEntities.ts';
import { openRangeParquet } from '../../utils/entities/transport.ts';

/** Rows of a file, one block at a time. Each block has its own limit on bytes. */
export async function* readEntityBlocks(
  pin: PublicationArtifactPin,
  origin: string,
  columns: string[],
  options: ClientRequestOptions
): AsyncGenerator<Record<string, unknown>[]> {
  const { metadata } = await openRangeParquet(pin, origin, options);
  let rowStart = 0;
  for (const group of metadata.row_groups) {
    const rowEnd = rowStart + Number(group.num_rows);
    const file = await openRangeParquet(pin, origin, { ...options, metadata });
    yield await file.readRows(columns, { rowStart, rowEnd });
    rowStart = rowEnd;
  }
}
