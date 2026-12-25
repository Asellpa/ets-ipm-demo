const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawn}=require('node:child_process');
const {backendPort,stopBackend}=require('./backend-lifecycle.cjs');
const ROOT=path.resolve(__dirname,'..');
// Uses the shipped defaults, including required time on completed tasks.
let dir,server,port,admin;
const call=async(cookie,route,method='GET',body)=>{
 const r=await fetch(`http://127.0.0.1:${port}/api${route}`,{method,headers:{Cookie:cookie||'','Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
 return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
};
const login=async(name,id=name)=>{const r=await call('','/login','POST',{user:name,id,password:'Testing'});assert.equal(r.status,200);return r.cookie;};
const addUser=async(name,profileId,extra={})=>call(admin,'/admin/users','POST',{name,username:name,userId:name,password:'Testing',profileId,...extra});
const bootstrap=async()=>(await call(admin,'/bootstrap')).data;
const addProject=async body=>(await call(admin,'/projects','POST',{type:'commercial',workflowId:'commercial',stage:'Awarded',title:'QA project',...body})).data.project;
const importRows=(rows,cookie=admin)=>call(cookie,'/import','POST',{rows});
before(async()=>{
 dir=fs.mkdtempSync(path.join(os.tmpdir(),'ets-qa-bugs-'));
 require('./fixtures/write-seed.cjs').writeTestSeed(path.join(ROOT,'tests/fixtures/legacy-seed.json'),path.join(dir,'seed.json'));
 const file=path.join(dir,'seed.json'),seed=JSON.parse(fs.readFileSync(file));delete seed.settings.taskCompletionRequiresTime;fs.writeFileSync(file,JSON.stringify(seed));
 server=spawn(process.execPath,[path.join(ROOT,'server.js')],{env:{...process.env,PORT:'0',ETS_DATA_DIR:dir,NODE_ENV:'test',AUTH_MODE:'local',DATABASE_URL:''},stdio:'pipe'});
 port=await backendPort(server);admin=await login('Stephan','123');
});
after(async()=>{await stopBackend(server);fs.rmSync(dir,{recursive:true,force:true});});

test('import refuses a new Completed project but still skips one that already exists',async()=>{
 for(const row of [{Status:'Completed'},{Stage:'Completed',Status:'Ongoing'},{Status:' Completed '}]){
  const r=await importRows([{WBS:'900',Level:1,Project:'Closed by import',...row}]);assert.equal(r.status,422);assert.match(r.data.error,/Completed.*row 2/);
 }
 assert.ok(!(await bootstrap()).projects.some(p=>p.wbs==='900'),'A refused import saves nothing');
 assert.equal((await importRows([{WBS:'900',Level:1,Project:'Open',Status:'Ongoing'}])).status,200);
 assert.equal((await importRows([{WBS:'900',Level:1,Project:'Open',Status:'Completed'},{WBS:'900.1',Level:3,Details:'Later task'}])).status,200);
 assert.equal((await bootstrap()).projects.find(p=>p.wbs==='900').status,'Ongoing');
});
test('import treats blank cells as not provided and names the row of an unknown owner',async()=>{
 const r=await importRows([{WBS:'901',Level:'1',Project:'Blanks',Status:'',Priority:'',Owner:''},{WBS:'901.1',Level:'3',Details:'Task',Status:' ',Owner:'','MH Estimations':''}]);
 assert.equal(r.status,200,r.data.error);
 const db=await bootstrap(),p=db.projects.find(p=>p.wbs==='901'),t=db.tasks.find(t=>t.wbs==='901.1');
 assert.deepEqual([p.status,p.stage,p.priority],['RFQ','RFQ','Normal']);assert.deepEqual([t.status,t.assignee,t.assigneeId],['To Do','Unassigned',null]);
 // The project is listed last, so row numbers must follow the file and not the processing order.
 const unknown=await importRows([{WBS:'902.1',Level:3,Details:'Task',Owner:'Nobody'},{WBS:'902',Level:1,Project:'P'}]);
 assert.equal(unknown.status,422);assert.match(unknown.data.error,/row 2/);
 assert.equal((await importRows([null])).status,422);
});
test('import files Internal rows correctly and refuses tasks in unknown departments',async()=>{
 assert.equal((await importRows([{WBS:'EER-500',Level:1,Project:'Internal'},{WBS:'903',Level:1,Project:'Typed',Type:'Internal'}])).status,200);
 const projects=(await bootstrap()).projects;for(const wbs of ['EER-500','903']){const p=projects.find(p=>p.wbs===wbs);assert.equal(p.type,'internal_eer');assert.equal(p.status,'In Progress');}
 const orphan=await importRows([{WBS:'904',Level:1,Project:'P'},{WBS:'904.7.1',Level:3,Details:'Orphan'}]);assert.equal(orphan.status,422);assert.match(orphan.data.error,/904\.7 on row 3/);
 assert.equal((await importRows([{WBS:'904',Level:1,Project:'P'},{WBS:'904.7.1',Level:3,Details:'Task'},{WBS:'904.7',Level:2,Details:'Department'}])).status,200,'Row order does not matter');
 assert.equal((await importRows([{WBS:'904.7.2',Level:3,Details:'Saved department'}])).status,200);
 const role=await call(admin,'/admin/profiles','POST',{name:'EER importer',permissions:{importData:true,createEER:true,createTasks:true}});await addUser('EerImporter',role.data.id);const importer=await login('EerImporter');
 assert.equal((await importRows([{WBS:'905',Level:1,Project:'Commercial'}],importer)).status,403);assert.equal((await importRows([{WBS:'EER-501',Level:1,Project:'Internal'}],importer)).status,200);
});
test('a task with recorded hours cannot be deleted until those hours are voided',async()=>{
 const worker=(await addUser('Hours worker','prof-tse')).data.id,cookie=await login('Hours worker'),p=await addProject(),t=(await call(admin,'/tasks','POST',{projectId:p.id,title:'Logged',assigneeId:worker,mhEstimate:8})).data.task;
 const date=require('../work-date').workToday('UTC');
 assert.equal((await call(cookie,'/tasks/'+t.id+'/time-entries','POST',{entryId:'qa-hours-001',date,hours:3,description:'Work'})).status,201);
 const refused=await call(admin,'/tasks/'+t.id,'DELETE');assert.equal(refused.status,409);assert.match(refused.data.error,/recorded hours/);
 assert.equal((await bootstrap()).tasks.find(x=>x.id===t.id).mhActual,3);
 assert.equal((await call(cookie,'/tasks/'+t.id+'/time-entries/qa-hours-001','PATCH',{correctionId:'qa-void-001',expectedRevision:1,date,hours:0,description:'Work',reason:'Wrong task'})).status,200);
 assert.equal((await call(admin,'/tasks/'+t.id,'DELETE')).status,200);
});
test('offboarding tells the lead about open work, which stays editable until it is reassigned',async()=>{
 const lead=(await addUser('Offboard lead','prof-ltse')).data.id,p=await addProject({managerId:lead}),leadCookie=await login('Offboard lead');
 const routes=[['offboard',id=>call(admin,'/admin/users/'+id+'/offboard','POST',{reason:'Left'})],['account edit',id=>call(admin,'/admin/users/'+id,'PATCH',{active:false})],['team edit',id=>call(admin,'/users/'+id,'PATCH',{active:false})],['team removal',id=>call(admin,'/users/'+id,'DELETE')]];
 for(const [route,leave] of routes){
  const leaver=(await addUser('Leaver '+route,'prof-tse')).data.id,t=(await call(admin,'/tasks','POST',{projectId:p.id,title:'Open work',assigneeId:leaver,mhEstimate:4})).data.task;
  const left=await leave(leaver);assert.equal(left.status,200);assert.equal(left.data.openTasks,1,route);
  assert.ok((await call(leadCookie,'/bootstrap')).data.notifications.some(n=>n.text.includes('Leaver '+route)&&n.text.includes('1 open task')),route);
  assert.equal((await call(leadCookie,'/tasks/'+t.id,'PATCH',{dueDate:'2099-01-05'})).status,200);
  assert.equal((await call(leadCookie,'/tasks/'+t.id,'PATCH',{status:'On Hold (Client)'})).status,200);
  const other=(await call(admin,'/tasks','POST',{projectId:p.id,title:'Other',mhEstimate:1})).data.task;
  assert.equal((await call(leadCookie,'/tasks/'+other.id,'PATCH',{assigneeId:leaver})).status,422,'New work still needs an active person');
  assert.equal((await call(leadCookie,'/tasks/'+t.id,'PATCH',{assigneeId:lead})).status,200);
 }
});
test('project, task and leave text must be plain text, with valid names, priorities and stages',async()=>{
 const create=body=>call(admin,'/projects','POST',{type:'internal_eer',workflowId:'eer',...body});
 for(const body of [{title:{a:1}},{title:['x']},{title:'x'.repeat(201)},{client:{a:1}},{priority:'Banana'},{stage:'Nope'}])assert.equal((await create(body)).status,422,JSON.stringify(body).slice(0,60));
 const unnamed=await create({title:'   '});assert.equal(unnamed.status,201);assert.equal(unnamed.data.project.title,'Untitled project');
 const p=await addProject();for(const body of [{title:''},{title:'  '},{title:{a:1}},{remarks:{a:1}},{priority:'Banana'},{stage:'Nope'}])assert.equal((await call(admin,'/projects/'+p.id,'PATCH',body)).status,422,JSON.stringify(body));
 assert.equal((await call(admin,'/projects/'+p.id,'PATCH',{title:'Renamed',priority:'High'})).status,200);
 assert.equal((await call(admin,'/tasks','POST',{projectId:p.id,title:{a:1}})).status,422);assert.equal((await call(admin,'/tasks','POST',{projectId:p.id,title:'T',remarks:{a:1}})).status,422);
 assert.equal((await call(admin,'/leave','POST',{user:'Saumya',date:'2027-01-04',type:{a:1}})).status,422);
});
test('accounts need a name, a sensible capacity and a valid email on every route',async()=>{
 for(const extra of [{capacity:-5},{capacity:999},{capacity:'abc'},{email:'zzz'},{name:'  '}])assert.equal((await addUser('Invalid account','prof-tse',extra)).status,422,JSON.stringify(extra));
 assert.equal((await call(admin,'/users','POST',{name:'Invalid team',capacity:-5})).status,422);
 const id=(await addUser('Valid account','prof-tse',{capacity:7.5,email:'valid@example.test'})).data.id;
 for(const route of ['/admin/users/','/users/'])for(const body of [{name:' '},{email:'zzz'}])assert.equal((await call(admin,route+id,'PATCH',body)).status,422);
 assert.equal((await call(admin,'/admin/users/'+id,'PATCH',{email:''})).status,200);
});
