import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';

import { loadTerms, type TermRecord } from './lib/content-quality';

/**
 * A/B/C 档位表生成器。
 *
 * 人工决定优先于机器：reviewed: true 的条目原样保留，脚本不覆盖人的终判。
 * 剩余条目依据 chain-core 与手工语义关系信号给出初始预判。
 *
 * 运行：pnpm build:term-tiers
 */

const root = process.cwd();

interface TiersFileEntry {
  id: string;
  tier: 'A' | 'B' | 'C';
  signals: string[];
  reviewed: boolean;
  note?: string;
}

const TERMS_PATH = 'src/data/term-tiers.yml';

async function loadExisting(): Promise<Map<string, TiersFileEntry>> {
  const source = await readFile(path.join(root, TERMS_PATH), 'utf8').catch(() => '');
  const existing = new Map<string, TiersFileEntry>();
  if (!source.trim()) return existing;
  const parsed = parseYaml(source) as { terms?: TiersFileEntry[] } | undefined;
  for (const entry of parsed?.terms ?? []) {
    if (entry && typeof entry.id === 'string') existing.set(entry.id, entry);
  }
  return existing;
}

async function readYaml<T>(relativePath: string): Promise<T | undefined> {
  const source = await readFile(path.join(root, relativePath), 'utf8').catch(() => '');
  if (!source.trim()) return undefined;
  return parseYaml(source) as T;
}

const terms = await loadTerms(root);
const termIds = new Set(terms.map((term) => term.id));

const chain =
  (await readYaml<{ order: number; coreTerms: string[] }[]>('src/data/chain.yml')) ?? [];
const chainCoreIds = new Set(chain.flatMap((station) => station.coreTerms ?? []));

const manualRelations =
  (await readYaml<{ source: string; target: string }[]>('src/data/relations.yml')) ?? [];
const relationHits = new Map<string, number>();
for (const relation of manualRelations) {
  for (const id of [relation.source, relation.target]) {
    if (!termIds.has(id)) continue;
    relationHits.set(id, (relationHits.get(id) ?? 0) + 1);
  }
}

const byDomain = new Map<string, TermRecord[]>();
for (const term of terms) {
  const bucket = byDomain.get(term.domain) ?? [];
  bucket.push(term);
  byDomain.set(term.domain, bucket);
}

const containment = new Map<string, string[]>();
for (const bucket of byDomain.values()) {
  for (const outer of bucket) {
    for (const inner of bucket) {
      if (outer.id === inner.id) continue;
      const names = [inner.nameZh, inner.nameEn].filter((name) => name.length >= 2);
      const contains = names.some(
        (name) =>
          outer.nameZh.includes(name) || outer.nameEn.toLowerCase().includes(name.toLowerCase()),
      );
      if (!contains) continue;
      const list = containment.get(outer.id) ?? [];
      list.push(inner.id);
      containment.set(outer.id, list);
    }
  }
}

const computeTier = (term: TermRecord): { tier: 'A' | 'B' | 'C'; signals: string[] } => {
  const signals: string[] = [];
  let score = 0;

  if (chainCoreIds.has(term.id)) {
    signals.push('chain-core');
    score += 2;
  }
  const relations = relationHits.get(term.id) ?? 0;
  if (relations > 0) {
    signals.push(`relations:${relations}`);
    score += 1;
  }
  const fragmented = containment.get(term.id) ?? [];
  if (fragmented.length > 0) signals.push(`containment:${fragmented.length}`);

  const tier: 'A' | 'B' | 'C' = score >= 3 ? 'A' : score >= 1 ? 'B' : 'C';
  return { tier, signals };
};

const existing = await loadExisting();
const entries: TiersFileEntry[] = terms
  .map((term) => {
    const previous = existing.get(term.id);
    if (previous?.reviewed) return { ...previous };
    const { tier, signals } = computeTier(term);
    return { id: term.id, tier, signals, reviewed: false };
  })
  .sort((left, right) => left.id.localeCompare(right.id));

const counts = { A: 0, B: 0, C: 0 };
for (const entry of entries) counts[entry.tier] += 1;

const header = [
  '# A/B/C 档位表 —— 前台热词层（A 档）与全库兜底层（B 档）、废弃层（C 档）及质量门禁唯一依据。',
  '#',
  '# 人工终判请把 reviewed 改成 true 并填写 note，此后脚本不会改动该条的 tier。',
  '#',
  `# 当前分布：A ${counts.A} / B ${counts.B} / C ${counts.C}（共 ${entries.length} 条）。`,
  '',
].join('\n');

const body = stringifyYaml({ version: 1, terms: entries }, { lineWidth: 0, singleQuote: true });

await writeFile(path.join(root, TERMS_PATH), `${header}${body}`, 'utf8');

console.log(`档位表已写入 ${TERMS_PATH}：A ${counts.A} / B ${counts.B} / C ${counts.C}。`);
