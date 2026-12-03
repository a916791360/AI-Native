import { describe, expect, it } from 'vitest';

import { PRIMARY_NAVIGATION, SECTIONS } from '../../src/config/sections';
import { loadProjectContent } from '../../src/lib/content/io';
import { buildWorkbenchDataset } from '../../src/lib/workbench/data';

describe('workbench architecture and curated hot terms', () => {
  it('restricts top-level navigation strictly to Knowledge Base and Cognitive Chain', () => {
    expect(SECTIONS.map((section) => section.id)).toEqual(['knowledge', 'map']);
    expect(PRIMARY_NAVIGATION).toEqual([
      { href: '/', label: '知识库', exact: true },
      { href: '/map/', label: '认知链路', exact: false },
    ]);
  });

  it('partitions all 184 selectable terms into curated hot terms and full-catalog fallbacks across 8 stations', async () => {
    const dataset = await buildWorkbenchDataset(await loadProjectContent());

    expect(dataset.stations).toHaveLength(8);
    expect(dataset.hotCount).toBe(47);
    expect(dataset.totalCount).toBe(184);
    expect(dataset.stations.every((station) => station.hotTerms.length >= 4)).toBe(true);

    const byId = new Map(dataset.terms.map((term) => [term.id, term]));
    for (const hotId of [
      'model-context-protocol',
      'agent-skills',
      'reasoning-model',
      'context-rot',
      'vibe-coding',
      'agent-to-agent',
      'deep-research',
      'chain-of-thought',
      'mixture-of-experts',
      'multi-agent-system',
      'multimodal-ai',
      'computer-use',
    ]) {
      const term = byId.get(hotId);
      expect(term?.tier).toBe('hot');
      expect(term?.solves.length).toBeGreaterThan(10);
      expect(term?.notSolves.length).toBeGreaterThan(10);
      expect(term?.confusions.length).toBeGreaterThan(0);
      expect(term?.minAction.length).toBeGreaterThan(10);
    }

    expect(byId.get('lora')?.tier).toBe('fallback');
    expect(byId.get('north-star-metric')?.tier).toBe('fallback');
  });
});
