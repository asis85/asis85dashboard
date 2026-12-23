'use strict';
const $=id=>document.getElementById(id);
let generation=0,busy=false;
const code=new URLSearchParams(location.hash.slice(1)).get('member');
if(code&&/^[a-f0-9]{32}$/.test(code)){$('memberCode').value=code;history.replaceState(null,'',location.pathname)}
async function api(route,body){
 const r=await fetch('/api/calendar/chores/child/'+route,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const data=await r.json().catch(()=>({}));if(!r.ok){const e=Error(data.error||'Request failed');e.status=r.status;throw e}return data;
}
function showLogin(){generation++;$('childLogin').hidden=false;$('childHome').hidden=true;$('choreLogout').hidden=true;$('childTasks').replaceChildren();$('childHistory').replaceChildren()}
function make(tag,text){const el=document.createElement(tag);el.textContent=text;return el}
function render(data){
 $('childLogin').hidden=true;$('childHome').hidden=false;$('choreLogout').hidden=false;
 $('childGreeting').textContent='Hi, '+data.member.name+'!';$('childDate').textContent=data.day;
 const done=data.tasks.filter(t=>t.status==='complete').length,percent=data.tasks.length?Math.round(done/data.tasks.length*100):100;
 $('childProgress').textContent=done+' of '+data.tasks.length+' complete';$('childPercent').textContent=percent+'%';$('childBar').value=percent;
 $('childPoints').textContent=data.points;$('childWeek').textContent=data.weekCompleted+' done';
 const rows=data.tasks.map(t=>{const row=make('article','');row.className='chore-item';row.dataset.status=t.status;const info=make('div','');info.append(make('strong',t.title),make('small',t.time+' · '+t.points+' points'));const b=make('button',t.status==='complete'?'✓ Done':t.status==='pending'?'Awaiting approval':'Mark done');b.disabled=t.status!=='open';b.onclick=async()=>{if(busy)return;busy=true;b.disabled=true;try{await api('complete',{taskId:t.id,day:data.day});await refresh()}catch(e){$('childStatus').textContent=e.message;if(e.status===401)showLogin();else b.disabled=false}finally{busy=false}};row.append(info,b);return row});
 $('childTasks').replaceChildren(...(rows.length?rows:[make('p','No chores scheduled today.')]));
 $('childHistory').replaceChildren(...data.history.map(r=>make('p',r.day+' · '+r.title+' · '+r.points+' points')));
}
async function refresh(){const seq=++generation;try{const data=await api('me');if(seq===generation){render(data);$('childStatus').textContent=''}}catch(e){if(seq!==generation)return;if(e.status===401)showLogin();else $('childStatus').textContent=e.message}}
$('childLoginForm').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;try{await api('login',{memberId:$('memberCode').value.trim(),pin:$('childPin').value});await refresh()}catch(e){$('childStatus').textContent=e.message}finally{$('childPin').value='';busy=false}};
$('choreLogout').onclick=async()=>{if(busy)return;busy=true;try{await api('logout',{});showLogin()}catch(e){if(e.status===401)showLogin();else $('childStatus').textContent=e.message}finally{busy=false}};
if(code){showLogin()}else refresh();
setInterval(()=>{if(!document.hidden&&!busy&&!$('childHome').hidden)refresh()},15000);
