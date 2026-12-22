import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasLongText } from './UnifiedLiveExplorerBlock.tsx';
import type { DataTableRow } from '../../types/visualizations.ts';

test('a column is wide when its text is long, whatever the column is called', () => {
  const rows = [
    { id: '1', cells: { person: 'Una Lee', role: 'Ch. Counsel, Health Subcomm., House Energy & Commerce; Counsel to the Committee' } },
    { id: '2', cells: { person: 'James Minn', role: 'Chief of Staff' } },
  ] as unknown as DataTableRow[];
  assert.equal(hasLongText(rows, 'role'), true);
  assert.equal(hasLongText(rows, 'person'), false);
  assert.equal(hasLongText(rows, 'missing'), false);
});
