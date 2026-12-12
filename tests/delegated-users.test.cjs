const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{spawn}=require('node:child_process');
const {prepareDemo}=require('../demo-maintenance');

test('delegated user administration enforces protected accounts, scoped creation and reviewed changes',async t=>{
 const root=path.resolve(__dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'ipm-delegated-')),file=path.join(dir,'db.json');
 const seed=JSON.parse(fs.readFileSync(path.join(root,'tests/fixtures/legacy-seed.json'))),secret=crypto.randomBytes(18).toString('hex');prepareDemo(seed,secret);fs.writeFileSync(file,JSON.stringify(seed));
 let port,diagnostic='';const server=spawn(process.execPath,[path.join(root,'server.js')],{env:{...process.env,PORT:'0',ETS_DATA_DIR:dir},stdio:['ignore','pipe','pipe']});server.stderr.on('data',c=>diagnostic+=c);
 const ready=new Promise((resolve,reject)=>{let output='';server.stdout.on('data',c=>{output+=c;const m=output.match(/running on port (\d+)/);if(m){port=Number(m[1]);resolve()}});server.once('error',reject);server.once('exit',c=>reject(Error('Backend exited '+c+': '+diagnostic)))});
 try{
  let timer;try{await Promise.race([ready,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Backend timed out: '+diagnostic)),15000)})])}finally{clearTimeout(timer)}
  const call=async(cookie,route,method='GET',body)=>{const response=await fetch(`http://127.0.0.1:${port}/api${route}`,{method,headers:{Cookie:cookie||'','Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]}};
  const login=async(name,id=name,password='Testing')=>{const result=await call('','/login','POST',{user:name,id,password});assert.equal(result.status,200,JSON.stringify(result.data));return result.cookie};
  const system=await login('sysadmin','1309',secret),admin=await login('Stephan','123');
  const create=async(name,profileId='prof-tse')=>{const result=await call(admin,'/admin/users','POST',{name,username:name,userId:name,email:name+'@example.test',password:'Testing',profileId});assert.equal(result.status,201,JSON.stringify(result.data));return result.data.id};
  const delegateId=await create('Coordinator','prof-user-admin'),otherDelegateId=await create('Other-coordinator','prof-user-admin'),workerId=await create('Worker'),delegate=await login('Coordinator'),otherDelegate=await login('Other-coordinator');
  const adminId=seed.users.find(u=>u.name==='Stephan').id,systemId=seed.users.find(u=>u.username==='sysadmin').id;
  let createdId,offboardId;
  const ask=async(kind,targetId,payload={})=>{const result=await call(delegate,'/user-administration/requests','POST',{kind,targetId,payload,reason:'Synthetic reviewed request'});assert.equal(result.status,201,JSON.stringify(result.data));return result.data.request};
  const decide=(r,decision='approve',extra={})=>call(admin,'/user-administration/requests/'+r.id+'/decision','POST',{decision,reason:'Reviewed by administrator',...extra});
  await t.test('standard role is available to Stephan, not auto-assigned, and defaults to one safe creation role',async()=>{
   const roles=(await call(admin,'/admin/profiles')).data;assert.ok(roles.profiles.some(p=>p.id==='prof-user-admin'&&p.permissions.manageStaffAccounts));
   const metadata=(await call(delegate,'/user-administration')).data;assert.equal(metadata.approver,false);assert.deepEqual(metadata.allowedRoles.map(p=>p.id),['prof-tse']);
   for(const id of [adminId,systemId,delegateId,otherDelegateId]){const user=metadata.users.find(u=>u.id===id);assert.equal(user.protected,true);assert.equal(user.profileDetails,undefined);assert.equal(user.username,undefined);}
   assert.ok(!JSON.stringify(metadata).includes('passwordHash'));assert.equal((await call(await login('Worker'),'/user-administration')).status,403);
   assert.equal((await call(delegate,'/user-administration/policy','PUT',{allowedProfileIds:['prof-admin']})).status,403);
   for(const id of ['prof-admin','prof-app-admin','prof-user-admin','prof-senior']){const m=(await call(admin,'/user-administration')).data;assert.equal((await call(admin,'/user-administration/policy','PUT',{allowedProfileIds:[id],expectedVersion:m.policyVersion})).status,422);}
  });
  await t.test('delegate creates an active account with an allowed role and edits staff details without access changes',async()=>{
   const created=await call(delegate,'/admin/users','POST',{name:'Created staff',username:'created',userId:'created',password:'Testing',profileId:'prof-tse',capacity:8});assert.equal(created.status,201,JSON.stringify(created.data));createdId=created.data.id;await login('created');
   assert.equal((await call(delegate,'/admin/users/'+createdId,'PATCH',{name:'Created staff renamed',position:'Technical publications'})).status,200);
   assert.equal((await call(delegate,'/admin/users/'+workerId,'PATCH',{position:'Updated profile'})).status,200);
   for(const extra of [{profileId:'prof-admin'},{active:false},{password:'Unapproved secret'},{username:'other'},{email:'other@example.test'},{resourceEnabled:false},{permissions:{manageRoles:true}}])assert.equal((await call(delegate,'/admin/users/'+workerId,'PATCH',extra)).status,403,JSON.stringify(extra));
   for(const extra of [{profileId:'prof-admin'},{profileId:'prof-user-admin'},{username:'sysadmin'},{active:true},{passwordHash:'fake'},{resourceEnabled:false}])assert.equal((await call(delegate,'/admin/users','POST',{name:'Attack',username:'attack',userId:'attack',password:'Testing',profileId:'prof-tse',...extra})).status,403,JSON.stringify(extra));
   assert.equal((await call(delegate,'/admin/users','POST',{name:'Bad capacity',username:'badcap',userId:'badcap',password:'Testing',profileId:'prof-tse',capacity:-8})).status,422);
   assert.equal((await call(delegate,'/admin/users','POST',{name:'Duplicate',username:'created',userId:'duplicate',password:'Testing',profileId:'prof-tse'})).status,409);
  });
  await t.test('protected targets and alternate account routes cannot bypass approval',async()=>{
   for(const id of [adminId,systemId,delegateId,otherDelegateId]){
    assert.equal((await call(delegate,'/admin/users/'+id,'PATCH',{position:'Overwritten'})).status,403);
    assert.equal((await call(delegate,'/user-administration/requests','POST',{kind:'offboard',targetId:id,payload:{},reason:'Must not change'})).status,403);
   }
   for(const [route,method,body] of [[`/admin/users/${workerId}/offboard`,'POST',{}],[`/admin/users/${workerId}/password`,'POST',{password:'Unapproved secret'}],[`/users/${workerId}`,'DELETE',{}],[`/users/${workerId}`,'PATCH',{active:false}],['/users','POST',{name:'Bypass'}],['/admin/profiles','POST',{name:'Bypass',permissions:{manageUsers:true}}],['/user-fields','PUT',{fields:[]}],['/field-config','PUT',{}],['/workflow-config','PUT',{}],['/register-config','PUT',{}]])assert.equal((await call(delegate,route,method,body)).status,403,route);
   const worker=await login('Worker');assert.equal((await call(worker,'/user-administration/requests')).status,403);
  });
  await t.test('combining roster access with delegation still cannot bypass account approval',async()=>{
   const profiles=(await call(admin,'/admin/profiles')).data.profiles,base=profiles.find(p=>p.id==='prof-tse').permissions;
   const role=(await call(admin,'/admin/profiles','POST',{name:'Roster coordinator',permissions:{...base,manageStaffAccounts:true,manageTeam:true}})).data.id;
   await create('Roster coordinator',role);const cookie=await login('Roster coordinator');
   assert.equal((await call(cookie,'/users/'+workerId,'PATCH',{position:'Roster update',capacity:7})).status,200);
   for(const patch of [{active:false},{email:'hijack@example.test'},{name:'Spoofed identity'}])assert.equal((await call(cookie,'/users/'+workerId,'PATCH',patch)).status,403);
   assert.equal((await call(cookie,'/users/'+workerId,'DELETE')).status,403);assert.equal((await call(cookie,'/users','POST',{name:'Bypass'})).status,403);
  });
  await t.test('approval is independent, audited, persistent and exactly once; rejection changes nothing',async()=>{
   offboardId=await create('Offboard staff');const workerSession=await login('Offboard staff'),r=await ask('offboard',offboardId);
   assert.equal((await call(workerSession,'/bootstrap')).status,200,'request must not disable login');
   assert.equal((await call(otherDelegate,'/user-administration/requests')).data.requests.length,0,'other delegated users cannot read the request');
   assert.equal((await call(delegate,'/user-administration/requests/'+r.id+'/decision','POST',{decision:'approve',reason:'Self approval'})).status,403);
   assert.equal((await decide(r)).status,200);assert.equal((await call(workerSession,'/bootstrap')).status,401);assert.equal((await decide(r)).status,409);
   const rejected=await ask('offboard',workerId);assert.equal((await decide(rejected,'reject')).status,200);await login('Worker');
   const saved=JSON.parse(fs.readFileSync(file));const approved=saved.userAdministrationRequests.find(x=>x.id===r.id);assert.equal(approved.requesterId,delegateId);assert.equal(approved.decidedById,adminId);assert.equal(approved.status,'Approved');assert.ok(saved.audit.some(a=>a.entityId===r.id&&a.actorId===adminId));
   const security=fs.readFileSync(path.join(dir,'security-events.jsonl'),'utf8').trim().split('\n').map(s=>JSON.parse(s));const event=security.find(e=>e.type==='administration_decision'&&e.outcome==='success'&&e.account?.id===offboardId);assert.equal(event.previousAccount.active,true);assert.equal(event.account.active,false);assert.equal(event.actor.id,adminId);
   const reactivate=await ask('activate',offboardId);assert.equal((await decide(reactivate)).status,200);await login('Offboard staff');
  });
  await t.test('passwords remain out of requests and logs; stale account approvals and lost requester permission fail closed',async()=>{
   const reset=await ask('reset_password',workerId),replacement=crypto.randomBytes(18).toString('hex'),beforeSession=await login('Worker');assert.equal((await decide(reset)).status,422);
   assert.equal((await decide(reset,'approve',{password:replacement})).status,200);assert.equal((await call(beforeSession,'/bootstrap')).status,401);await login('Worker','Worker',replacement);
   const old=await ask('offboard',workerId);assert.equal((await call(admin,'/admin/users/'+workerId,'PATCH',{position:'Changed after request'})).status,200);assert.equal((await decide(old)).status,409);assert.equal((await decide(old,'reject')).status,200);
   const revoked=await ask('offboard',workerId);assert.equal((await call(admin,'/admin/users/'+delegateId,'PATCH',{profileId:'prof-tse'})).status,200);assert.equal((await decide(revoked)).status,409);assert.equal((await call(admin,'/admin/users/'+delegateId,'PATCH',{profileId:'prof-user-admin'})).status,200);
   const raw=fs.readFileSync(file,'utf8'),log=fs.readFileSync(path.join(dir,'security-events.jsonl'),'utf8');assert.ok(!raw.includes(replacement));assert.ok(!log.includes(replacement));assert.ok(!JSON.stringify(JSON.parse(raw).userAdministrationRequests).includes('passwordHash'));assert.ok(log.includes('administration_decision'));
  });
  // Role changes revoke existing sessions, so refresh the delegate's session.
  const freshDelegate=await login('Coordinator');
  await t.test('administrators control allowed roles; an approved role change cannot grant administrative access',async()=>{
   const m=(await call(admin,'/user-administration')).data;assert.equal((await call(admin,'/user-administration/policy','PUT',{allowedProfileIds:['prof-tse','prof-ltse'],expectedVersion:m.policyVersion})).status,200);
   assert.equal((await call(admin,'/user-administration/policy','PUT',{allowedProfileIds:['prof-tse'],expectedVersion:m.policyVersion})).status,409);
   const proposed=await call(freshDelegate,'/user-administration/requests','POST',{kind:'change_role',targetId:createdId,payload:{profileId:'prof-ltse'},reason:'Assign approved lead role'});assert.equal(proposed.status,201);assert.equal((await decide(proposed.data.request)).status,200);
   assert.equal((await call(freshDelegate,'/user-administration/requests','POST',{kind:'change_role',targetId:createdId,payload:{profileId:'prof-admin'},reason:'Escalate'})).status,403);
  });
  await t.test('user and project field visibility are unchanged until approval; stale configuration never applies',async()=>{
   let fields=(await call(admin,'/user-fields')).data;assert.equal((await call(admin,'/user-fields','PUT',{fields:[{id:'field-data',label:'Mobile data',type:'text',active:true}],expectedVersion:fields.version})).status,200);
   const r=await call(freshDelegate,'/user-administration/requests','POST',{kind:'profile_field_visibility',payload:{fieldId:'field-data',active:false},reason:'Hide unused profile field'});assert.equal(r.status,201);assert.equal((await call(admin,'/user-fields')).data.fields[0].active,true);assert.equal((await decide(r.data.request)).status,200);assert.equal((await call(admin,'/user-fields')).data.fields[0].active,false);
   const meta=(await call(freshDelegate,'/user-administration')).data,w=meta.fieldCatalog.workflows[0],n=w.nodes.find(n=>n.fields.length),f=n.fields[0];const pr=await call(freshDelegate,'/user-administration/requests','POST',{kind:'project_field_visibility',payload:{workflowId:w.id,nodeId:n.id,fieldId:f.id,profileId:'prof-tse',access:'hidden',applyExisting:false},reason:'Protect this field'});assert.equal(pr.status,201,JSON.stringify(pr.data));
   assert.notEqual((await call(admin,'/field-config')).data.workflows[0].nodes.find(x=>x.id===n.id).fields.find(x=>x.id===f.id).permissions['prof-tse'],'hidden');assert.equal((await decide(pr.data.request)).status,200);
   assert.equal((await call(admin,'/field-config')).data.workflows[0].nodes.find(x=>x.id===n.id).fields.find(x=>x.id===f.id).permissions['prof-tse'],'hidden');
   const project=(await call(admin,'/projects','POST',{type:'commercial',workflowId:w.id,title:'Preserve configured workflow'})).data.project;
   const original=JSON.parse(fs.readFileSync(file)).projectWorkflows[project.id],values=JSON.stringify(original.states),nodeOrder=original.nodes.map(n=>n.id);
   const existing=await call(freshDelegate,'/user-administration/requests','POST',{kind:'project_field_visibility',payload:{workflowId:w.id,nodeId:n.id,fieldId:f.id,profileId:'prof-tse',access:'view',applyExisting:true},reason:'Apply read-only access consistently'});assert.equal(existing.status,201);assert.equal((await decide(existing.data.request)).status,200);
   const saved=JSON.parse(fs.readFileSync(file)).projectWorkflows[project.id];assert.equal(JSON.stringify(saved.states),values);assert.deepEqual(saved.nodes.map(n=>n.id),nodeOrder);assert.equal(saved.nodes.find(x=>x.id===n.id).fields.find(x=>x.id===f.id).permissions['prof-tse'],'view');
   const stale=await call(freshDelegate,'/user-administration/requests','POST',{kind:'profile_field_visibility',payload:{fieldId:'field-data',active:true},reason:'Restore profile field'});assert.equal(stale.status,201);
   fields=(await call(admin,'/user-fields')).data;assert.equal((await call(admin,'/user-fields','PUT',{fields:fields.fields.map(f=>({...f,label:'Renamed field'})),expectedVersion:fields.version})).status,200);assert.equal((await decide(stale.data.request)).status,409);assert.equal((await decide(stale.data.request,'reject')).status,200);
   const exported=(await call(system,'/export.json')).data;assert.equal(exported.userAdministrationRequests,undefined);assert.equal(exported.profiles,undefined);
  });
 }finally{if(server.exitCode===null&&server.signalCode===null){server.kill();await new Promise(r=>server.once('exit',r));}fs.rmSync(dir,{recursive:true,force:true})}
});

test('delegated creation and approvals respect company identity mode without local password operations',async()=>{
 const root=path.resolve(__dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'ipm-delegated-proxy-')),file=path.join(dir,'db.json'),seed=JSON.parse(fs.readFileSync(path.join(root,'tests/fixtures/legacy-seed.json')));prepareDemo(seed,crypto.randomBytes(18).toString('hex'));
 const admin=seed.users.find(u=>u.name==='Stephan');admin.email='admin@example.test';seed.users.push({id:'delegate-proxy',name:'Proxy coordinator',username:'proxy-coordinator',userId:'proxy-1',email:'coordinator@example.test',profileId:'prof-user-admin',active:true,capacity:8});fs.writeFileSync(file,JSON.stringify(seed));
 const proxySecret=crypto.randomBytes(32).toString('hex');let port,child;const ready=new Promise((resolve,reject)=>{child=spawn(process.execPath,[path.join(root,'server.js')],{env:{...process.env,PORT:'0',ETS_DATA_DIR:dir,AUTH_MODE:'proxy',IDENTITY_PROXY_SECRET:proxySecret},stdio:['ignore','pipe','pipe']});let output='',err='';child.stdout.on('data',c=>{output+=c;const m=output.match(/running on port (\d+)/);if(m){port=+m[1];resolve()}});child.stderr.on('data',c=>err+=c);child.once('error',reject);child.once('exit',code=>reject(Error('Backend exit '+code+': '+err)))});
 try{
  let timer;try{await Promise.race([ready,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('Proxy startup timeout')),15000))])}finally{clearTimeout(timer)}
  const call=async(email,route,method='GET',body)=>{const r=await fetch(`http://127.0.0.1:${port}/api${route}`,{method,headers:{'x-ipm-proxy-secret':proxySecret,'x-forwarded-email':email,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()}};
  const staff='coordinator@example.test',boss='admin@example.test',base={name:'Company staff',username:'company-staff',userId:'company-1',profileId:'prof-tse'};
  assert.equal((await call(staff,'/admin/users','POST',base)).status,422);
  const created=await call(staff,'/admin/users','POST',{...base,email:'new@example.test'});assert.equal(created.status,201,JSON.stringify(created.data));assert.equal((await call('new@example.test','/bootstrap')).status,200);
  assert.equal((await call(staff,'/admin/users','POST',{...base,username:'other',userId:'other',email:'new@example.test'})).status,422);
  assert.equal((await call(staff,'/admin/users','POST',{...base,username:'with-password',userId:'with-password',email:'other@example.test',password:'Not allowed'})).status,405);
  assert.equal((await call(staff,'/user-administration/requests','POST',{kind:'reset_password',targetId:created.data.id,payload:{},reason:'Reset test'})).status,405);
  const change=await call(staff,'/user-administration/requests','POST',{kind:'change_identity',targetId:created.data.id,payload:{email:'renamed@example.test'},reason:'Reviewed identity change'});assert.equal(change.status,201);
  assert.equal((await call('renamed@example.test','/bootstrap')).status,401);
  assert.equal((await call(boss,'/user-administration/requests/'+change.data.request.id+'/decision','POST',{decision:'approve',reason:'Identity verified'})).status,200);
  assert.equal((await call('new@example.test','/bootstrap')).status,401);assert.equal((await call('renamed@example.test','/bootstrap')).status,200);
  const saved=JSON.parse(fs.readFileSync(file)).users.find(u=>u.id===created.data.id);assert.equal(saved.passwordHash,undefined);assert.equal(saved.passwordSalt,undefined);
 }finally{if(child?.exitCode===null&&child.signalCode===null){child.kill();await new Promise(r=>child.once('exit',r));}fs.rmSync(dir,{recursive:true,force:true})}
});
