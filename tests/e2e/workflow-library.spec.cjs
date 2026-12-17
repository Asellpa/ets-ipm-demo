const { test, expect } = require('@playwright/test');
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const card = (page, name) =>
  page.getByRole('article').filter({ has: page.getByRole('heading', { name, exact: true }) });

test.beforeEach(async ({ page }) => {
  const response = await page.request.post('/api/login', {
    data: { user: 'Stephan', id: '123', password: 'Testing' },
  });
  expect(response.status()).toBe(200);
  const user = 'Workflow administrator ' + Date.now();
  const created = await page.request.post('/api/admin/users', {
    data: {
      name: user,
      username: user,
      userId: user,
      password: 'Testing',
      profileId: 'prof-app-admin',
    },
  });
  expect(created.status()).toBe(201);
  const business = await page.request.post('/api/login', {
    data: { user, id: user, password: 'Testing' },
  });
  expect(business.status()).toBe(200);
  await page.goto('/');
  await button(page, 'Project Settings').click();
  await expect(card(page, 'Projects')).toBeVisible();
});

test('duplicate a workflow, preview recurring work, reuse a title and retire the template', async ({
  page,
}) => {
  test.setTimeout(60000);
  const name = 'Drawing review ' + Date.now();
  const title = 'Synthetic drawing package';
  const library = async () =>
    (await (await page.request.get('/api/workflow-config')).json()).config.workflows;
  const original = (await library()).find((w) => w.id === 'commercial');
  const save = async () => {
    await button(page, 'Save workflows').click();
    await expect(page.getByRole('status')).toHaveText('Workflow configuration saved');
  };
  await expect(card(page, 'Projects')).not.toContainText('0 configured objects');
  await button(card(page, 'Projects'), 'Archive').click();
  await expect(button(card(page, 'Projects'), 'Change default')).toBeVisible();
  await button(card(page, 'Projects'), 'Cancel').click();
  await button(card(page, 'Projects'), 'Duplicate').click();
  const dialog = page.getByRole('dialog', { name: 'Duplicate workflow' });
  await dialog.getByLabel('Workflow name').fill('Projects');
  await expect(button(dialog, 'Continue to designer')).toBeDisabled();
  await dialog.getByLabel('Workflow name').fill(name);
  await button(dialog, 'Continue to designer').click();
  const designer = page.getByRole('region', { name: 'Workflow designer: ' + name, exact: true });
  await designer.getByLabel('Jump to field').selectOption('5');
  await expect(designer.getByLabel('Field label 6', { exact: true })).toBeFocused();
  await button(designer, 'stage: Departments & tasks').click();
  await button(designer, 'Edit default departments & tasks ↓').click();
  await button(designer, '+ Default department').click();
  await designer.getByLabel('Department name', { exact: true }).last().fill('Design');
  await button(designer, '+ Default task').last().click();
  await designer.getByLabel('Default task title', { exact: true }).last().fill('Check drawing');
  await designer.getByLabel('Estimated hours', { exact: true }).last().fill('3.5');
  await designer
    .getByLabel(/Default role for task/)
    .last()
    .selectOption('prof-tse');
  await save();
  const list = await library();
  expect(list.find((w) => w.id === 'commercial')).toEqual(original);
  const copy = list.find((w) => w.name === name);
  expect(copy.nodes[0].fields).toEqual(original.nodes[0].fields);
  expect(copy.projectType).toBe(original.projectType);
  await button(page, 'Project Register').click();
  await page.getByLabel('Search projects', { exact: true }).fill('no match in this register');
  await button(page, '+ New project').click();
  const workflow = page.getByLabel('Workflow', { exact: true });
  const preview = page.getByRole('complementary', { name: 'Workflow preview' });
  await expect(workflow).toHaveValue('commercial');
  await expect(preview).toContainText('Type default');
  await expect(button(page, 'Configure workflows')).toHaveCount(0);
  await page.getByLabel('Project type', { exact: true }).selectOption('internal_eer');
  await expect(workflow).toHaveValue('eer');
  await expect(workflow.locator('option', { hasText: name })).toHaveCount(0);
  await page.getByLabel('Project type', { exact: true }).selectOption('commercial');
  await workflow.selectOption(copy.id);
  await expect(preview).toContainText('1 department · 1 unassigned task · 3.5 estimated hours');
  await page.getByLabel('Record name (optional)').fill(title);
  const creation = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/api/projects'),
  );
  await button(page, 'Save project').click();
  expect((await (await creation).json()).project.status).toBe('Not Started');
  const project = page.getByRole('dialog', { name: 'Project: ' + title, exact: true });
  await button(project, 'Overview').click();
  const object = project.getByRole('region', { name: 'Selected workflow object' });
  const field = object.getByLabel('Project', { exact: true });
  await expect(field).toHaveValue('');
  await button(object, 'Use record name').click();
  await expect(field).toHaveValue(title);
  await button(object, 'Save object fields').click();
  await expect(object.getByText('Object fields saved')).toBeVisible();
  await button(project, 'Close project').click();
  await expect(page.getByLabel('Search projects', { exact: true })).toHaveValue('');
  await button(page, 'Project Settings').click();
  await button(card(page, name), 'Archive').click();
  await save();
  await expect(card(page, name)).toHaveCount(0);
  const available = async () =>
    (await (await page.request.get('/api/workflow-templates')).json()).workflows.some(
      (w) => w.id === copy.id,
    );
  expect(await available()).toBe(false);
  await page.getByRole('button', { name: /^Archived \(/ }).click();
  await button(card(page, name), 'Restore').click();
  await save();
  expect(await available()).toBe(true);
});

