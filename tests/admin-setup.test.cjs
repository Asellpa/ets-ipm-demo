const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{spawn}=require('node:child_process');
const {prepareDemo}=require('../demo-maintenance');
test('one-time demo setup, private credential hash, owner validation and Admin privilege boundaries',async t=>{
 const root=path.resolve(__dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'ipm-admin-')),file=path.join(dir,'db.json');
 const db=JSON.parse(fs.readFileSync(path.join(root,'tests/fixtures/legacy-seed.json'),'utf8'));
 db.feedback=[{id:'keep-feedback'}];db.leave=[{id:'keep-leave'}];db.projectLinks=[{projectId:'old'}];
 const password=crypto.randomBytes(18).toString('hex');
 assert.equal(prepareDemo(db,password),true);assert.equal(db.projects.length,0);assert.equal(db.tasks.length,0);assert.equal(db.projectLinks.length,0);assert.equal(db.feedback[0].id,'keep-feedback');assert.equal(db.leave[0].id,'keep-leave');
 const sysadmin=db.users.find(u=>u.username==='sysadmin');assert.equal(sysadmin.userId,'1309');assert.equal(sysadmin.profileId,'prof-admin');assert.ok(sysadmin.passwordSalt);assert.ok(!JSON.stringify(db).includes(password));
 db.projects.push({id:'new-after-setup'});assert.equal(prepareDemo(db,'ignored-on-repeat'),false);assert.equal(db.projects.length,1,'Rerunning setup must preserve subsequent projects');db.projects=[];
 fs.writeFileSync(file,JSON.stringify(db));let port,diagnostic='';const server=spawn(process.execPath,[path.join(root,'server.js')],{env:{...process.env,PORT:'0',ETS_DATA_DIR:dir,SESSION_COOKIE_SECURE:'true'},stdio:['ignore','pipe','pipe']});server.stderr.on('data',chunk=>{diagnostic+=chunk});
 const ready=new Promise((resolve,reject)=>{let output='';server.stdout.on('data',chunk=>{output+=chunk;const m=output.match(/running on port (\d+)/);if(m){port=Number(m[1]);resolve()}});server.once('error',reject);server.once('exit',code=>reject(Error('Isolated backend exited '+code+': '+diagnostic)));});
 try{
  let timer;try{await Promise.race([ready,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Isolated backend did not become ready: '+diagnostic)),15000)})])}finally{clearTimeout(timer)}
  const call=async(cookie,route,method='GET',body)=>{const r=await fetch(`http://127.0.0.1:${port}/api${route}`,{method,headers:{Cookie:cookie,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0],attributes:r.headers.get('set-cookie')?.split(';').slice(1).map(x=>x.trim())}};
  const login=await call('','/login','POST',{user:'sysadmin',id:'1309',password});assert.equal(login.status,200);const system=login.cookie;
  const stephan = db.users.find(u=>u.name==='Stephan');
  const adminPassword = crypto.randomBytes(18).toString('hex');
  const businessLogin = () => call('', '/login', 'POST', {user:stephan.name, id:'123', password:adminPassword});
  await t.test('normalization never provisions credentials for a named account', async () => {
   const account = JSON.parse(fs.readFileSync(file)).users.find(u=>u.id===stephan.id);
   assert.ok(!account.passwordHash && !account.passwordSalt, 'unconfigured account acquired credentials');
   assert.equal((await businessLogin()).status, 401);
  });
  assert.equal((await call(system, '/admin/users/'+stephan.id+'/password', 'POST', {password:adminPassword})).status, 200);
  const admin = (await businessLogin()).cookie;
  assert.ok(admin);
  await t.test('secure cookie settings and logout of one local session', async () => {
   const other = await call('', '/login', 'POST', {user:sysadmin.username, id:sysadmin.userId, password});
   assert.equal(other.status, 200);
   assert.ok(other.cookie && other.cookie !== system);
   assert.equal((await call(other.cookie, '/bootstrap')).status, 200);
   const logout = await call(other.cookie, '/logout', 'POST');
   assert.equal(logout.status, 200);
   for (const flag of ['Secure', 'HttpOnly', 'SameSite=Lax', 'Path=/']) {
    assert.ok(other.attributes.includes(flag), 'login missing ' + flag);
    assert.ok(logout.attributes.includes(flag), 'logout missing ' + flag);
   }
   assert.ok(other.attributes.includes('Max-Age=28800'));
   assert.ok(logout.attributes.includes('Max-Age=0'));
   assert.equal((await call(other.cookie, '/bootstrap')).status, 401);
   assert.equal((await call(system, '/bootstrap')).status, 200);
  });
  for (const route of ['/admin/users', '/users']) {
   await t.test(route + ' deactivation permanently revokes existing local sessions', async () => {
    const username = 'session-' + crypto.randomUUID();
    const credentials = {user:username, id:username, password:crypto.randomBytes(18).toString('hex')};
    const created = await call(system, '/admin/users', 'POST', {
     username, name:username, userId:username, password:credentials.password, profileId:'prof-tse'
    });
    assert.equal(created.status, 201);
    const account = route + '/' + created.data.id;
    const signIn = async () => {
     const result = await call('', '/login', 'POST', credentials);
     assert.equal(result.status, 200);
     assert.ok(result.cookie);
     return result.cookie;
    };
    const first = await signIn(), second = await signIn();
    assert.equal((await call(first, '/bootstrap')).status, 200);
    for (const invalid of [null, 0, 'false']) {
     assert.equal((await call(system, account, 'PATCH', {active:invalid})).status, 422);
    }
    assert.equal((await call(first, '/bootstrap')).status, 200);
    assert.equal((await call(system, account, 'PATCH', {active:false})).status, 200);
    assert.equal((await call(first, '/bootstrap')).status, 401);
    assert.equal((await call(system, account, 'PATCH', {active:true})).status, 200);
    for (const old of [first, second]) assert.equal((await call(old, '/bootstrap')).status, 401);
    assert.equal((await call(await signIn(), '/bootstrap')).status, 200);
   });
  }
  const bootstrap=(await call(admin,'/bootstrap')).data;assert.equal(bootstrap.permissions.manageUsers,true);assert.equal(bootstrap.permissions.manageRoles,false);assert.equal(bootstrap.projects.length,0);
  assert.equal((await call(admin,'/admin/users/'+stephan.id,'PATCH',{profileId:'prof-app-admin',capacity:8})).status,200,'Admin can save their own unchanged role');
  for(const [route,method,body] of [
   ['/admin/users','POST',{name:'Escalation',username:'evil',userId:'evil',password:'Testing',profileId:'prof-admin'}],
   ['/users','POST',{name:'Escalation',profileId:'prof-admin'}],
   ['/admin/users/'+stephan.id,'PATCH',{profileId:'prof-admin'}],
   ['/admin/users/'+sysadmin.id,'PATCH',{active:false}],
   ['/admin/users/'+sysadmin.id+'/password','POST',{password:'Testing'}],
   ['/admin/users/'+sysadmin.id+'/offboard','POST',{}],
   ['/users/'+sysadmin.id,'PATCH',{active:false}],
   ['/users/'+sysadmin.id,'DELETE'],
   ['/admin/profiles','POST',{name:'Escalation',permissions:{manageRoles:true}}],
   ['/demo/clear-records','POST',{}]
  ])assert.equal((await call(admin,route,method,body)).status,403,route);
  assert.equal((await call(system,'/users/'+sysadmin.id,'PATCH',{active:false})).status,400,'Last System Administrator must remain');
  assert.equal((await call(admin,'/projects','POST',{workflowId:'commercial',type:'commercial',owner:'Nonexistent'})).status,422);
  const created=await call(admin,'/projects','POST',{workflowId:'commercial',type:'commercial',title:'Owner dropdown',owner:'Stephan'});assert.equal(created.status,201);const p=created.data.project;
  assert.equal((await call(admin,'/projects/'+p.id,'PATCH',{owner:'Nonexistent'})).status,422);
  let flow=(await call(admin,'/projects/'+p.id+'/workflow')).data.workflow;
  const owner=flow.nodes.find(n=>n.id==='overview').fields.find(f=>f.projectField==='owner');assert.ok(owner);
  assert.equal((await call(admin,'/projects/'+p.id+'/workflow/nodes/overview','PATCH',{action:'save',expectedRevision:flow.revision,values:{[owner.id]:'Nonexistent'}})).status,422);
  assert.equal((await call(admin,'/projects/'+p.id+'/workflow/nodes/overview','PATCH',{action:'save',expectedRevision:flow.revision,values:{[owner.id]:'Stephan'}})).status,200);
  assert.equal((await call(system,'/demo/clear-records','POST',{})).status,200);assert.equal((await call(system,'/bootstrap')).data.projects.length,0);const saved=JSON.parse(fs.readFileSync(file));assert.equal(saved.users.find(u=>u.username==='sysadmin').passwordHash,sysadmin.passwordHash);assert.equal(saved.feedback[0].id,'keep-feedback');assert.equal(saved.leave[0].id,'keep-leave');assert.ok(fs.readdirSync(dir).some(n=>n.startsWith('db.json.backup-')));
 }finally{if(server.exitCode===null&&server.signalCode===null){server.kill();await new Promise(r=>server.once('exit',r));}fs.rmSync(dir,{recursive:true,force:true})}
});
