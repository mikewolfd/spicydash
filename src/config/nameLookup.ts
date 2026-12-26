/**
 * Which groups of the federal names and codes catalog the search box answers from.
 * Turn a group off here and its answers are neither published nor shown.
 */
export const NAME_LOOKUP_GROUPS = {
  laws: true,
  agencies: true,
  subjects: true,
  idNumbers: true,
} as const;
