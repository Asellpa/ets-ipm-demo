const { test, expect } = require('@playwright/test');

const button = (page, name) => page.getByRole('button', { name, exact: true });
const field = (page, name) => page.getByLabel(name, { exact: true });

test.beforeEach(async ({ page }) => {
  const login = await page.request.post('/api/login', {
    data: { user: 'Stephan', id: '123', password: 'Testing' },
  });
  expect(login.status()).toBe(200);
});

test('Back protects changed user, password and team forms and ignores reverted drafts', async ({
  page,
}) => {
  await page.goto('/');
  const back = button(page, 'Back');
  await button(page, 'Manage Users').click();
  await button(page, '+ New user').click();
  const name = field(page, 'Full name');
  await name.fill('Unsaved tester');
  page.once('dialog', (dialog) => dialog.dismiss());
  await back.click();
  await expect(name).toHaveValue('Unsaved tester');
  await name.clear();
  await back.click();
  await expect(button(page, '+ New user')).toBeVisible();

  await button(page, 'Reset password').first().click();
  const password = field(page, 'New password');
  await password.fill('synthetic draft');
  page.once('dialog', (dialog) => dialog.dismiss());
  await back.click();
  await expect(password).toHaveValue('synthetic draft');
  page.once('dialog', (dialog) => dialog.accept());
  await back.click();
  await expect(password).toHaveCount(0);
  await button(page, 'Reset password').first().click();
  await expect(password).toHaveValue('');
  await back.click();

  await button(page, 'Team').click();
  await button(page, 'Edit availability').first().click();
  const position = field(page, 'Position');
  const original = await position.inputValue();
  await position.fill(original + ' draft');
  page.once('dialog', (dialog) => dialog.dismiss());
  await button(page, 'Overview').click();
  await expect(position).toHaveValue(original + ' draft');
  await position.fill(original);
  await back.click();
  await expect(position).toHaveCount(0);
  await expect(page.locator('#page-heading')).toHaveText('Team');
});

test('Back handles the task editor separately from page history and saves clear dirty state', async ({
  page,
}) => {
  const created = await page.request.post('/api/projects', {
    data: { type: 'internal_eer', workflowId: 'eer', title: 'Back navigation ' + Date.now() },
  });
  expect(created.status()).toBe(201);
  const { project } = await created.json();
  await page.goto('/');
  await button(page, 'Tasks & Departments').click();
  await field(page, 'Project').selectOption(project.id);
  const back = button(page, 'Back');
  await button(page, '+ Add').click();
  await button(page, 'New task').click();
  const title = field(page, 'Title');
  await title.fill('Draft task');
  page.once('dialog', (dialog) => dialog.dismiss());
  await back.click();
  await expect(title).toHaveValue('Draft task');
  page.once('dialog', (dialog) => dialog.accept());
  await back.click();
  await expect(title).toHaveCount(0);
  await expect(field(page, 'Project')).toHaveValue(project.id);

  await button(page, '+ Add').click();
  await button(page, 'New task').click();
  await title.fill('Saved task');
  await button(page, 'Save task').click();
  await expect(page.getByRole('row').filter({ hasText: 'Saved task' })).toBeVisible();
  await back.click();
  await expect(page.locator('#page-heading')).toHaveText('Overview');
});
