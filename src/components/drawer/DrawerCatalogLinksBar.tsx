import { Download, ExternalLink } from 'lucide-react';
import type { FederationGraphPayload } from '../../types/catalog';
import {
  formatDrawerCatalogLabel,
  type DrawerSnippets,
} from '../../utils/drawerSnippetBuilder';
import { Button } from '../ui/Button';
import { ControlRow } from '../ui/ControlRow';

const LINK_CHIP_CLASS =
  'inline-flex min-h-11 sm:min-h-0 sm:h-9 items-center gap-1.5 rounded-md border border-line-strong bg-card px-3 text-sm font-semibold text-ink hover:border-accent-line hover:bg-subtle whitespace-nowrap shrink-0';

interface DrawerCatalogLinksBarProps {
  activeCatalogId: string;
  activeCatalogJsonUrl?: string;
  snippets: DrawerSnippets;
  federationGraph: FederationGraphPayload | null;
  onExportCsv?: () => void;
}

export function DrawerCatalogLinksBar({
  activeCatalogId,
  activeCatalogJsonUrl,
  snippets,
  federationGraph,
  onExportCsv,
}: DrawerCatalogLinksBarProps) {
  return (
    <ControlRow className="border-t border-line pt-4">
      {activeCatalogJsonUrl && (
        <a
          href={activeCatalogJsonUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 sm:min-h-0 sm:h-9 items-center gap-1.5 rounded-md border border-accent-line bg-tint px-3 text-sm font-semibold text-link hover:bg-subtle whitespace-nowrap shrink-0"
        >
          <span>{formatDrawerCatalogLabel(activeCatalogId)} Catalog JSON</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      )}
      {snippets.parquetUrl && (
        <a
          href={snippets.parquetUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={LINK_CHIP_CLASS}
        >
          <span>Direct Parquet File</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      )}
      {federationGraph?.graphUrl && (
        <a
          href={federationGraph.graphUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={LINK_CHIP_CLASS}
        >
          <span>Record Graph JSON</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      )}
      {federationGraph?.routesSqlUrl && (
        <a
          href={federationGraph.routesSqlUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={LINK_CHIP_CLASS}
        >
          <span>DDK routes.sql</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      )}
      {snippets.icebergMetadataUrl && (
        <a
          href={snippets.icebergMetadataUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={LINK_CHIP_CLASS}
        >
          <span>Iceberg Metadata JSON</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      )}
      {onExportCsv && (
        <Button variant="secondary" onClick={onExportCsv}>
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Key figures CSV</span>
        </Button>
      )}
    </ControlRow>
  );
}
