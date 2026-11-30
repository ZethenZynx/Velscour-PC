const ALIGNMENTS = new Set(['left', 'center', 'right']);

/** Keep the rendered affix row direction synchronized with Environment Information alignment. */
export function setEnvironmentAffixAlignment(environment, affixList, alignment) {
  const value = ALIGNMENTS.has(alignment) ? alignment : 'left';
  if (environment?.dataset) environment.dataset.textAlign = value;
  if (affixList?.dataset) affixList.dataset.alignment = value;
  return value;
}
