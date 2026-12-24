import { BarList } from '../blocks/charts/BarList';
import { ColumnChart } from '../blocks/charts/ColumnChart';
import { SplitBar } from '../blocks/charts/SplitBar';
import { Card } from '../ui/Card';
import { SourceLine } from '../ui/SourceLine';
import { GlossaryText } from '../ui/TermDef';
import type { RecordChart, SplitRow } from './buildRecordCharts';

function SplitRows({ rows }: { rows: SplitRow[] }) {
  return (
    <ul className="mt-4 space-y-4">
      {rows.map((row) => (
        <li key={row.id}>
          <p className="text-sm font-semibold leading-snug text-ink"><GlossaryText text={row.label} /></p>
          {row.sublabel && <p className="mt-0.5 text-xs text-ink-secondary"><GlossaryText text={row.sublabel} /></p>}
          <div className="mt-1.5">
            <SplitBar segments={row.segments} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function RecordChartCard({ chart, compact }: { chart: RecordChart; compact: boolean }) {
  const headingId = `${chart.id}-heading`;
  return (
    <Card className="h-full" id={chart.id}>
      <h2 id={headingId} className="font-editorial text-xl font-semibold text-ink">
        <GlossaryText text={chart.title} as="label" />
      </h2>
      <p className="mt-1 max-w-prose text-sm text-ink-secondary">
        <GlossaryText text={chart.finding} />
      </p>
      <SourceLine sourceTable={chart.sourceTable} />
      {chart.kind === 'split' && <SplitRows rows={chart.rows} />}
      {chart.kind === 'bars' && <BarList className="mt-4" bars={chart.bars} />}
      {chart.kind === 'columns' && (
        <ColumnChart
          compact={compact}
          ariaLabel={`${chart.title}, bar chart`}
          columns={chart.bars.map((b) => ({ ...b, reading: `${b.label}: ${b.valueLabel}` }))}
        />
      )}
    </Card>
  );
}

/** The figures of a record as pictures, ahead of its tables. */
export function RecordCharts({ charts }: { charts: RecordChart[] }) {
  if (charts.length === 0) return null;
  return (
    <div
      data-testid="record-charts"
      className={`grid grid-cols-1 gap-4 ${charts.length > 1 ? 'lg:grid-cols-2' : ''}`}
    >
      {charts.map((chart) => (
        <RecordChartCard key={chart.id} chart={chart} compact={charts.length > 1} />
      ))}
    </div>
  );
}
