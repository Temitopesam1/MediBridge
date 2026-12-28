import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { comfort, signIn } from './helpers.js';

const PAGES = {
  visitor: ['/', '/login', '/join', '/join/patient', '/join/doctor', '/join/hospital', '/doctors', '/hospitals', '/articles'],
  patient: ['/home', '/doctors', '/messages', '/medicines', '/visits', '/health', '/articles', '/settings'],
  amara: ['/home', '/visits', '/messages', '/patients', '/articles/new', '/settings'],
  hospital: ['/home', '/settings'],
  admin: ['/home'],
};
// The first link to each of these is followed too, to reach pages with an id in the address.
const FOLLOW = { patient: ['/doctors/', '/messages/', '/articles/'], amara: ['/patients/'] };

const LOOKS = [
  { name: 'light, phone', viewport: { width: 390, height: 844 }, settings: { theme: 'light', text: '1' } },
  { name: 'dark, laptop', viewport: { width: 1280, height: 800 }, settings: { theme: 'dark', text: '1' } },
  { name: 'high contrast, largest text, phone', viewport: { width: 390, height: 844 }, settings: { theme: 'contrast', text: '4' } },
];

test.describe.configure({ mode: 'parallel' }); // These only read, so they can run side by side.

for (const look of LOOKS) {
  for (const [who, paths] of Object.entries(PAGES)) {
    test(`${who}: ${look.name}`, async ({ browser }) => {
      test.setTimeout(120_000);
      const context = await browser.newContext({ viewport: look.viewport, reducedMotion: 'reduce' });
      await comfort(context, look.settings);
      const page = await context.newPage();
      if (who !== 'visitor') await signIn(page, who);
      const check = async () => {
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeAttached();
        await expect(page.locator('main .loading')).toHaveCount(0);
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        const found = violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
        expect.soft(found, page.url()).toEqual([]);
        expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `sideways scrolling on ${page.url()}`).toBeLessThanOrEqual(0);
      };
      for (const path of paths) { await page.goto(path); await check(); }
      for (const prefix of FOLLOW[who] ?? []) {
        await page.goto(prefix.slice(0, -1));
        await page.locator(`main a[href^="${prefix}"]:not([href$="/new"])`).first().click();
        await page.waitForURL(`**${prefix}*`);
        await check();
      }
      await context.close();
    });
  }
}

test('the keyboard can skip to the page and open comfort settings', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Join', exact: true })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await page.getByRole('button', { name: 'Comfort' }).press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Comfort settings' });
  await dialog.getByRole('radio', { name: 'Largest' }).check();
  await dialog.getByRole('radio', { name: 'High contrast' }).check();
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-text', '4');
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'contrast');
});
