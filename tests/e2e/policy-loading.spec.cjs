const {test, expect} = require('@playwright/test');
test('task rules show only the loaded policy', async ({page}) => {
 await page.goto('/');
 await page.getByLabel('Username',{exact:true}).fill('Stephan');
 await page.getByLabel('User ID',{exact:true}).fill('123');
 await page.getByLabel('Password',{exact:true}).fill('Testing');
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await page.getByRole('button',{name:'Project Settings',exact:true}).click();
 const {required} = await (await page.request.get('/api/task-completion-policy')).json();
 const policy = page.getByRole('checkbox',{name:'Require recorded hours or a lead-approved zero-hours reason before completing a task',exact:true});
 let release;
 const gate = new Promise(resolve => { release = resolve; });
 await page.route('**/api/task-completion-policy', async route => {
   await gate;
   await route.continue();
 });
 const loading = page.waitForRequest('**/api/task-completion-policy');
 try {
   await page.getByRole('button',{name:'Task rules',exact:true}).click();
   await loading;
   await expect(page.getByRole('heading',{name:'Task completion rules'})).toBeVisible();
   await expect(policy).toHaveCount(0,{timeout:1000});
 } finally { release(); }
 await expect(policy).toBeEnabled();
 await expect(policy).toBeChecked({checked:required});
});
