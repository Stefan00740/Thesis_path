import { STORY } from './story.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const icons = {
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  person:'<circle cx="12" cy="7" r="4"/><path d="M4 21v-3a8 8 0 0 1 16 0v3"/>',
  board:'<rect x="3" y="3" width="6" height="6"/><rect x="15" y="15" width="6" height="6"/><path d="M9 6h8v9M6 9v9h9"/>',
  fingerprint:'<path d="M5 15v-4a7 7 0 0 1 14 0v2M8 20v-9a4 4 0 0 1 8 0v7M12 9v13M4 7a9 9 0 0 1 16 0M20 17v3"/>',
  cursor:'<path d="m5 3 14 10-7 1-3 7z"/>',
  paper:'<path d="M5 3h10l4 4v14H5zM14 3v5h5M8 12h8M8 16h6"/>',
  tape:'<rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="7" cy="11" r="2"/><circle cx="17" cy="11" r="2"/><path d="M7 13h10M7 19l2-4h6l2 4"/>',
  key:'<circle cx="8" cy="8" r="5"/><path d="m12 12 9 9m-5-5 3-3m0 6 3-3"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 3"/>',
  screen:'<rect x="3" y="3" width="18" height="14" rx="1"/><path d="M8 21h8m-4-4v4M6 7l3 3-3 3m5 0h5"/>',
  cup:'<path d="M4 4h13v10a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 6h2a3 3 0 0 1 0 6h-2M3 22h16"/>',
  bulb:'<path d="M8 17c0-3-3-4-3-8a7 7 0 0 1 14 0c0 4-3 5-3 8zM9 21h6M9 17h6"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  sound:'<path d="m11 4-6 5H2v6h3l6 5zM15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  muted:'<path d="m11 4-6 5H2v6h3l6 5zM16 9l6 6m0-6-6 6"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="1"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>'
};
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.paper}</svg>`;
const KEY = 'nocturne-last-broadcast-v1';
const fresh = () => ({found:[],asked:[],links:[],room:'studio',view:'explore',suspect:'mark',hint:0,solved:false,terminal:false,version:1});
let storageAvailable = true;
function readState() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (!saved || saved.version !== 1) return fresh();
    const next = {...fresh(),...saved};
    next.found = [...new Set((Array.isArray(saved.found) ? saved.found : []).filter(id => STORY.clues.some(c => c.id === id)))];
    next.asked = [...new Set((Array.isArray(saved.asked) ? saved.asked : []).filter(id => STORY.suspects.some(s => s.questions.some(q => q.id === id))))];
    next.links = [...new Set((Array.isArray(saved.links) ? saved.links : []).filter(id => STORY.links.some(l => l.id === id)))];
    if (!STORY.rooms.some(r => r.id === next.room)) next.room = 'studio';
    if (!['explore','interviews','board','verdict'].includes(next.view)) next.view = 'explore';
    if (!STORY.suspects.some(s => s.id === next.suspect)) next.suspect = 'mark';
    next.hint = Number.isInteger(next.hint) ? Math.max(0,Math.min(STORY.hints.length,next.hint)) : 0;
    next.solved = saved.solved === true;
    next.terminal = saved.terminal === true;
    return next;
  } catch { storageAvailable = false; return fresh(); }
}
let state = readState();
let pair = [];
let toastTimer;
let labelTimer;
let audioContext;
let ambienceGain;
let soundOn = false;
let previousFocus;
const clueById = id => STORY.clues.find(c => c.id === id);
const has = id => state.found.includes(id);
const plural = (n, forms) => forms[n % 100 >= 11 && n % 100 <= 14 ? 2 : n % 10 === 1 ? 0 : n % 10 >= 2 && n % 10 <= 4 ? 1 : 2];

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch { storageAvailable = false; }
  if (!storageAvailable) $('#save-status').textContent = 'Прогресс хранится только до закрытия страницы';
}
function toast(message) {
  clearTimeout(toastTimer);
  $('#toast').textContent = message;
  $('#toast').classList.add('show');
  toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 3500);
}
function showDialog(html) {
  const dialog = $('#detail-dialog');
  if (!dialog.open) previousFocus = document.activeElement;
  $('#dialog-content').innerHTML = html;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
function closeDialog() { $('#detail-dialog').close(); }
$('#detail-dialog').addEventListener('close', () => {
  if (previousFocus?.isConnected) previousFocus.focus({preventScroll:true});
  else $('.view-nav button.active')?.focus({preventScroll:true});
});
$('#dialog-close').addEventListener('click', closeDialog);
$('#detail-dialog').addEventListener('click', event => {
  if (event.target !== $('#detail-dialog')) return;
  const box = event.target.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) closeDialog();
});

function showView(view) {
  state.view = view;
  $$('.view-panel').forEach(panel => { panel.hidden = panel.id !== `view-${view}`; });
  $$('[data-view]').forEach(button => {
    button.classList.toggle('active', button.dataset.view === view);
    if (button.dataset.view === view) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  if (view === 'explore') { renderRoom(); renderRecent(); }
  if (view === 'interviews') renderInterviews();
  if (view === 'board') renderBoard();
  if (view === 'verdict') renderVerdict();
  save();
}
function renderRoom() {
  const room = STORY.rooms.find(r => r.id === state.room);
  $('#room-tabs').innerHTML = STORY.rooms.map(r => `<button class="room-button ${r.id === room.id ? 'active' : ''}" data-room="${r.id}" aria-pressed="${r.id === room.id}">${escape(r.name)}<span>${r.clueIds.filter(has).length} / ${r.clueIds.length}</span></button>`).join('');
  const img = $('#scene-image');
  if (img.getAttribute('src') !== room.image) img.src = room.image;
  img.alt = `Ночная радиостанция: ${room.name.toLowerCase()}. ${room.description}`;
  $('#scene-kicker').textContent = room.kicker.toUpperCase();
  $('#scene-title').textContent = room.name;
  $('#scene-description').textContent = room.description;
  $('#hotspots').innerHTML = room.hotspots.map(h => {
    const clue = clueById(h.clueId);
    const found = has(clue.id);
    const locked = clue.requires === 'terminal' && !state.terminal;
    return `<button class="hotspot ${found ? 'found' : ''}" data-clue="${clue.id}" data-x="${h.x}" data-y="${h.y}" style="left:${h.x}%;top:${h.y}%" aria-label="${escape((found ? 'Просмотреть улику: ' : locked ? 'Открыть терминал: ' : 'Осмотреть: ') + clue.title)}">${icon(found ? 'check' : locked ? 'lock' : 'plus')}<span class="hotspot-label">${escape(locked ? 'Резервный терминал' : clue.title)}</span></button>`;
  }).join('');
  positionHotspots();
}
function positionHotspots() {
  const scene = $('#scene');
  const img = $('#scene-image');
  const w = scene.clientWidth, h = scene.clientHeight;
  if (!w || !h || !img.naturalWidth) return;
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const iw = img.naturalWidth * scale, ih = img.naturalHeight * scale;
  $$('.hotspot').forEach(button => {
    const x = (Number(button.dataset.x) / 100 * iw - (iw-w)/2) / w * 100;
    const y = (Number(button.dataset.y) / 100 * ih - (ih-h)/2) / h * 100;
    button.style.left = `${Math.max(7,Math.min(93,x))}%`;
    button.style.top = `${Math.max(16,Math.min(87,y))}%`;
  });
}
$('#scene-image').addEventListener('load', positionHotspots);
new ResizeObserver(positionHotspots).observe($('#scene'));
$('#room-tabs').addEventListener('click', event => {
  const button = event.target.closest('[data-room]');
  if (!button) return;
  state.room = button.dataset.room; renderRoom(); save();
});
$('#hotspots').addEventListener('click', event => {
  const button = event.target.closest('[data-clue]');
  if (button) inspectClue(button.dataset.clue);
});
$('#highlight-button').addEventListener('click', () => {
  clearTimeout(labelTimer); $('#scene').classList.add('show-labels');
  labelTimer = setTimeout(() => $('#scene').classList.remove('show-labels'), 4500);
});

function inspectClue(id) {
  const clue = clueById(id);
  if (clue.requires === 'terminal' && !state.terminal) { showTerminal(); return; }
  showDialog(`<div class="dialog-tag">${escape(clue.type.toUpperCase())}${clue.time ? ` · ${escape(clue.time)}` : ''}</div><div class="dialog-icon">${icon(clue.icon)}</div><h2 id="dialog-title">${escape(clue.title)}</h2><p class="dialog-summary">${escape(clue.summary)}</p><hr class="dialog-divider"><p class="dialog-copy">${escape(clue.detail)}</p><div class="dialog-actions">${has(id) ? '<span class="collected-label">✓ Уже в материалах дела</span><button class="secondary-button" data-dialog-close>Закрыть</button>' : `<button class="primary-button" data-collect="${id}">Добавить в дело</button><button class="secondary-button" data-dialog-close>Вернуться</button>`}</div>`);
}
function collectClue(id) {
  if (!has(id)) { state.found.push(id); cue(); }
  save(); updateProgress(); showView(state.view); closeDialog();
  toast(`Улика добавлена: ${clueById(id).title}`);
}
$('#dialog-content').addEventListener('click', event => {
  const collect = event.target.closest('[data-collect]');
  if (collect) collectClue(collect.dataset.collect);
  if (event.target.closest('[data-dialog-close]')) closeDialog();
});
function showTerminal() {
  showDialog(`<div class="dialog-tag">ЛОКАЛЬНЫЙ АРХИВ · ДОСТУП ОГРАНИЧЕН</div><div class="dialog-icon">${icon('screen')}</div><h2 id="dialog-title">${escape(STORY.terminal.title)}</h2><p class="dialog-copy">${escape(STORY.terminal.prompt)}</p><form class="terminal-form" id="terminal-form"><label class="sr-only" for="terminal-code">Четырёхзначный PIN</label><input class="terminal-input" id="terminal-code" name="code" inputmode="numeric" pattern="[0-9]{4}" minlength="4" maxlength="4" required placeholder="····" autocomplete="off" aria-describedby="terminal-feedback"><button class="primary-button" type="submit">Открыть журнал</button><p class="feedback" id="terminal-feedback" aria-live="polite"></p></form><hr class="dialog-divider"><p class="help-foot">${escape(STORY.terminal.hint)}</p>`);
  $('#terminal-code').focus();
  $('#terminal-form').addEventListener('submit', event => {
    event.preventDefault();
    if ($('#terminal-code').value.trim() !== STORY.terminal.code) {
      $('#terminal-feedback').textContent = 'Неверный PIN. Вспомните, какое время Вера считала важным.';
      $('#terminal-code').select(); return;
    }
    state.terminal = true; save(); cue(); renderRoom(); inspectClue(STORY.terminal.clueId);
  });
}
function renderRecent() {
  const recent = state.found.slice(-3).reverse();
  $('#recent-evidence').innerHTML = recent.length ? recent.map(id => {
    const c = clueById(id);
    return `<button class="evidence-mini" data-inspect="${id}">${icon(c.icon)}<span><strong>${escape(c.title)}</strong><small>${escape(c.type)}</small></span></button>`;
  }).join('') : `<div class="empty-evidence">${icon('paper')}<span>Пока здесь пусто. Первая улика — в нескольких шагах от микрофона.</span></div>`;
}
$('#recent-evidence').addEventListener('click', event => {
  const button = event.target.closest('[data-inspect]'); if (button) inspectClue(button.dataset.inspect);
});

function renderInterviews() {
  $('#suspect-tabs').innerHTML = STORY.suspects.map(s => `<button class="suspect-tab ${s.id === state.suspect ? 'active' : ''}" data-suspect="${s.id}" aria-pressed="${s.id === state.suspect}"><span class="avatar" style="color:${escape(s.color)}">${s.initials}</span><span><strong>${escape(s.name)}</strong><small>${escape(s.role)}</small></span></button>`).join('');
  const s = STORY.suspects.find(s => s.id === state.suspect);
  $('#interview-content').innerHTML = `<article class="interview-sheet"><h3>${escape(s.name)}</h3><p class="interview-description">${escape(s.description)}</p><blockquote class="statement">«${escape(s.statement)}»</blockquote><div class="question-list">${s.questions.map(q => {
    const locked = q.requires && !has(q.requires);
    const asked = state.asked.includes(q.id);
    return `<button class="question" data-question="${q.id}" ${locked ? 'disabled' : ''}><span style="color:inherit;flex-shrink:1;text-align:left;max-width:none">${escape(locked ? 'Новый вопрос после находки' : q.label)}</span><span>${locked ? `Нужна улика: ${escape(clueById(q.requires).title)}` : asked ? '✓ Ответ получен' : 'Спросить'}</span></button>${asked ? `<div class="answer"><span>${escape(s.name.toUpperCase())}</span>${escape(q.answer)}</div>` : ''}`;
  }).join('')}</div></article>`;
}
$('#suspect-tabs').addEventListener('click', event => {
  const button = event.target.closest('[data-suspect]'); if (!button) return;
  state.suspect = button.dataset.suspect; renderInterviews(); save();
});
$('#interview-content').addEventListener('click', event => {
  const button = event.target.closest('[data-question]'); if (!button) return;
  const id = button.dataset.question;
  if (!state.asked.includes(id)) { state.asked.push(id); cue(); }
  renderInterviews(); updateProgress(); save();
  $(`[data-question="${id}"]`)?.focus({preventScroll:true});
});

function renderBoard() {
  const selected = pair.map(id => clueById(id).title);
  $('#pair-selection').innerHTML = selected.length ? selected.map(t => `<strong>${escape(t)}</strong>`).join(' + ') + (selected.length === 1 ? '<br>Теперь выберите вторую улику' : '') : 'Выберите первую улику';
  $('#connect-button').disabled = pair.length !== 2;
  $('#board-evidence').innerHTML = state.found.length ? state.found.map(id => {
    const c = clueById(id);
    return `<button class="evidence-card ${pair.includes(id) ? 'selected' : ''}" data-pair="${id}" aria-pressed="${pair.includes(id)}"><span class="pin" aria-hidden="true"></span>${icon(c.icon)}<span class="evidence-type">${escape(c.type.toUpperCase())}</span><h3>${escape(c.title)}</h3><p>${escape(c.summary)}</p></button>`;
  }).join('') : '<div class="empty-evidence">Сначала осмотрите комнаты и добавьте улики в дело. Здесь появятся карточки для сопоставления.</div>';
  $('#links-count').textContent = `${state.links.length} / ${STORY.links.length}`;
  $('#deductions').innerHTML = state.links.length ? state.links.map(id => {
    const l = STORY.links.find(l => l.id === id);
    return `<article class="deduction"><p class="eyebrow">✓ СВЯЗЬ ПОДТВЕРЖДЕНА</p><h3>${escape(l.title)}</h3><p>${escape(l.explanation)}</p></article>`;
  }).join('') : '<div class="empty-evidence">Отдельные факты ещё не складываются в картину. Ищите общие время, место и причину.</div>';
}
$('#board-evidence').addEventListener('click', event => {
  const button = event.target.closest('[data-pair]'); if (!button) return;
  const id = button.dataset.pair;
  if (pair.includes(id)) pair = pair.filter(p => p !== id);
  else { if (pair.length === 2) pair.shift(); pair.push(id); }
  $('#connection-feedback').textContent = ''; renderBoard();
  $(`[data-pair="${id}"]`)?.focus({preventScroll:true});
});
$('#connect-button').addEventListener('click', () => {
  if (pair.length !== 2) return;
  const link = STORY.links.find(l => pair.includes(l.a) && pair.includes(l.b));
  if (!link) { $('#connection-feedback').textContent = 'Эти факты пока не доказывают общий вывод. Попробуйте найти прямое подтверждение одного факта в другом.'; return; }
  if (state.links.includes(link.id)) { $('#connection-feedback').textContent = 'Эта связь уже зафиксирована в деле.'; return; }
  state.links.push(link.id); pair = []; save(); updateProgress(); renderBoard(); cue();
  $('#connection-feedback').textContent = `Связь установлена: ${link.title}.`;
  toast('Факты сложились в новую зацепку');
});

function renderVerdict() {
  $('#verdict-evidence').innerHTML = `<div class="verdict-check ${state.found.length >= 6 ? 'complete' : ''}">${state.found.length >= 6 ? '✓' : '○'} Собрано улик: ${state.found.length} из ${STORY.clues.length}</div><div class="verdict-check ${state.terminal ? 'complete' : ''}">${state.terminal ? '✓' : '○'} ${state.terminal ? 'Защищённый журнал открыт' : 'Защищённый журнал ещё закрыт'}</div><div class="verdict-check ${state.links.length ? 'complete' : ''}">${state.links.length ? '✓' : '○'} Установлено связей: ${state.links.length}</div>`;
  if (state.solved) $('#verdict-feedback').innerHTML = 'Дело раскрыто. <button type="button" class="text-button" id="show-ending">Прочитать развязку</button>';
}
$('#verdict-form').addEventListener('submit', event => {
  event.preventDefault();
  const answer = Object.fromEntries(new FormData(event.target));
  const correct = Object.entries(STORY.accusation.answer).every(([key,value]) => answer[key] === value);
  if (!correct) { $('#verdict-feedback').textContent = 'В этой версии есть противоречия. Проверьте алиби, источник тревоги и причину сорванного выпуска. Можно продолжить расследование и попробовать снова.'; return; }
  const missing = STORY.accusation.requiredClues.filter(id => !has(id));
  if (missing.length) { $('#verdict-feedback').textContent = `Версия возможна, но доказательств не хватает. Осмотрите все комнаты и откройте защищённый журнал. Не найдено ключевых улик: ${missing.length}.`; return; }
  state.solved = true; save(); updateProgress(); renderVerdict(); showEnding(); cue();
});
$('#verdict-feedback').addEventListener('click', event => { if (event.target.closest('#show-ending')) showEnding(); });
function showEnding() {
  showDialog(`<div class="victory-icon">${icon('check')}</div><div class="dialog-tag">ДЕЛО № 014 · РАСКРЫТО</div><h2 id="dialog-title">${escape(STORY.accusation.successTitle)}</h2><p class="dialog-copy">${escape(STORY.accusation.successText)}</p><hr class="dialog-divider"><p class="dialog-summary">${escape(STORY.accusation.epilogue).replaceAll('\n','<br>')}</p><p class="help-foot">В вашем деле: ${state.found.length} ${plural(state.found.length,['улика','улики','улик'])} · ${state.links.length} ${plural(state.links.length,['связь','связи','связей'])} · ${state.asked.length} ${plural(state.asked.length,['ответ','ответа','ответов'])}. ${state.hint === 0 ? 'Расследование без подсказок.' : `Использовано подсказок: ${state.hint}.`}</p><div class="dialog-actions"><button class="primary-button" data-dialog-close>Вернуться к материалам</button></div>`);
}
function updateProgress() {
  const count = state.found.length, total = STORY.clues.length;
  $('#progress-text').textContent = `${count} / ${total}`;
  $('#progress-bar').style.width = `${count / total * 100}%`;
  $('#evidence-counter').textContent = `${count} / ${total} улик`;
  $('#board-count').textContent = count;
  $('#questions-count').parentElement.innerHTML = `<strong id="questions-count">${state.asked.length}</strong> ${plural(state.asked.length,['ответ','ответа','ответов'])}`;
  $('#deductions-count').parentElement.innerHTML = `<strong id="deductions-count">${state.links.length}</strong> ${plural(state.links.length,['связь','связи','связей'])}`;
  $('#case-status').textContent = state.solved ? 'РАСКРЫТО' : 'ОТКРЫТО';
  $('.missing-stamp').textContent = state.solved ? 'ВЕРА В БЕЗОПАСНОСТИ' : has('locked-door') ? 'НАЙДЕНА ЖИВОЙ · ИДЁТ СПАСЕНИЕ' : 'МЕСТОНАХОЖДЕНИЕ НЕИЗВЕСТНО';
  $('#case-intro').textContent = state.solved ? 'Вера спасена, виновник установлен. Материалы расследования сохранены. Её голос снова звучит в эфире.' : has('locked-door') ? 'Вера найдена в служебном хранилище. Ника снимает блокировку, Илья помогает у двери. Вам предстоит доказать, кто её запер.' : 'После тревоги сотрудники вернулись на станцию. Все, кроме Веры. Её последний материал так и не вышел в эфир.';
  $('#hint-dots').textContent = '•'.repeat(STORY.hints.length-state.hint) + '·'.repeat(state.hint);
  $('#objective-text').textContent = state.solved ? 'Вера в безопасности. Можно изучить оставшиеся материалы или начать дело заново.' : count === 0 ? 'Осмотрите эфирную. Что осталось после последнего эфира?' : count < 6 ? 'В каждой комнате есть три зацепки. Осмотрите аппаратную и архив.' : !state.terminal ? 'В архиве есть подсказка к PIN. Сопоставьте её с эфирным листом.' : state.links.length < 2 ? 'Сопоставьте улики на доске и проверьте показания свидетелей.' : 'Картина складывается. Сформулируйте свою версию: кто, как и зачем.';
}
$('#hint-button').addEventListener('click', () => {
  const index = Math.min(state.hint,STORY.hints.length-1);
  state.hint = Math.min(STORY.hints.length,state.hint+1); save(); updateProgress();
  showDialog(`<div class="dialog-tag">ЗАЦЕПКА ${index+1} ИЗ ${STORY.hints.length}</div><div class="dialog-icon">${icon('bulb')}</div><h2 id="dialog-title">Посмотрите внимательнее.</h2><p class="dialog-copy">${escape(STORY.hints[index])}</p><div class="dialog-actions"><button class="primary-button" data-dialog-close>Продолжить расследование</button></div>`);
});
$('#help-button').addEventListener('click', () => {
  showDialog('<div class="dialog-tag">ЗАПИСКА ДЕТЕКТИВУ</div><h2 id="dialog-title">Слушайте. Смотрите. Сопоставляйте.</h2><ol class="help-list"><li><strong>Осматривайте комнаты.</strong> Нажмите на метку предмета, прочитайте находку и добавьте её в дело.</li><li><strong>Разговаривайте со свидетелями.</strong> Улики открывают новые вопросы. Слова можно проверить.</li><li><strong>Соединяйте факты.</strong> На доске выберите две карточки и нажмите «Сопоставить».</li><li><strong>Раскройте исчезновение.</strong> В разделе «Версия» укажите человека, способ и мотив. Подкрепите ответ уликами.</li></ol><p class="help-foot">Спешить не нужно: таймера нет. Прогресс автоматически сохраняется в этом браузере. Клавиши 1, 2, 3 переключают комнаты, Esc закрывает документ. Звук включается кнопкой сверху.</p><div class="dialog-actions"><button class="primary-button" data-dialog-close>Начать осмотр</button></div>');
});
$('#restart-button').addEventListener('click', () => {
  showDialog('<div class="dialog-tag">НОВОЕ РАССЛЕДОВАНИЕ</div><h2 id="dialog-title">Начать дело заново?</h2><p class="dialog-copy">Собранные улики, допросы и связи в этом браузере будут сброшены.</p><div class="dialog-actions"><button class="primary-button" id="confirm-restart">Да, начать заново</button><button class="secondary-button" data-dialog-close>Продолжить текущее дело</button></div>');
  $('#confirm-restart').addEventListener('click', () => {
    state = fresh(); pair = []; save(); $('#verdict-form').reset(); $('#verdict-feedback').textContent = ''; $('#connection-feedback').textContent = ''; closeDialog(); updateProgress(); showView('explore'); toast('Новое дело. Прислушайтесь к тишине.');
  });
});

async function toggleSound() {
  try {
    if (!audioContext) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) { toast('Атмосферный звук недоступен в этом браузере'); return; }
      audioContext = new Audio();
      const buffer = audioContext.createBuffer(1, audioContext.sampleRate*3, audioContext.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i=0;i<data.length;i++) { last = (last + Math.random()*.04-.02)/1.02; data[i] = last*3.5; }
      const noise = audioContext.createBufferSource(); noise.buffer = buffer; noise.loop = true;
      const filter = audioContext.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 1500;
      ambienceGain = audioContext.createGain(); ambienceGain.gain.value = 0;
      noise.connect(filter); filter.connect(ambienceGain); ambienceGain.connect(audioContext.destination); noise.start();
    }
    await audioContext.resume(); soundOn = !soundOn;
    ambienceGain.gain.setTargetAtTime(soundOn ? .23 : 0,audioContext.currentTime,.3);
    $('#sound-toggle').innerHTML = icon(soundOn ? 'sound' : 'muted');
    $('#sound-toggle').setAttribute('aria-pressed',String(soundOn));
    $('#sound-toggle').setAttribute('aria-label', soundOn ? 'Выключить атмосферный звук' : 'Включить атмосферный звук');
    $('#sound-toggle').title = soundOn ? 'Выключить атмосферный звук' : 'Включить атмосферный звук';
    toast(soundOn ? 'Звук дождя и радиопомех включён' : 'Атмосферный звук выключен');
  } catch { toast('Браузер не разрешил включить звук. Можно играть без него.'); }
}
function cue() {
  if (!soundOn || !audioContext) return;
  const osc = audioContext.createOscillator(), gain = audioContext.createGain();
  osc.type = 'sine'; osc.frequency.setValueAtTime(660,audioContext.currentTime); osc.frequency.exponentialRampToValueAtTime(880,audioContext.currentTime+.15);
  gain.gain.setValueAtTime(.035,audioContext.currentTime); gain.gain.exponentialRampToValueAtTime(.001,audioContext.currentTime+.3);
  osc.connect(gain); gain.connect(audioContext.destination); osc.start(); osc.stop(audioContext.currentTime+.3);
  osc.onended = () => {osc.disconnect();gain.disconnect();};
}
$('#sound-toggle').addEventListener('click', toggleSound);
document.addEventListener('visibilitychange', () => { if (ambienceGain && soundOn) ambienceGain.gain.setTargetAtTime(document.hidden ? 0 : .23,audioContext.currentTime,.3); });
document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || $('#detail-dialog').open || /INPUT|SELECT|TEXTAREA/.test(event.target.tagName)) return;
  if (state.view === 'explore' && ['1','2','3'].includes(event.key)) { state.room = STORY.rooms[Number(event.key)-1].id; renderRoom(); save(); }
});
$$('[data-view]').forEach(button => button.addEventListener('click', () => showView(button.dataset.view)));
$('.brand').addEventListener('click', event => { event.preventDefault(); showView('explore'); });
$$('[data-icon]').forEach(element => { element.innerHTML = icon(element.dataset.icon); });
$('#sound-toggle').innerHTML = icon('muted');
$('#sound-toggle').setAttribute('aria-label','Включить атмосферный звук');
for (const [name, options] of [['suspect',STORY.accusation.suspects],['method',STORY.accusation.methods],['motive',STORY.accusation.motives]]) {
  $(`#${name}-select`).innerHTML += options.map(option => `<option value="${option.id}">${escape(option.label)}</option>`).join('');
}
updateProgress(); showView(state.view);
// Preload the other two rooms after the first scene has loaded.
$('#scene-image').addEventListener('load', () => { STORY.rooms.forEach(room => { const img = new Image(); img.src = room.image; }); }, {once:true});
