const { test, expect } = require('@playwright/test');
const { signOut } = require('./account-actions.cjs');
const button = (page, name) => page.getByRole('button', { name, exact: true });
const heading = (page) => page.locator('#page-heading');

test.beforeEach(async ({ page }) => {
  const response = await page.request.post('/api/login', {
    data: { user: 'Stephan', id: '123', password: 'Testing' },
  });
  expect(response.status()).toBe(200);
  await page.goto('/');
  await expect(heading(page)).toHaveText('Overview');
});

test('Back follows in-app links and sidebar history once, without exiting or crossing sessions', async ({
  page,
}) => {
  const back = button(page, 'Back');
  await expect(back).toBeDisabled();
  await expect(button(page, 'My roadmap')).toHaveCount(0);
  const url = page.url();
  await button(page, 'My Work').click();
  await button(page, 'My Work').click();
  await button(page, 'Open checklists').click();
  await expect(heading(page)).toHaveText('Shift Checklists');
  await button(page, 'Help & guides').click();
  for (const expected of ['Shift Checklists', 'My Work', 'Overview']) {
    await back.focus();
    await page.keyboard.press('Enter');
    await expect(heading(page)).toHaveText(expected);
    await expect(heading(page)).toBeFocused();
    await expect(button(page, expected)).toHaveAttribute('aria-current', 'page');
  }
  await expect(back).toBeDisabled();
  expect(page.url()).toBe(url);

  await button(page, 'Project Register').click();
  await signOut(page);
  await expect(back).toHaveCount(0);
  await page.getByLabel('Username', { exact: true }).fill('Stephan');
  await page.getByLabel('User ID', { exact: true }).fill('123');
  await page.getByLabel('Password', { exact: true }).fill('Testing');
  await button(page, 'Sign in').click();
  await expect(heading(page)).toHaveText('Overview');
  await expect(back).toBeDisabled();
});

test('Back on a narrow screen leaves the project editor before the register and preserves a cancelled draft', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 730 });
  const back = button(page, 'Back');
  await button(page, 'Main menu').click();
  await button(page, 'Project Register').click();
  await expect(back).toBeInViewport();
  const search = page.getByLabel('Search projects', { exact: true });
  await search.fill('No matching title');
  await button(page, '+ New project').click();
  const title = page.getByLabel('Record name (optional)');
  await title.fill('Keep this draft');
  page.once('dialog', (d) => d.dismiss());
  await back.click();
  await expect(title).toHaveValue('Keep this draft');
  page.once('dialog', (d) => d.accept());
  await back.click();
  await expect(search).toHaveValue('No matching title');
  await expect(heading(page)).toHaveText('Project Register');
  await back.click();
  await expect(heading(page)).toHaveText('Overview');
  await expect(back).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Back keeps workflow drafts in the library and guards page exits, including register settings', async ({
  page,
}) => {
  const back = button(page, 'Back');
  await button(page, 'Project Settings').click();
  await button(page, 'Open Designer').first().click();
  await page.getByLabel('Workflow name', { exact: true }).fill('Unsaved navigation draft');
  await back.click();
  await expect(page.getByRole('heading', { name: 'Unsaved navigation draft' })).toBeVisible();
  page.once('dialog', (d) => d.dismiss());
  await back.click();
  await expect(button(page, 'Save workflows')).toBeEnabled();
  page.once('dialog', (d) => d.accept());
  await back.click();
  await expect(heading(page)).toHaveText('Overview');
  await button(page, 'Project Settings').click();
  await button(page, 'Register configuration').click();
  const field = page.getByLabel('Show A/C Reg', { exact: true });
  const original = await field.isChecked();
  await field.setChecked(!original);
  page.once('dialog', (d) => d.dismiss());
  await back.click();
  expect(await field.isChecked()).toBe(!original);
  page.once('dialog', (d) => d.accept());
  await back.click();
  await expect(back).toBeDisabled();
});

async function revokeUserManagement(page) {
  await page.route('**/api/bootstrap', async (route) => {
    const headers = { ...route.request().headers() };
    delete headers['if-none-match'];
    const response = await route.fetch({ headers });
    const data = await response.json();
    await route.fulfill({
      response,
      json: { ...data, permissions: { ...data.permissions, manageUsers: false } },
    });
  });
  await expect(button(page, 'Manage Users')).toHaveCount(0);
}

test('permission changes keep an accessible page but discard the entire previous trail', async ({
  page,
}) => {
  await button(page, 'My Work').click();
  await button(page, 'Manage Users').click();
  await button(page, 'Project Register').click();
  await revokeUserManagement(page);
  await expect(heading(page)).toHaveText('Project Register');
  await button(page, 'Back').click();
  await expect(heading(page)).toHaveText('Overview');
  await expect(button(page, 'Back')).toBeDisabled();
});

test('losing access to the open page returns to Overview without a Back destination', async ({
  page,
}) => {
  await button(page, 'Project Register').click();
  await button(page, 'Manage Users').click();
  await revokeUserManagement(page);
  await expect(heading(page)).toHaveText('Overview');
  await expect(button(page, 'Back')).toBeDisabled();
});
