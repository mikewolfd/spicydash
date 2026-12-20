import { ArrowRight } from 'lucide-react';
import type { PrecomputedTrail } from '../../types/catalog';
import { formatDrawerCatalogLabel } from '../../utils/drawerSnippetBuilder';
import { formatHumanSourceTableName } from '../../utils/homepageFormatting';

interface DrawerTrailsPanelProps {
  precomputedTrails: PrecomputedTrail[];
  activeTrail: PrecomputedTrail;
  selectedRecipeId: string;
  activeRecipe: NonNullable<PrecomputedTrail['entityRecipes']>[number] | null;
  onSelectTrail: (trailId: string) => void;
  onSelectRecipe: (recipeId: string) => void;
}

export function DrawerTrailsPanel({
  precomputedTrails,
  activeTrail,
  selectedRecipeId,
  activeRecipe,
  onSelectTrail,
  onSelectRecipe,
}: DrawerTrailsPanelProps) {
  return (
    <div className="space-y-3.5">
      {precomputedTrails.length > 1 && (
        <div className="space-y-2">
          {precomputedTrails.map((trail) => {
            const active = trail.id === activeTrail.id;
            return (
              <button
                key={trail.id}
                type="button"
                onClick={() => onSelectTrail(trail.id)}
                className={`w-full rounded-lg border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[#245c3a] bg-[#e9f1ea]/70'
                    : 'border-[#dfe5dc] bg-white hover:border-[#9eb3a1]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#1a211d]">
                    {trail.title}
                  </span>
                  <span className="font-mono text-xs text-[#245c3a] tabular-nums">
                    {trail.hopCount}{' '}
                    {trail.hopCount === 1 ? 'hop' : 'hops'} ·{' '}
                    {trail.catalogCount}{' '}
                    {trail.catalogCount === 1 ? 'archive' : 'archives'}
                  </span>
                </div>
                <div className="mt-0.5 text-xs text-[#4f6055]">
                  {trail.question}
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div className="rounded-lg border border-[#dfe5dc] bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <div className="text-sm font-semibold text-[#1a211d]">
              {activeTrail.title}
            </div>
            <p className="mt-0.5 text-xs text-[#4f6055]">
              {activeTrail.question}
            </p>
          </div>
          <span className="font-mono text-xs text-muted tabular-nums">
            {activeTrail.catalogsTouched.map(formatDrawerCatalogLabel).join(' -> ')}
          </span>
        </div>

        {activeTrail.hops.length > 0 ? (
          <ol className="space-y-1.5 border-t border-[#edf1eb] pt-3">
            {activeTrail.hops.map((hop, idx) => (
              <li
                key={`${hop.edgeId}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-[#f3f6f1] px-3 py-1.5 text-xs"
              >
                <div className="flex flex-wrap items-center gap-1.5 text-[#1a211d]">
                  <span className="font-mono font-semibold text-muted">
                    {idx + 1}.
                  </span>
                  <span>{formatHumanSourceTableName(hop.fromKey)}</span>
                  <ArrowRight
                    className="h-3 w-3 text-[#245c3a]"
                    aria-hidden="true"
                  />
                  <span className="font-semibold">
                    {formatHumanSourceTableName(hop.toKey)}
                  </span>
                </div>
                <div className="flex items-center gap-2 font-mono text-[#245c3a]">
                  <span>
                    {hop.fromFields.join(', ')} = {hop.toFields.join(', ')}
                  </span>
                  {hop.isCrossCatalog && (
                    <span className="font-sans text-xs font-semibold text-[#1d4c30]">
                      · Cross-archive
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <div className="border-t border-[#edf1eb] pt-2.5 text-xs text-[#4f6055]">
            Route endpoints:{' '}
            <span className="font-medium text-[#1a211d]">
              {formatHumanSourceTableName(activeTrail.fromDataset)} -&gt;{' '}
              {formatHumanSourceTableName(activeTrail.toDataset)}
            </span>
            . Switch to the <strong>Recursive CTE</strong> tab to run live path
            discovery directly in DuckDB.
          </div>
        )}

        {activeTrail.entityRecipes && activeTrail.entityRecipes.length > 0 && (
          <div className="border-t border-[#edf1eb] pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#4f6055]">
                Entity &amp; relationship SQL recipes:
              </span>
              {activeRecipe && (
                <button
                  type="button"
                  onClick={() => onSelectRecipe('')}
                  className="font-semibold text-[#245c3a] hover:underline cursor-pointer"
                >
                  Back to multi-hop trail SQL
                </button>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {activeTrail.entityRecipes.map((recipe) => {
                const selected = recipe.id === selectedRecipeId;
                return (
                  <button
                    key={recipe.id}
                    type="button"
                    onClick={() => onSelectRecipe(selected ? '' : recipe.id)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#245c3a] bg-[#e9f1ea] text-[#1d4c30]'
                        : 'border-[#dfe5dc] bg-[#fcfcf7] text-[#3a4a40] hover:border-[#9eb3a1]'
                    }`}
                  >
                    {recipe.title}
                  </button>
                );
              })}
            </div>
            {activeRecipe && (
              <p className="mt-1.5 text-xs text-[#4f6055]">
                {activeRecipe.description}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
