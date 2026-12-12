const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net'),crypto=require('node:crypto'),{spawn,spawnSync}=require('node:child_process');
const {backup,verify}=require('../scripts/backup-demo.cjs'),{backendPort,stopBackend}=require('./backend-lifecycle.cjs');
const root=path.resolve(__dirname,'..');
async function availablePort(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const port=s.address().port;await new Promise(r=>s.close(r));return port;}
test('offline demo snapshot preserves all records, historical backups, logs and attachments; a separate restored copy can sign in',async()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ipm-backup-test-')),data=path.join(temp,'source'),files=path.join(temp,'files'),destination=path.join(temp,'backups');let child;
 try{
  fs.mkdirSync(data);fs.mkdirSync(files);const db=JSON.parse(fs.readFileSync(path.join(root,'tests/fixtures/legacy-seed.json'))),secret='synthetic-'+crypto.randomUUID(),bytes=Buffer.from('Synthetic attachment'),hash=crypto.createHash('sha256').update(bytes).digest('hex');
  db.users.find(u=>u.name==='Stephan').passwordSalt='synthetic-backup-only';db.users.find(u=>u.name==='Stephan').passwordHash=crypto.scryptSync(secret,'synthetic-backup-only',64).toString('hex');
  fs.mkdirSync(path.join(files,hash.slice(0,2)));fs.writeFileSync(path.join(files,hash.slice(0,2),hash),bytes);
  db.objectAttachments=[{id:'inline',name:'sample.txt',size:bytes.length,data:bytes.toString('base64'),sha256:hash},{id:'blob',name:'blob.txt',size:bytes.length,storageKey:hash,sha256:hash}];db.feedback=[{id:'f',screenshot:{data:bytes.toString('base64'),size:bytes.length,sha256:hash}}];
  fs.writeFileSync(path.join(data,'db.json'),JSON.stringify(db));fs.writeFileSync(path.join(data,'db.json.before-project-clear-synthetic'),JSON.stringify(db));fs.writeFileSync(path.join(data,'security-events.jsonl'),'retained synthetic security evidence\n');
  const before=fs.readFileSync(path.join(data,'db.json')),receipt=await backup({dataDir:data,fileDir:files,destination,port:await availablePort()});assert.equal(receipt.verified,true);assert.equal(receipt.verifiedAttachments,3);assert.equal(receipt.securityHistoryPresent,true);assert.equal(receipt.recordCounts.users,db.users.length);assert.ok(!JSON.stringify(receipt).includes(secret));assert.deepEqual(fs.readFileSync(path.join(data,'db.json')),before);assert.deepEqual(fs.readFileSync(path.join(receipt.backupDirectory,'data','db.json')),before);assert.ok(fs.existsSync(path.join(receipt.backupDirectory,'data','db.json.before-project-clear-synthetic')));
  const restored=path.join(temp,'restored');fs.cpSync(path.join(receipt.backupDirectory,'data'),restored,{recursive:true});child=spawn(process.execPath,[path.join(root,'server.js')],{env:{...process.env,ETS_DATA_DIR:restored,DATABASE_URL:'',DATABASE_URL_FILE:'',NODE_ENV:'test',AUTH_MODE:'local',HOST:'127.0.0.1',PORT:'0',SESSION_COOKIE_SECURE:'false'},stdio:['ignore','pipe','pipe']});const port=await backendPort(child);child.stdout.resume();child.stderr.resume();
  const login=await fetch('http://127.0.0.1:'+port+'/api/login',{method:'POST',body:JSON.stringify({user:'Stephan',id:'123',password:secret})});assert.equal(login.status,200);await stopBackend(child);assert.equal(verify(receipt.backupDirectory).verified,true,'Restore drill must not modify the backup itself');
  fs.appendFileSync(path.join(receipt.backupDirectory,'data','security-events.jsonl'),'changed');assert.throws(()=>verify(receipt.backupDirectory),/checksum/);assert.deepEqual(fs.readFileSync(path.join(data,'db.json')),before);
 }finally{await stopBackend(child);fs.rmSync(temp,{recursive:true,force:true});}
});
test('backup refuses a running backend, unsafe destination and symlinks; failed validation retains an incomplete copy',async()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ipm-backup-guard-')),data=path.join(temp,'source'),destination=path.join(temp,'backups'),server=net.createServer();
 try{
  fs.mkdirSync(data);fs.writeFileSync(path.join(data,'db.json'),'not JSON');await new Promise(r=>server.listen(0,'127.0.0.1',r));await assert.rejects(backup({dataDir:data,destination,port:server.address().port}),/Stop the backend/);await new Promise(r=>server.close(r));
  const port=await availablePort();await assert.rejects(backup({dataDir:data,destination:path.join(data,'nested'),port}),/outside/);await assert.rejects(backup({dataDir:data,destination,port}),/not valid JSON/);const failed=path.join(destination,fs.readdirSync(destination)[0]);assert.equal(fs.readFileSync(path.join(failed,'data','db.json'),'utf8'),'not JSON');assert.ok(fs.existsSync(path.join(failed,'INCOMPLETE.txt')));assert.throws(()=>verify(failed));
  if(process.platform!=='win32'){fs.symlinkSync(path.join(data,'db.json'),path.join(data,'link'));await assert.rejects(backup({dataDir:data,destination,port}),/Symbolic links/);}
 }finally{if(server.listening)await new Promise(r=>server.close(r));fs.rmSync(temp,{recursive:true,force:true});}
});
test('backup CLI refuses production, preserves source on missing private files, and rejects unsafe verification manifests',async()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ipm-backup-negative-')),data=path.join(temp,'source'),dest=path.join(temp,'backups');
 try{
  fs.mkdirSync(data);const db={users:[],projects:[],tasks:[],objectAttachments:[{storageKey:'a'.repeat(64),size:1}]};fs.writeFileSync(path.join(data,'db.json'),JSON.stringify(db));const original=fs.readFileSync(path.join(data,'db.json'));
  const result=spawnSync(process.execPath,[path.join(root,'scripts/backup-demo.cjs')],{env:{...process.env,NODE_ENV:'production',DATABASE_URL:'',DATABASE_URL_FILE:'',ETS_DATA_DIR:data},encoding:'utf8'});assert.equal(result.status,1);assert.match(result.stderr,/PostgreSQL/);assert.deepEqual(fs.readFileSync(path.join(data,'db.json')),original);
  await assert.rejects(backup({dataDir:data,destination:dest,port:await availablePort()}));assert.deepEqual(fs.readFileSync(path.join(data,'db.json')),original);
  const invalid=path.join(temp,'invalid');fs.mkdirSync(invalid);fs.writeFileSync(path.join(invalid,'manifest.json'),JSON.stringify({format:1,files:[{name:'data/../../outside',size:0,sha256:'0'.repeat(64)}]}));assert.throws(()=>verify(invalid),/Unsafe/);
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
});
