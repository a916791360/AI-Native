import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('opens directly into the Knowledge Base hot-term workbench with minimal 2-tab nav', async ({
  page,
}) => {
  await page.goto('/');

  const navLinks = page.locator('header .primary-nav a');
  await expect(navLinks).toHaveCount(2);
  await expect(navLinks.nth(0)).toHaveText('知识库');
  await expect(navLinks.nth(0)).toHaveAttribute('aria-current', 'page');
  await expect(navLinks.nth(1)).toHaveText('认知链路');

  await expect(page.locator('h1')).toHaveText('AI 热词知识库');
  await expect(page.locator('[data-term-card]')).toHaveCount(47);
  await expect(page.locator('.domain-nav, .atlas-faceoff-banner')).toHaveCount(0);

  // Confirm newly added & revived hot buzzwords appear in default hot layer
  await expect(page.locator('[data-term-card="reasoning-model"]')).toBeVisible();
  await expect(page.locator('[data-term-card="vibe-coding"]')).toBeVisible();
  await expect(page.locator('[data-term-card="agent-to-agent"]')).toBeVisible();
  await expect(page.locator('[data-term-card="context-rot"]')).toBeVisible();
  await expect(page.locator('[data-term-card="deep-research"]')).toBeVisible();

  // Switching to full catalog exposes all 184 verified selectable terms
  await page.locator('[data-kb-scope="all"]').click();
  await expect(page.locator('[data-term-card]')).toHaveCount(184);

  // Switching back to hot terms restores 47 cards
  await page.locator('[data-kb-scope="hot"]').click();
  await expect(page.locator('[data-term-card]')).toHaveCount(47);
});

test('keeps controls, cards, and viewport geometry completely stable with zero wobble on click', async ({
  page,
}) => {
  await page.goto('/');

  const rootOverflow = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    return { overflowY: style.overflowY, scrollbarGutter: style.scrollbarGutter };
  });
  expect(rootOverflow.overflowY).toBe('scroll');
  expect(rootOverflow.scrollbarGutter).toBe('stable');

  // Verify position: sticky still holds on the top header after root overflow-y: scroll
  await page.evaluate(() => window.scrollTo({ top: 400, behavior: 'instant' }));
  const headerRect = await page.locator('header.site-header').boundingBox();
  expect(Math.abs(headerRect!.y)).toBeLessThanOrEqual(1);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));

  const segBefore = await page.locator('.wb-segmented').boundingBox();
  const pill8Before = await page.locator('[data-kb-station="8"]').evaluate((el) => ({
    left: (el as HTMLElement).offsetLeft,
    width: (el as HTMLElement).offsetWidth,
  }));
  expect(segBefore).not.toBeNull();

  await page.locator('[data-kb-scope="all"]').click();
  await page.locator('[data-kb-station="5"]').click();

  const segAfter = await page.locator('.wb-segmented').boundingBox();
  const pill8After = await page.locator('[data-kb-station="8"]').evaluate((el) => ({
    left: (el as HTMLElement).offsetLeft,
    width: (el as HTMLElement).offsetWidth,
  }));
  expect(Math.abs(segAfter!.width - segBefore!.width)).toBeLessThanOrEqual(0.5);
  expect(pill8After.left).toBe(pill8Before.left);
  expect(pill8After.width).toBe(pill8Before.width);

  // Hovering a card must not shift it vertically
  const card = page.locator('[data-term-card]').first();
  const cardBefore = await card.boundingBox();
  await card.hover();
  await page.waitForTimeout(200);
  const cardAfter = await card.boundingBox();
  expect(Math.abs(cardAfter!.y - cardBefore!.y)).toBeLessThanOrEqual(0.5);
});

test('filters by the 8 cognitive chain stages cleanly', async ({ page }) => {
  await page.goto('/');

  await page.locator('[data-kb-station="5"]').click();
  await expect(page.locator('[data-kb-station="5"]')).toHaveAttribute('aria-pressed', 'true');
  const cards = page.locator('[data-term-card]');
  await expect(cards).toHaveCount(4);
  await expect(page.locator('[data-term-card="model-context-protocol"]')).toBeVisible();
  await expect(page.locator('[data-term-card="agent-to-agent"]')).toBeVisible();
});

