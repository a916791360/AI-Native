import { expect, test } from '@playwright/test';

test('renders 8 compact stations and updates the sticky desktop inspector in-place without navigating away', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'Desktop split-pane test runs on desktop viewports');

  await page.goto('/map/');

  const stations = page.locator('[data-station-order]');
  await expect(stations).toHaveCount(8);

  // Default desktop inspector pre-populated with Station 1 first hot term
  const inspector = page.locator('.map-inspector');
  await expect(inspector).toBeVisible();
  await expect(inspector.locator('.insight-title')).toHaveText('大语言模型');

  // Click MCP in Station 5 -> inspector updates in-place without page reload
  await page.locator('[data-map-term="model-context-protocol"]').click();
  await expect(inspector.locator('.insight-title')).toHaveText('模型上下文协议');
  await expect(page.locator('[data-station-order="5"]')).toHaveAttribute('data-active', 'true');
  await expect(page).toHaveURL(/\/map\/\?term=model-context-protocol$/);

  // Expanding station fallback terms works via native <details>
  const firstDetails = page.locator('[data-station-order="1"] .map-more-details');
  await firstDetails.locator('summary').click();
  await expect(firstDetails).toHaveAttribute('open', '');

  // Standalone link points to the active term page
  await expect(page.locator('[data-map-standalone]')).toHaveAttribute(
    'href',
    '/terms/model-context-protocol/',
  );

  // Clicking ASCII/CJK term pills must not shift sibling pill X coordinates or inspector box height
  const inspectorBefore = await inspector.boundingBox();
  const siblingBefore = await page.locator('[data-map-term="vibe-coding"]').boundingBox();
  await page.locator('[data-map-term="ai-agent"]').click();
  await expect(inspector.locator('.insight-title')).toHaveText('AI Agent');
  const inspectorAfter = await inspector.boundingBox();
  const siblingAfter = await page.locator('[data-map-term="vibe-coding"]').boundingBox();
  expect(Math.abs(siblingAfter!.x - siblingBefore!.x)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(inspectorAfter!.height - inspectorBefore!.height)).toBeLessThanOrEqual(0.5);
});

test('uses bottom-sheet native dialog drawer on mobile viewports without clipping the close button', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();

  await page.goto('/map/');
  await expect(page.locator('.map-inspector')).toBeHidden();

  await page.locator('[data-map-term="agent-to-agent"]').click();
  const drawer = page.locator('#wb-term-drawer');
  await expect(drawer).toHaveAttribute('open', '');
  await expect(drawer.locator('#wb-drawer-title')).toHaveText('A2A 智能体协作协议');

  const closeBox = await drawer.locator('[data-drawer-close]').boundingBox();
  expect(closeBox).not.toBeNull();
  expect(closeBox!.y).toBeGreaterThanOrEqual(0);
  expect(closeBox!.y + closeBox!.height).toBeLessThanOrEqual(844);

  await drawer.locator('[data-drawer-close]').click();
  await expect(drawer).not.toHaveAttribute('open', '');

  await context.close();
});

test('keeps all station links usable without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();

  await page.goto('/map/');
  await expect(page.locator('[data-station-order]')).toHaveCount(8);
  await page.locator('[data-map-term="reasoning-model"]').click();
  await expect(page).toHaveURL(/\/terms\/reasoning-model\/$/);
  await expect(page.locator('h1')).toHaveText('推理模型');

  await context.close();
});
