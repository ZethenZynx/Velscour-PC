import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONTACT_VELSCOUR_REGISTRY, validateContactPasswordRegistry } from '../src/game/velscourcheats.js';

const output = resolve(dirname(fileURLToPath(import.meta.url)), '../docs/CONTACT_VELSCOUR_PASSWORDS.md');
const section = (title, entries) => entries.length ? `\n## ${title}\n\n${entries.map((entry) => `${entry.password} - ${entry.name}${entry.variantName ? `: ${entry.variantName}` : ''}`).join('\n')}\n` : '';

export function renderContactPasswordReference(registry = CONTACT_VELSCOUR_REGISTRY) {
  const invalid = validateContactPasswordRegistry(registry);
  if (invalid.length) throw new Error(`Cannot write password reference: ${invalid.join('; ')}`);
  const families = new Map();
  for (const entry of registry.entries) {
    const family = families.get(entry.name) || [];
    family.push(entry); families.set(entry.name, family);
  }
  let text = '# Contact Velscour — Complete Password Reference\n\n'
    + 'Passwords are case-insensitive; spaces and punctuation are ignored. Each line is an exact individual password. No former free-text passwords or aliases are accepted. Environment travel is temporary and does not record campaign or Infinite Endgame completion.\n';
  for (const [name, entries] of [...families].sort(([a], [b]) => a.localeCompare(b))) {
    const base = entries.filter((entry) => !entry.variantName).sort((a, b) => a.password.localeCompare(b.password));
    const variants = entries.filter((entry) => entry.variantName).sort((a, b) => a.variantName.localeCompare(b.variantName) || a.password.localeCompare(b.password));
    text += section(name, [...base, ...variants]);
  }
  text += section('Commands and Other Functions', [...registry.functions].sort((a, b) => a.name.localeCompare(b.name)));
  text += section('Act Finale Bosses', [...registry.bosses].sort((a, b) => a.params.depth - b.params.depth));
  return text.trimEnd() + '\n';
}

if (process.argv.includes('--write')) {
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, renderContactPasswordReference(), 'utf8');
  console.log(`Wrote ${output}`);
} else {
  const actual = await readFile(output, 'utf8');
  if (actual !== renderContactPasswordReference()) throw new Error('The maintained Contact Velscour password reference is out of date.');
  console.log('Contact Velscour password reference matches the registry.');
}