test('a new workflow starts with one stage and an unsaved draft can be removed', async ({
  page,
}) => {
  const draft = 'Single stage draft';
  await button(page, '+ Add workflow').click();
  await page.getByLabel('Workflow name').fill(draft);
  await button(page, 'Continue to designer').click();
  await expect(button(page, 'stage: Overview')).toBeVisible();
  await expect(button(page, 'Remove item')).toBeDisabled();
  await button(page, '← Workflows').click();
  await button(card(page, draft), 'Remove draft').click();
  await expect(card(page, draft)).toHaveCount(0);
  await expect(page.locator('[data-unsaved=true]')).toHaveCount(0);
});

test('a custom type opens its default and a replacement is required before archive', async ({
  page,
}) => {
  test.setTimeout(45000);
  page.setDefaultTimeout(10000);
  const suffix = Date.now();
  const typeName = 'Support ' + suffix;
  const name = 'Single review ' + suffix;
  const typeNumber = (await (await page.request.get('/api/project-types')).json()).types.length + 1;
  const defaultPicker = page.getByLabel('Default workflow ' + typeNumber, { exact: true });
  const saveTypes = async () => {
    await button(page, 'Save project types').click();
    await expect(page.getByRole('status')).toHaveText('Project types saved');
  };
  await button(page, '+ Add workflow').click();
  await page.getByLabel('Workflow name').fill(name);
  await page.getByRole('combobox', { name: 'Available for', exact: true }).selectOption('commercial');
  await button(page, 'Continue to designer').click();
  await page.getByLabel('When to use it (optional)').fill('For a single review.');
  await button(page, 'Save workflows').click();
  await expect(page.getByRole('status')).toHaveText('Workflow configuration saved');
  await button(page, 'Project types').click();
  await button(page, '+ Add project type').click();
  await page.getByLabel('Type name ' + typeNumber, { exact: true }).fill(typeName);
  const [workflowId] = await defaultPicker.selectOption({ label: name });
  await saveTypes();
  await button(page, 'Project Register').click();
  await button(page, typeName).click();
  await button(page, '+ New project').click();
  await expect(page.getByLabel('Workflow', { exact: true })).toHaveValue(workflowId);
  await expect(page.getByRole('complementary', { name: 'Workflow preview' })).toContainText(
    'For a single review.',
  );
  await button(page, 'Cancel').click();
  await button(page, 'Project Settings').click();
  await button(card(page, name), 'Archive').click();
  await expect(card(page, name)).toContainText('Choose another default for ' + typeName);
  await button(card(page, name), 'Change default').click();
  await defaultPicker.selectOption('commercial');
  await saveTypes();
  await button(page, 'Workflows').click();
  await button(card(page, name), 'Archive').click();
  await button(page, 'Save workflows').click();
  await expect(page.getByRole('status')).toHaveText('Workflow configuration saved');
  await button(page, 'Project Register').click();
  await button(page, typeName).click();
  await button(page, '+ New project').click();
  const active = page.getByLabel('Workflow', { exact: true });
  await expect(active).toHaveValue('commercial');
  await expect(active.locator('option', { hasText: name })).toHaveCount(0);
});
