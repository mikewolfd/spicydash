import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';
import { StatGrid } from './StatGrid';

type Breakpoint = 'phone' | 'tablet' | 'desktop';
const PREFIXES: Record<Breakpoint, string[]> = {
  phone: [''],
  tablet: ['md:', ''],
  desktop: ['lg:', 'md:', ''],
};

function readSize(element: Element, utility: string, breakpoint: Breakpoint): number {
  for (const prefix of PREFIXES[breakpoint]) {
    const match = [...element.classList]
      .map((name) => name.match(new RegExp(`^${prefix}${utility}-(\\d+)$`)))
      .find(Boolean);
    if (match) return Number(match[1]);
  }
  return 1;
}

/** Tiles in each row, or null for a row that is not filled to the edge. */
function readRows(grid: Element, breakpoint: Breakpoint): (number | null)[] {
  const columns = readSize(grid, 'grid-cols', breakpoint);
  const rows: (number | null)[] = [];
  let used = 0;
  let tiles = 0;
  for (const tile of grid.children) {
    const span = readSize(tile, 'col-span', breakpoint);
    if (used + span > columns) {
      rows.push(null);
      used = 0;
      tiles = 0;
    }
    used += span;
    tiles += 1;
    if (used === columns) {
      rows.push(tiles);
      used = 0;
      tiles = 0;
    }
  }
  if (used > 0) rows.push(null);
  return rows;
}

describe('StatGrid', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('fills every row at every width, from 1 to 16 tiles', async () => {
    const { render } = await import('@testing-library/react');
    for (let count = 1; count <= 16; count++) {
      const { container, unmount } = render(
        <StatGrid>
          {Array.from({ length: count }, (_, idx) => (
            <p key={idx}>Figure {idx + 1}</p>
          ))}
        </StatGrid>
      );
      const grid = container.firstElementChild;
      assert.ok(grid);
      for (const breakpoint of ['phone', 'tablet', 'desktop'] as const) {
        assert.ok(
          !readRows(grid, breakpoint).includes(null),
          `${count} tiles leave a gap on ${breakpoint}`
        );
      }
      unmount();
    }
  });

  it('puts seven tiles in rows of 4 and 3 on desktop', async () => {
    const { render } = await import('@testing-library/react');
    const { container } = render(
      <StatGrid>
        {Array.from({ length: 7 }, (_, idx) => (
          <p key={idx}>Figure {idx + 1}</p>
        ))}
      </StatGrid>
    );
    const grid = container.firstElementChild;
    assert.ok(grid);
    assert.deepEqual(readRows(grid, 'desktop'), [4, 3]);
    assert.deepEqual(readRows(grid, 'tablet'), [3, 2, 2]);
  });
});