test('EC-1: drawer in-place jumping, single-Back dismissal, direct ?term= deep link & invalid recovery', async ({
  page,
}) => {
  await page.goto('/');

  // Open MCP in native <dialog> drawer
  await page.locator('[data-term-card="model-context-protocol"]').click();
  const drawer = page.locator('#wb-term-drawer');
  await expect(drawer).toHaveAttribute('open', '');
  await expect(page).toHaveURL(/\?term=model-context-protocol$/);
  await expect(drawer.locator('#wb-drawer-title')).toHaveText('模型上下文协议');
  await expect(drawer.locator('.insight-step')).toHaveCount(4);

  // Jump in-place inside drawer to a confusion term (replaceState -> no history bloat)
  await drawer.locator('[data-wb-jump="function-calling"]').first().click();
  await expect(drawer.locator('#wb-drawer-title')).toHaveText('函数调用');
  await expect(page).toHaveURL(/\?term=function-calling$/);

  // Pressing browser Back ONCE cleanly closes drawer and returns to /
  await page.goBack();
  await expect(drawer).not.toHaveAttribute('open', '');
  await expect(page).toHaveURL(/\/$/);

  // Direct link opens target term immediately
  await page.goto('/?term=vibe-coding');
  await expect(drawer).toHaveAttribute('open', '');
  await expect(drawer.locator('#wb-drawer-title')).toHaveText('氛围编程');

  // Escape closes drawer cleanly
  await page.keyboard.press('Escape');
  await expect(drawer).not.toHaveAttribute('open', '');

  // Invalid ?term= cleans URL and shows non-blocking toast without crashing
  await page.goto('/?term=non-existent-term-xyz');
  await expect(drawer).not.toHaveAttribute('open', '');
  await expect(page.locator('[data-wb-toast]')).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});

test('EC-2: search penetrates both hot-tier and station filters, ranks abbreviations first, and restores prior state on clear', async ({
  page,
}) => {
  await page.goto('/');

  // Narrow to Station 5 hot terms first
  await page.locator('[data-kb-station="5"]').click();
  await expect(page.locator('[data-term-card]')).toHaveCount(4);

  // Search for a B-tier fallback term outside Station 5 (lora / 低秩适配)
  const search = page.locator('#wb-search-input');
  await search.fill('低秩适配');
  await expect(page.locator('[data-kb-banner]')).toBeVisible();
  await expect(page.locator('[data-term-card="lora"]')).toBeVisible();
  await expect(page.locator('[data-term-card="lora"] .kb-card-badge')).toHaveText('全库兜底');

  // Lowercase abbreviation exact match ranks #1
  await search.fill('  a2a  ');
  await expect(page.locator('[data-term-card]').first()).toHaveAttribute(
    'data-term-card',
    'agent-to-agent',
  );

  // Clearing search restores prior Station 5 hot-term view
  await page.locator('[data-kb-clear]').click();
  await expect(page.locator('[data-kb-station="5"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-term-card]')).toHaveCount(4);

  // Zero-match shows empty recovery suggestions and recovers cleanly
  await search.fill('zzzz-unknown-concept-999');
  await expect(page.locator('[data-kb-empty]')).toBeVisible();
  await page.locator('[data-empty-query="MCP"]').click();
  await expect(page.locator('[data-term-card="model-context-protocol"]')).toBeVisible();
});

test('EC-3: works without JavaScript as SSR static links and renders focused standalone term pages', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();

  await page.goto('/');
  await expect(page.locator('[data-term-card]')).toHaveCount(47);
  await page.locator('[data-term-card="model-context-protocol"]').click();
  await expect(page).toHaveURL(/\/terms\/model-context-protocol\/$/);
  await expect(page.locator('h1')).toHaveText('模型上下文协议');
  await expect(page.locator('.insight-step')).toHaveCount(4);
  await expect(page.locator('.term-prose h2')).toHaveCount(9);

  // Verify zero legacy backlinks on term pages
  await expect(
    page.locator('a[href^="/learn/"], a[href^="/routes/"], a[href^="/graph/"]'),
  ).toHaveCount(0);

  // Deprecated term page still renders cleanly with replacement link
  await page.goto('/terms/backpropagation/');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex,nofollow');
  await expect(page.locator('.term-deprecated-box')).toBeVisible();

  await context.close();
});

test('renders clean 404 page and valid crawl endpoints without deleted sections', async ({
  page,
  request,
}) => {
  await page.goto('/404');
  await expect(page.locator('h1')).toContainText('下线或不存在');
  await expect(page.getByRole('link', { name: '返回知识库' })).toHaveAttribute('href', '/');
  await expect(page.getByRole('link', { name: '查看认知链路' })).toHaveAttribute('href', '/map/');

  const robots = await request.get('/robots.txt');
  expect(await robots.text()).toContain('User-agent: *');

  const sitemap = await request.get('/sitemap.xml');
  const sitemapText = await sitemap.text();
  expect(sitemapText).toContain('<urlset');
  expect(sitemapText).not.toContain('/learn/');
  expect(sitemapText).not.toContain('/routes/');
  expect(sitemapText).not.toContain('/graph/');
});

test('passes automated accessibility checks with zero serious or critical violations', async ({
  page,
}) => {
  for (const path of ['/', '/map/', '/terms/model-context-protocol/']) {
    await page.goto(path);
    const results = await new AxeBuilder({ page }).analyze();
    const blocking = results.violations.filter((v) =>
      ['serious', 'critical'].includes(v.impact ?? ''),
    );
    expect(blocking, `Accessibility violations on ${path}`).toEqual([]);
  }
});
