const { test, expect } = require('@playwright/test');
const button = (scope, name) => scope.getByRole('button', { name, exact: true });

test('preview, navigate and sign off nested work without discarding a child draft', async ({
  page,
}, info) => {
  test.setTimeout(60000);
  const api = page.request;
  const auth = await api.post('/api/login', {
    data: { user: 'Stephan', id: '123', password: 'Testing' },
  });
  expect(auth.ok()).toBeTruthy();
  const { config, version } = await (await api.get('/api/workflow-config')).json();
  const node = (id, name, parent = '', other = {}) => ({
    id,
    name,
    parent,
    type: parent ? 'object' : 'stage',
    completion: 'manual',
    fields: [],
    permissions: {},
    ...other,
  });
  const id = 'nested-' + Date.now();
  config.workflows.push({
    id,
    name: 'Drawing review',
    projectType: 'internal_eer',
    stages: ['Preparation', 'Delivery'],
    description: 'Check drawings and collect approval before delivery.',
    nodes: [
      node('prep', 'Preparation'),
      node('delivery', 'Delivery'),
      node('review', 'Technical review', 'prep'),
      node('drawing', 'Check drawings', 'review', {
        fields: [
          {
            id: 'drawing-ref',
            label: 'Drawing reference',
            type: 'text',
            required: true,
          },
        ],
      }),
      node('assess', 'Assess changes', 'prep', { parallelWithPrevious: true }),
    ],
    objects: [],
  });
  const save = await api.put('/api/workflow-config', {
    data: { config, expectedVersion: version },
  });
  expect(save.status()).toBe(200);
  try {
    await page.goto('/');
    await button(page, 'Project Register').click();
    await button(page, '+ New project').click();
    await page.getByLabel('Project type', { exact: true }).selectOption('internal_eer');
    await page.getByLabel('Workflow', { exact: true }).selectOption(id);
    const title = 'Wing bracket review';
    await page.getByLabel('Record name (optional)').fill(title);
    const manager = page.getByLabel('Project manager', { exact: true });
    await manager.selectOption('');
    await expect(button(page, 'Save project')).toBeDisabled();
    await expect(page.getByText(/Select a manager or supervisor/)).toBeVisible();
    await manager.selectOption({ label: 'Stephan' });
    const preview = page.getByRole('complementary', { name: 'Workflow preview' });
    await expect(preview.getByText('Check drawings', { exact: true })).toBeVisible();
    await expect(preview).toContainText('2 children');
    await expect(preview).toContainText('Parallel');
    const first = preview.locator('summary').first();
    await first.click();
    await expect(preview.getByText('Check drawings', { exact: true })).toBeHidden();
    await first.click();
    await page.screenshot({ path: info.outputPath('preview.png') });
    await button(page, 'Save project').click();
    const dialog = page.getByRole('dialog', {
      name: 'Project: ' + title,
      exact: true,
    });
    const nav = dialog.getByRole('navigation', {
      name: 'Project workflow objects',
    });
    const details = dialog.getByRole('region', {
      name: 'Selected workflow object',
    });
    await expect(button(nav, 'Preparation')).toContainText('0/2 children complete');
    await page.screenshot({ path: info.outputPath('parent.png') });
    await button(nav, 'Collapse Preparation').click();
    await expect(button(nav, 'Check drawings')).toHaveCount(0);
    await button(details, 'Open child · Technical review').click();
    await expect(button(nav, 'Technical review')).toHaveAttribute('aria-current', 'step');
    await button(details, 'Open child · Check drawings').click();
    const field = details.getByLabel('Drawing reference');
    await field.fill('ETS-42');
    for (const target of [
      button(nav, 'Collapse Preparation'),
      button(details, 'Parent · Technical review'),
    ]) {
      page.once('dialog', (d) => d.dismiss());
      await target.click();
      await expect(field).toHaveValue('ETS-42');
    }
    await expect(button(nav, 'Check drawings')).toBeInViewport({ ratio: 0.99 });
    await page.screenshot({ path: info.outputPath('workspace.png') });
    await button(details, 'Save object fields').click();
    await button(details, 'Mark complete').click();
    await expect(button(nav, 'Technical review')).toContainText('1/1 child complete');
    await button(details, 'Parent · Technical review').click();
    await details.getByLabel('Workflow comment').fill('Checked');
    await button(details, 'Sign off parent').click();
    await expect(button(nav, 'Preparation')).toContainText('1/2 children complete');
    await expect(button(nav, 'Delivery')).toContainText('Pending');
    await page.setViewportSize({ width: 390, height: 770 });
    await button(details, 'Parent · Preparation').click();
    await button(details, 'Open child · Assess changes').click();
    await expect(button(nav, 'Assess changes')).toHaveAttribute('aria-current', 'step');
    await expect(details.getByRole('heading', { name: 'Assess changes' })).toBeInViewport();
    for (const area of [dialog, nav, details])
      expect(await area.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy();
    await page.screenshot({ path: info.outputPath('phone.png') });
  } finally {
    // Other specs use the same disposable server and expect the original catalogue.
    const current = await (await api.get('/api/workflow-config')).json();
    current.config.workflows = current.config.workflows.filter((w) => w.id !== id);
    const restored = await api.put('/api/workflow-config', {
      data: { config: current.config, expectedVersion: current.version },
    });
    expect(restored.status()).toBe(200);
    expect((await restored.json()).config.workflows.some((w) => w.id === id)).toBe(false);
  }
});
