import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { useState } from 'react';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';
import { ResponsiveDataTable } from './ResponsiveDataTable';

interface DrugRow {
  name: string;
  spending: number;
}

const DRUGS: DrugRow[] = [
  { name: 'Ozempic', spending: 9_200 },
  { name: 'Eliquis', spending: 18_300 },
  { name: 'Jardiance', spending: 8_800 },
];

function DrugTable() {
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const rows = [...DRUGS].sort((a, b) => {
    if (sortCol !== 'spending') return 0;
    return sortDir === 'asc' ? a.spending - b.spending : b.spending - a.spending;
  });
  return (
    <ResponsiveDataTable
      rows={rows}
      rowKey={(row) => row.name}
      caption="Drug spending"
      emptyText="No drugs"
      sortCol={sortCol}
      sortDir={sortDir}
      onSort={(key) => {
        if (key === sortCol) setSortDir(sortDir === 'desc' ? 'asc' : 'desc');
        else {
          setSortCol(key);
          setSortDir('desc');
        }
      }}
      columns={[
        { key: 'name', label: 'Drug', isPrimaryTitle: true, sortable: false, renderCell: (r) => r.name },
        { key: 'spending', label: 'Spending', renderCell: (r) => `$${r.spending}M` },
      ]}
    />
  );
}

describe('ResponsiveDataTable on a phone', () => {
  beforeEach(() => {
    installTestDom().happyDOM.setViewport({ width: 390, height: 844 });
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    installTestDom().happyDOM.setViewport({ width: 1024, height: 768 });
    uninstallTestDom();
  });

  it('lets a reader choose the sort column and reverse the order', async () => {
    const { fireEvent, render, screen } = await import('@testing-library/react');
    render(<DrugTable />);
    const readNames = () =>
      screen.getAllByRole('listitem').map((li) => li.firstElementChild?.textContent);
    assert.deepEqual(readNames(), ['Ozempic', 'Eliquis', 'Jardiance']);

    const select = screen.getByLabelText('Sort by');
    assert.ok(screen.queryByRole('option', { name: 'Drug' }) === null);
    fireEvent.change(select, { target: { value: 'spending' } });
    assert.deepEqual(readNames(), ['Eliquis', 'Ozempic', 'Jardiance']);

    fireEvent.click(screen.getByRole('button', { name: /^Descending order/ }));
    assert.deepEqual(readNames(), ['Jardiance', 'Ozempic', 'Eliquis']);
  });
});
