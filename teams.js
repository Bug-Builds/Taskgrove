// Personal data remains separate from shared rooms. All IDs inserted into handlers are filtered.
let room='',profile={},requests={},groupFilter='',panel='',thread='',live=[],seen=0
const entries=o=>Object.entries(o||{}).filter(([k])=>/^[a-zA-Z0-9_-]{1,128}$/.test(k)&&!Object.hasOwn(Object.prototype,k))
const mine=()=>!room||data.owner===user?.uid
const emailKey=s=>s.toLowerCase().replaceAll('.',',')
const who=()=>user?.uid||'guest'
const db=()=>firebase.database()
const stamp=()=>user?firebase.database.ServerValue.TIMESTAMP:Date.now()
const actorName=id=>data.members?.[id]||(!room?'You':'Former member')
const timeLabel=at=>new Date(Number(at)).toLocaleString([],{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
const safeMap=o=>Object.fromEntries(entries(o))
function clean(raw){
 const d={...raw,projects:safeMap(raw.projects),tasks:{},groups:safeMap(raw.groups),automations:safeMap(raw.automations),members:safeMap(raw.members)}
 for(const [id,t] of entries(raw.tasks)){
 if(!t||typeof t.name!=='string'||typeof t.project!=='string'||!Object.hasOwn(d.projects,t.project))continue
 const str=x=>typeof x==='string'?x:''
 d.tasks[id]={...t,steps:checklist(t),dep:str(t.dep),name:t.name,project:t.project,date:str(t.date),notes:str(t.notes),owner:str(t.owner),assignee:str(t.assignee),team:str(t.team),art:Number(t.art)||0,s:[0,1,2,3].includes(t.s)?t.s:0,t:[0,1,2,3,4].includes(t.t)?t.t:0,p:[0,1,2].includes(t.p)?t.p:1}
 }
 return d
}
function listen(path,fn){
 const ref=db().ref(path);ref.on('value',fn,()=>toast('Unable to load your inbox'));live.push(()=>ref.off('value',fn))
}
function connect(u){
 const fromAlert=window.Android&&prompt('taskgrove:account',u?.uid||'')==='inbox'
 live.splice(0).forEach(unsub=>unsub());user=u;profile={};requests={}
 if(u){
 listen('profiles/'+u.uid,s=>{profile=s.val()||{};refresh()})
 listen('invites/'+emailKey(u.email),s=>{requests=s.val()||{};refresh()})
 }
 switchRoom('');if(fromAlert)inbox()
}
function switchRoom(id){
 vault='';baseRoom=null;focusMode=''
 if(stop)stop();stop=null;closePanel();room=id;groupFilter='';ready=!user;cloud=null
 data=user?{projects:{},tasks:{}}:guest();go(Object.keys(data.projects)[0]||'')
 if(!user)return
 const ref=cloud=db().ref(id?'rooms/'+id:'workspaces/'+who())
 function read(s){
 if(ref!==cloud)return
 if(!s.exists()&&!id){ref.child('projects/inbox').set('My first project').catch(failed);return}
 if(!s.exists())return lost()
 const previous=ready?events()[0]?.[0]:null
 data=clean(s.val())
 if(!ready)project=Object.keys(data.projects)[0]||''
 let last=events()[0]
 if(ready&&last&&previous!==last[0]&&last[1].actor!==who())toast(actorName(last[1].actor)+' '+last[1].text)
 ready=true;refresh()
 }
 function lost(){
 if(ref!==cloud)return
 if(id){db().ref('profiles/'+who()+'/rooms/'+id).remove().catch(failed);switchRoom('');toast('Workspace access unavailable')}
 else toast('Cannot open your private workspace')
 }
 stop=()=>ref.off('value',read);ref.on('value',read,lost)
}
function failed(e){toast('Could not save. '+(e.code||e.message||'Try again.'))}
function closePanel(){modal.close();panel='';thread=''}
function show(title,html,type=''){
 modal.classList.remove('drawer');menu(false);panel=type;thread=''
 modal.innerHTML=`<div class="row"><h2 class="grow">${title}</h2><button aria-label="Close" onclick="closePanel()">✕</button></div>${html}`
 if(!modal.open)modal.showModal()
}
function refresh(){
 render()
 if(!modal.open)return
 if(panel==='inbox')inbox()
 if(panel==='team')teamPage()
 if(panel==='spaces')spaces()
 if(panel==='rules')rulesPage()
 if(thread&&$('conversation'))$('conversation').innerHTML=comments(thread)
}
function savePatch(patch){
 if(!ready)return Promise.reject(Error('Please wait for the workspace'))
 if(user)return cloud.update(patch)
 if(guestError)return Promise.reject(Error('Guest data is unavailable'))
 const next=JSON.parse(JSON.stringify(data))
 for(const [path,value] of Object.entries(patch)){
 let parts=path.split('/'),key=parts.pop(),o=next
 for(const k of parts)o=o[k]??={}
 if(value===null)delete o[key];else o[key]=value
 }
 try{localStorage.setItem(localKey,JSON.stringify(next))}catch{return Promise.reject(Error('Storage full. Your changes are unsaved.'))}
 data=next;refresh();return Promise.resolve()
}
function eventPatch(text,task=''){return {['activity/'+uid()]:{text,task,actor:who(),at:stamp()}}}
function events(){return entries(data.activity).sort((a,b)=>b[1].at-a[1].at)}
function lastRead(){return user?profile.read?.[scope()]||0:data.read||0}
function unread(){return entries(requests).length+events().filter(([,e])=>e.at>lastRead()&&e.actor!==who()).length}
function sidebar(){
 let count=unread(),name=room?data.name||'Connecting…':user?'Personal':'Guest workspace'
 return `<button class="switcher" onclick="spaces()"><span class="tile">${esc(String(name).slice(0,1).toUpperCase())}</span><span class="grow">${esc(name)}</span>⌄</button>
 <button class="${typeof home!=='undefined'&&home?'chosen':''}" onclick="page('home')">${icon('home')} Home</button>
 <button class="${focusMode==='mine'?'chosen':''}" onclick="page('mine')">${icon('check')} My tasks</button>
 <button onclick="inbox()">${icon('bell')} Inbox ${count?'<span class="badge">'+count+'</span>':''}</button>
 <button onclick="overview()">${icon('chart')} Workload</button>
 ${groupLinks()}
 <button onclick="teamPage()">${icon('people')} Teams & groups</button>
 <button onclick="rulesPage()">${icon('bolt')} Automations</button>`
}
function spaces(){
 show('Workspaces',`<p class="muted">Your personal board stays private. Each shared workspace has its own projects and members.</p>
 <button class="line" onclick="switchRoom('')">${user?'Personal':'Guest workspace'} ${!room?'✓':''}</button>
 ${entries(profile.rooms).map(([id,n])=>`<button class="line" onclick="switchRoom('${id}')">${esc(n)} ${room===id?'✓':''}</button>`).join('')}
 <button class="primary full" onclick="createRoom()">＋ New shared workspace</button>
 ${entries(requests).length?'<button class="line" onclick="inbox()">Review invitations</button>':''}`,'spaces')
}
function createRoom(){
 closePanel()
 if(!user)return account()
 form('New shared workspace','<label>Workspace name<input name="name" maxlength="60" placeholder="Studio team" autofocus required></label><p>Invite teammates after you create the workspace. Shared projects are visible to all members. Create private groups for restricted projects.</p>',async v=>{
 const id=uid(),name=v.name.trim(),me=who()
 try{await db().ref().update({['rooms/'+id]:{name,owner:me,members:{[me]:user.email},projects:{inbox:'Team projects'}},['profiles/'+me+'/rooms/'+id]:name});switchRoom(id);teamPage()}catch(e){failed(e)}
 },'Create workspace')
}
function teamPage(){
 if(vault)return show('Private group',`<p>${esc(data.name)} · Only these members can see this board.</p>${entries(data.members).map(([,email])=>'<div class="line">'+esc(email)+'</div>').join('')}<button class="outline full" onclick="switchRoom('${room}')">Return to workspace</button>`)
 const can=mine()
 let people=entries(data.members)
 show('Teams & groups',`${room?`<p><b>${esc(data.name)}</b> · ${people.length} members</p>
 <p class="muted">Everyone can see shared projects. Private groups have separate boards accessible only to their members.</p>
 ${can?'<button class="primary full" onclick="invite()">＋ Invite teammate</button>':''}
 ${people.map(([id,email])=>`<div class="line"><span class="avatar">${initials(email)}</span><span class="grow">${esc(email)}</span>${id===data.owner?'<small>Owner</small>':can?`<button onclick="kick('${id}')">Remove</button>`:''}</div>`).join('')}
 ${can?Object.values(data.pending||{}).map((e,i)=>`<div class="line"><span class="grow">${esc(e)}<br><small>Pending invitation</small></span><button onclick="emailDraft(${i})">Email</button><button onclick="cancelInvite(${i})">Revoke</button></div>`).join(''):''}`:
 `<p>Share projects, invite teammates and manage group membership in a shared workspace.</p><button class="primary full" onclick="createRoom()">${user?'Create shared workspace':'Sign in with Google'}</button><button class="line" onclick="spaces()">Switch workspace →</button>`}
 <div class="cap">Task groups</div>
 ${entries(data.groups).map(([id,g])=>`<div class="line"><button class="grow" onclick="selectGroup('${id}')" ${g.private&&!g.people?.[who()]?'disabled':''}>${g.private?icon('lock'):''}${esc(g.name)} · ${Object.keys(g.people||{}).length}</button>${can?`<button onclick="groupForm('${id}')">Edit</button>`:''}</div>`).join('')}
 ${can?'<button class="outline full" onclick="groupForm()">＋ New group</button>':''}`,'team')
}
function selectGroup(id){if(data.groups?.[id]?.private)return privateBoard(id);closePanel();go('');groupFilter=id;render()}
function invite(){
 closePanel()
 form('Invite teammate',`<label>Google email<input name="email" type="email" required autofocus maxlength="160"></label><p>They’ll see your invitation in Taskgrove’s Inbox when they sign in with this address. After creating the invitation, open the prepared email and send it from your mail app.</p>`,async v=>{
 const email=v.email.toLowerCase().trim(),key=emailKey(email)
 if(!/^[a-z0-9_+@,-]+$/.test(key)||Object.values(data.members).some(e=>e.toLowerCase()===email))return toast('Check the address or existing membership')
 const space=room;try{await db().ref().update({['rooms/'+room+'/pending/'+key]:email,['invites/'+key+'/'+room]:{from:user.email,name:data.name}});if(space===room&&!vault)emailDraft(Object.values(data.pending||{}).indexOf(email))}catch(e){failed(e)}
 },'Invite')
}
function cancelInvite(i){let k=Object.keys(data.pending)[i];db().ref().update({['rooms/'+room+'/pending/'+k]:null,['invites/'+k+'/'+room]:null}).catch(failed)}
function kick(id){
 closePanel();form('Remove member?',`<p>${esc(data.members[id])} will lose access to this workspace.</p>`,()=>{
 let patch={['members/'+id]:null}
 for(const [k,g] of entries(data.groups))if(g.people?.[id])patch['groups/'+k+'/people/'+id]=null
 savePatch(patch).then(teamPage).catch(failed)},'Remove')
}
function answer(id,yes){
 const key=emailKey(user.email),me=who(),patch={['invites/'+key+'/'+id]:null,['rooms/'+id+'/pending/'+key]:null}
 if(yes){patch['rooms/'+id+'/members/'+me]=user.email;patch['profiles/'+me+'/rooms/'+id]=requests[id].name}
 db().ref().update(patch).then(()=>{if(yes)switchRoom(id);toast(yes?'Workspace joined':'Invitation declined')}).catch(failed)
}
function groupForm(id=''){
 closePanel();let g=data.groups?.[id]||{}
 form(id?'Edit group':'New group',`<label>Group name<input name="name" required autofocus maxlength="50" value="${esc(g.name)}" placeholder="Design"></label>${room&&!id?'<label class="member"><input type="checkbox" name="private" checked>Private group board</label><p class="muted">Only selected members and you can open its projects, tasks and comments. The group name and roster are visible to the workspace. Uncheck to create a shared task label.</p>':g.private?'<p>Private board · The owner is always included.</p>':'<p>Shared label · Existing tasks remain visible to the workspace.</p>'}${entries(data.members).map(([k,n])=>`<label class="member"><input type="checkbox" name="person_${k}" ${k===who()&&(g.private||!id)?'checked disabled':g.people?.[k]?'checked':''}>${esc(n)}</label>`).join('')||'<p class="muted">Use this group to organize tasks. Shared workspaces also support member lists.</p>'}`,v=>{
 const people=Object.fromEntries(entries(data.members).filter(([k])=>v['person_'+k]).map(([k])=>[k,true]))
 const restricted=!!(room&&(g.private||v.private))
 if(restricted||(!id&&room))people[who()]=true
 savePatch({['groups/'+(id||uid())]:{name:v.name.trim(),people,private:restricted}}).then(teamPage).catch(failed)
 },'Save group',id&&!g.private?`<button type="button" onclick="deleteGroup('${id}')">Delete</button>`:'')
}
function deleteGroup(id){closePanel();form('Delete group?','<p>Tasks will stay in their projects.</p>',()=>{groupFilter='';savePatch({['groups/'+id]:null}).then(teamPage).catch(failed)},'Delete')}

function inbox(){
 const list=events(),boundary=lastRead()
 show('Inbox',`${syncButton()}${user?'<button class="line" onclick="spaces()">Switch workspace to see team activity →</button>':''}${entries(requests).map(([id,v])=>`<section class="invite"><b>Join ${esc(v.name)}</b><p>Invited by ${esc(v.from)}. Your email will be visible to workspace members.</p><div class="row"><button class="primary" onclick="answer('${id}',true)">Accept</button><button onclick="answer('${id}',false)">Decline</button></div></section>`).join('')}
 <div class="row"><b class="grow">${esc(data.name||'Personal')} activity</b><button onclick="markRead()">Mark all read</button></div>
 ${list.map(([id,e])=>`<button class="line feed" ${typeof e.task==='string'&&entries(data.tasks).some(([k])=>k===e.task)?`onclick="openTask('${e.task}')"`:'disabled'}><div>${e.actor!==who()&&e.at>boundary?'<span class="unread"></span>':''}<b>${esc(actorName(e.actor))}</b> ${esc(e.text)}<br><small>${timeLabel(e.at)}</small></div></button>`).join('')||'<p class="muted">New tasks, edits and comments will appear here.</p>'}`,'inbox')
}
function openTask(id){closePanel();edit(id)}
function markRead(){
 if(user)db().ref('profiles/'+who()+'/read/'+(scope())).set(stamp()).catch(failed)
 else savePatch({read:Date.now()})
}
function comments(id){
 return entries(data.comments?.[id]).sort((a,b)=>a[1].at-b[1].at).map(([,c])=>`<div class="note"><b>${esc(actorName(c.actor))}</b> <small>${timeLabel(c.at)}</small><div>${esc(c.text)}</div></div>`).join('')||'<small>Start the discussion.</small>'
}
function discussion(id){
 if(!id)return ''
 return `<section class="discussion"><b>Comments</b><div id="conversation">${comments(id)}</div><div class="row"><textarea class="grow" id="reply" rows="2" placeholder="Add a comment…" maxlength="2000"></textarea><button type="button" class="outline" onclick="postComment('${id}')">Post</button></div></section>`
}
function postComment(id){
 const box=$('reply'),text=box.value.trim()
 if(!text||!data.tasks[id])return
 box.value=''
 savePatch({['comments/'+id+'/'+uid()]:{text,at:stamp(),actor:who()},...eventPatch('commented on '+data.tasks[id].name+' — '+text.slice(0,100),id)}).then(()=>{if($('conversation'))$('conversation').scrollTop=$('conversation').scrollHeight}).catch(e=>{box.value=text;failed(e)})
}
const triggers={create:'Task created',high:'Priority becomes high',s0:'Moved to To do',s1:'Moved to In progress',s2:'Moved to In review',s3:'Moved to Done'}
const actions={p2:'Set high priority',p1:'Set medium priority',p0:'Set low priority',s0:'Move to To do',s1:'Move to In progress',s2:'Move to In review',s3:'Move to Done',d1:'Due tomorrow',d7:'Due in 7 days'}
function groupOptions(){return Object.fromEntries(entries(data.groups).filter(([,g])=>!g.private).map(([k,g])=>[k,g.name]))}
function availableActions(){
 return {...actions,...Object.fromEntries(entries(data.groups).filter(([,g])=>!g.private).map(([k,g])=>['g'+k,'Route to '+g.name])),...Object.fromEntries(entries(data.members).map(([k,n])=>['u'+k,'Assign to '+n]))}
}
function rulesPage(){
 const opts=availableActions()
 show('Automations',`<p class="muted">Rules run once when someone creates, edits or moves a task in Taskgrove. Later matching rules take precedence.</p>
 ${mine()?'<button class="primary full" onclick="ruleForm()">＋ New rule</button>':'<p>Only the workspace owner can edit rules.</p>'}
 ${entries(data.automations).sort((a,b)=>a[1].at-b[1].at).map(([k,r])=>`<div class="line"><div class="grow"><small>${esc(data.projects[r.project]||'All projects')} · ${r.off?'Paused':'Active'}</small><br><b>${esc(triggers[r.when])}</b><br>→ ${esc(opts[r.action]||'Target removed')}</div>${mine()?`<button onclick="toggleRule('${k}')">${r.off?'Enable':'Pause'}</button><button onclick="ruleForm('${k}')">Edit</button>`:''}</div>`).join('')||'<p class="invite">Try this rule<br><b>Priority becomes high → Due tomorrow</b></p>'}`,'rules')
}
function toggleRule(id){savePatch({['automations/'+id+'/off']:!data.automations[id].off}).then(rulesPage).catch(failed)}
function ruleForm(id=''){
 closePanel();const rule=data.automations?.[id]||{project:project,when:'high',action:'d1'}
 form(id?'Edit rule':'New rule',pick('Apply to','project',{'':'All projects',...data.projects},rule.project)+pick('When','when',triggers,rule.when)+pick('Then','action',availableActions(),rule.action),v=>{
 savePatch({['automations/'+(id||uid())]:{...rule,...v,at:rule.at||Date.now()}}).then(rulesPage).catch(failed)
 },'Save rule',id?`<button type="button" onclick="closePanel();savePatch({'automations/${id}':null}).then(rulesPage).catch(failed)">Delete</button>`:'')
}
function automate(old,t){
 const matches=new Set()
 if(!old)matches.add('create')
 if(t.p===2&&old?.p!==2)matches.add('high')
 if(old&&old.s!==t.s)matches.add('s'+t.s)
 const opts=availableActions(),results=[]
 for(const [,r] of entries(data.automations).sort((a,b)=>a[1].at-b[1].at)){
 if(r.off||r.project&&r.project!==t.project||!matches.has(r.when)||!Object.hasOwn(opts,r.action))continue
 const key=r.action.slice(1)
 switch(r.action[0]){
 case 'p':t.p=Number(key);break
 case 's':t.s=Number(key);break
 case 'd':t.date=day(Number(key));break
 case 'g':t.team=key;break
 case 'u':t.assignee=key;t.owner=data.members[key];break
 }
 results.push(opts[r.action])
 }
 return results
}
function change(path,v){
 const [kind,id]=path.split('/')
 let text,task='',results=[]
 if(kind==='tasks'){
 task=id
 const old=data.tasks[id]
 if(!old&&!v)return
 if(v){
 results=automate(old,v)
 if(cyclic(id,v.dep))return toast('Circular dependency. Choose a different prerequisite.')
 if(v.s===3&&blocked(v))return toast('Finish the prerequisite before completing this task.')
 }
 text=!v?'deleted '+old.name:!old?'created '+v.name:v.s!==old.s?'moved '+v.name+' to '+states[v.s]:'updated '+v.name
 if(v&&v.assignee&&v.assignee!==old?.assignee)text+=' · assigned to '+v.owner
 if(v&&v.team&&v.team!==old?.team)text+=' · '+(data.groups?.[v.team]?.name||'')
 if(results.length)text+=' · Automated — '+results.join(', ')
 }else text=(data.projects[id]?'renamed project to ':'created project ')+v
 const patch=eventPatch(text,task)
 if(task&&data.tasks[id]&&v){
   for(const field of ['name','s','p','date','owner','assignee','team','t','notes','project','dep','steps']){
    if(Object.hasOwn(v,field)&&JSON.stringify(v[field])!==JSON.stringify(data.tasks[id][field]))patch[path+'/'+field]=v[field]
   }
   if(Object.keys(patch).length===1)return Promise.resolve(true)
 }else patch[path]=v
 return savePatch(patch).then(()=>{toast(results.length?'Automated — '+results.join(', '):v?'Saved':'Task deleted');return true}).catch(e=>{failed(e);return false})
}
function assignment(t){
 const field=room?pick('Assignee','assignee',{'':'Unassigned',...data.members},t.assignee):`<label>Assignee<input name="owner" maxlength="60" placeholder="Name" value="${esc(t.owner)}"></label>`
 return `<div class="row">${field}${vault?'':pick('Team group','team',{'':'No group',...groupOptions()},t.team??groupFilter)}</div>`
}
function taskInfo(id,t){
 const n=entries(data.comments?.[id]).length
 return `<div class="meta">${extraInfo(t)}${data.groups?.[t.team]?'<small>'+esc(data.groups[t.team].name)+'</small>':''}${n?'<small>'+icon('chat')+n+'</small>':''}</div>`
}


// A private board has a separate Firebase listener. Shared tasks never enter it.
let vault='',focusMode='',baseRoom=null
function scope(){return vault?room+'_'+vault:room||'personal'}
function privateBoard(id){
 const team=data.groups?.[id]
 if(!team?.private||!team.people?.[who()])return toast('Only group members can open this board')
 const parent=room,me=who()
 if(stop)stop()
 menu(false);closePanel();vault=id;ready=false;baseRoom=data
 const board=cloud=db().ref('privateBoards/'+parent+'/'+id)
 const directory=db().ref('rooms/'+parent)
 data={projects:{},tasks:{},owner:baseRoom.owner,name:team.name}
 go('')
 let content=null
 function exit(){
 if(cloud!==board)return
 switchRoom(parent);toast('Private group access changed')
 }
 function merge(){
 if(cloud!==board||content===null)return
 let g=baseRoom.groups?.[id]
 if(!g?.private||!g.people?.[me]||!baseRoom.members?.[me])return exit()
 const members=Object.fromEntries(entries(baseRoom.members).filter(([k])=>g.people[k]))
 data=clean({...content,owner:baseRoom.owner,members,name:g.name,groups:{}})
 if(!ready)project=Object.keys(data.projects)[0]||''
 ready=true;refresh()
 }
 function roster(s){
 if(cloud!==board)return
 baseRoom=s.val()||{}
 if(!baseRoom.groups?.[id]?.people?.[me])return exit()
 merge()
 }
 function read(s){
 if(cloud!==board)return
 content=s.val()||{}
 if(!content.projects){board.child('projects/inbox').set('Private projects').catch(failed);return}
 merge()
 }
 stop=()=>{directory.off('value',roster);board.off('value',read)}
 directory.on('value',roster,exit);board.on('value',read,exit)
}
function groupLinks(){
 if(!room)return ''
 if(vault)return `<button onclick="switchRoom('${room}')">← ${esc(baseRoom.name)}</button>`
 const list=entries(data.groups).filter(([,g])=>g.private&&g.people?.[who()])
 return list.length?'<div class="cap">Private groups</div>'+list.map(([k,g])=>`<button onclick="privateBoard('${k}')">${icon('lock')} ${esc(g.name)}</button>`).join(''):''
}
function emailDraft(i){
 const email=Object.values(data.pending||{})[i]
 if(!email||!/^[a-z0-9_+.@-]+$/i.test(email))return toast('Invitation unavailable')
 const subject='Join '+String(data.name).replace(/[\r\n]/g,' ')+' on Taskgrove'
 const body=`You’ve been invited by ${user.email} to join “${data.name}” on Taskgrove.

Open https://bug-builds.github.io/Taskgrove/ or the Taskgrove Android app. Sign in with ${email}, open Inbox and choose Accept.

You will have access to shared projects. Private groups require separate membership.`
 const link='mailto:'+email+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body)
 show('Email invitation',`<p>The invitation is waiting in <b>${esc(email)}</b>’s Taskgrove Inbox.</p><textarea readonly rows="8" style="width:100%">${esc(body)}</textarea><a class="primary full mail" href="${esc(link)}">Open email draft ↗</a><small>Review and send in your mail app, or copy the text above.</small><button class="full" onclick="teamPage()">Back to members</button>`)
}
function myWork(mode){
 menu(false);closePanel();go('');focusMode=mode;view='List';render()
}
function relevant(t){
 if(focusMode==='today')return t.date===day(0)&&t.s!==3
 if(focusMode==='mine')return (!room||t.assignee===who())&&t.s!==3
 if(focusMode==='late')return t.date&&t.date<day(0)&&t.s!==3
 if(focusMode==='soon')return t.date&&t.date>=day(0)&&t.date<=day(7)&&t.s!==3
 if(focusMode==='blocked')return blocked(t)
 return true
}
const labels={today:'Today',mine:'My open tasks',late:'Overdue',soon:'Next 7 days',blocked:'Blocked'}
function overview(){
 const list=Object.values(data.tasks)
 show('Workload',`<p class="muted">${esc(data.name||'Personal')} · ${list.filter(t=>t.s===3).length} of ${list.length} completed</p><div class="stats">${Object.entries(labels).filter(([k])=>room||k!=='mine').map(([k,n])=>{
 const count=list.filter(t=>k==='mine'?t.assignee===who()&&t.s!==3:k==='blocked'?blocked(t):k==='late'?t.s!==3&&t.date&&t.date<day(0):t.s!==3&&t.date&&t.date>=day(0)&&t.date<=day(7)).length
 return `<button onclick="myWork('${k}')"><strong>${count}</strong>${n}</button>`}).join('')}</div><div class="cap">Progress by project</div>${entries(data.projects).map(([k,n])=>{
 let all=list.filter(t=>t.project===k),done=all.filter(t=>t.s===3).length
 return `<button class="line" onclick="closePanel();go('${k}')"><span class="grow">${esc(n)}</span><progress max="${all.length||1}" value="${done}"></progress>${done}/${all.length}</button>`}).join('')}`)
}
function checklist(t){return Array.isArray(t.steps)?t.steps.filter(x=>x&&typeof x.name==='string').slice(0,60):[]}
function blocked(t){return !!(t.dep&&Object.hasOwn(data.tasks,t.dep)&&data.tasks[t.dep].s!==3)}
function cyclic(id,dep){
 let visited=new Set([id])
 while(dep&&Object.hasOwn(data.tasks,dep)){if(visited.has(dep))return true;visited.add(dep);dep=data.tasks[dep].dep}
 return false
}
function stepRow(x={name:''}){
 return `<div class="row sub"><input type="checkbox" aria-label="Subtask complete" ${x.done?'checked':''}><input type="text" maxlength="120" class="grow" value="${esc(x.name)}" placeholder="Subtask name"><button type="button" aria-label="Remove subtask" onclick="this.parentElement.remove()">×</button></div>`
}
function details(id,t){
 const opts=Object.fromEntries(entries(data.tasks).filter(([k])=>k!==id&&!cyclic(id,k)).map(([k,v])=>[k,v.name]))
 return `<details ${t.dep||checklist(t).length?'open':''}><summary>Subtasks & dependencies</summary>${pick('Waiting for','dep',{'':'No prerequisite',...opts},t.dep)}<div id="steps">${checklist(t).map(stepRow).join('')}</div><button type="button" class="outline" onclick="if($('steps').children.length<60)$('steps').insertAdjacentHTML('beforeend',stepRow())">＋ Add subtask</button></details>`
}
function extraInfo(t){
 const steps=checklist(t)
 return (blocked(t)?'<small class="blocked">Blocked</small>':'')+(steps.length?`<small>✓ ${steps.filter(x=>x.done).length}/${steps.length} subtasks</small>`:'')
}
function syncButton(){
 if(!window.Android||!user)return ''
 const active=prompt('taskgrove:status',who())==='on'
 return `<button class="outline full" onclick="notificationSetup(${active})">${icon('bell')} ${active?'Disable':'Enable'} Android alerts</button>`
}
function notificationSetup(active){
 if(active){prompt('taskgrove:disable','');inbox();return}
 show('Android alerts','<p>Confirm the same Google account to enable background checks for invitations and team updates. Android controls timing. Private task details stay off the lock screen.</p><button class="primary full" onclick="closePanel();prompt(\'taskgrove:enable\',who())">Enable alerts</button>')
}
