function escapeHtmlText(value) {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

/** Render the resolved Aptitude name, rank, and effect for a skill tooltip. */
export function aptitudeMorphTooltip(morph) {
  const entries = Array.isArray(morph?.labels) ? morph.labels.filter((entry) =>
    entry && typeof entry.name === 'string' && entry.name.trim() &&
    typeof entry.text === 'string' && entry.text.trim()
  ) : [];
  if (!entries.length) return '';
  const rows = entries.map(({ name, rank, text }) => {
    const rankLabel = Number.isFinite(Number(rank)) && Number(rank) > 0
      ? ` <span class="dim">Rank ${Math.floor(Number(rank))}</span>` : '';
    return `<div><b>${escapeHtmlText(name)}</b>${rankLabel}<span class="dim"> — ${escapeHtmlText(text)}</span></div>`;
  }).join('');
  return `<div class="aptitude-morph-tooltip" style="margin:4px 0;font-size:12px;color:#ffb86c"><div><b>Aptitude Morphs</b></div><div style="margin-left:8px">${rows}</div></div>`;
}
