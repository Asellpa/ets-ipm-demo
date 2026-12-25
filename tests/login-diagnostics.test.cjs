const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const {options,passwordMatch,discover,diagnose}=require('../scripts/diagnose-login.cjs');
const credential=password=>{const passwordSalt=crypto.randomBytes(16).toString('hex');return{passwordSalt,passwordHash:crypto.scryptSync(password,passwordSalt,64).toString('hex')};};
test('read-only login diagnostics compare passwords rather than salted hashes and never expose credentials',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ipm-login-diagnostic-'));
 try{
  const password=' Synthetic local check '+crypto.randomBytes(20).toString('hex')+' ',current=credential(password),same=credential(password),different=credential('different synthetic password');
  assert.notEqual(current.passwordHash,same.passwordHash);
  const user={id:'synthetic-user',name:'Stephan',username:'Stephan',userId:'123',active:true};
  const fixtures={
   'db.json':{users:[{...user,...current}],audit:[{text:'private unrelated data'}]},
   'db.json.backup-1':{users:[{...user,...same}]},
   'db.json.before-project-clear-2':{users:[{...user,...different}]},
   'db.json.backup-3':{users:[user]},
   'db.json.backup-4':{users:[{...user,...current,passwordHash:'malformed'}]},
   'db.json.backup-5':{users:[{...user,username:'Another',name:'Another'}]},
   'db.json.backup-6':{users:[{...user,...current},{...user,id:'duplicate',...same}]},
   'db.json.backup-7':{users:[null,123,{...user,...current}]},
   'seed.json':{users:[{...user,...different}]},
  };
  for(const[name,value]of Object.entries(fixtures))fs.writeFileSync(path.join(dir,name),JSON.stringify(value));
  fs.writeFileSync(path.join(dir,'db.json.backup-invalid'),'not JSON '+password);
  fs.mkdirSync(path.join(dir,'db.json.backup-directory'));
  const before=Object.fromEntries(fs.readdirSync(dir).filter(n=>fs.statSync(path.join(dir,n)).isFile()).map(n=>[n,fs.readFileSync(path.join(dir,n),'utf8')]));
  const report=diagnose(dir,'stephan',password),byName=Object.fromEntries(report.files.map(f=>[f.file,f]));
  assert.equal(report.files[0].file,'db.json');assert.ok(!byName['seed.json']);assert.ok(!byName['db.json.backup-directory']);
  assert.equal(byName['db.json'].accounts[0].passwordCheck,'matches');assert.equal(byName['db.json.backup-1'].accounts[0].passwordCheck,'matches');
  assert.equal(byName['db.json.before-project-clear-2'].accounts[0].passwordCheck,'does not match');
  assert.equal(byName['db.json.backup-3'].accounts[0].passwordCheck,'missing credential');
  assert.equal(byName['db.json.backup-4'].accounts[0].passwordCheck,'invalid credential format');
  assert.equal(byName['db.json.backup-5'].status,'account not found');assert.equal(byName['db.json.backup-6'].status,'multiple matching accounts');
  assert.equal(byName['db.json.backup-7'].accounts[0].passwordCheck,'matches');assert.equal(byName['db.json.backup-invalid'].status,'unreadable JSON');
  const output=JSON.stringify(report);for(const secret of [password,current.passwordHash,current.passwordSalt,same.passwordHash,different.passwordHash,'private unrelated data'])assert.ok(!output.includes(secret));
  for(const[name,text]of Object.entries(before))assert.equal(fs.readFileSync(path.join(dir,name),'utf8'),text,'Diagnostic must preserve '+name);
  assert.equal(passwordMatch({...current},password),'matches');assert.equal(passwordMatch({...current},password.trim()),'does not match','Significant whitespace must not be silently stripped');
  const script=path.resolve(__dirname,'../scripts/diagnose-login.cjs');
  const env={...process.env,NODE_ENV:'test',DATABASE_URL:'',DATABASE_URL_FILE:''};
  const child=spawnSync(process.execPath,[script,'--user','Stephan','--data-dir',dir,'--password-stdin'],{env,input:password+'\r\n',encoding:'utf8'});
  assert.equal(child.status,0,child.stderr);assert.equal(JSON.parse(child.stdout).files[0].accounts[0].passwordCheck,'matches');assert.ok(!child.stdout.includes(password));assert.equal(child.stderr,'');
  const invalid=spawnSync(process.execPath,[script,'--password',password],{env,encoding:'utf8'});assert.equal(invalid.status,1);assert.ok(!(invalid.stdout+invalid.stderr).includes(password));
  assert.throws(()=>options(['--user','--password-stdin']));assert.throws(()=>options(['--user','Stephan','--user','Stephan']));
  for(const[name,text]of Object.entries(before))assert.equal(fs.readFileSync(path.join(dir,name),'utf8'),text);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('login diagnostic does not follow credential-file symlinks',()=>{
 if(process.platform==='win32')return;
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ipm-login-links-'));
 try{fs.writeFileSync(path.join(dir,'private.json'),'{}');fs.symlinkSync(path.join(dir,'private.json'),path.join(dir,'db.json.backup-link'));assert.deepEqual(discover(dir),[]);}
 finally{fs.rmSync(dir,{recursive:true,force:true});}
});
