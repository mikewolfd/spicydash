import type { InsightDashboard } from '../types/entities';
import { exportKeyFigures } from './ddkBridge';

export function downloadKeyFigures(insight: InsightDashboard): void {
  triggerFileDownload(exportKeyFigures(insight), `${insight.id}-key-figures.csv`, 'text/csv;charset=utf-8');
}

export function triggerFileDownload(
  content: string,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
