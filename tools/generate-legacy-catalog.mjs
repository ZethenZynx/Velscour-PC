import { mkdir, writeFile } from 'node:fs/promises';
import { LEGACY_ACHIEVEMENTS, LEGACY_CATEGORIES } from '../src/data/legacy-achievements.mjs';

const escape = (value) => String(value ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ');
const requirement = (entry) => `${entry.requirement.stat} ≥ ${entry.requirement.target}`;
const ordinary = LEGACY_ACHIEVEMENTS.filter((entry) => !entry.hidden);
const secrets = LEGACY_ACHIEVEMENTS.filter((entry) => entry.hidden);
const lines = [
  '# Legacy Achievement Catalog (Developer Reference)',
  '',
  '> Maintainer reference. Secret requirements below are intentionally documented here and must not be copied into player-facing help.',
  '',
  `Generated from the live registries. Total: **${LEGACY_ACHIEVEMENTS.length.toLocaleString()} achievements**, **${LEGACY_ACHIEVEMENTS.reduce((sum, entry) => sum + entry.points, 0).toLocaleString()} points**; ${ordinary.length.toLocaleString()} visible definitions and ${secrets.length.toLocaleString()} secret definitions.`,
  '',
  'Achievement point values use the six supported ranks: 5, 10, 25, 50, 100 and 250.',
  '',
];
for (const category of LEGACY_CATEGORIES) {
  const rows = ordinary.filter((entry) => entry.category === category.id);
  if (!rows.length) continue;
  lines.push(`## ${category.name}`, '', `Achievements: ${rows.length.toLocaleString()} · Points: ${rows.reduce((sum, entry) => sum + entry.points, 0).toLocaleString()}`, '', '| Identifier | Name | Points | Requirement |', '| --- | --- | ---: | --- |');
  for (const entry of rows) lines.push(`| ${escape(entry.id)} | ${escape(entry.name)} | ${entry.points} | ${escape(entry.description)} (${escape(requirement(entry))}) |`);
  lines.push('');
}
lines.push('## Secret Legacy (Maintainer Only)', '', 'Do not reveal this section, its identifiers, requirements, icons or progress hints in ordinary player-facing documentation.', '', '| Identifier | Name | Points | Requirement |', '| --- | --- | ---: | --- |');
for (const entry of secrets) lines.push(`| ${escape(entry.id)} | ${escape(entry.name)} | ${entry.points} | ${escape(entry.description)} (${escape(requirement(entry))}) |`);
lines.push('');
await mkdir('docs', { recursive: true });
await writeFile('docs/LEGACY_ACHIEVEMENTS.md', `${lines.join('\n')}\n`, 'utf8');
console.log(`Wrote catalog for ${LEGACY_ACHIEVEMENTS.length} achievements (${ordinary.length} visible, ${secrets.length} secret).`);
