// Delegated staff administration. Access decisions are revalidated on every write.
const crypto=require('node:crypto'),Config=require('./demo-configuration'),Security=require('./security-events');
const sensitive=['manageUsers','manageRoles','manageBusinessRoles','manageSettings','manageStaffAccounts'];
const accountFields=['name','username','userId','email','position','capacity','profileId','active','profileDetails'];
const requestKinds=['offboard','activate','change_role','reset_password','change_identity','profile_field_visibility','project_field_visibility'];
const digest=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail=(statusCode,message)=>{throw Object.assign(Error(message),{statusCode});};
const role=(db,u)=>db.profiles.find(p=>p.id===u?.profileId);
const permissions=(db,u)=>role(db,u)?.permissions||{};
const isApprover=u=>['prof-admin','prof-app-admin'].includes(u?.profileId);
const isDelegate=ps=>!!ps.manageStaffAccounts&&!ps.manageUsers;
function ordinaryRole(p){return !!p&&!['prof-admin','prof-app-admin','prof-user-admin'].includes(p.id)&&!sensitive.some(k=>p.permissions?.[k]);}
function protectedAccount(db,u){return !u||!ordinaryRole(role(db,u))||u.resourceEnabled===false||String(u.username||'').toLowerCase()==='sysadmin';}
const policy=db=>({allowedProfileIds:['prof-tse'],...db.settings.delegatedUserAdministration});
const policyVersion=db=>digest(policy(db));
const allowedRoles=db=>db.profiles.filter(p=>ordinaryRole(p)&&policy(db).allowedProfileIds.includes(p.id));
const canMaintain=(db,actor,target)=>!protectedAccount(db,target)&&actor.id!==target.id;
const snapshot=u=>Object.fromEntries(accountFields.map(k=>[k,u[k]??null]));
const accountVersion=u=>digest({...snapshot(u),passwordHash:u.passwordHash||'',passwordSalt:u.passwordSalt||''});
function textFields(b,keys){for(const k of keys)if(Object.hasOwn(b,k)&&(typeof b[k]!=='string'||b[k].length>(k==='position'?300:200)))fail(422,'Use text up to 200 characters for identity fields and 300 for position');}
function reason(value){if(typeof value!=='string'||!value.trim()||value.length>2000)fail(422,'A reason of 1–2000 characters is required');return value.trim();}
function only(b,keys){if(Object.keys(b).some(k=>!keys.includes(k)))fail(403,'This action requires administrator approval. Only the displayed staff details may be changed directly.');}
function validIdentity(db,b,target,identityEmailError){
 textFields(b,['name','username','userId','email','position']);
 for(const k of ['name','username','userId'])if(Object.hasOwn(b,k)&&!b[k].trim())fail(422,'Name, username and User ID cannot be blank');
 const next={...target,...b};if(String(next.username||'').trim().toLowerCase()==='sysadmin')fail(403,'The system administrator username is reserved');
 if(db.users.some(x=>x.id!==target?.id&&(String(x.username||'').trim().toLowerCase()===String(next.username||'').trim().toLowerCase()||String(x.userId||'').trim()===String(next.userId||'').trim())))fail(409,'Username or User ID already exists');
 if(next.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.email))fail(422,'Enter a valid email address');
 const error=identityEmailError(db,b,target?.id);if(error)fail(422,error);
}
function safeUser(db,actor,u){const locked=!canMaintain(db,actor,u);return {id:u.id,name:u.name,position:u.position,profileName:role(db,u)?.name||'',active:u.active,protected:locked,...(locked?{}:{username:u.username,userId:u.userId,email:u.email,capacity:u.capacity,profileId:u.profileId,profileDetails:u.profileDetails||{}})};}
function catalog(db,WF){const c=require('./field-configuration').catalog(db,WF);return {version:c.version,profiles:db.profiles.filter(ordinaryRole).map(p=>({id:p.id,name:p.name})),workflows:c.workflows.map(w=>({id:w.id,name:w.name,nodes:w.nodes.map(n=>({id:n.id,path:n.path,fields:n.fields.map(f=>({id:f.id,label:f.label,permissions:f.permissions}))}))}))};}
function describeRequest(db,b,user,WF,identityEmailError){
 only(b,['kind','targetId','payload','reason']);if(!requestKinds.includes(b.kind))fail(422,'Choose a supported approval request');
 if(!b.payload||typeof b.payload!=='object'||Array.isArray(b.payload))fail(422,'Request details must be an object');
 const r={kind:b.kind,reason:reason(b.reason),payload:structuredClone(b.payload)},p=r.payload;
 if(b.kind==='profile_field_visibility'){
  only(p,['fieldId','active']);const field=Config.fields(db).find(f=>f.id===p.fieldId);if(!field||typeof p.active!=='boolean'||p.active===field.active)fail(422,'Choose an existing profile field and a different visibility');
  return {...r,targetLabel:field.label,before:{active:field.active},fingerprint:Config.configVersion(Config.fields(db))};
 }
 if(b.kind==='project_field_visibility'){
  only(p,['workflowId','nodeId','fieldId','profileId','access','applyExisting']);const c=catalog(db,WF),workflow=c.workflows.find(w=>w.id===p.workflowId),node=workflow?.nodes.find(n=>n.id===p.nodeId),field=node?.fields.find(f=>f.id===p.fieldId),profile=db.profiles.find(x=>x.id===p.profileId);
  if(!field||!ordinaryRole(profile)||!['inherit','hidden','view'].includes(p.access)||typeof p.applyExisting!=='boolean')fail(422,'Choose a workflow field, an ordinary staff role and a visibility');
  if((field.permissions[p.profileId]||'inherit')===p.access)fail(422,'Choose a different visibility');
  return {...r,targetLabel:workflow.name+' / '+node.path+' / '+field.label+' / '+profile.name,before:{access:field.permissions[p.profileId]||'inherit'},fingerprint:c.version};
 }
 const target=db.users.find(u=>u.id===b.targetId);if(!canMaintain(db,user,target))fail(403,'Your own account and administrator or privileged accounts are protected');
 r.targetId=target.id;r.targetLabel=target.name;r.fingerprint=accountVersion(target);
 if(b.kind==='offboard'||b.kind==='activate'){only(p,[]);if(target.active===(b.kind==='activate'))fail(422,'Account already has the requested status');r.before={active:target.active};}
 if(b.kind==='change_role'){only(p,['profileId']);if(!allowedRoles(db).some(x=>x.id===p.profileId)||p.profileId===target.profileId)fail(403,'Choose a different staff role allowed by an administrator');r.before={profileId:target.profileId};}
 if(b.kind==='reset_password'){only(p,[]);if(process.env.AUTH_MODE==='proxy')fail(405,'Passwords are managed by the company identity provider');r.before={password:'Administrator will supply the replacement password'};}
 if(b.kind==='change_identity'){only(p,['username','userId','email']);if(!Object.keys(p).length)fail(422,'Enter changed login details');validIdentity(db,p,target,identityEmailError);if(Object.keys(p).every(k=>String(target[k]||'')===p[k].trim()))fail(422,'Enter changed login details');for(const k of Object.keys(p))p[k]=p[k].trim();r.before=Object.fromEntries(Object.keys(p).map(k=>[k,target[k]||'']));}
 return r;
}
const publicRequest=r=>Object.fromEntries(Object.entries(r).filter(([k])=>k!=='fingerprint'));
function securityTarget(req,target,fields=[]){if(req.securityEvent){req.securityEvent.account=Security.account(target);req.securityEvent.changedFields=fields;}}
function requests(db){return db.userAdministrationRequests||[];}
async function handle(ctx){
 const {req,res,url,db,user,ps,body,send,audit,write,id,now,WF,hashPassword,identityEmailError,normalizeWorkflowPermissions,sessions}=ctx;
 const path=url.pathname,delegated=isDelegate(ps),approver=isApprover(user),readable=delegated||approver;
 if(path==='/api/user-administration'){
  if(!readable){send(res,403,{error:'Delegated user administration or administrator access required'});return true;}
  if(req.method!=='GET'){send(res,405,{error:'Use GET'});return true;}
  send(res,200,{approver,authMode:process.env.AUTH_MODE==='proxy'?'proxy':'local',allowedRoles:allowedRoles(db).map(p=>({id:p.id,name:p.name})),availableRoles:approver?db.profiles.filter(ordinaryRole).map(p=>({id:p.id,name:p.name})):[],policy:policy(db),policyVersion:policyVersion(db),users:delegated?db.users.map(u=>safeUser(db,user,u)):[],profileFields:Config.fields(db),fieldCatalog:catalog(db,WF)});return true;
 }
 if(path==='/api/user-administration/policy'){
  if(!approver){send(res,403,{error:'Administrator access required'});return true;}
  if(req.method!=='PUT'){send(res,405,{error:'Use PUT'});return true;}
  const b=await body(req);only(b,['allowedProfileIds','expectedVersion']);if(b.expectedVersion!==policyVersion(db))fail(409,'Delegation policy changed. Reload before saving.');
  if(!Array.isArray(b.allowedProfileIds)||b.allowedProfileIds.length>100||new Set(b.allowedProfileIds).size!==b.allowedProfileIds.length||b.allowedProfileIds.some(pid=>!ordinaryRole(db.profiles.find(p=>p.id===pid))))fail(422,'Choose ordinary staff roles only; administrator and delegated administrator roles cannot be granted');
  const before=policy(db);db.settings.delegatedUserAdministration={allowedProfileIds:b.allowedProfileIds};audit(db,user,'Updated delegated user administration policy',{actorId:user.id,entityType:'user-administration',changes:[{field:'allowedProfileIds',from:before.allowedProfileIds,to:b.allowedProfileIds}]});write(db);send(res,200,{ok:true});return true;
 }
 if(path==='/api/user-administration/requests'){
  if(!readable){send(res,403,{error:'Delegated user administration or administrator access required'});return true;}
  if(req.method==='GET'){
   const status=url.searchParams.get('status')||'',cursor=url.searchParams.get('cursor')||'',limit=Number(url.searchParams.get('limit')||50);if(status&&!['Pending','Approved','Rejected'].includes(status)||!Number.isInteger(limit)||limit<1||limit>100)fail(422,'Choose valid request filters');
   const all=requests(db).filter(r=>(approver||r.requesterId===user.id)&&(!status||r.status===status));let start=0;if(cursor){const index=all.findIndex(r=>r.id===cursor);if(index<0)fail(422,'Request history changed. Reload the latest requests.');start=index+1;}
   send(res,200,{requests:all.slice(start,start+limit).map(publicRequest),nextCursor:all.length>start+limit?all[start+limit-1].id:null});return true;
  }
  if(req.method!=='POST'){send(res,405,{error:'Use GET or POST'});return true;}
  if(!delegated){send(res,403,{error:'Only delegated users submit these requests; administrators use their normal controls'});return true;}
  const b=await body(req),proposal=describeRequest(db,b,user,WF,identityEmailError),pending=requests(db).filter(r=>r.requesterId===user.id&&r.status==='Pending'&&r.expiresAt>now());
  if(pending.length>=50)fail(422,'You have 50 pending requests. Ask an administrator to review them.');
  if(pending.some(r=>r.kind===proposal.kind&&r.targetId===proposal.targetId&&digest(r.payload)===digest(proposal.payload)))fail(409,'This change already has a pending request');
  const record={id:id('approval'),...proposal,status:'Pending',requesterId:user.id,requesterName:user.name,createdAt:now(),expiresAt:new Date(Date.now()+7*86400000).toISOString()};
  db.userAdministrationRequests||=[];db.userAdministrationRequests.unshift(record);securityTarget(req,db.users.find(u=>u.id===record.targetId));
  audit(db,user,'Requested '+record.kind+' for '+record.targetLabel,{actorId:user.id,entityType:'user-administration',entityId:record.id,requesterId:user.id});
  const recipients=db.users.filter(u=>u.active&&isApprover(u)).map(u=>({userId:u.id}));if(recipients.length)ctx.notify(db,'User administration request needs review: '+record.kind,recipients);
  write(db);send(res,201,{request:publicRequest(record)});return true;
 }
 const decision=path.match(/^\/api\/user-administration\/requests\/([^/]+)\/decision$/);
 if(decision){
  if(!approver){send(res,403,{error:'Only an administrator can approve or reject requests'});return true;}
  if(req.method!=='POST'){send(res,405,{error:'Use POST'});return true;}
  const current=requests(db).find(r=>r.id===decision[1]);if(!current)fail(404,'Request not found');
  const previousTarget=db.users.find(u=>u.id===current.targetId);if(previousTarget&&req.securityEvent){req.securityEvent.account=Security.account(previousTarget);req.securityEvent.previousAccount=Security.account(previousTarget);}
  const b=await body(req);only(b,['decision','reason','password']);if(!['approve','reject'].includes(b.decision))fail(422,'Choose approve or reject');const decisionReason=reason(b.reason);
  if(current.status!=='Pending')fail(409,'This request has already been decided');if(current.requesterId===user.id)fail(403,'You cannot decide your own request');
  if(Object.hasOwn(b,'password')&&(current.kind!=='reset_password'||b.decision!=='approve'))fail(422,'A password is accepted only when approving a password reset');
  const next=structuredClone(db),record=requests(next).find(r=>r.id===current.id),target=next.users.find(u=>u.id===record.targetId);let revoke=false,changedFields=[];
  if(b.decision==='approve'){
   const requester=next.users.find(u=>u.id===record.requesterId&&u.active);if(!requester||!isDelegate(permissions(next,requester)))fail(409,'Requester no longer has delegated administration access');if(record.expiresAt<=now())fail(409,'This request expired. Submit a new request.');
   const currentVersion=record.targetId?(target?accountVersion(target):'missing'):record.kind==='profile_field_visibility'?Config.configVersion(Config.fields(next)):require('./field-configuration').version(next);if(currentVersion!==record.fingerprint)fail(409,'The account or field configuration changed. Reject this request and ask for a fresh request.');
   describeRequest(next,{kind:record.kind,targetId:record.targetId,payload:record.payload,reason:record.reason},requester,WF,identityEmailError);
   if(record.kind==='reset_password'){
    if(typeof b.password!=='string'||b.password.length<6)fail(422,'Administrator must supply a new password of at least 6 characters');Object.assign(target,hashPassword(b.password));target.passwordChangedAt=now();revoke=true;changedFields=['password'];
   }else if(record.kind==='offboard'||record.kind==='activate'){
    if(record.kind==='activate'){const error=identityEmailError(next,{active:true},target.id);if(error)fail(422,error);if(process.env.AUTH_MODE!=='proxy'&&(!target.passwordHash||!target.passwordSalt))fail(422,'Set a password through Manage Users before reactivating this account');}
    target.active=record.kind==='activate';if(!target.active){target.offboardedAt=now();target.offboardedBy=user.name;target.offboardReason=record.reason;}revoke=true;changedFields=['active'];
   }else if(record.kind==='change_role'){target.profileId=record.payload.profileId;revoke=true;changedFields=['profileId'];}
   else if(record.kind==='change_identity'){Object.assign(target,record.payload);revoke=true;changedFields=Object.keys(record.payload);}
   else if(record.kind==='profile_field_visibility'){
    next.settings.userFields=Config.fields(next).map(f=>f.id===record.payload.fieldId?{...f,active:record.payload.active}:f);
   }else if(record.kind==='project_field_visibility'){
    const p=record.payload,c=catalog(next,WF),field=c.workflows.find(w=>w.id===p.workflowId).nodes.find(n=>n.id===p.nodeId).fields.find(f=>f.id===p.fieldId),rules={...field.permissions};if(p.access==='inherit')delete rules[p.profileId];else rules[p.profileId]=p.access;
    let result;await require('./field-configuration').handle({...ctx,db:next,ps:{...ps,manageSettings:true},req:{method:'PUT'},url:new URL('http://local/api/field-config'),body:async()=>({workflowId:p.workflowId,changes:[{nodeId:p.nodeId,fieldId:p.fieldId,permissions:rules}],applyExisting:p.applyExisting,expectedVersion:c.version}),write:()=>{},send:(_res,status,data)=>{result={status,data};}});if(!result||result.status!==200)fail(result?.status||422,result?.data?.error||'Field visibility could not be applied');
   }
  }
  record.status=b.decision==='approve'?'Approved':'Rejected';record.decidedById=user.id;record.decidedBy=user.name;record.decidedAt=now();record.decisionReason=decisionReason;
  audit(next,user,record.status+' '+record.kind+' for '+record.targetLabel,{actorId:user.id,entityType:'user-administration',entityId:record.id,requesterId:record.requesterId,requestedBy:record.requesterName,decisionReason,changes:b.decision==='approve'?[{field:record.kind,from:record.before,to:record.kind==='reset_password'?'Password reset by approving administrator':record.payload}]:[]});
  ctx.notify(next,'Your user administration request was '+record.status.toLowerCase(),[{userId:record.requesterId}]);
  Object.assign(db,next);write(db);if(revoke)for(const[token,session]of sessions)if(session.userId===target.id)sessions.delete(token);securityTarget(req,target,changedFields);
  send(res,200,{request:publicRequest(record)});return true;
 }
 // These paths may be called manually; hiding controls is not an access boundary.
 if(delegated&&path==='/api/user-fields'){
  if(req.method==='GET'){send(res,200,{fields:Config.fields(db),version:Config.configVersion(Config.fields(db))});return true;}
  send(res,403,{error:'Profile field configuration requires administrator approval'});return true;
 }
 if(delegated&&path==='/api/admin/users'&&req.method==='GET'){
  send(res,200,{users:db.users.map(u=>safeUser(db,user,u)),profiles:allowedRoles(db).map(p=>({id:p.id,name:p.name}))});return true;
 }
 if(delegated&&path==='/api/admin/users'&&req.method==='POST'){
  const b=await body(req);only(b,['name','username','userId','email','position','profileId','password','profileDetails','capacity']);
  if(!allowedRoles(db).some(p=>p.id===b.profileId))fail(403,'Choose a staff role allowed by an administrator');
  if(['name','username','userId'].some(k=>typeof b[k]!=='string'||!b[k].trim()))fail(422,'Name, username and User ID are required');validIdentity(db,b,{},identityEmailError);
  if(b.profileDetails!==undefined&&Config.profileError(db,b.profileDetails))fail(422,Config.profileError(db,b.profileDetails));
  if(b.capacity!==undefined&&(typeof b.capacity!=='number'||!Number.isFinite(b.capacity)||b.capacity<=0||b.capacity>24))fail(422,'Daily capacity must be greater than zero and at most 24');
  if(process.env.AUTH_MODE==='proxy'&&Object.hasOwn(b,'password'))fail(405,'Passwords are managed by the company identity provider');
  if(process.env.AUTH_MODE!=='proxy'&&(typeof b.password!=='string'||b.password.length<6))fail(422,'Initial password must be at least 6 characters');
  const nu={id:id('u'),name:b.name.trim(),username:b.username.trim(),userId:b.userId.trim(),email:String(b.email||'').trim(),position:String(b.position||'').trim(),profileId:b.profileId,capacity:b.capacity??8,profileDetails:b.profileDetails||{},active:true,createdBy:user.name,createdById:user.id,createdAt:now(),...(process.env.AUTH_MODE==='proxy'?{}:hashPassword(b.password))};
  db.users.push(nu);audit(db,user,'Created staff account '+nu.name,{actorId:user.id,entityType:'user',entityId:nu.id});write(db);send(res,201,{ok:true,id:nu.id});return true;
 }
 const edit=path.match(/^\/api\/admin\/users\/([^/]+)$/);
 if(delegated&&edit&&req.method==='PATCH'){
  const target=db.users.find(u=>u.id===edit[1]);if(!canMaintain(db,user,target))fail(403,'Your own account and administrator or privileged accounts are protected');
  const b=await body(req);only(b,['name','position','profileDetails']);textFields(b,['name','position']);if(b.name!==undefined&&!b.name.trim())fail(422,'Full name is required');if(b.profileDetails!==undefined&&Config.profileError(db,b.profileDetails))fail(422,Config.profileError(db,b.profileDetails));
  const before=snapshot(target);if(b.name!==undefined)target.name=b.name.trim();if(b.position!==undefined)target.position=b.position.trim();if(b.profileDetails!==undefined)target.profileDetails={...target.profileDetails,...b.profileDetails};require('./assignment-policy').renamed(db,target);
  const changes=['name','position','profileDetails'].filter(k=>JSON.stringify(before[k])!==JSON.stringify(target[k])).map(k=>({field:k,from:before[k],to:target[k]}));if(changes.length)audit(db,user,'Updated staff profile '+target.name,{actorId:user.id,entityType:'user',entityId:target.id,changes});write(db);send(res,200,{ok:true});return true;
 }
 if(delegated&&path.startsWith('/api/admin/users')){send(res,403,{error:'This account action requires administrator approval'});return true;}
 if(delegated&&!['GET','HEAD'].includes(req.method)&&['/api/field-config','/api/workflow-config','/api/register-config'].includes(path)){send(res,403,{error:'Field visibility and configuration changes require administrator approval'});return true;}
 if(delegated&&path.startsWith('/api/admin/profiles')&&!['GET','HEAD'].includes(req.method)){send(res,403,{error:'Delegated administrators cannot change role permissions'});return true;}
 return false;
}
module.exports={handle,isApprover,isDelegate,ordinaryRole,protectedAccount,allowedRoles,policy,policyVersion,accountVersion,describeRequest};
