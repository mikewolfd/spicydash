import { Download, ExternalLink } from 'lucide-react';
import type { FederationGraphPayload } from '../../types/catalog';
import {
  formatDrawerCatalogLabel,
  type DrawerSnippets,
} from '../../utils/drawerSnippetBuilder';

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
    <div className="flex flex-wrap items-center gap-2.5 border-t border-[#dfe5dc] pt-4">
      {activeCatalogJsonUrl && (
        <a
          href={activeCatalogJsonUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-md border border-[#245c3a] bg-[#e9f1ea] px-3 py-2 text-xs font-semibold text-[#1d4c30] hover:bg-[#dce9de] whitespace-nowrap shrink-0"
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
          className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-white px-3 py-2 text-xs font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] whitespace-nowrap shrink-0"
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
          className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-white px-3 py-2 text-xs font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] whitespace-nowrap shrink-0"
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
          className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-white px-3 py-2 text-xs font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] whitespace-nowrap shrink-0"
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
          className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-white px-3 py-2 text-xs font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] whitespace-nowrap shrink-0"
        >
          <span>Iceberg Metadata JSON</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      )}
      {onExportCsv && (
        <button
          type="button"
          onClick={onExportCsv}
          className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-white px-3 py-2 text-xs font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Key figures CSV</span>
        </button>
      )}
    </div>
  );
}
