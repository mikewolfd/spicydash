import { ArrowRight } from 'lucide-react';
import type { PrecomputedTrail } from '../../types/catalog';
import { formatDrawerCatalogLabel } from '../../utils/drawerSnippetBuilder';
import { formatHumanSourceTableName } from '../../utils/homepageFormatting';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { FilterChip } from '../ui/FilterChip';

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
                aria-pressed={active}
                onClick={() => onSelectTrail(trail.id)}
                className={`w-full rounded-lg border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-accent-line bg-tint'
                    : 'border-line bg-card hover:border-accent-line'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink">
                    {trail.title}
                  </span>
                  <span className="text-xs font-medium text-link tabular-nums">
                    {trail.hopCount}{' '}
                    {trail.hopCount === 1 ? 'step' : 'steps'} ·{' '}
                    {trail.catalogCount}{' '}
                    {trail.catalogCount === 1 ? 'archive' : 'archives'}
                  </span>
                </div>
                <div className="mt-0.5 text-xs text-ink-secondary">
                  {trail.question}
                </div>
              </button>
            );
          })}
        </div>
      )}

      <Card padding="compact" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <div className="text-sm font-semibold text-ink">
              {activeTrail.title}
            </div>
            <p className="mt-0.5 text-xs text-ink-secondary">
              {activeTrail.question}
            </p>
          </div>
          <span className="text-xs text-ink-muted tabular-nums">
            {activeTrail.catalogsTouched.map(formatDrawerCatalogLabel).join(' → ')}
          </span>
        </div>

        {activeTrail.hops.length > 0 ? (
          <ol className="space-y-1.5 border-t border-line-subtle pt-3">
            {activeTrail.hops.map((hop, idx) => (
              <li
                key={`${hop.edgeId}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-subtle px-3 py-1.5 text-xs"
              >
                <div className="flex flex-wrap items-center gap-1.5 text-ink">
                  <span className="font-mono font-semibold text-ink-muted">
                    {idx + 1}.
                  </span>
                  <span>{formatHumanSourceTableName(hop.fromKey)}</span>
                  <ArrowRight
                    className="h-3.5 w-3.5 text-link"
                    aria-hidden="true"
                  />
                  <span className="font-semibold">
                    {formatHumanSourceTableName(hop.toKey)}
                  </span>
                </div>
                <div className="flex items-center gap-2 font-mono text-link">
                  <span>
                    {hop.fromFields.join(', ')} = {hop.toFields.join(', ')}
                  </span>
                  {hop.isCrossCatalog && (
                    <span className="font-sans text-xs font-semibold text-link">
                      · Cross-archive
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <div className="border-t border-line-subtle pt-2.5 text-xs text-ink-secondary">
            Route endpoints:{' '}
            <span className="font-medium text-ink">
              {formatHumanSourceTableName(activeTrail.fromDataset)} →{' '}
              {formatHumanSourceTableName(activeTrail.toDataset)}
            </span>
            . Switch to the <strong>Recursive CTE</strong> tab to run live path
            discovery directly in DuckDB.
          </div>
        )}

        {activeTrail.entityRecipes && activeTrail.entityRecipes.length > 0 && (
          <div className="border-t border-line-subtle pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-ink-secondary">
                Record and relationship SQL recipes:
              </span>
              {activeRecipe && (
                <Button
                  variant="ghost"
                  size="compact"
                  onClick={() => onSelectRecipe('')}
                >
                  Back to multi-table query
                </Button>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {activeTrail.entityRecipes.map((recipe) => {
                const selected = recipe.id === selectedRecipeId;
                return (
                  <FilterChip
                    key={recipe.id}
                    label={recipe.title}
                    selected={selected}
                    onClick={() => onSelectRecipe(selected ? '' : recipe.id)}
                  />
                );
              })}
            </div>
            {activeRecipe && (
              <p className="mt-1.5 text-xs text-ink-secondary">
                {activeRecipe.description}
              </p>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
