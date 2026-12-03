import type { ProjectContent } from '../content/io';
import type { Relation, Term } from '../content/schema';
import { loadTermTierMap } from '../content/tiers';
import { isSelectableTerm } from '../content/visibility';

export interface WorkbenchConfusion {
  id: string;
  nameZh: string;
  difference: string;
  selectable: boolean;
}

export interface WorkbenchRelation {
  id: string;
  nameZh: string;
  type: Relation['type'];
  direction: 'incoming' | 'outgoing' | 'symmetric';
}

export interface WorkbenchTerm {
  id: string;
  url: string;
  nameZh: string;
  nameEn: string;
  abbreviations: string[];
  aliases: string[];
  summary: string;
  intuition: string;
  tier: 'hot' | 'fallback';
  chain: number;
  isStationCore: boolean;
  stationShort: string;
  stationTitle: string;
  stationQuestion: string;
  solves: string;
  notSolves: string;
  confusions: WorkbenchConfusion[];
  minAction: string;
  related: WorkbenchRelation[];
}

export interface WorkbenchStation {
  order: number;
  id: string;
  short: string;
  title: string;
  nameZh: string;
  question: string;
  goal: string;
  action: string;
  hotTerms: WorkbenchTerm[];
  fallbackTerms: WorkbenchTerm[];
  totalCount: number;
}

export interface WorkbenchDataset {
  stations: WorkbenchStation[];
  terms: WorkbenchTerm[];
  hotCount: number;
  totalCount: number;
}

