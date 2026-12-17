const {test, expect} = require('@playwright/test');
test('a late initial calendar response cannot replace a draft', async ({page}) => {
 await page.goto('/');
 await page.getByLabel('Username',{exact:true}).fill('Stephan');
 await page.getByLabel('User ID',{exact:true}).fill('123');
 await page.getByLabel('Password',{exact:true}).fill('Testing');
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await page.getByRole('button',{name:'Resource Planning',exact:true}).click();
 // React development StrictMode runs the initial calendar effect twice.
 let resume;
 const gate = new Promise(resolve => { resume = resolve; });
 let reads = 0;
 await page.route('**/api/work-calendar', async route => {
   if (++reads === 1) await gate;
   await route.continue();
 });
 await page.getByRole('button',{name:'Working calendar',exact:true}).click();
 const reserve = page.getByLabel('Daily reserve hours',{exact:true});
 try {
   await reserve.fill('2.5');
   await expect(reserve).toHaveValue('2.5');
   expect(reads).toBe(2);
   const late = page.waitForResponse('**/api/work-calendar');
   resume();
   await (await late).finished();
 } finally {
   resume();
 }
 await page.waitForLoadState('networkidle');
 await expect(reserve).toHaveValue('2.5', {timeout:1500});
});
