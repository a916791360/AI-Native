import type { APIRoute } from 'astro';

import { loadProjectContent } from '@/lib/content/io';
import { buildWorkbenchDataset } from '@/lib/workbench/data';

const RELATION_CODE = {
  prerequisite: 'p',
  component: 'c',
  comparison: 'm',
  application: 'a',
} as const;

export const GET: APIRoute = async () => {
  const project = await loadProjectContent();
  const dataset = await buildWorkbenchDataset(project);

  return new Response(
    JSON.stringify({
      v: 1,
      h: dataset.hotCount,
      n: dataset.totalCount,
      s: dataset.stations.map((station) => [
        station.order,
        station.short,
        station.nameZh,
        station.question,
      ]),
      t: dataset.terms.map((term) => [
        term.id,
        term.nameZh,
        term.nameEn,
        term.abbreviations,
        term.aliases,
        term.summary,
        term.tier === 'hot' ? term.intuition : '',
        term.tier === 'hot' ? 1 : 0,
        term.chain,
        term.solves,
        term.notSolves,
        term.confusions
          .slice(0, term.tier === 'hot' ? 3 : 1)
          .map((item) => [item.id, item.nameZh, item.difference, item.selectable ? 1 : 0]),
        term.tier === 'hot' ? term.minAction : '',
        term.related.slice(0, 3).map((rel) => [rel.id, RELATION_CODE[rel.type]]),
      ]),
    }),
    {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
      },
    },
  );
};
