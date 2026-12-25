const { test, expect } = require('@playwright/test');
const { withTestServer } = require('../fixtures/roadmap-server.cjs');

const button = (page, name) => page.getByRole('button', { name, exact: true });
const field = (page, name) => page.getByLabel(name, { exact: true });

test('tester can plan personal work, filter, edit and keep items across visits', async ({
  page,
}, info) => {
  await withTestServer(async ({ url, credentials }) => {
    // Keep the normal browser suite on its own DB. Route only this context to
    // a temporary TEST API, including real authentication and revision checks.
    const login = await page.request.post(url + '/login', { data: credentials });
    expect(login.status()).toBe(200);
    await page.route('**/api/**', async (route) => {
      const suffix = new URL(route.request().url()).pathname.slice('/api'.length);
      const response = await route.fetch({ url: url + suffix });
      await route.fulfill({ response });
    });
    await page.setViewportSize({ width: 1440, height: 850 });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    await button(page, 'My roadmap').click();
    await expect(button(page, 'Verify the DEMO snapshot and update')).toBeVisible();
    const held = button(page, 'Delegated Tech Pub user administration');
    await expect(held).toBeVisible();
    await page.screenshot({ path: info.outputPath('roadmap.png') });
    await button(page, 'My actions').click();
    await expect(held).toHaveCount(0);
    await button(page, 'New item').click();
    const dialog = page.getByRole('dialog', { name: 'New roadmap item' });
    const title = 'Review mobile navigation';
    await field(dialog, 'Title').fill(title);
    await dialog.getByRole('combobox', { name: 'Priority' }).selectOption('P0');
    await field(dialog, 'Due date').fill('2025-04-09');
    await field(dialog, 'Notes').fill('Keep <b>notes</b> as text');
    page.once('dialog', (d) => d.dismiss());
    await page.keyboard.press('Escape');
    await expect(field(dialog, 'Title')).toHaveValue(title);
    await button(dialog, 'Save item').click();
    await expect(button(page, title)).toBeVisible();
    await expect(page.getByText('Keep <b>notes</b> as text')).toBeVisible();
    await field(page, 'Filter by due date').selectOption('overdue');
    await expect(button(page, title)).toBeVisible();
    await field(page, 'Status for ' + title).selectOption('done');
    await expect(button(page, title)).toHaveCount(0);
    await button(page, 'Back').click();
    await expect(page.locator('#page-heading')).toHaveText('Overview');
    await page.reload();
    await button(page, 'My roadmap').click();
    await field(page, 'Search roadmap').fill('mobile navigation');
    await expect(field(page, 'Status for ' + title)).toHaveValue('done');
    await page.setViewportSize({ width: 390, height: 760 });
    await page.emulateMedia({ colorScheme: 'light' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await button(page, title).click();
    const editor = page.getByRole('dialog', { name: 'Edit roadmap item' });
    await editor.getByRole('textbox', { name: 'Notes' }).fill('Updated');
    await button(editor, 'Save changes').click();
    await expect(page.getByText('Updated', { exact: true })).toBeVisible();
    await button(page, title).click();
    page.once('dialog', (d) => d.accept());
    await button(editor, 'Delete item').click();
    await expect(button(page, title)).toHaveCount(0);
    await button(page, 'Clear filters').click();
    await expect(held).toBeVisible();
    await page.screenshot({ path: info.outputPath('roadmap-mobile.png') });
    await page.unrouteAll({ behavior: 'wait' });
  });
});
