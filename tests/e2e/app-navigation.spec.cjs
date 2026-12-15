const {test,expect}=require('@playwright/test');

async function login(page){
 await page.goto('/');
 await page.getByLabel('Username',{exact:true}).fill('Stephan');
 await page.getByLabel('User ID',{exact:true}).fill('123');
 await page.getByLabel('Password',{exact:true}).fill('Testing');
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Overview',level:1})).toBeVisible();
}

test('desktop navigation stays in view and scrolls independently on long pages and short screens',async({page},testInfo)=>{
 await page.setViewportSize({width:1440,height:900});
 await login(page);
 await page.route('**/api/bootstrap',async route=>{
  const headers={...route.request().headers()};delete headers['if-none-match'];
  const response=await route.fetch({headers}),data=await response.json();
  await route.fulfill({response,json:{...data,audit:Array.from({length:80},(_,i)=>({id:'navigation-audit-'+i,ts:'2026-12-15T08:00:00Z',user:'Sample reviewer',text:'Sample activity '+i+' for the navigation scroll regression.'}))}});
 });
 await page.reload();
 const sidebar=page.getByRole('complementary',{name:'Main navigation',exact:true});
 for(const [mode,height]of [['light',900],['dark',600]]){
  await page.setViewportSize({width:1440,height});
  await page.evaluate(theme=>document.documentElement.dataset.theme=theme,mode);
  await sidebar.getByRole('button',{name:'Audit & History',exact:true}).click();
  await expect(page.locator('#page-heading')).toBeFocused();
  await expect(sidebar.getByRole('button',{name:'Audit & History',exact:true})).toHaveAttribute('aria-current','page');
  await page.mouse.move(1000,450);await page.mouse.wheel(0,650);
  await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBeGreaterThan(400);
  const box=await sidebar.boundingBox();expect(Math.abs(box.y)).toBeLessThan(1);expect(box.height).toBeLessThanOrEqual(height);
  const before=await page.evaluate(()=>window.scrollY);
  await sidebar.evaluate(e=>e.scrollTop=e.scrollHeight);
  await expect(sidebar.getByRole('button',{name:'Help & guides',exact:true})).toBeInViewport();
  await page.mouse.move(100,height-60);await page.mouse.wheel(0,600);
  expect(await page.evaluate(()=>window.scrollY)).toBe(before);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:testInfo.outputPath('navigation-desktop-'+mode+'.png')});
  await sidebar.getByRole('button',{name:'Help & guides',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBe(0);
  await expect(page.locator('#page-heading')).toHaveText('Help & guides');
  await expect(page.locator('#page-heading')).toBeFocused();
 }
});

test('small-screen menu stays reachable, dismisses accessibly and preserves unsaved edits',async({page},testInfo)=>{
 await page.setViewportSize({width:390,height:640});await login(page);
 const sidebar=page.getByRole('complementary',{name:'Main navigation',exact:true}),toggle=sidebar.getByRole('button',{name:'Main menu',exact:true});
 await expect(toggle).toHaveAttribute('aria-expanded','false');
 await expect(sidebar.getByRole('button',{name:'My Work',exact:true})).not.toBeVisible();
 await toggle.click();await expect(toggle).toHaveAttribute('aria-expanded','true');
 await sidebar.getByRole('button',{name:'Help & guides',exact:true}).scrollIntoViewIfNeeded();
 await page.screenshot({path:testInfo.outputPath('navigation-mobile-menu.png')});
 await sidebar.getByRole('button',{name:'Help & guides',exact:true}).click();
 await expect(toggle).toHaveAttribute('aria-expanded','false');await expect(page.locator('#page-heading')).toBeFocused();
 await page.evaluate(()=>window.scrollTo(0,700));
 expect(Math.abs((await sidebar.boundingBox()).y)).toBeLessThan(1);
 await toggle.click();await page.keyboard.press('Escape');await expect(toggle).toBeFocused();await expect(toggle).toHaveAttribute('aria-expanded','false');
 await toggle.click();await page.mouse.click(380,635);await expect(toggle).toHaveAttribute('aria-expanded','false');
 await toggle.click();await sidebar.getByRole('button',{name:'Project Settings',exact:true}).click();
 await page.getByRole('button',{name:'Task rules',exact:true}).click();
 const required=page.getByRole('checkbox',{name:'Require recorded hours or a lead-approved zero-hours reason before completing a task',exact:true});await expect(required).toBeEnabled();const saved=await required.isChecked();await required.setChecked(!saved);
 await toggle.click();page.once('dialog',dialog=>dialog.dismiss());await sidebar.getByRole('button',{name:'Project Register',exact:true}).click();
 await expect(page.locator('#page-heading')).toHaveText('Project Settings');await expect(toggle).toHaveAttribute('aria-expanded','true');
 await page.keyboard.press('Escape');expect(await required.isChecked()).toBe(!saved);
 await toggle.click();page.once('dialog',dialog=>dialog.accept());await sidebar.getByRole('button',{name:'Project Register',exact:true}).click();
 await expect(page.locator('#page-heading')).toHaveText('Project Register');await expect(toggle).toHaveAttribute('aria-expanded','false');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:testInfo.outputPath('navigation-mobile-content.png')});
});

test('navigation respects existing role visibility, skips empty sections and supports skipping to content',async({page})=>{
 await login(page);
 await page.route('**/api/bootstrap',async route=>{
  const headers={...route.request().headers()};delete headers['if-none-match'];
  const response=await route.fetch({headers}),data=await response.json();
  await route.fulfill({response,json:{...data,permissions:{}}});
 });
 await page.reload();
 const sidebar=page.getByRole('complementary',{name:'Main navigation',exact:true});
 await expect(sidebar.getByRole('button',{name:'Manage Users',exact:true})).toHaveCount(0);
 await expect(sidebar.getByRole('navigation',{name:'ADMINISTRATION',exact:true})).toHaveCount(0);
 await expect(sidebar.getByRole('button',{name:'Overview',exact:true})).toHaveAttribute('aria-current','page');
 const skip=page.getByRole('link',{name:'Skip to content',exact:true});await skip.focus();await expect(skip).toBeInViewport();await page.keyboard.press('Enter');await expect(page.locator('#main-content')).toBeFocused();
 await page.evaluate(()=>document.documentElement.style.fontSize='200%');
 await sidebar.getByRole('button',{name:'Help & guides',exact:true}).click();await expect(page.locator('#page-heading')).toBeFocused();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
