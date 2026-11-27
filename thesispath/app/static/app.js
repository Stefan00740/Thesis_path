const ST={not_started:"не начат",in_progress:"в работе",review:"на проверке",revision:"доработка",accepted:"принят"};
let token=localStorage.getItem("tp_token"),me=JSON.parse(localStorage.getItem("tp_user")||"null"),selMs=null;
let viewNumber=0, currentThesis=null;
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function toast(msg,kind=""){const d=document.createElement("div");d.className="t "+kind;d.textContent=msg;$("#toast").append(d);setTimeout(()=>d.remove(),3200)}
async function api(path,opt={},allowMissing=false){
  const h=opt.headers||{};if(token)h.Authorization="Bearer "+token;
  let r;
  try{r=await fetch(path,{...opt,headers:h})}
  catch(error){toast("Нет связи с сервером. Повторите попытку.","err");throw error}
  const d=await r.json().catch(()=>({}));
  if(r.status===401&&h.Authorization){if(h.Authorization==="Bearer "+token)logout();throw new Error("auth")}
  if(r.status===404&&allowMissing)return null;
  if(!r.ok){toast(typeof d.detail==="string"?d.detail:"Проверьте введённые данные (код "+r.status+")","err");throw new Error("api")}
  return d;
}
const json=(m,b)=>({method:m,headers:{"Content-Type":"application/json"},body:JSON.stringify(b)});
async function login(email,pass){
  const r=await fetch("/auth/login",{method:"POST",body:new URLSearchParams({username:email,password:pass})});
  const d=await r.json();
  if(!r.ok)return toast(d.detail||"Ошибка входа","err");
  token=d.access_token;me=d.user;localStorage.setItem("tp_token",token);localStorage.setItem("tp_user",JSON.stringify(me));selMs=null;pollUpdates();render();
}
function logout(){closePreview();localStorage.removeItem("tp_token");localStorage.removeItem("tp_user");token=null;me=null;selMs=null;authTab="login";workspaceSection="students";queueFilter="all";studentQuery="";notificationCursor=null;pendingUpdate=false;$("#update-banner").hidden=true;render()}
let authTab="login";
async function loadSpecs(){return api("/specialties")}
function setTab(t){authTab=t;loginView()}
async function register(){
  const body={email:$("#re").value.trim(),password:$("#rp").value,full_name:$("#rn").value.trim(),role:$("#rr").value};
  if(body.role==="student"&&$("#rs")?.value)body.specialty_id=+$("#rs").value;
  if(!body.full_name||!body.email||body.password.length<6)return toast("Заполните все поля, пароль — не короче 6 символов","err");
  const r=await fetch("/auth/register",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const d=await r.json().catch(()=>({}));
  if(r.status===409)return toast(d.detail,"err");
  if(!r.ok)return toast("Проверьте данные: email вида name@mail.com, имя от 2 символов","err");
  toast("Аккаунт создан","ok");login(body.email,body.password);
}
async function loginView(){
  const view=++viewNumber;
  const SPECS=authTab==="register"?await loadSpecs():[];
  if(view!==viewNumber)return;
  const signingIn=authTab==="login";
  const demos=[
    ["student","Студент","Выбрать тему и отправить заявку"],
    ["teacher","Руководитель","Рассмотреть заявки и проверить версии"],
    ["student2","Студент с дипломом","Открыть карту с просроченным этапом"],
    ["admin","Координатор","Посмотреть дипломы всех студентов"]
  ];
  $("#app").innerHTML=`<div class="entry-grid">
    <section class="card intro"><div><h2>Карта дипломной работы</h2><p>Студент сдаёт работу по этапам. Руководитель проверяет каждую версию. Оба видят сроки и готовность к защите.</p></div>
    <ol class="route"><li>Выбор темы</li><li>Работа по этапам</li><li>Допуск</li></ol></section>
    <section class="card"><div class="tabs"><button class="tab ${signingIn?"on":""}" aria-pressed="${signingIn}" onclick="setTab('login')">Вход</button>
    <button class="tab ${signingIn?"":"on"}" aria-pressed="${!signingIn}" onclick="setTab('register')">Регистрация</button></div>
    ${signingIn?`<form class="form" onsubmit="event.preventDefault();login($('#e').value.trim(),$('#p').value)">
      <label>Email<input id="e" type="email" autocomplete="username" required></label>
      <label>Пароль<input id="p" type="password" autocomplete="current-password" required></label><button>Войти</button></form>`:
    `<form class="form" onsubmit="event.preventDefault();register()">
      <label>Фамилия и имя<input id="rn" autocomplete="name" minlength="2" required></label>
      <label>Email<input id="re" type="email" autocomplete="username" required></label>
      <label>Пароль · от 6 символов<input id="rp" type="password" autocomplete="new-password" minlength="6" required></label>
      <label>Роль<select id="rr" onchange="$('#rsw').hidden=this.value!=='student'"><option value="student">Студент</option><option value="supervisor">Научный руководитель</option></select></label>
      <label id="rsw">Специальность<select id="rs">${SPECS.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join("")}</select></label>
      <button>Создать аккаунт</button></form>`}</section></div>
    <section class="card"><h3>Попробовать демоверсию</h3><div class="demo-grid">${demos.map(([account,role,task])=>
      `<button class="demo-choice" onclick="login('${account}@demo','demo1234')"><b>${role}</b><span class="muted">${task}</span></button>`).join("")}</div></section>`;
}
const tiles=s=>`<div class="tiles">${[["👥","Студентов",s.theses_total],["📊","Средняя готовность",s.avg_readiness+"%"],["🔴","Просрочено этапов",s.overdue_milestones],["📥","На проверке",s.waiting_review],["🎓","Готовы к защите",s.ready_for_defense]].map(([i,l,v])=>`<div class="tile"><div class="muted">${i} ${l}</div><b>${v}</b></div>`).join("")}</div>`;
const ROLE={student:"студент",supervisor:"руководитель",admin:"координатор"};
const deadlinesCard=(items,withStudent)=>items.length?`<div class="card"><h3>⏰ Ближайшие дедлайны</h3>${items.map(i=>`<button class="deadline row" onclick="selectMilestone(${i.thesis_id},${i.milestone_id})">${dot(i.light)}<b>${esc(i.title)}</b>${withStudent?`<span class="muted">${esc(i.student)}</span>`:""}<span class="muted">${i.days_left<0?`просрочено на ${-i.days_left} дн.`:i.days_left===0?"сегодня":`через ${i.days_left} дн.`} · ${formatDate(i.deadline)}</span></button>`).join("")}</div>`:"";
function pendingBlock(t,student){
  if(student)return `<h3>Заявка на рассмотрении</h3><p>Решение принимает ${esc(t.supervisor)}. После подтверждения здесь появятся восемь этапов и сроки. Ответ придёт в уведомления.</p>
  <div class="row"><button onclick="render()">Проверить решение</button><button class="ghost" onclick="withdraw()">Отозвать заявку</button></div>`;
  return `<p>⏳ Студент ждёт вашего решения.</p><div class="row"><button class="green" onclick="approve(${t.id})">✅ Подтвердить</button>
  <input id="rj" placeholder="Причина отказа"><button class="red" onclick="rejectThesis(${t.id})">Отклонить</button></div>`;
}
const proposeCard=(sups,specs=[],mine=null)=>sups.length?`<div class="card"><h3>💡 Не нашли подходящую? Предложите свою тему</h3>
  <p class="muted">Руководитель рассмотрит заявку: подтвердит или напишет, что изменить.</p>
  <div class="form" style="max-width:none"><input id="pt" placeholder="Название темы">
  <select id="pspec">${specs.map(x=>`<option value="${x.id}" ${x.id===mine?"selected":""}>${esc(x.name)}</option>`).join("")}</select>
  <div class="row"><input id="pd" placeholder="Направление"><select id="ps">${sups.map(s=>`<option value="${s.id}">${esc(s.full_name)}</option>`).join("")}</select></div>
  <textarea id="pdesc" rows="2" placeholder="Коротко: о чём работа (необязательно)"></textarea>
  <div><button onclick="propose()">Отправить руководителю</button></div></div></div>`:"";
async function propose(){
  const title=$("#pt").value.trim();if(title.length<3)return toast("Название — минимум 3 символа","err");
  await api("/topics/propose",json("POST",{title,direction:$("#pd").value.trim(),description:$("#pdesc").value.trim(),supervisor_id:+$("#ps").value,specialty_id:+$("#pspec").value||null}));
  toast("Тема отправлена руководителю","ok");render();
}
async function withdraw(){if(!confirm("Отозвать заявку?"))return;await api("/theses/me/request",{method:"DELETE"});toast("Заявка отозвана","ok");render()}
async function rejectThesis(id){
  const reason=$("#rj").value.trim();if(reason.length<3)return toast("Напишите причину отказа (от 3 символов)","err");
  await api(`/theses/${id}/reject`,json("PATCH",{reason}));toast("Заявка отклонена, студент получил уведомление","ok");render();
}
async function editTopic(id,button){
  const title=prompt("Новое название темы", button.closest("tr").querySelector("b").textContent);
  if(!title||title.trim().length<3)return;await api(`/topics/${id}`,json("PATCH",{title:title.trim()}));toast("Тема обновлена","ok");topicsView();
}
async function delTopic(id){if(!confirm("Удалить тему?"))return;await api(`/topics/${id}`,{method:"DELETE"});toast("Тема удалена","ok");topicsView()}
async function saveNote(mid){await api(`/milestones/${mid}/note`,json("PATCH",{note:$("#note").value}));forgetDraft("note-"+mid);toast("Заметка сохранена","ok")}
async function refreshBell(){
  const bell=$("#bc");
  if(!bell)return;
  try{
    const d=await api("/notifications");
    if(bell!==$("#bc"))return;
    bell.textContent=d.unread?" "+d.unread:"";
    return d;
  }catch(e){}
}
async function toggleBell(){
  const box=$("#notif");
  if(box.style.display==="block"){box.style.display="none";return}
  const d=await refreshBell();if(!d)return;
  box.innerHTML=`<h3>Уведомления</h3>${d.items.length?d.items.map(n=>`<div class="nitem ${n.read?"":"unread"}" ${n.thesis_id?`onclick="goThesis(${n.thesis_id})"`:""}>${esc(n.text)}<div class="muted">${n.at}</div></div>`).join(""):'<p class="muted">Пока ничего нового</p>'}`;
  box.style.display="block";
  if(d.unread){const bell=$("#bc");await api("/notifications/read-all",{method:"POST"});bell.textContent=""}
}
function goThesis(id){$("#notif").style.display="none";selMs=null;me.role==="student"?openThesis("me"):openThesis(id)}
function profileView(){
  ++viewNumber;currentThesis=null;
  $("#notif").style.display="none";
  $("#app").innerHTML=`<button class="ghost" onclick="render()" style="justify-self:start">← Назад</button>
  <div class="card"><h2>Профиль</h2><p class="muted">${esc(me.email)} · ${ROLE[me.role]}${me.specialty?` · ${esc(me.specialty)}`:""}</p>
  <div class="form"><input id="pn" value="${esc(me.full_name)}" placeholder="Фамилия и имя"><button onclick="saveProfile()">Сохранить имя</button></div></div>
  <div class="card"><h3>Смена пароля</h3><div class="form"><input id="op" type="password" placeholder="Текущий пароль" autocomplete="current-password">
  <input id="np" type="password" placeholder="Новый пароль (от 6 символов)" autocomplete="new-password"><button onclick="changePw()">Сменить пароль</button></div></div><details class="card"><summary>Для защиты проекта</summary><a href="/docs" target="_blank" rel="noopener">Документация API</a></details>`;
}
async function saveProfile(){
  const full_name=$("#pn").value.trim();if(full_name.length<2)return toast("Слишком короткое имя","err");
  me=await api("/auth/me",json("PATCH",{full_name}));localStorage.setItem("tp_user",JSON.stringify(me));toast("Сохранено","ok");render();
}
async function changePw(){
  await api("/auth/change-password",json("POST",{old_password:$("#op").value,new_password:$("#np").value}));
  toast("Пароль изменён","ok");$("#op").value="";$("#np").value="";
}
const adminCard=()=>`<div class="card"><h3>🧹 Демо-данные</h3>
  <p class="muted">Для показа на защите: быстро вернуть систему в чистое состояние.</p>
  <div class="row"><button class="ghost" onclick="resetActivity()">Очистить активность</button><button class="ghost" onclick="resetDemo()">Вернуть демо как в начале</button></div>
  <p class="muted"><b>Очистить активность</b>: удаляются заявки, этапы, файлы, комментарии и уведомления, все темы снова свободны, пользователи остаются.<br>
  <b>Вернуть демо</b>: стирается всё, включая новых пользователей, и создаются исходные данные (потребуется войти заново).</p></div>`;
async function resetActivity(){
  if(!confirm("Очистить все заявки, этапы, файлы и уведомления? Все темы станут свободными."))return;
  const d=await api("/admin/reset-activity",{method:"POST"});toast(`Готово: удалено заявок — ${d.theses}`,"ok");render();
}
async function resetDemo(){
  if(!confirm("Стереть ВСЕ данные (включая новых пользователей) и вернуть исходное демо? Потребуется войти заново."))return;
  await api("/admin/reset-demo",{method:"POST"});toast("Демо-данные восстановлены. Войдите заново","ok");setTimeout(logout,900);
}
const dot=l=>`<span class="dot ${l}"></span>`;
const ring=p=>`<svg width="104" height="104" viewBox="0 0 36 36"><circle cx="18" cy="18" r="15.9" fill="none" stroke="var(--line)" stroke-width="3.4"/><circle cx="18" cy="18" r="15.9" fill="none" stroke="var(--accent)" stroke-width="3.4" stroke-dasharray="${p} 100" stroke-linecap="round" transform="rotate(-90 18 18)"/><text x="18" y="20.6" text-anchor="middle" font-size="8" font-weight="700" fill="currentColor">${p}%</text></svg>`;
const dateFormatter=new Intl.DateTimeFormat("ru-RU",{day:"numeric",month:"short",year:"numeric"});
const formatDate=value=>dateFormatter.format(new Date(value+"T12:00:00"));
function nextAction(t,student){
  const stages=t.milestones.filter(m=>m.status!=="accepted");
  const priority=student?["revision","in_progress","not_started","review"]:["review","revision","in_progress","not_started"];
  const m=priority.map(status=>stages.find(stage=>stage.status===status)).find(Boolean);
  if(!t.milestones.length)return "";
  if(!m){
    const hint=t.ready_for_defense?"Руководитель подтвердил допуск к защите.":t.readiness>=90?
      (student?"Ожидайте подтверждения допуска руководителем.":"Можно подтвердить допуск в чек-листе ниже."):"Сверьте баллы готовности и оставшиеся пункты чек-листа.";
    return `<section class="card action-card"><h3>Все этапы приняты</h3><p>${hint}</p></section>`;
  }
  const prompts=student?{
    revision:["Ваш ход","Загрузите исправленную версию.","Открыть доработку"],
    in_progress:["Ваш ход","Продолжите работу и отправьте файл на проверку.","Открыть этап"],
    not_started:["Ваш ход","Откройте этап, чтобы начать работу или загрузить файл.","Открыть этап"],
    review:["Ход руководителя","Версия на проверке. Здесь появится решение руководителя.","Посмотреть этап"]
  }:{
    review:["Ваш ход","Проверьте работу и сообщите студенту решение.","Проверить этап"],
    revision:["Ход студента","Студент готовит исправления.","Посмотреть этап"],
    in_progress:["Ход студента","Студент работает над этапом.","Посмотреть этап"],
    not_started:["Ход студента","Студенту предстоит начать этап.","Посмотреть этап"]
  };
  const [owner,hint,action]=prompts[m.status];
  return `<section class="card action-card"><div class="muted">${owner} · срок ${formatDate(m.deadline)}</div><h3>${esc(m.title)}</h3><p>${hint}</p><button onclick="selectMilestone(${t.id},${m.id})">${action}</button></section>`;
}
function roadmap(t){
  return `<div class="road">${t.milestones.map(m=>`<button class="step ${m.status==="accepted"?"done":""}" data-milestone="${m.id}" aria-controls="panel" aria-pressed="false" onclick="selectMilestone(${t.id},${m.id})">
  ${dot(m.light)} <b>${esc(m.title)}</b><small>${ST[m.status]} · до ${formatDate(m.deadline)}</small></button>`).join("")}</div>`;
}
function draftKey(key){return "tp_draft_"+me.id+"_"+key}
function draft(key,fallback=""){return sessionStorage.getItem(draftKey(key))??fallback}
function forgetDraft(key){sessionStorage.removeItem(draftKey(key))}
document.addEventListener("input",event=>{
  const key=event.target.dataset.draft;
  if(key&&me)sessionStorage.setItem(draftKey(key),event.target.value);
});
let previewUrl=null;
function closePreview(){
  $("#pdf-dialog").close();$("#pdf-frame").removeAttribute("src");
  if(previewUrl)URL.revokeObjectURL(previewUrl);
  previewUrl=null;
}
$("#pdf-dialog").addEventListener("cancel",closePreview);
async function previewPdf(id){
  const session=token,view=viewNumber;
  const response=await fetch(`/versions/${id}/preview`,{headers:{Authorization:"Bearer "+token}});
  if(!response.ok)return toast("Предпросмотр недоступен. Можно скачать файл.","err");
  const blob=await response.blob();
  if(session!==token||view!==viewNumber)return;
  closePreview();previewUrl=URL.createObjectURL(blob);
  $("#pdf-frame").src=previewUrl;$("#pdf-dialog").showModal();
}
async function editMilestone(mid,tid){
  await api(`/milestones/${mid}`,json("PATCH",{title:$("#edit-title").value,deadline:$("#edit-deadline").value,
    instructions:$("#edit-instructions").value,reason:$("#edit-reason").value}));
  toast("Задание обновлено, студент уведомлён","ok");await openThesis(tid);
}
function versionHtml(v,canReview,tid){
  return `<div class="ver"><b>v${v.version_no}</b> · ${esc(v.filename)} · <a href="#" data-filename="${esc(v.filename)}" onclick="dl(${v.id},this.dataset.filename);return false">скачать</a>
  ${v.filename.toLowerCase().endsWith(".pdf")?`<button class="ghost" onclick="previewPdf(${v.id})">Открыть PDF</button>`:""}
  ${v.changes?`<p class="preserved"><b>Что исправлено</b><br>${esc(v.changes)}</p>`:""}
   ${v.comments.map(c=>`<div class="muted">💬 ${esc(c.author)}: ${esc(c.text)} ${c.verdict!=="comment"?`<span class="tag">${c.verdict==="accepted"?"принято":"исправить"}</span>`:""}</div>`).join("")}
   <div class="row" style="margin-top:6px"><input id="c${v.id}" data-draft="comment-${v.id}" value="${esc(draft("comment-"+v.id))}" aria-label="Комментарий к версии ${v.version_no}" placeholder="Комментарий или что нужно исправить">
    <button class="ghost" onclick="comment(${v.id},'comment',${tid})">Отправить</button>
    ${canReview?`<button class="red" onclick="comment(${v.id},'needs_fix',${tid})">Исправить</button><button class="green" onclick="comment(${v.id},'accepted',${tid})">Принять</button>`:""}</div>
  </div>`;
}
async function msPanel(t,m){
  const student=me.role==="student",canReview=me.role!=="student"&&m.status==="review";
  const vs=await api(`/milestones/${m.id}/versions`);
  const [latest,...older]=vs.slice().sort((a,b)=>b.version_no-a.version_no);
  const decision=vs.flatMap(v=>v.comments.filter(c=>c.verdict!=="comment").map(c=>({...c,version:v.version_no}))).sort((a,b)=>b.id-a.id)[0];
  const assignment=`<section class="assignment"><h3>Задание руководителя</h3><p class="preserved">${esc(m.instructions)||"Руководитель пока не добавил описание задания."}</p></section>
  ${!student?`<details><summary>Изменить задание и срок</summary><form class="form" onsubmit="event.preventDefault();editMilestone(${m.id},${t.id})">
  <label>Название<input id="edit-title" value="${esc(m.title)}" required minlength="2" maxlength="200"></label>
  <label>Срок<input id="edit-deadline" type="date" value="${m.deadline}" required></label>
  <label>Что подготовить и как будет оцениваться<textarea id="edit-instructions" maxlength="5000" rows="5">${esc(m.instructions)}</textarea></label>
  <label>Причина переноса срока<input id="edit-reason" maxlength="300"></label><button>Сохранить задание</button></form></details>`:""}
  ${decision?`<section class="assignment"><b>Последнее решение · версия ${decision.version} · ${decision.verdict==="accepted"?"принято":"доработка"}</b><p class="preserved">${esc(decision.text)}</p></section>`:""}`;
  const noteHtml=student&&m.status!=="accepted"?`<div style="margin:8px 0"><textarea id="note" data-draft="note-${m.id}" maxlength="2000" rows="2" aria-label="Заметка о работе над этапом" placeholder="Что сделано по этому этапу? Заметку увидит руководитель">${esc(draft("note-"+m.id,m.note))}</textarea><button class="ghost" style="margin-top:6px" onclick="saveNote(${m.id})">💾 Сохранить заметку</button></div>`:(m.note?`<div class="fc ok">📝 Заметка студента: ${esc(m.note)}</div>`:"");
  return `<div class="card"><h3>${esc(m.title)} <span class="tag">${ST[m.status]}</span> <span class="muted">до ${formatDate(m.deadline)}</span></h3>${assignment}${noteHtml?`<details class="secondary"><summary>Заметка студента${student?" · видна руководителю":""}</summary>${noteHtml}</details>`:""}
  <section class="versions"><h3>Последняя версия</h3>
  ${latest?versionHtml(latest,canReview,t.id):'<p class="muted">Отправьте первый файл — здесь появятся версия и отзыв руководителя.</p>'}
  ${older.length?`<details class="secondary"><summary>История версий (${older.length})</summary>${older.map(v=>versionHtml(v,false,t.id)).join("")}</details>`:""}</section>
  ${canReview&&!vs.length?`<div class="row"><button class="green" onclick="setStatus(${m.id},'accepted',${t.id})">Принять этап без файла</button><button class="ghost" onclick="setStatus(${m.id},'revision',${t.id})">Вернуть на доработку</button></div>`:""}
  ${student&&m.status==="not_started"?`<p><button class="ghost" onclick="setStatus(${m.id},'in_progress',${t.id})">▶ Начать работу над этапом</button></p>`:""}
  ${student&&m.status!=="accepted"?`<label>Что сделано или исправлено<textarea id="changes" data-draft="changes-${m.id}" maxlength="3000" rows="3">${esc(draft("changes-"+m.id))}</textarea></label><div class="row"><input type="file" id="f" aria-label="Файл версии, до 20 МБ"><button id="upload-button" onclick="upload(${m.id},${t.id})">Отправить на проверку</button><small class="muted">До 20 МБ на файл</small></div>`:""}</div>`;
}
async function dl(id,name){
  const r=await fetch(`/versions/${id}/download`,{headers:{Authorization:"Bearer "+token}});
  if(!r.ok)return toast("Файл недоступен","err");
  const a=document.createElement("a");a.href=URL.createObjectURL(await r.blob());a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
async function upload(mid,tid){
  const f=$("#f").files[0];if(!f)return toast("Выберите файл","err");
  if(f.size>20*1024*1024)return toast("Выберите файл размером до 20 МБ","err");
  const button=$("#upload-button");if(button.disabled)return;
  button.disabled=true;button.textContent="Отправка файла…";
  const fd=new FormData();fd.append("file",f);fd.append("changes",$("#changes").value);
  try{
    await api(`/milestones/${mid}/versions`,{method:"POST",body:fd});
    forgetDraft("changes-"+mid);toast("Версия загружена, этап на проверке","ok");await openThesis(tid);
  }catch(error){}finally{button.disabled=false;button.textContent="Отправить на проверку"}

}
async function setStatus(mid,status,tid){await api(`/milestones/${mid}/status`,json("PATCH",{status}));openThesis(tid)}
async function comment(vid,verdict,tid){
  const text=$("#c"+vid).value.trim()||(verdict==="accepted"?"Принято":"");
  if(!text)return toast(verdict==="needs_fix"?"Опишите, что студенту нужно исправить":"Введите текст комментария","err");
  await api(`/versions/${vid}/comments`,json("POST",{text,verdict}));forgetDraft("comment-"+vid);toast("Готово","ok");openThesis(tid);
}
async function addMilestone(tid){
  const title=$("#mt").value.trim(),deadline=$("#md").value;
  if(!title||!deadline)return toast("Укажите название и дедлайн","err");
  await api(`/theses/${tid}/milestones`,json("POST",{title,deadline}));toast("Этап добавлен","ok");openThesis(tid);
}
function selectMilestone(thesisId,milestoneId){
  selMs=milestoneId;
  if(currentThesis?.id===thesisId)return showPanel(currentThesis,true);
  return openThesis(thesisId,null,true);
}
async function showPanel(t,scroll){
  const panel=$("#panel"),m=t.milestones.find(item=>item.id===selMs);
  if(!m)return;
  document.querySelectorAll("[data-milestone]").forEach(button=>{
    const selected=Number(button.dataset.milestone)===m.id;
    button.classList.toggle("sel",selected);
    button.setAttribute("aria-pressed",String(selected));
  });
  panel.textContent="Загрузка этапа…";
  let content;
  try{content=await msPanel(t,m)}
  catch(error){content=`<p>Не удалось загрузить этап.</p><button onclick="selectMilestone(${t.id},${m.id})">Повторить</button>`}
  if(currentThesis!==t||selMs!==m.id||!panel.isConnected)return;
  panel.innerHTML=content;
  if(scroll){panel.focus({preventScroll:true});panel.scrollIntoView({block:"start"})}
}
async function openThesis(id,loaded=null,scroll=false){
  closePreview();
  const view=++viewNumber;
  currentThesis=null;
  const t=loaded||await api(id==="me"?"/theses/me":`/theses/${id}`);
  if(view!==viewNumber)return;
  const student=me.role==="student";
  const [ev,dls]=await Promise.all([api(`/theses/${t.id}/events`),
    student&&t.status==="active"?api("/deadlines?limit=4"):[]]);
  if(view!==viewNumber)return;
  currentThesis=t;
  const evHtml=ev.length?`<details class="card"><summary>История диплома</summary>${ev.map(e=>`<div class="muted" style="padding:3px 0">${e.at} · ${esc(e.text)}</div>`).join("")}</details>`:"";
  $("#app").innerHTML=`${!student?'<button class="ghost" onclick="render()" style="justify-self:start">← В кабинет</button>':""}
  <div class="card"><div class="row" style="justify-content:space-between"><div class="muted">${esc(t.student)} · ${t.specialty?esc(t.specialty)+" · ":""}руководитель: ${esc(t.supervisor)}</div>${t.status==="active"?`<button class="ghost" onclick="report(${t.id})">🖨 Отчёт для печати</button>`:""}</div><h2>${esc(t.topic)}</h2>
  ${t.status==="pending"?`${pendingBlock(t,student)}`:`
  <div class="hero">${ring(t.readiness)}<div class="grow"><b>${t.ready_for_defense?"Допуск к защите подтверждён":"Индекс готовности к защите"}</b>
  <p class="stage-count">Принято ${t.milestones.filter(m=>m.status==="accepted").length} из ${t.milestones.length} этапов</p>
  <progress aria-label="Принятые этапы" max="${t.milestones.length||1}" value="${t.milestones.filter(m=>m.status==="accepted").length}"></progress>
  <details class="score-details"><summary>Как считаются ${t.readiness}%?</summary>
  <ul><li>Принятые этапы: ${t.readiness_breakdown.milestones} из 40 баллов, пропорционально числу принятых.</li>
  <li>Одобрение последней загруженной версии: ${t.readiness_breakdown.latest_version_approved} из 20.</li>
  <li>Выполненные пункты чек-листа: ${t.readiness_breakdown.checklist} из 20.</li>
  <li>Соблюдение сроков: ${t.readiness_breakdown.discipline} из 20. Каждая просрочка снимает 10 баллов, минимум — 0.</li></ul>
  <p class="muted">Индекс — сумма баллов. Для допуска нужны минимум 90% и подтверждение руководителя.</p></details>
  </div></div>`}</div>
  ${t.status==="active"?nextAction(t,student):""}
  ${t.milestones.length?`<div class="card"><h3>Карта диплома</h3>${roadmap(t)}
  ${!student&&t.status==="active"?`<div class="row" style="margin-top:12px"><input id="mt" placeholder="Новый этап / задание"><input id="md" type="date"><button class="ghost" onclick="addMilestone(${t.id})">+ Добавить</button></div>`:""}</div>`:""}
  <div id="panel" tabindex="-1"></div>
  ${deadlinesCard(dls,false)}
  ${t.checklist.length?`<div class="card"><h3>Чек-лист допуска</h3><p class="muted">Для допуска нужны индекс от 90% и подтверждение руководителя.</p>${t.checklist.map(c=>`<label style="display:block"><input type="checkbox" style="width:auto" ${c.done?"checked":""} ${student?"disabled":""} onchange="tick(${c.id},this.checked,${t.id})"> ${esc(c.item)}</label>`).join("")}
  ${!student&&t.readiness>=90&&!t.ready_for_defense?`<p><button class="green" onclick="ready(${t.id})">Подтвердить готовность к защите</button></p>`:""}</div>`:""}${evHtml}`;
  refreshBell();
  await showPanel(t,scroll);
}
async function report(id){const r=await fetch(`/theses/${id}/report`,{headers:{Authorization:"Bearer "+token}});if(!r.ok)return toast("Не удалось открыть отчёт","err");window.open(URL.createObjectURL(await r.blob()),"_blank")}
function filterTopics(){
  const query=$("#topic-search").value.trim().toLowerCase();
  const specialty=$("#topic-specialty").value, status=$("#topic-status").value;
  let count=0;
  for(const row of document.querySelectorAll("#topics .tt tr")){
    const matches=(!specialty||row.dataset.specialty===specialty)&&(!status||row.dataset.status===status)
      &&row.cells[0].textContent.toLowerCase().includes(query);
    row.hidden=!matches;
    if(matches)count++;
  }
  $("#topic-count").textContent=count?`Найдено тем: ${count}`:"Подходящих тем нет. Попробуйте изменить фильтры.";
}
const approve=async id=>{await api(`/theses/${id}/approve`,{method:"PATCH"});toast("Закрепление подтверждено, карта создана","ok");openThesis(id)};
const tick=async(id,done,tid)=>{await api(`/checklist/${id}`,json("PATCH",{done}));openThesis(tid)};
const ready=async id=>{await api(`/theses/${id}/defense-ready`,{method:"PATCH"});toast("Студент допущен к защите 🎓","ok");openThesis(id)};
async function topicsView(){
  const host=$("#topics");
  if(!host)return;
  const student=me.role==="student";
  const [ts,specs,sups]=await Promise.all([api("/topics"),loadSpecs(),student?api("/auth/supervisors"):[]]);
  if(!host.isConnected||host!==$("#topics"))return;
  const specialty=$("#topic-specialty")?.value??(student?me.specialty_id:null);
  const search=$("#topic-search")?.value||"",status=$("#topic-status")?.value||"";
  const opts=sel=>specs.map(x=>`<option value="${x.id}" ${x.id===sel?"selected":""}>${esc(x.name)}</option>`).join("");
  const sub=t=>[t.specialty,t.direction,t.supervisor].filter(Boolean).map(esc).join(" · ");
  host.innerHTML=`${me.role==="supervisor"?`<details class="card"><summary>Опубликовать новую тему</summary><div class="row"><input id="nt" placeholder="Название темы"><select id="ns" aria-label="Специальность новой темы">${opts(null)}</select><input id="nd" placeholder="Направление (например, Backend)"></div>
  <p><button onclick="newTopic()">Опубликовать тему</button></p></details>`:""}
  <div class="card"><h2>${me.role==="student"?"Выберите тему":"Каталог тем"}</h2>${student?'<p class="muted">Выберите свободную тему и отправьте заявку. Руководитель указан под названием темы.</p>':""}
  <div class="catalog-filters">
    <label>Поиск<input id="topic-search" type="search" placeholder="Тема, направление, руководитель" oninput="filterTopics()"></label>
    <label>Специальность<select id="topic-specialty" onchange="filterTopics()"><option value="">Все специальности</option>${opts(Number(specialty))}</select></label>
    <label>Статус темы<select id="topic-status" onchange="filterTopics()"><option value="">Все темы</option><option value="free">Свободные</option><option value="taken">Занятые</option></select></label>
  </div>
  <p class="muted" id="topic-count" role="status"></p>
  <table class="tt">${ts.map(t=>`<tr data-specialty="${t.specialty_id??""}" data-status="${esc(t.status)}"><td><b>${esc(t.title)}</b><div class="muted">${sub(t)}</div>${t.description?`<div class="muted">${esc(t.description)}</div>`:""}</td>
  <td style="text-align:right">${t.status==="free"?(me.role==="student"?`<button onclick="pick(${t.id})">Подать заявку</button>`:`<span class="tag">свободна</span> ${me.role==="admin"||t.supervisor_id===me.id?`<button class="ghost" aria-label="Редактировать тему" onclick="editTopic(${t.id},this)">✏️</button> <button class="ghost" aria-label="Удалить тему" onclick="delTopic(${t.id})">🗑</button>`:""}`):'<span class="tag">занята</span>'}</td></tr>`).join("")}</table></div>
  ${me.role==="student"?proposeCard(sups,specs,me.specialty_id):""}`;
  $("#topic-search").value=search;
  $("#topic-status").value=status;
  filterTopics();
}
const pick=async id=>{await api(`/topics/${id}/select`,{method:"POST"});toast("Заявка отправлена руководителю","ok");render()};
async function newTopic(){
  const title=$("#nt").value.trim();if(!title)return toast("Введите название","err");
  await api("/topics",json("POST",{title,direction:$("#nd").value.trim(),specialty_id:+$("#ns").value||null}));toast("Тема опубликована","ok");topicsView();
}
let workspaceSection="students", queueFilter="all", studentQuery="";
const order={red:0,yellow:1,green:2,gray:3};
async function listView(view){
  const [ts,st,dls]=await Promise.all([api("/theses"),api("/stats"),api("/deadlines")]);
  if(view!==viewNumber)return;
  ts.sort((a,b)=>(b.status==="pending")-(a.status==="pending")||order[a.light]-order[b.light]||b.waiting_review-a.waiting_review);
  const pending=ts.filter(t=>t.status==="pending").length;
  const review=ts.filter(t=>t.waiting_review>0).length;
  const sections=[["students","Студенты"],["catalog","Каталог тем"],["overview","Сводка"]];
  if(me.role==="admin")sections.push(["settings","Демо-данные"]);
  $("#app").innerHTML=`<div class="row" style="justify-content:space-between"><h2>${me.role==="admin"?"Кабинет координатора":"Кабинет руководителя"}</h2>
    <button class="ghost" onclick="render()">Обновить кабинет</button></div>
    <nav class="workspace-nav" aria-label="Разделы кабинета">${sections.map(([key,label])=>`<button class="ghost" data-section="${key}" onclick="switchSection('${key}')">${label}</button>`).join("")}</nav>
    <section class="workspace-panel" id="students"><div class="card"><h3>Студенты</h3>
      <label class="search-label" for="student-search">Поиск по имени, теме или специальности</label><input id="student-search" type="search" value="${esc(studentQuery)}" placeholder="Начните вводить…" oninput="studentQuery=this.value;filterStudents(queueFilter)">
      <div class="queue-tools" aria-label="Фильтр студентов">${[["all","Все",ts.length],["pending","Заявки",pending],["review","На проверке",review],["overdue","Просрочено",ts.filter(t=>t.status==="active"&&t.light==="red").length],["ready","Допущены",ts.filter(t=>t.ready_for_defense).length]].map(([key,label,count])=>
        `<button class="ghost" data-filter="${key}" onclick="filterStudents('${key}')">${label} (${count})</button>`).join("")}</div>
      <div class="table-wrap"><table id="student-table"><thead><tr><th>Студент</th><th>Тема</th><th>Состояние</th></tr></thead><tbody>
      ${ts.map(t=>`<tr data-pending="${t.status==="pending"}" data-review="${t.waiting_review>0}" data-overdue="${t.status==="active"&&t.light==="red"}" data-ready="${t.ready_for_defense}"><td><button class="text-button" onclick="selMs=null;openThesis(${t.id})">${esc(t.student)}</button></td>
      <td>${esc(t.topic)}<div class="muted">${esc(t.specialty)}</div></td><td>${t.status==="pending"?"Новая заявка":`${t.ready_for_defense?"Допущен к защите":`${t.readiness}% готовности`}${t.waiting_review?`<div>На проверке · ${t.waiting_review}</div>`:""}${t.light==="red"?'<div>Есть просрочка</div>':""}`}</td></tr>`).join("")}</tbody></table></div>
      <p class="muted" id="queue-empty" role="status"></p></div>${deadlinesCard(dls,true)}</section>
    <section class="workspace-panel" id="catalog" hidden><div id="topics"></div></section>
    <section class="workspace-panel" id="overview" hidden>${tiles(st)}${st.by_specialty?.length?`<div class="card"><h3>Дипломы по специальностям</h3>${st.by_specialty.map(x=>`<div>${esc(x.name)} · ${x.theses}</div>`).join("")}</div>`:""}</section>
    ${me.role==="admin"?`<section class="workspace-panel" id="settings" hidden>${adminCard()}</section>`:""}`;
  filterStudents(queueFilter);
  switchSection(workspaceSection);
}
function switchSection(key){
  workspaceSection=key;
  document.querySelectorAll(".workspace-panel").forEach(panel=>panel.hidden=panel.id!==key);
  document.querySelectorAll("[data-section]").forEach(button=>button.setAttribute("aria-pressed",button.dataset.section===key));
  if(key==="catalog"&&!$("#topics").hasChildNodes()){
    const host=$("#topics");
    host.textContent="Загрузка тем…";
    topicsView().catch(()=>{
      if(!host.isConnected)return;
      const retry=document.createElement("button");
      retry.className="ghost";
      retry.textContent="Повторить загрузку тем";
      retry.onclick=()=>{host.replaceChildren();switchSection("catalog")};
      host.replaceChildren(retry);
    });
  }
}
function filterStudents(key){
  queueFilter=key;
  const rows=[...document.querySelectorAll("#student-table tbody tr")];
  const query=studentQuery.trim().toLocaleLowerCase("ru");
  rows.forEach(row=>row.hidden=(key!=="all"&&row.dataset[key]!=="true")||
    ![row.cells[0],row.cells[1]].some(cell=>cell.textContent.toLocaleLowerCase("ru").includes(query)));
  document.querySelectorAll("[data-filter]").forEach(button=>button.setAttribute("aria-pressed",button.dataset.filter===key));
  const count=rows.filter(row=>!row.hidden).length;
  $("#student-table").hidden=!count;
  $("#queue-empty").innerHTML=count?`Показано: ${count} из ${rows.length}`:
    (query?"По вашему запросу никого не найдено.":{all:"Пока нет студентов. После выбора темы здесь появится заявка.",pending:"Новых заявок нет.",review:"Работ на проверке нет.",overdue:"Просроченных этапов нет.",ready:"Пока никто не допущен к защите."}[key])+
    ((query||key!=="all")?' <button class="text-button" onclick="resetStudentFilters()">Сбросить поиск и фильтр</button>':"");
}
function resetStudentFilters(){
  studentQuery="";$("#student-search").value="";filterStudents("all");

}
async function render(){
  closePreview();
  const view=++viewNumber;
  currentThesis=null;
  $("#who").innerHTML=me?`<span class="muted">${esc(me.full_name)} · ${ROLE[me.role]}</span><button class="ghost" onclick="toggleBell()" aria-label="Уведомления" title="Уведомления">🔔<b id="bc"></b></button><button class="ghost" onclick="profileView()" aria-label="Профиль" title="Профиль">👤</button><button class="ghost" onclick="logout()">Выйти</button>`:"";
  $("#notif").style.display="none";
  if(!me)return loginView();
  try{
    if(me.role==="student"){
      const thesis=await api("/theses/me",{},true);
      if(view!==viewNumber)return;
      if(thesis)return await openThesis("me",thesis);
      $("#app").innerHTML='<div id="topics"></div>';
      refreshBell();
      await topicsView();
    }else{
      refreshBell();
      await listView(view);
    }
  }catch(e){
    if(view===viewNumber)$("#app").innerHTML='<div class="card"><p>Не удалось загрузить кабинет.</p><button onclick="render()">Повторить</button></div>';
  }
}
let notificationCursor=null,pollRunning=false,pendingUpdate=false;
function hasUnsavedWork(){
  return [...document.querySelectorAll("[data-draft]")].some(el=>sessionStorage.getItem(draftKey(el.dataset.draft))!==null)||
    $("#f")?.files.length||
    [...document.querySelectorAll("#app input:not([data-draft]),#app textarea:not([data-draft]),#app select")].some(el=>
      el.type==="file"?el.files.length:
      el.tagName==="SELECT"?[...el.options].some(option=>option.selected!==option.defaultSelected):
      !["checkbox","radio","search"].includes(el.type)&&el.value!==el.defaultValue);
}
async function applyUpdates(manual=false){
  if(!pendingUpdate||!me||$("#upload-button")?.disabled||$("#pdf-dialog").open)return;
  if(!currentThesis&&!$("#students"))return;
  if(!manual&&(hasUnsavedWork()||document.activeElement?.matches("input,textarea,select")))return;
  if(manual&&hasUnsavedWork()&&!confirm("Обновить данные? Несохранённые изменения задания и выбранный файл придётся ввести заново. Черновики текстов сохранятся."))return;
  const y=window.scrollY,session=token;
  if(currentThesis)await openThesis(currentThesis.id);
  else await render();
  if(session!==token)return;
  pendingUpdate=false;$("#update-banner").hidden=true;window.scrollTo(0,y);
}
async function pollUpdates(){
  if(!me||document.hidden||pollRunning)return;
  pollRunning=true;const session=token;
  try{
    const response=await fetch("/notifications",{headers:{Authorization:"Bearer "+session}});
    if(!response.ok)return;
    const data=await response.json();
    if(session!==token)return;
    const cursor=data.items[0]?.id||0;
    const bell=$("#bc");if(bell)bell.textContent=data.unread?" "+data.unread:"";
    if(notificationCursor?.session===session&&cursor>notificationCursor.id){
      toast(data.items[0].text);
      pendingUpdate=true;$("#update-banner").hidden=false;
    }
    await applyUpdates();
    notificationCursor={session,id:cursor};
  }catch(error){}finally{pollRunning=false}
}
setInterval(pollUpdates,10000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)pollUpdates()});
render();
