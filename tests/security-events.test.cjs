const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),{spawn,spawnSync}=require('node:child_process');
const Security=require('../security-events'),{backendPort,stopBackend}=require('./backend-lifecycle.cjs');
test('private security history sanitises secrets, pages bounded file reads and preserves attempted writes on logging failure',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ipm-security-unit-')),logger=Security.create({dataDir:dir,version:'unit-security-v1'});
 try{
  await logger.started();const secret='not-for-security-history-'+crypto.randomUUID(),actor={id:'u',username:'Admin',userId:'1',active:true,profileId:'prof-admin',passwordHash:secret,passwordSalt:secret,password:secret};
  for(let i=0;i<8;i++)await logger.record({type:'login',outcome:i%2?'failure':'success',reason:i%2?'invalid_password':'accepted',actor,account:{...actor,username:'Worker '+i},requestId:'request-'+i,body:{password:secret},headers:{Cookie:secret},password:secret,passwordHash:secret,sessionToken:secret});
  const events=[],ids=new Set();let cursor='';do{const result=await logger.list(new URLSearchParams({limit:'3',cursor}));for(const event of result.events){assert.ok(!ids.has(event.id));ids.add(event.id);events.push(event);}cursor=result.nextCursor||'';}while(cursor);
  assert.equal(events.length,9);assert.equal(events[0].account.username,'Worker 7');assert.equal(events.at(-1).type,'backend_started');
  const failures=await logger.list(new URLSearchParams({type:'login',outcome:'failure',account:'worker 3'}));assert.equal(failures.events.length,1);assert.equal(failures.events[0].reason,'invalid_password');
  const stored=fs.readFileSync(logger.file,'utf8');assert.ok(!stored.includes(secret));assert.ok(!stored.includes('passwordHash'));assert.ok(!stored.includes('Cookie'));assert.ok(!JSON.stringify(events).includes(secret));
  for(const query of ['limit=101','limit=0','type=nope','cursor=pg:wrong','from=2026-02-30T00:00:00.000Z','from=2026-12-08T00:00:00.000Z&to=2026-12-07T00:00:00.000Z'])await assert.rejects(logger.list(new URLSearchParams(query)),e=>e.statusCode===422,query);
  fs.appendFileSync(logger.file,'\ninvalid JSON\n');const damaged=await logger.list(new URLSearchParams());assert.equal(damaged.damagedEntries,1);assert.equal(damaged.events.length,9);
  fs.appendFileSync(logger.file,'interrupted old entry');await logger.record({type:'logout',outcome:'success',actor});assert.equal((await logger.list(new URLSearchParams())).events[0].type,'logout');assert.ok(fs.readFileSync(logger.file,'utf8').includes('interrupted old entry\n'));
  const req={requestId:'operation-with-no-finish',securityEvent:{type:'password_reset',targetId:'u'}};await logger.begin(req,{users:[actor]},actor);
  const open=fs.openSync;const mocked=t.mock.method(fs,'openSync',(file,...args)=>{if(file===logger.file)throw Object.assign(Error(secret),{code:'ENOSPC'});return open(file,...args);});const messages=[];const errors=t.mock.method(console,'error',line=>messages.push(line));
  const res={_pendingResponse:{code:200,headers:{}}};await logger.complete(req,res);assert.equal(res._pendingResponse.headers['X-Security-Log-Status'],'degraded');assert.equal(logger.status(),false);assert.ok(!messages.join('').includes(secret));
  mocked.mock.restore();errors.mock.restore();assert.ok(fs.readFileSync(logger.file,'utf8').includes('operation-with-no-finish'));
  await logger.record({type:'logout',outcome:'success',actor});assert.equal(logger.status(),true);
  // Scans are capped at 1 MiB per page and continue through older file cursors.
  const record=JSON.parse(stored.split('\n')[1]);let body='';for(let i=0;i<2800;i++)body+=JSON.stringify({...record,account:{id:'bulk',username:'x'.repeat(160)},padding:'ignored'.repeat(30)})+'\n';
  fs.appendFileSync(logger.file,body);let pages=0;cursor='';let found=false;do{const result=await logger.list(new URLSearchParams({account:'Worker 3',cursor}));found ||= result.events.some(e=>e.account.username==='Worker 3');cursor=result.nextCursor||'';assert.ok(++pages<10);}while(cursor);assert.ok(found);assert.ok(pages>1);
 }finally{t.mock.restoreAll();fs.rmSync(dir,{recursive:true,force:true});}
});
test('security events survive API restarts and cleanup; only Sysadmin can read them; logins, account changes and resets exclude secrets',async()=>{
 const root=path.resolve(__dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'ipm-security-api-')),password='Synthetic-'+crypto.randomUUID(),resetPassword='Reset-'+crypto.randomUUID(),privateText='Private-'+crypto.randomUUID();let child,port;
 const db=JSON.parse(fs.readFileSync(path.join(root,'tests/fixtures/legacy-seed.json')));db.profiles=require('../auth-profiles').DEFAULT_PROFILES;
 const make=(id,username,userId,profileId,active=true)=>{const passwordSalt=crypto.randomBytes(16).toString('hex');return{id,name:username,username,userId,profileId,active,capacity:profileId==='prof-admin'?0:8,resourceEnabled:profileId!=='prof-admin',passwordSalt,passwordHash:crypto.scryptSync(password,passwordSalt,64).toString('hex')};};
 db.users=[make('system','Sysadmin','1309','prof-admin'),make('admin','Stephan','123','prof-app-admin'),make('worker','Worker','321','prof-tse'),make('inactive','Inactive','999','prof-tse',false)];
 db.settings||={};db.settings.userFields=[{id:'field-private',label:'Private profile note',type:'text',active:true}];fs.writeFileSync(path.join(dir,'seed.json'),JSON.stringify(db));
 const start=async()=>{child=spawn(process.execPath,[path.join(root,'server.js')],{env:{...process.env,ETS_DATA_DIR:dir,PORT:'0',HOST:'127.0.0.1',NODE_ENV:'test',AUTH_MODE:'local',DATABASE_URL:'',DATABASE_URL_FILE:'',APP_VERSION:'security-api-v1',SESSION_COOKIE_SECURE:'false'},stdio:['ignore','pipe','pipe']});port=await backendPort(child);child.stdout.resume();child.stderr.resume();};
 const call=async(cookie,route,method='GET',body,headers={})=>{const res=await fetch('http://127.0.0.1:'+port+'/api'+route,{method,headers:{Cookie:cookie||'','Content-Type':'application/json',...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:res.status,cookie:res.headers.get('set-cookie')?.split(';')[0],data:await res.json(),requestId:res.headers.get('x-request-id')};};
 const login=(name,id,pw=password)=>call('','/login','POST',{user:name,id,password:pw});const logFile=path.join(dir,'security-events.jsonl');
 try{
  await start();const system=await login('Sysadmin','1309'),admin=await login('Stephan','123'),worker=await login('Worker','321');assert.equal(system.status,200);const cookie=system.cookie;
  assert.equal((await call('','/admin/security-events')).status,401);for(const denied of [admin.cookie,worker.cookie])assert.equal((await call(denied,'/admin/security-events')).status,403);assert.equal((await call(cookie,'/admin/security-events','DELETE',{})).status,405);
  const wrongPassword=await login('Stephan','123',privateText),wrongId=await login('Stephan','000'),unknown=await login(privateText,privateText,privateText),inactive=await login('Inactive','999');
  for(const r of [wrongPassword,wrongId,unknown,inactive]){assert.equal(r.status,401);assert.equal(r.data.error,'Invalid credentials or inactive account');}
  const deniedReset=await call(worker.cookie,'/admin/users/admin/password','POST',{password:privateText});assert.equal(deniedReset.status,403);
  const updated=await call(cookie,'/admin/users/worker','PATCH',{username:'Renamed worker',userId:'322',profileDetails:{'field-private':privateText},position:privateText});assert.equal(updated.status,200);
  const reset=await call(cookie,'/admin/users/worker/password','POST',{password:resetPassword});assert.equal(reset.status,200);assert.equal((await login('Renamed worker','322',resetPassword)).status,200);
  assert.equal((await call(worker.cookie, '/bootstrap')).status, 401, 'reset revokes the prior session');
  const created=await call(cookie,'/admin/users','POST',{name:'New worker',username:'New worker',userId:'323',password:privateText,profileId:'prof-tse'});assert.equal(created.status,201);
  assert.equal((await call(cookie,'/admin/users/worker/offboard','POST',{reason:privateText})).status,200);
  const teamCreated=await call(cookie,'/users','POST',{name:'Team-route member',username:'team-route',userId:'324',profileId:'prof-tse'});assert.equal(teamCreated.status,201);
  const teamUpdated=await call(cookie,'/users/'+teamCreated.data.id,'PATCH',{position:privateText});assert.equal(teamUpdated.status,200);
  const teamOffboarded=await call(cookie,'/users/'+teamCreated.data.id,'DELETE',{});assert.equal(teamOffboarded.status,200);
  for(let i=0;i<8;i++)assert.equal((await login('Stephan','123',privateText)).status,401);const blocked=await login('Stephan','123');assert.equal(blocked.status,429);
  let result=await call(cookie,'/admin/security-events?limit=100');assert.equal(result.status,200);const events=result.data.events;
  for(const [requestId,reason]of [[wrongPassword.requestId,'invalid_password'],[wrongId.requestId,'user_id_mismatch'],[unknown.requestId,'unknown_account'],[inactive.requestId,'inactive_account'],[blocked.requestId,'rate_limited']])assert.ok(events.some(e=>e.requestId===requestId&&e.reason===reason));
  const resets=events.filter(e=>e.requestId===reset.requestId);assert.equal(resets.length,2);const accepted=resets.find(e=>e.outcome==='success');assert.equal(accepted.actor.id,'system');assert.equal(accepted.account.id,'worker');assert.deepEqual(accepted.changedFields,['password']);assert.equal(accepted.backendVersion,'security-api-v1');
  const edit=events.find(e=>e.requestId===updated.requestId&&e.outcome==='success');assert.equal(edit.previousAccount.username,'Worker');assert.equal(edit.account.username,'Renamed worker');assert.ok(edit.changedFields.includes('profileDetails'));assert.ok(events.some(e=>e.type==='account_created'&&e.account?.id===created.data.id&&e.outcome==='success'));assert.ok(events.some(e=>e.type==='account_offboarded'&&e.account?.id==='worker'&&e.account.active===false));
  for(const [request,type]of [[teamCreated,'account_created'],[teamUpdated,'account_updated'],[teamOffboarded,'account_offboarded']]){const logged=events.find(e=>e.requestId===request.requestId&&e.outcome==='success');assert.equal(logged.type,type);assert.equal(logged.account.id,teamCreated.data.id);assert.equal(logged.actor.id,'system');}
  const filtered=await call(cookie,'/admin/security-events?type=password_reset&outcome=success&account=322');assert.equal(filtered.data.events.length,1);
  for(const query of ['limit=101','type=unknown','from=2026-02-30T00:00:00.000Z'])assert.equal((await call(cookie,'/admin/security-events?'+query)).status,422);
  const bootstrap=await call(cookie,'/bootstrap'),exported=await call(cookie,'/export.json');for(const packet of [bootstrap.data,exported.data])assert.ok(!JSON.stringify(packet).includes(accepted.id));
  const raw=fs.readFileSync(logFile,'utf8');for(const secret of [password,resetPassword,privateText,...db.users.flatMap(u=>[u.passwordHash,u.passwordSalt]),system.cookie.split('=')[1],admin.cookie.split('=')[1]])assert.ok(!raw.includes(secret),'Security log must not contain secret values');
  assert.ok(!raw.includes('passwordHash'));assert.ok(!raw.includes('profileDetails":{'));
  const idsBefore=events.map(e=>e.id),instanceBefore=events[0].instanceId;await stopBackend(child);await start();const again=await login('Sysadmin','1309');result=await call(again.cookie,'/admin/security-events?limit=100');for(const id of idsBefore)assert.ok(result.data.events.some(e=>e.id===id));assert.notEqual(result.data.events[0].instanceId,instanceBefore);
  assert.equal((await call(again.cookie,'/demo/clear-records','POST',{})).status,200);assert.ok((await call(again.cookie,'/admin/security-events?limit=100')).data.events.some(e=>e.id===accepted.id));
  await stopBackend(child);const retained=fs.readFileSync(logFile),cleared=spawnSync(process.execPath,[path.join(root,'scripts/clear-demo-projects.cjs'),'--confirm-clear-projects','--include-history'],{env:{...process.env,NODE_ENV:'test',DATABASE_URL:'',DATABASE_URL_FILE:'',ETS_DATA_DIR:dir,PORT:String(port)},encoding:'utf8'});assert.equal(cleared.status,0,cleared.stderr);assert.deepEqual(fs.readFileSync(logFile),retained);assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'db.json'))).audit.length,0);assert.ok(fs.readdirSync(dir).some(n=>n.startsWith('db.json.before-project-clear-')));await start();const current=await login('Sysadmin','1309');
  // Logging unavailable before a reset blocks the operation, preserving its credential.
  if(process.platform!=='win32'){
   const before=JSON.parse(fs.readFileSync(path.join(dir,'db.json'))).users.find(u=>u.id==='admin').passwordHash;fs.chmodSync(logFile,0o400);
   const failed=await call(current.cookie,'/admin/users/admin/password','POST',{password:privateText});assert.equal(failed.status,503);assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'db.json'))).users.find(u=>u.id==='admin').passwordHash,before);
   fs.chmodSync(logFile,0o600);assert.equal((await login('Sysadmin','1309')).status,200);
  }
 }finally{await stopBackend(child);fs.rmSync(dir,{recursive:true,force:true});}
});
