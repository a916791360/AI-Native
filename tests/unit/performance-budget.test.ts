import { describe, expect, it } from 'vitest';

import {
  evaluatePerformanceBudget,
  moduleReferences,
  type PerformanceBaseline,
  type PerformanceMetrics,
} from '../../scripts/lib/performance-budget';

const baseline: PerformanceBaseline = {
  version: 2,
  capturedAt: '2026-12-03',
  regressionThreshold: 0.15,
  absoluteLimits: {
    homeInitialJavaScriptBytes: 25 * 1024,
    mapInitialJavaScriptBytes: 25 * 1024,
    workbenchDataGzipBytes: 65 * 1024,
    largestImageBytes: 300 * 1024,
  },
  metrics: {
    homeInitialJavaScriptBytes: 15000,
    mapInitialJavaScriptBytes: 15000,
    homeCssBytes: 28000,
    workbenchDataGzipBytes: 58000,
    largestImageBytes: 120000,
  },
};

function metrics(overrides: Partial<PerformanceMetrics> = {}): PerformanceMetrics {
  return { ...baseline.metrics, ...overrides };
}

describe('release performance budget', () => {
  it('finds static and template-string dynamic module imports', () => {
    expect(
      moduleReferences('import { helper } from "./helper.js"; const chunk = import(`./chunk.js`);'),
    ).toEqual(['./helper.js', './chunk.js']);
  });

  it('accepts the recorded baseline and changes within fifteen percent', () => {
    expect(
      evaluatePerformanceBudget(
        metrics({ homeCssBytes: 31000, workbenchDataGzipBytes: 62000 }),
        baseline,
      ),
    ).toEqual([]);
  });

  it('rejects regressions over fifteen percent', () => {
    const issues = evaluatePerformanceBudget(
      metrics({ homeInitialJavaScriptBytes: 18000, mapInitialJavaScriptBytes: 18000 }),
      baseline,
    );

    expect(issues).toHaveLength(2);
    expect(issues.join('\n')).toContain('知识库首屏 JavaScript');
    expect(issues.join('\n')).toContain('认知链路首屏 JavaScript');
  });

  it('enforces the absolute limits independently of the baseline', () => {
    expect(
      evaluatePerformanceBudget(metrics({ largestImageBytes: 300 * 1024 + 1 }), baseline),
    ).toContainEqual(expect.stringContaining('absolute limit'));

    expect(
      evaluatePerformanceBudget(metrics({ workbenchDataGzipBytes: 65 * 1024 + 1 }), baseline),
    ).toContainEqual(expect.stringContaining('absolute limit'));
  });
});
