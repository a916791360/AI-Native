import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 1024, height: 768 },
  { name: 'mobile', width: 390, height: 844 },
] as const;

const CORE_ROUTES = ['/', '/map/', '/terms/model-context-protocol/', '/404'] as const;

test('fits every primary page in desktop, tablet, and mobile viewports with zero horizontal overflow', async ({
  browser,
}) => {
  for (const viewport of VIEWPORTS) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
    });
    const page = await context.newPage();

    for (const route of CORE_ROUTES) {
      await page.goto(route);
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        headerHeight:
          document.querySelector('header.site-header')?.getBoundingClientRect().height ?? 0,
        navCount: document.querySelectorAll('header .primary-nav a').length,
      }));

      expect(
        metrics.scrollWidth,
        `Horizontal overflow on ${route} @ ${viewport.name}`,
      ).toBeLessThanOrEqual(metrics.innerWidth);
      expect(
        metrics.headerHeight,
        `Header too tall on ${route} @ ${viewport.name}`,
      ).toBeLessThanOrEqual(72);
      expect(metrics.navCount).toBe(2);
    }

    await context.close();
  }
});

test('ships Cloudflare edge 301 redirects for all physically removed legacy sections', () => {
  const redirects = readFileSync('dist/_redirects', 'utf8');
  for (const expected of [
    '/atlas/* / 301',
    '/learn/* / 301',
    '/routes/* /map/ 301',
    '/graph/* / 301',
  ]) {
    expect(redirects).toContain(expected);
  }
});