function stripInlineMarkdown(value: string): string {
  return value
    .replace(/\[([^\]]+)\]\([^)]+\)/gu, '$1')
    .replace(/\*\*([^*]+)\*\*/gu, '$1')
    .replace(/`([^`]+)`/gu, '$1')
    .replace(/\[S\d+\]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
}

function extractIntuition(body: string, summary: string): string {
  const match = body.match(/<h2\b[^>]*id="what-it-is"[^>]*>[\s\S]*?(?=<h2\b|$)/u);
  if (!match) return '';
  const block = match[0].replace(/^<h2\b[^>]*>[\s\S]*?<\/h2>/u, '').trim();
  const paragraphs = block
    .split(/\n{2,}/u)
    .map((paragraph) => stripInlineMarkdown(paragraph))
    .filter((paragraph) => paragraph.length >= 16 && !paragraph.startsWith('- '));

  const preferred =
    paragraphs.find((paragraph) =>
      /比喻|类比|想象|就像|好比|打个比方|不是|而是/u.test(paragraph),
    ) ??
    paragraphs[1] ??
    paragraphs[0] ??
    '';

  if (!preferred || preferred === summary) return '';
  return [...preferred].length > 140 ? `${[...preferred].slice(0, 138).join('')}…` : preferred;
}

function splitStationName(nameZh: string): { short: string; title: string } {
  const parts = nameZh.split(' · ').map((part) => part.trim());
  return {
    short: parts[0] ?? nameZh,
    title: parts[1] ?? nameZh,
  };
}

function sortWorkbenchTerms(
  left: WorkbenchTerm,
  right: WorkbenchTerm,
  stationCoreOrder: ReadonlyMap<string, number>,
): number {
  const tierDiff = Number(right.tier === 'hot') - Number(left.tier === 'hot');
  if (tierDiff !== 0) return tierDiff;
  if (left.chain !== right.chain) return left.chain - right.chain;
  const leftCoreRank = stationCoreOrder.get(left.id) ?? 99;
  const rightCoreRank = stationCoreOrder.get(right.id) ?? 99;
  if (leftCoreRank !== rightCoreRank) return leftCoreRank - rightCoreRank;
  return left.nameZh.localeCompare(right.nameZh, 'zh-CN');
}

export async function buildWorkbenchDataset(
  project: ProjectContent,
  root = process.cwd(),
): Promise<WorkbenchDataset> {
  const tierMap = await loadTermTierMap(root);
  const allTermsById = new Map<string, Term>(project.terms.map((doc) => [doc.data.id, doc.data]));
  const selectableDocs = project.terms.filter((doc) => isSelectableTerm(doc.data));
  const selectableIds = new Set(selectableDocs.map((doc) => doc.data.id));

  const stationsByOrder = new Map(project.chain.map((station) => [station.order, station]));
  const stationCoreOrder = new Map<string, number>();
  for (const station of project.chain) {
    station.coreTerms.forEach((termId, index) => {
      if (!stationCoreOrder.has(termId)) {
        stationCoreOrder.set(termId, index);
      }
    });
  }

  const relationsByTerm = new Map<string, WorkbenchRelation[]>();
  for (const relation of project.semanticRelations) {
    if (!selectableIds.has(relation.source) || !selectableIds.has(relation.target)) continue;
    const sourceTerm = allTermsById.get(relation.source);
    const targetTerm = allTermsById.get(relation.target);
    if (!sourceTerm || !targetTerm) continue;

    if (relation.type === 'comparison') {
      (
        relationsByTerm.get(relation.source) ??
        relationsByTerm.set(relation.source, []).get(relation.source)!
      ).push({
        id: targetTerm.id,
        nameZh: targetTerm.nameZh,
        type: relation.type,
        direction: 'symmetric',
      });
      (
        relationsByTerm.get(relation.target) ??
        relationsByTerm.set(relation.target, []).get(relation.target)!
      ).push({
        id: sourceTerm.id,
        nameZh: sourceTerm.nameZh,
        type: relation.type,
        direction: 'symmetric',
      });
      continue;
    }

    (
      relationsByTerm.get(relation.source) ??
      relationsByTerm.set(relation.source, []).get(relation.source)!
    ).push({
      id: targetTerm.id,
      nameZh: targetTerm.nameZh,
      type: relation.type,
      direction: 'outgoing',
    });
    (
      relationsByTerm.get(relation.target) ??
      relationsByTerm.set(relation.target, []).get(relation.target)!
    ).push({
      id: sourceTerm.id,
      nameZh: sourceTerm.nameZh,
      type: relation.type,
      direction: 'incoming',
    });
  }

  const terms: WorkbenchTerm[] = selectableDocs.map(({ data, body }) => {
    const chainOrder = typeof data.chain === 'number' ? data.chain : 1;
    const station = stationsByOrder.get(chainOrder) ?? project.chain[0]!;
    const { short } = splitStationName(station.nameZh);
    const isHot = tierMap.get(data.id) === 'A';
    const isStationCore = station.coreTerms.includes(data.id);

    const confusions: WorkbenchConfusion[] = (data.boundaries?.confusions ?? []).map((item) => {
      const target = allTermsById.get(item.with);
      return {
        id: item.with,
        nameZh: target?.nameZh ?? item.with,
        difference: item.difference,
        selectable: selectableIds.has(item.with),
      };
    });

    const seenRelated = new Set<string>();
    const related = (relationsByTerm.get(data.id) ?? [])
      .filter((item) => {
        if (seenRelated.has(item.id)) return false;
        seenRelated.add(item.id);
        return true;
      })
      .sort(
        (left, right) =>
          Number(tierMap.get(right.id) === 'A') - Number(tierMap.get(left.id) === 'A') ||
          left.nameZh.localeCompare(right.nameZh, 'zh-CN'),
      )
      .slice(0, 4);

    return {
      id: data.id,
      url: `/terms/${data.id}/`,
      nameZh: data.nameZh,
      nameEn: data.nameEn,
      abbreviations: data.abbreviations,
      aliases: data.aliases.map((alias) => alias.value),
      summary: data.summary,
      intuition: extractIntuition(body, data.summary),
      tier: isHot ? 'hot' : 'fallback',
      chain: chainOrder,
      isStationCore,
      stationShort: short,
      stationTitle: station.nameZh,
      stationQuestion: station.question,
      solves: data.boundaries?.solves ?? '',
      notSolves: data.boundaries?.notSolves ?? '',
      confusions,
      minAction: data.minAction ?? '',
      related,
    };
  });

  terms.sort((left, right) => sortWorkbenchTerms(left, right, stationCoreOrder));

  const stations: WorkbenchStation[] = [...project.chain]
    .sort((left, right) => left.order - right.order)
    .map((station) => {
      const { short, title } = splitStationName(station.nameZh);
      const stationTerms = terms.filter((term) => term.chain === station.order);
      const hotTerms = stationTerms.filter((term) => term.tier === 'hot');
      const fallbackTerms = stationTerms.filter((term) => term.tier === 'fallback');
      return {
        order: station.order,
        id: station.id,
        short,
        title,
        nameZh: station.nameZh,
        question: station.question,
        goal: station.goal,
        action: station.action,
        hotTerms,
        fallbackTerms,
        totalCount: stationTerms.length,
      };
    });

  return {
    stations,
    terms,
    hotCount: terms.filter((term) => term.tier === 'hot').length,
    totalCount: terms.length,
  };
}
