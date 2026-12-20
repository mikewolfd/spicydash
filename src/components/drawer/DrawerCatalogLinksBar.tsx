import { Download } from 'lucide-react';
import type { FederationGraphPayload } from '../../types/catalog';
import {
  formatDrawerCatalogLabel,
  type DrawerSnippets,
} from '../../utils/drawerSnippetBuilder';
import { Button } from '../ui/Button';
import { ControlRow } from '../ui/ControlRow';
import { ExternalLink } from '../ui/ExternalLink';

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
        <ExternalLink
          href={activeCatalogJsonUrl}
          variant="plain"
          className="inline-flex min-h-11 sm:min-h-0 sm:h-9 items-center gap-1.5 rounded-md border border-accent-line bg-tint px-3 text-sm font-semibold text-link hover:bg-subtle whitespace-nowrap shrink-0"
        >
          <span>{formatDrawerCatalogLabel(activeCatalogId)} catalog JSON</span>
        </ExternalLink>
      )}
      {snippets.parquetUrl && (
        <ExternalLink
          href={snippets.parquetUrl}
          variant="plain"
          className={LINK_CHIP_CLASS}
        >
          <span>Direct Parquet file</span>
        </ExternalLink>
      )}
      {federationGraph?.graphUrl && (
        <ExternalLink
          href={federationGraph.graphUrl}
          variant="plain"
          className={LINK_CHIP_CLASS}
        >
          <span>Record links JSON</span>
        </ExternalLink>
      )}
      {federationGraph?.routesSqlUrl && (
        <ExternalLink
          href={federationGraph.routesSqlUrl}
          variant="plain"
          className={LINK_CHIP_CLASS}
        >
          <span>Catalog routes.sql</span>
        </ExternalLink>
      )}
      {snippets.icebergMetadataUrl && (
        <ExternalLink
          href={snippets.icebergMetadataUrl}
          variant="plain"
          className={LINK_CHIP_CLASS}
        >
          <span>Iceberg metadata JSON</span>
        </ExternalLink>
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
