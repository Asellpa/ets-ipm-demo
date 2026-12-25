const {test,expect}=require('@playwright/test');
async function login(page,name='Stephan',id='123'){
 await page.goto('/');await page.getByLabel('Username').fill(name);await page.getByLabel('User ID').fill(id);await page.getByLabel('Password').fill('Testing');
 await page.getByRole('button',{name:'Sign in'}).click();await expect(page.getByRole('heading',{name:'Overview',level:1})).toBeVisible();
}
const nav=(page,name)=>page.getByRole('button',{name,exact:true}).click();
async function send(page,method,route,data){const r=await page.request[method]('/api'+route,{data});const body=await r.json();expect(r.ok(),JSON.stringify(body)).toBe(true);return body;}
async function setup(page,taskFields={}){
 const key=Date.now().toString(36),name='Engineer '+key;
 const user=await send(page,'post','/admin/users',{name,username:name,userId:key,password:'Testing',profileId:'prof-tse'});
 const {project}=await send(page,'post','/projects',{type:'commercial',workflowId:'commercial',stage:'Awarded',title:'Awarded '+key});
 const {task}=await send(page,'post','/tasks',{projectId:project.id,title:'Bracket '+key,assigneeId:user.id,mhEstimate:2.5,...taskFields});
 return {key,name,project,task};
}
async function openEditor(page,s){
 await nav(page,'Tasks & Departments');await page.getByLabel('Project',{exact:true}).selectOption(s.project.id);
 await page.locator('tr',{hasText:s.task.title}).getByRole('button',{name:'Edit',exact:true}).click();await expect(page.getByRole('button',{name:'Save task'})).toBeEnabled();
}
test('an engineer saves My Work while the newest project is a restricted RFQ',async({page,browser})=>{
 await login(page);const s=await setup(page);const {project:rfq}=await send(page,'post','/projects',{type:'commercial',workflowId:'commercial',title:'Newest RFQ '+s.key});
 const context=await browser.newContext(),engineer=await context.newPage();
 try{
  await login(engineer,s.name,s.key);await nav(engineer,'My Work');await engineer.locator('tr',{hasText:s.task.title}).getByRole('button',{name:'Edit',exact:true}).click();
  await engineer.getByLabel('Status',{exact:true}).selectOption('Ongoing');await engineer.getByRole('button',{name:'Save task'}).click();
  await expect(engineer.locator('tr',{hasText:s.task.title})).toContainText('Ongoing');
 }finally{await context.close();await send(page,'delete','/projects/'+rfq.id);}
});
test('part-hour estimates save, and unsaved task edits ask before leaving',async({page})=>{
 await login(page);const s=await setup(page);await openEditor(page,s);
 await page.getByLabel('Title').fill(s.task.title+' renamed');
 const messages=[];page.once('dialog',d=>{messages.push(d.message());void d.dismiss();});await nav(page,'Overview');
 expect(messages).toHaveLength(1);await expect(page.getByLabel('Title')).toHaveValue(s.task.title+' renamed');
 await page.getByLabel('Estimated MH').fill('3.25');await page.getByRole('button',{name:'Save task'}).click();
 await expect(page.locator('tr',{hasText:s.task.title+' renamed'})).toContainText('3.25');
 page.once('dialog',d=>{messages.push(d.message());void d.accept();});await nav(page,'Overview');await expect(page.getByRole('heading',{name:'Overview',level:1})).toBeVisible();expect(messages).toHaveLength(1);
});
test('leaving while a task save is under way does not ask about unsaved edits',async({page})=>{
 await login(page);const s=await setup(page);await openEditor(page,s);
 await page.getByLabel('Title').fill(s.task.title+' saved');const messages=[];page.on('dialog',d=>{messages.push(d.message());void d.dismiss();});
 await page.route('**/api/tasks/**',async route=>{await new Promise(r=>setTimeout(r,1000));await route.continue();});
 const saved=page.waitForResponse(r=>r.request().method()==='PATCH');await page.getByRole('button',{name:'Save task'}).click();await nav(page,'Overview');
 await expect(page.getByRole('heading',{name:'Overview',level:1})).toBeVisible();expect((await saved).status()).toBe(200);expect(messages).toEqual([]);
});
test('Actual MH points to the time log when recorded time is required',async({page})=>{
 await login(page);const s=await setup(page);let policy=await (await page.request.get('/api/task-completion-policy')).json();
 await send(page,'put','/task-completion-policy',{required:true,expectedVersion:policy.version});
 try{await page.reload();await openEditor(page,s);await expect(page.getByLabel('Actual MH')).toBeDisabled();await expect(page.getByText('Calculated from the time log.')).toBeVisible();}
 finally{policy=await (await page.request.get('/api/task-completion-policy')).json();await send(page,'put','/task-completion-policy',{required:false,expectedVersion:policy.version});}
});
test('My Work counts overdue tasks by the local date after midnight',async({page,browser})=>{
 await login(page);const today=new Date().toISOString().slice(0,10);const s=await setup(page,{dueDate:today});
 const context=await browser.newContext({timezoneId:'Asia/Dubai'}),engineer=await context.newPage();
 try{
  // 21:30 UTC is 01:30 on the next day in Dubai.
  await engineer.clock.install({time:new Date(today+'T21:30:00Z')});await login(engineer,s.name,s.key);await nav(engineer,'My Work');
  await expect(engineer.locator('.stat',{hasText:'Overdue tasks'}).locator('strong')).toHaveText('1');
 }finally{await context.close();}
});
test('a lost connection is announced and clears when the service returns',async({page})=>{
 await login(page);await page.route('**/api/bootstrap',route=>route.abort());
 await expect(page.getByRole('alert')).toContainText('Connection lost',{timeout:15000});
 await page.unroute('**/api/bootstrap');await expect(page.getByText('Connection lost')).toHaveCount(0,{timeout:15000});
});
test('one unreadable record leaves navigation available',async({page})=>{
 await login(page);await page.route('**/api/bootstrap',async route=>{
  const headers={...route.request().headers()};delete headers['if-none-match'];const response=await route.fetch({headers});
  const data=await response.json();data.projects.unshift({id:'broken',wbs:'X',type:'commercial',title:{a:1}});await route.fulfill({response,json:data});
 });
 await expect(page.getByRole('heading',{name:'This page could not be displayed'})).toBeVisible({timeout:15000});
 await nav(page,'Help & guides');await expect(page.getByRole('heading',{name:'This page could not be displayed'})).toHaveCount(0);await expect(page.locator('#page-heading')).toHaveText('Help & guides');
});
test('a slow duplicate load does not undo project type edits',async({page})=>{
 await login(page);await nav(page,'Project Settings');let calls=0;
 await page.route('**/api/project-types',async route=>{if(++calls===2)await new Promise(r=>setTimeout(r,1500));await route.continue();});
 await page.getByRole('button',{name:'Project types',exact:true}).click();
 const name=page.getByLabel('Type name 1',{exact:true});await name.fill('Edited name');
 await page.waitForTimeout(2500);await expect(name).toHaveValue('Edited name');
});
test('the default register fits a laptop screen without scrolling sideways',async({page})=>{
 await login(page);const s=await setup(page);await page.setViewportSize({width:1366,height:768});
 await send(page,'post','/import',{rows:[{WBS:'LONG-CODE-'+s.key.toUpperCase(),Level:1,Project:'Recertification documentation '+s.key,Status:'Ongoing'}]});
 const {config}=await (await page.request.get('/api/register-config')).json();
 const columns=require('../../register-fields.js').defaults.columns;
 await send(page,'put','/register-config',{...config,columns,editable:config.editable.filter(k=>columns.includes(k))});
 try{await nav(page,'Project Register');const table=page.locator('.project-register-scroll');await expect(table.locator('tbody tr').first()).toBeVisible();expect(await table.evaluate(e=>e.scrollWidth-e.clientWidth)).toBeLessThanOrEqual(1);}
 finally{await send(page,'put','/register-config',config);}
});
