const {backendPort,stopBackend}=require('./backend-lifecycle.cjs');
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawn}=require('node:child_process');
const Policy=require('../assignment-policy');
test('legacy ownership binds only once; ambiguous names fail closed and notification reads use IDs',()=>{
 const a={id:'a',name:'Same',active:true},b={id:'b',name:'Same',active:true},db={users:[a],profiles:[],tasks:[{id:'task',assignee:'Same'}],notifications:[{id:'n',recipients:['Same'],readBy:[]}],leave:[{user:'Same'}]};Policy.normalize(db);assert.equal(db.tasks[0].assigneeId,'a');db.users.push(b);Policy.normalize(db);assert.equal(Policy.owns(db,db.tasks[0],a),true);assert.equal(Policy.owns(db,db.tasks[0],b),false);assert.equal(Policy.canReadNotice(db.notifications[0],b),false);assert.equal(db.leave[0].userId,'a');
 const unresolved={assignee:'Same'};db.tasks.push(unresolved);Policy.normalize(db);assert.equal(unresolved.assigneeId,null);assert.equal(Policy.owns(db,unresolved,a),false);db.users.pop();Policy.normalize(db);assert.equal(unresolved.assigneeId,null,'Roster changes cannot silently claim unresolved historical work');
 assert.equal(Policy.assign(db,{assignee:'Same'},'a'),'');assert.ok(Policy.assign({...db,users:[a,b]},{assignee:'Same'}));
 a.name='Renamed';Policy.renamed(db,a);assert.equal(db.tasks[0].assignee,'Renamed');assert.equal(db.leave[0].user,'Renamed');
});
test('a duplicate or reused display name cannot update tasks, log hours or receive another user’s notices/private leave',async()=>{
 const root=path.join(__dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'ipm-owner-'));let port;require('./fixtures/write-seed.cjs').writeTestSeed(path.join(root,'tests/fixtures/legacy-seed.json'),path.join(dir,'seed.json'));const server=spawn(process.execPath,[path.join(root,'server.js')],{env:{...process.env,PORT:'0',ETS_DATA_DIR:dir},stdio:'pipe'});
 try{port=await backendPort(server);
 const call=async(cookie,route,method='GET',body)=>{const r=await fetch('http://127.0.0.1:'+port+'/api'+route,{method,headers:{cookie:cookie||'','content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});return{status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}};
 const admin=(await call('','/login','POST',{user:'Stephan',id:'123',password:'Testing'})).cookie;
 async function account(login){const r=await call(admin,'/admin/users','POST',{name:'Same Person',username:login,userId:login,password:'Testing',profileId:'prof-tse'});assert.equal(r.status,201);return{id:r.data.id,cookie:(await call('','/login','POST',{user:login,id:login,password:'Testing'})).cookie};}
 const a=await account('person-a'),p=(await call(admin,'/projects','POST',{type:'internal_eer',workflowId:'eer',title:'Identity-bound work'})).data.project;
 const node=(await call(admin,'/projects/'+p.id+'/workflow')).data.workflow.nodes.find(n=>n.status==='In progress');assert.ok(node);const taskResult=await call(admin,'/tasks','POST',{projectId:p.id,workflowNodeId:node.id,title:'Private assigned task',assignee:'Same Person',mhEstimate:8});assert.equal(taskResult.status,201);let task=taskResult.data.task;assert.equal(task.assigneeId,a.id);
 assert.equal((await call(admin,'/leave','POST',{user:'Same Person',date:'2026-11-05',note:'Private appointment'})).status,201);
 const b=await account('person-b');assert.equal((await call(b.cookie,'/tasks/'+task.id,'PATCH',{status:'Completed'})).status,403);assert.equal((await call(b.cookie,'/tasks/'+task.id+'/time-entries','POST',{entryId:'ownership-check-01',date:'2026-01-01',hours:1,description:'Forged'})).status,403);
 const bData=(await call(b.cookie,'/bootstrap')).data,aData=(await call(a.cookie,'/bootstrap')).data;assert.equal(bData.notifications.some(n=>n.text.includes('assigned to Same Person')),false);assert.equal(aData.notifications.some(n=>n.text.includes('assigned to Same Person')),true);assert.equal(bData.leave.some(l=>l.note==='Private appointment'),false);assert.equal(aData.leave.some(l=>l.note==='Private appointment'),true);
 assert.equal((await call(admin,'/tasks','POST',{projectId:p.id,title:'Ambiguous owner',assignee:'Same Person'})).status,422);
 assert.equal((await call(admin,'/admin/users/'+a.id,'PATCH',{name:'Distinct Person'})).status,200);task=(await call(a.cookie,'/bootstrap')).data.tasks.find(t=>t.id===task.id);assert.equal(task.assignee,'Distinct Person');assert.equal(task.assigneeId,a.id);assert.equal((await call(b.cookie,'/tasks/'+task.id,'PATCH',{status:'Completed'})).status,403);
 assert.equal((await call(admin,'/tasks/'+task.id,'PATCH',{assigneeId:b.id})).status,200);assert.equal((await call(a.cookie,'/tasks/'+task.id,'PATCH',{status:'Completed'})).status,403);
 }finally{if(server.exitCode===null){await stopBackend(server);}fs.rmSync(dir,{recursive:true,force:true});}
});
