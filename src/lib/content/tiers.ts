import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { parse as parseYaml } from 'yaml';

export type TermTierCode = 'A' | 'B' | 'C';

interface TierFileEntry {
  id?: unknown;
  tier?: unknown;
}

export async function loadTermTierMap(root = process.cwd()): Promise<Map<string, TermTierCode>> {
  const source = await readFile(path.join(root, 'src/data/term-tiers.yml'), 'utf8');
  const parsed = parseYaml(source) as { terms?: TierFileEntry[] } | undefined;
  const map = new Map<string, TermTierCode>();

  for (const entry of parsed?.terms ?? []) {
    const id = typeof entry.id === 'string' ? entry.id : '';
    const tier = typeof entry.tier === 'string' ? entry.tier.toUpperCase() : '';
    if (id && (tier === 'A' || tier === 'B' || tier === 'C')) {
      map.set(id, tier);
    }
  }

  return map;
}
