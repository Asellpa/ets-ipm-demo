const {signOut}=require('./account-actions.cjs');
const {test,expect}=require('@playwright/test');
async function login(page,name='Stephan',id='123'){await page.goto('/');await page.getByLabel('Username',{exact:true}).fill(name);await page.getByLabel('User ID',{exact:true}).fill(id);await page.getByLabel('Password',{exact:true}).fill('Testing');await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page.getByRole('heading',{name:'Overview',level:1})).toBeVisible()}
async function open(page,title){await page.getByRole('button',{name:'Project Register',exact:true}).click();await page.getByRole('row').filter({hasText:title}).locator('.project-title-link').click();return page.getByRole('dialog',{name:'Project: '+title,exact:true})}
async function create(page,title){const r=await page.request.post('/api/projects',{data:{workflowId:'commercial',type:'commercial',title}});expect(r.status()).toBe(201);return (await r.json()).project}
async function savePricing(page,id,values){const {workflow}=await(await page.request.get('/api/projects/'+id+'/workflow')).json();const r=await page.request.patch('/api/projects/'+id+'/workflow/nodes/overview',{data:{action:'save',values,expectedRevision:workflow.revision}});expect(r.status()).toBe(200)}

test('management hands a project over from its window and an engineer then sees its tasks',async({page})=>{
 await login(page);const suffix=Date.now().toString(36),title='Handover '+suffix,project=await create(page,title);
 const people={};for(const [key,profileId] of [['lead','prof-ltse'],['eng','prof-tse']]){const name=key+suffix;const r=await page.request.post('/api/admin/users',{data:{name,username:name,userId:name,password:'Testing',profileId}});expect(r.status()).toBe(201);people[key]=name}
 expect((await page.request.post('/api/tasks',{data:{projectId:project.id,title:'Handover task '+suffix,mhEstimate:4}})).status()).toBe(201);
 await signOut(page);await login(page,people.lead,people.lead);
 let popup=await open(page,title);await expect(popup.getByText('Stage: RFQ')).toBeVisible();await expect(popup.getByLabel('Project stage',{exact:true})).toHaveCount(0);await expect(popup.getByRole('button',{name:'Hand over as Awarded',exact:true})).toHaveCount(0);await popup.getByRole('button',{name:'Close project',exact:true}).click();
 await signOut(page);await login(page,people.eng,people.eng);expect((await(await page.request.get('/api/bootstrap')).json()).tasks.some(t=>t.projectId===project.id)).toBe(false);
 await signOut(page);await login(page);popup=await open(page,title);const button=popup.getByRole('button',{name:'Hand over as Awarded',exact:true}),stage=popup.getByLabel('Project stage',{exact:true});
 page.once('dialog',d=>d.dismiss());await button.click();await expect(stage).toHaveValue('RFQ');
 page.once('dialog',d=>d.accept());await button.click();await expect(stage).toHaveValue('Awarded');await expect(button).toHaveCount(0);await popup.getByRole('button',{name:'Close project',exact:true}).click();
 await signOut(page);await login(page,people.eng,people.eng);expect((await(await page.request.get('/api/bootstrap')).json()).tasks.some(t=>t.projectId===project.id)).toBe(true);
});

test('commercial estimate uses the tracker quote fields and refuses ambiguous amounts',async({page})=>{
 await login(page);const suffix=Date.now().toString(36);
 const cases=[
  ['External',{externalQuoteValue:'AED 12,500',internalQuote:'9000'},['12,500','External quote','12,000']],
  ['Internal',{internalQuote:'9000',mhRate:'150'},['9,000','Internal quote','8,500']],
  ['Rate',{mhRate:'150'},['1,500','Estimated hours × BU-BU rate','1,000']],
  ['Currency',{externalQuoteValue:'USD 5000',internalQuote:'9000'},['USD 5000','Enter the quote as an AED amount']],
  ['None',{rom:'Confirmed (DOA)'},['Not quoted','Quote required']],
 ];
 for(const [name,values] of cases){const p=await create(page,name+' quote '+suffix);await savePricing(page,p.id,values);const r=await page.request.post('/api/tasks',{data:{projectId:p.id,title:name+' work '+suffix,mhEstimate:10,mhActual:5,status:'In Progress',assignee:'Stephan'}});expect(r.status()).toBe(201)}
 await page.reload();await page.getByRole('button',{name:'Reports',exact:true}).click();await page.getByRole('button',{name:'Commercial estimate',exact:true}).click();await page.getByLabel('Hourly labour cost',{exact:true}).fill('100');
 for(const [name,,texts] of cases){const row=page.getByRole('row').filter({hasText:name+' quote '+suffix});for(const text of texts)await expect(row).toContainText(text)}
});
