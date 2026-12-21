export function toPolicyAreaSlug(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const EXCLUDED_NON_SCHEME_POLICY_AREAS = new Set([
  'commemorations',
  'private legislation',
]);

export function isExcludedPolicyAreaLabel(label: string): boolean {
  return EXCLUDED_NON_SCHEME_POLICY_AREAS.has(label.trim().toLowerCase());
}
