/* =========================================================
   Kards 2.0 · 界面 / 交互 / AI 回合调度
   ========================================================= */
'use strict';

const UI = {
  lock: false,
  handSel: null,
  unitSel: null,
  over: false,
  finishing: false,
  mulliganSel: new Set(),
  logCollapsed: false,
  logFilter: 'all',
  logSeen: 0,
  statCache: null,
  frontClass: '',
  battleDeckId: null,
  tempo: 1,
  dealToken: 0
};

/* 连战闯关（无尽模式）：连续对 AI，战败即结束；难度随连胜逐档提升 */
const Gauntlet = {
  active: false,   /* 处于连战会话中（含结算界面，直到返主菜单） */
  alive: false,    /* 本局刚赢、可继续挑战；战败置 false */
  wins: 0          /* 本轮已达成的连胜场数 */
};

let stageScale = 1;
let selectedFaction = 'germany';
let selectedAlly = null;
let selectedDeckId = null;
let playerDeck = null;
let enemyDeck = null;
let hintOverride = null;
let hintTimer = null;
let bannerTimer = null;
let weatherBannerTimer = null;

const el = {
  stage: document.getElementById('stage'),
  enemyHud: document.getElementById('enemyHud'),
  playerHud: document.getElementById('playerHud'),
  hand: document.getElementById('hand'),
  board: document.getElementById('board'),
  frontline: document.getElementById('frontlineBand'),
  hint: document.getElementById('hintBar'),
  fx: document.getElementById('fxLayer'),
  banner: document.getElementById('turnBanner'),
  weatherFx: document.getElementById('weatherOverlay'),
  title: document.getElementById('titleScreen'),
  result: document.getElementById('resultScreen'),
  rules: document.getElementById('rulesScreen'),
  deckScreen: document.getElementById('deckScreen'),
  enemySupport: document.getElementById('enemySupportSlots'),
  enemyFront: document.getElementById('enemyFrontSlots'),
  playerFront: document.getElementById('playerFrontSlots'),
  playerSupport: document.getElementById('playerSupportSlots'),
  mulligan: document.getElementById('mulliganScreen'),
  mulliganCards: document.getElementById('mulliganCards'),
  mulliganSub: document.getElementById('mulliganSub'),
  mulliganConfirm: document.getElementById('mulliganConfirm'),
  enemyHqToken: document.getElementById('enemyHqToken'),
  playerHqToken: document.getElementById('playerHqToken'),
  enemyHandBacks: document.getElementById('enemyHandBacks'),
  deckPile: document.getElementById('playerDeckPile'),
  turnControls: document.getElementById('turnControls'),
  deckNations: document.getElementById('deckNations'),
  deckPool: document.getElementById('deckPool'),
  deckErrors: document.getElementById('deckErrors'),
  deckSuggest: document.getElementById('deckSuggest'),
  deckStats: document.getElementById('deckStats'),
  deckSave: document.getElementById('deckSave'),
  deckAuto: document.getElementById('deckAuto'),
  deckClear: document.getElementById('deckClear'),
  deckClose: document.getElementById('deckClose'),
  deckName: document.getElementById('deckName'),
  deckList: document.getElementById('deckList'),
  deckNew: document.getElementById('deckNew'),
  deckUse: document.getElementById('deckUse'),
  deckPicker: document.getElementById('deckPicker'),
  deckCurve: document.getElementById('deckCurve'),
  deckSearch: document.getElementById('deckSearch'),
  deckCost: document.getElementById('deckCost'),
  deckSet: document.getElementById('deckSet'),
  deckSort: document.getElementById('deckSort'),
  deckCount: document.getElementById('deckCount'),
  codex: document.getElementById('codexScreen'),
  enemyHand: document.getElementById('enemyHandScreen'),
  enemyHandGrid: document.getElementById('enemyHandGrid'),
  enemyHandCount: document.getElementById('enemyHandCount'),
  codexGrid: document.getElementById('codexGrid'),
  codexTotal: document.getElementById('codexTotal'),
  codexMore: document.getElementById('codexMore'),
  codexSearch: document.getElementById('codexSearch'),
  codexSet: document.getElementById('codexSet'),
  codexSort: document.getElementById('codexSort'),
  gacha: document.getElementById('gachaScreen'),
  gachaWallet: document.getElementById('gachaWallet'),
  gachaNation: document.getElementById('gachaNation'),
  gachaCost: document.getElementById('gachaCost'),
  gachaReveal: document.getElementById('gachaReveal'),
  gachaMsg: document.getElementById('gachaMsg'),
  gachaOdds: document.getElementById('gachaOdds'),
  gachaOddsBtn: document.getElementById('gachaOddsBtn'),
  gachaSummary: document.getElementById('gachaSummary'),
  gachaRecent: document.getElementById('gachaRecent'),
  cxNation: document.getElementById('cxNationRow'),
  cxType: document.getElementById('cxTypeRow'),
  cxRarity: document.getElementById('cxRarityRow'),
  cxOwned: document.getElementById('cxOwnedRow'),
  cxKw: document.getElementById('cxKwRow'),
  battleLog: document.getElementById('battleLog'),
  logList: document.getElementById('battleLogList'),
  logCount: document.getElementById('logCount'),
  logFilter: document.getElementById('logFilter'),
  logToggle: document.getElementById('logToggle'),
  titleSettings: document.getElementById('titleSettings'),
  diffOpts: document.getElementById('diffOpts'),
  firstOpts: document.getElementById('firstOpts'),
  diffDesc: document.getElementById('diffDesc'),
  titleRecord: document.getElementById('titleRecord'),
  titleAccount: document.getElementById('titleAccount'),
  authScreen: document.getElementById('authScreen'),
  authTitle: document.getElementById('authTitle'),
  authDesc: document.getElementById('authDesc'),
  authForm: document.getElementById('authForm'),
  authUser: document.getElementById('authUser'),
  authPass: document.getElementById('authPass'),
  authError: document.getElementById('authError'),
  authSubmit: document.getElementById('authSubmit'),
  authMode: document.getElementById('authMode'),
  authGuest: document.getElementById('authGuest'),
  resultRecord: document.getElementById('resultRecord'),
  dialog: document.getElementById('dialogScreen'),
  dlgTitle: document.getElementById('dlgTitle'),
  dlgMsg: document.getElementById('dlgMsg'),
  dlgInput: document.getElementById('dlgInput'),
  dlgArea: document.getElementById('dlgArea'),
  dlgOk: document.getElementById('dlgOk'),
  dlgCancel: document.getElementById('dlgCancel'),
  inspect: document.getElementById('inspectPanel'),
  inspectBody: document.getElementById('inspectBody'),
  inspectClose: document.getElementById('inspectClose')
};

const slotEls = {
  playerSupport: el.playerSupport,
  playerFront: el.playerFront,
  enemySupport: el.enemySupport,
  enemyFront: el.enemyFront
};

/* =========================================================
   在线对战（服务端权威 · SSE + POST）
   Online.active 时接管回合：本地只发“意图”（POST /api/room/action），
   引擎写操作全部交给服务端；权威视角经 SSE 回推后赋给全局 S 并 render()。
   下发的 view 已按本座位重排为“我是 player”并遮蔽对手私有信息，
   因此现有 render()/出牌校验（canPlayCard/attackTargets/…）可原样复用。
   ========================================================= */
const Online = {
  active: false, roomId: null, seat: null, es: null, seq: -1,
  phase: null, deck: null, pendingIntent: false,
  mulliganDone: false, mulliganShown: false, lastTurnSeat: null,
  quicking: false, quickTimer: null,
  /* 回合计时：serverNow 用于校时，clockTimer 驱动本地倒计时 */
  deadline: null, serverNow: 0, clockTimer: null
};

function onlineLoggedIn() {
  return (typeof Auth !== 'undefined') && Auth.isLoggedIn();
}

/* 取当前出战卡组（与单人 startGame 同一套合法性回退），交给服务端解析 */
function buildOnlineDeck() {
  const deck = selectedDeckId ? findDeck(selectedDeckId) : null;
  const main = deck ? deck.main : (FACTIONS[selectedFaction] ? selectedFaction : 'ussr');
  const ally = deck ? deck.ally : (selectedAlly && selectedAlly !== main ? selectedAlly : null);
  let ids = deck ? deck.ids.slice(0, DECK_SIZE) : null;
  if (!ids || !ids.length || deckErrors(ids, main, ally).length) ids = autoDeck(main, ally);
  return { main, ally, ids };
}

async function onlineApi(path, method, body) {
  const headers = { 'Content-Type': 'application/json' };
  const t = (typeof Auth !== 'undefined') ? Auth.token() : '';
  if (t) headers.Authorization = 'Bearer ' + t;
  let res;
  try {
    res = await fetch(path, { method: method || 'GET', headers, body: body ? JSON.stringify(body) : undefined });
  } catch (e) { throw new Error('无法连接服务器，请稍后再试'); }
  let data = {};
  try { data = await res.json(); } catch (e) { data = {}; }
  if (!res.ok) { const err = new Error(data.error || ('请求失败（' + res.status + '）')); err.status = res.status; throw err; }
  return data;
}

function onlineMsg(text) { const n = document.getElementById('onlineMsg'); if (n) n.textContent = text || ''; }

/* ---------------- 在线人数与列表 ---------------- */
const Presence = { timer: null, last: null, open: false };

function myPresenceStatus() {
  if (typeof Online !== 'undefined' && Online.quicking) return 'quick';
  return 'lobby';
}

/* 心跳：登录后每 25s 报一次；页面隐藏时只刷计数不心跳（自然超时离线） */
function startPresence() {
  stopPresenceTimer();
  beatPresence();
  refreshPresence();
  Presence.timer = setInterval(() => {
    const hidden = document.hidden;
    if (!hidden) beatPresence();
    if (!hidden || Presence.open) refreshPresence();
  }, 25000);
}
function stopPresence() {
  stopPresenceTimer();
  Presence.open = false;
  const box = document.getElementById('titleOnline');
  if (box) box.classList.add('hidden');
  const pop = document.getElementById('onlineRoster');
  if (pop) { pop.classList.add('hidden'); pop.innerHTML = ''; }
}
function stopPresenceTimer() { if (Presence.timer) { clearInterval(Presence.timer); Presence.timer = null; } }

function beatPresence() {
  if (typeof Auth === 'undefined' || !Auth.isLoggedIn()) return;
  presenceApi('/api/presence/beat?status=' + myPresenceStatus(), 'POST', {}).catch(() => { /* 瞬时失败等下次心跳 */ });
}

/* 存在接口：登录带 Bearer，游客不带（总数公开、列表需登录，由服务端区分） */
async function presenceApi(path, method, body) {
  const headers = { 'Content-Type': 'application/json' };
  const t = (typeof Auth !== 'undefined') ? Auth.token() : '';
  if (t) headers.Authorization = 'Bearer ' + t;
  let res;
  try {
    res = await fetch(path, { method: method || 'GET', headers, body: body ? JSON.stringify(body) : undefined });
  } catch (e) { throw new Error('无法连接服务器'); }
  let data = {};
  try { data = await res.json(); } catch (err) { data = {}; }
  if (!res.ok) { const err = new Error(data.error || ('请求失败（' + res.status + '）')); err.status = res.status; throw err; }
  return data;
}

async function refreshPresence() {
  let d = null;
  try { d = await presenceApi('/api/presence?ts=' + Date.now(), 'GET'); } catch (e) { /* 保留上次展示 */ }
  if (!d || typeof d.total !== 'number') return;
  Presence.last = d;
  renderPresenceChip();
  renderLobbyRoster();
  if (Presence.open && !d.countOnly) renderRosterPop();
}

/* 登录态变化时统一入口：登录后启动心跳与在线显示，游客则隐藏 */
function syncPresenceForAuth() {
  if (typeof Auth !== 'undefined' && Auth.isLoggedIn()) startPresence();
  else stopPresence();
}

function escPresenceName(name) { return escAttr(String(name == null ? '指挥官' : name).slice(0, 20)); }

const PRESENCE_GROUPS = [
  ['battle', '对局中', '#b5382a'],
  ['quick', '匹配中', '#d8b24a'],
  ['waiting', '等人中', '#9fc8dd'],
  ['lobby', '大厅在线', 'rgba(232,223,200,.6)']
];

function rosterCounts(d) {
  return (d.total || 0) + ' 人在线';
}

function renderPresenceChip() {
  const chip = document.getElementById('onlineCountChip');
  const pop = document.getElementById('onlineRoster');
  if (!chip) return;
  const d = Presence.last;
  const box = document.getElementById('titleOnline');
  if (box) box.classList.remove('hidden');
  if (!d) { chip.textContent = '在线：查询中…'; return; }
  chip.textContent = '在线 ' + d.total + ' 人';
  chip.title = d.countOnly ? '登录后可查看在线列表' : '点击查看在线列表';
  chip.classList.toggle('clickable', !d.countOnly);
  if (pop && Presence.open && !d.countOnly) renderRosterPop();
}

function renderRosterPop() {
  const pop = document.getElementById('onlineRoster');
  const d = Presence.last;
  if (!pop || !d || d.countOnly) return;
  let html = '<div class="ol-head">在线指挥官 · ' + rosterCounts(d) + '</div>';
  let any = false;
  PRESENCE_GROUPS.forEach(([key, label, color]) => {
    const list = d[key] || [];
    if (!list.length) return;
    any = true;
    html += '<div class="ol-group"><i style="color:' + color + '">' + label + ' ' + list.length + '</i><span>'
      + list.map((p) => escPresenceName(p.username)).join('、') + '</span></div>';
  });
  if (!any) html += '<div class="ol-group"><span>还没有人在线，来开第一局吧</span></div>';
  pop.innerHTML = html;
  pop.classList.remove('hidden');
}

function togglePresencePop() {
  const d = Presence.last;
  if (!d || d.countOnly) { flashHint('登录后可查看在线列表'); return; }
  Presence.open = !Presence.open;
  const pop = document.getElementById('onlineRoster');
  if (!pop) return;
  if (Presence.open) renderRosterPop(); else pop.classList.add('hidden');
}

/* 在线大厅底部的小字在线名单（同数据源，不另发请求） */
function renderLobbyRoster() {
  const n = document.getElementById('onlineLobbyRoster');
  const d = Presence.last;
  if (!n) return;
  if (!d) { n.textContent = ''; return; }
  if (d.countOnly) { n.textContent = '当前在线 ' + d.total + ' 人'; return; }
  let txt = '在线 ' + d.total + ' 人';
  const parts = [];
  PRESENCE_GROUPS.forEach(([key, label]) => {
    const list = d[key] || [];
    if (list.length) parts.push(label + ' ' + list.length);
  });
  if (parts.length) txt += '（' + parts.join(' · ') + '）';
  n.textContent = txt;
}

function renderOnlineLobby() {
  const createBtn = document.getElementById('onlineCreateBtn');
  const joinBtn = document.getElementById('onlineJoinBtn');
  const quickBtn = document.getElementById('onlineQuickBtn');
  const quickCancel = document.getElementById('onlineQuickCancel');
  const home = document.getElementById('onlineHome');
  const wait = document.getElementById('onlineWait');
  const acct = document.getElementById('onlineAcct');
  const user = (typeof Auth !== 'undefined') ? Auth.user() : null;
  if (acct) {
    let line = user
      ? '以 <b>' + escAttr(user.username) + '</b> 身份对战 · 出战卡组：' + escAttr(factionLabel(selectedFaction, selectedAlly))
      : '需登录后才能在线对战';
    /* 局域网联机提示：非本机访问时说明大家共用同一服务器地址 */
    const host = (typeof location !== 'undefined' && location.hostname) || '';
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      line += '<br><span class="oa-lan">局域网模式 · 同一局域网内的玩家用浏览器访问 <b>' + escAttr(location.origin) + '</b> 即可加入对战</span>';
    }
    acct.innerHTML = line;
  }
  const inRoom = !!Online.roomId;
  if (home) home.classList.toggle('hidden', inRoom);
  if (wait) wait.classList.toggle('hidden', !inRoom);
  if (quickCancel) quickCancel.classList.toggle('hidden', !Online.quicking);
  const qstatus = document.getElementById('onlineQuickStatus');
  if (qstatus) qstatus.textContent = Online.quicking ? '正在为你寻找对手…' : '';
  if (inRoom) {
    const codeEl = document.getElementById('onlineRoomCode');
    if (codeEl) codeEl.textContent = Online.roomId;
    const st = document.getElementById('onlineWaitStatus');
    if (st) st.textContent = Online.seat === 'A' ? '把房间码发给对手，等待加入…' : '已加入，等待对局开始…';
  }
  const busy = Online.quicking || inRoom;
  if (createBtn) createBtn.disabled = busy;
  if (joinBtn) joinBtn.disabled = busy;
  if (quickBtn) quickBtn.disabled = busy;
}

function openOnlinePanel() {
  forceCloseDialog();
  if (!onlineLoggedIn()) { showAuth('login', '在线对战需要先登录账号'); return; }
  onlineMsg('');
  renderOnlineLobby();
  refreshPresence();
  const s = document.getElementById('onlineScreen');
  if (s) s.classList.remove('hidden');
  SFX.play('click');
}

function onlineClosePanel() {
  const s = document.getElementById('onlineScreen');
  if (s) s.classList.add('hidden');
}

async function onlineCreate() {
  if (!onlineLoggedIn()) { showAuth('login', '在线对战需要先登录账号'); return; }
  onlineMsg('');
  try {
    Online.deck = buildOnlineDeck();
    const r = await onlineApi('/api/room/create', 'POST', { deck: Online.deck });
    Online.roomId = r.roomId; Online.seat = r.seat;
    connectFeed(r.roomId);
    renderOnlineLobby();
  } catch (e) { onlineMsg(e.message); }
}

async function onlineJoin() {
  if (!onlineLoggedIn()) { showAuth('login', '在线对战需要先登录账号'); return; }
  const input = document.getElementById('onlineCode');
  const code = (input && input.value ? input.value : '').trim().toUpperCase();
  if (code.length < 4) { onlineMsg('请输入正确的房间码'); return; }
  onlineMsg('');
  try {
    Online.deck = buildOnlineDeck();
    const r = await onlineApi('/api/room/join', 'POST', { roomId: code, deck: Online.deck });
    Online.roomId = r.roomId; Online.seat = r.seat;
    connectFeed(r.roomId);
    renderOnlineLobby();
  } catch (e) { onlineMsg(e.message); }
}

async function onlineQuick() {
  if (!onlineLoggedIn()) { showAuth('login', '在线对战需要先登录账号'); return; }
  onlineMsg('');
  try {
    Online.deck = buildOnlineDeck();
    const r = await onlineApi('/api/room/quick', 'POST', { deck: Online.deck });
    if (r.matched) {
      Online.roomId = r.roomId; Online.seat = r.seat; Online.quicking = false;
      SFX.play('matched');
      connectFeed(r.roomId);
    } else {
      Online.quicking = true;
      startQuickPolling();
    }
    renderOnlineLobby();
  } catch (e) { onlineMsg(e.message); }
}

function startQuickPolling() {
  stopQuickPolling();
  Online.quickTimer = setInterval(async () => {
    try {
      const r = await onlineApi('/api/room/quick/status', 'GET');
      if (r.matched) {
        stopQuickPolling(); Online.quicking = false;
        Online.roomId = r.roomId; Online.seat = r.seat;
        SFX.play('matched');
        connectFeed(r.roomId);
        renderOnlineLobby();
      }
    } catch (e) { /* 轮询瞬时错误忽略 */ }
  }, 1500);
}
function stopQuickPolling() { if (Online.quickTimer) { clearInterval(Online.quickTimer); Online.quickTimer = null; } }

async function onlineCancelQuick() {
  stopQuickPolling(); Online.quicking = false;
  try { await onlineApi('/api/room/quick/cancel', 'POST', {}); } catch (e) { /* ignore */ }
  renderOnlineLobby();
}

/* 等待界面“返回”：只解散尚未开局的房间 / 取消排队，回到大厅 */
async function onlineLeaveLobby() {
  if (Online.quicking) { await onlineCancelQuick(); }
  else if (Online.roomId && !S) { try { await onlineApi('/api/room/leave', 'POST', {}); } catch (e) { /* ignore */ } resetOnlineState(); }
  renderOnlineLobby();
}

async function onlineCloseLobby() {
  if (Online.quicking) await onlineCancelQuick();
  else if (Online.roomId && !S) { try { await onlineApi('/api/room/leave', 'POST', {}); } catch (e) { /* ignore */ } }
  resetOnlineState();
  onlineClosePanel();
}

function connectFeed(roomId) {
  disconnectFeed();
  Online.active = true;
  Online.mulliganDone = false; Online.mulliganShown = false; Online.lastTurnSeat = null;
  Online.awarded = false;
  Online.deadline = null; stopTurnClock();
  const token = (typeof Auth !== 'undefined') ? Auth.token() : '';
  const url = '/api/room/events?token=' + encodeURIComponent(token) + '&roomId=' + encodeURIComponent(roomId);
  const es = new EventSource(url);
  Online.es = es;
  es.onmessage = (ev) => { try { applySnapshot(JSON.parse(ev.data)); } catch (e) { /* 忽略坏帧 */ } };
  /* EventSource 会自动带 Last-Event-ID 重连；此处兜底再拉一次全量快照 */
  es.onerror = () => { onlineApi('/api/room/state', 'GET').then(applySnapshot).catch(() => {}); };
  es.onopen = () => {
    /* readyState 从 CONNECTING 恢复 = 断线重连成功，补一帧权威快照 */
    if (Online.sawConnecting && Online.active) flashHint('网络已重连，正在同步对局状态');
    Online.sawConnecting = false;
  };
  if (es.readyState === EventSource.CONNECTING) Online.sawConnecting = true;
  onlineApi('/api/room/state', 'GET').then(applySnapshot).catch(() => {});
}
function disconnectFeed() {
  if (Online.es) { try { Online.es.close(); } catch (e) {} Online.es = null; }
  stopTurnClock();
  Online.deadline = null;
}

function hideLobbyAndTitle() {
  el.title.classList.add('hidden');
  onlineClosePanel();
  el.result.classList.add('hidden');
  el.rules.classList.add('hidden');
  el.deckScreen.classList.add('hidden');
  fitStage();
}

function applySnapshot(snap) {
  if (!snap || typeof snap !== 'object') return;
  if (snap.roomId) Online.roomId = snap.roomId;
  if (snap.you && snap.you.seat) Online.seat = snap.you.seat;
  Online.seq = snap.seq; Online.phase = snap.phase;

  /* 回合计时：用服务端 remainMs 校时后启动本地倒计时 */
  if (snap.deadline && (snap.phase === 'battle' || snap.phase === 'mulligan')) {
    Online.serverNow = Date.now() + (Number(snap.serverNow) || 0);
    Online.deadline = { seat: snap.deadline.seat, at: Date.now() + Number(snap.deadline.remainMs || 0),
      limit: Number(snap.deadline.timeoutLimit) || 3, phase: snap.deadline.phase };
    if (snap.phase === 'battle' && Online.deadline.seat === Online.seat) startTurnClock();
    else if (snap.phase === 'mulligan' && !Online.mulliganDone) startTurnClock();
    else stopTurnClock();
  } else {
    Online.deadline = null;
    stopTurnClock();
  }

  /* 尚无 view = 等待对手，仍留在大厅 */
  if (!snap.view) {
    renderOnlineLobby();
    const wait = document.getElementById('onlineWait');
    const st = document.getElementById('onlineWaitStatus');
    if (wait && !wait.classList.contains('hidden') && st && snap.opp && snap.opp.username) {
      st.textContent = '对手 ' + snap.opp.username + ' 已就位，正在开局…';
    }
    return;
  }

  S = snap.view;
  hideLobbyAndTitle();
  render();
  const myTurn = S.turn === 'player';
  UI.lock = (Online.phase === 'battle') && !myTurn;

  if (Online.phase === 'mulligan') { openOnlineMulligan(snap); return; }

  const ms = document.getElementById('mulliganScreen');
  if (ms) ms.classList.add('hidden');
  if (Online.phase === 'battle') {
    const seat = snap.turnSeat;
    if (Online.lastTurnSeat !== seat) {
      Online.lastTurnSeat = seat;
      showBanner(myTurn ? 'player' : 'enemy');
      SFX.play('turn');
    }
  } else if (Online.phase === 'over') {
    showOnlineResult(snap);
  }
}

function openOnlineMulligan(snap) {
  const m = document.getElementById('mulliganScreen');
  const btn = document.getElementById('mulliganConfirm');
  const sub = document.getElementById('mulliganSub');
  const oppName = snap.opp && snap.opp.username ? snap.opp.username : '对手';
  if (!Online.mulliganShown) {
    Online.mulliganShown = true;
    UI.mulliganSel.clear();
    renderMulliganCards();
    dealOpeningHand();
  }
  if (Online.mulliganDone) {
    if (sub) sub.innerHTML = '已提交调度，等待对手 <b>' + escAttr(oppName) + '</b> 完成调度…';
    if (btn) { btn.disabled = true; btn.textContent = '等待对手…'; }
  } else {
    const first = S.first === 'player';
    let txt = '在线对战 · 本局由<b>' + (first ? '你' : '对手') + '</b>先手，先手 4 张、后手 5 张起手。点击手牌可将其洗回牌库并重抽等量新牌。';
    const d = Online.deadline;
    if (d && d.phase === 'mulligan') {
      const sec = Math.max(0, Math.ceil((d.at - Date.now()) / 1000));
      txt += '<br><span class="mg-clock">⏱ 调度剩余 <b>' + sec + '</b> 秒，到时自动保留当前手牌</span>';
    }
    if (sub) sub.innerHTML = txt;
    if (btn) { btn.disabled = false; btn.textContent = '确认出击'; }
  }
  if (m) m.classList.remove('hidden');
}

function onlineConfirmMulligan() {
  if (Online.mulliganDone) return;
  Online.mulliganDone = true;
  const btn = document.getElementById('mulliganConfirm');
  const sub = document.getElementById('mulliganSub');
  if (btn) { btn.disabled = true; btn.textContent = '等待对手…'; }
  if (sub) sub.innerHTML = '已提交调度，等待对手完成调度…';
  SFX.play('click');
  submitIntent({ kind: 'mulligan', uids: [...UI.mulliganSel] });
}

/* 发意图：成功以 SSE 广播为准；失败提示并回拉权威快照重绘 */
async function submitIntent(action) {
  if (!Online.active) return;
  Online.pendingIntent = true;
  try {
    await onlineApi('/api/room/action', 'POST', { action });
  } catch (e) {
    flashHint('操作被拒绝：' + (e.message || '非法操作'));
    try { const snap = await onlineApi('/api/room/state', 'GET'); if (snap && snap.view) applySnapshot(snap); } catch (_) { /* ignore */ }
  } finally {
    Online.pendingIntent = false;
  }
}

function showOnlineResult(snap) {
  disconnectFeed();
  const win = snap.winnerSeat && snap.you && snap.winnerSeat === snap.you.seat;
  const oppName = snap.opp && snap.opp.username ? snap.opp.username : '对手';
  el.result.classList.remove('hidden');
  const title = document.getElementById('resultTitle');
  const sub = document.getElementById('resultSub');
  const stats = document.getElementById('resultStats');
  title.textContent = win ? '胜利' : '战败';
  title.classList.toggle('lose', !win);
  let subTxt = (win ? '你击败了 ' : '你输给了 ') + oppName;
  if (snap.endReason === 'timeout') {
    subTxt = snap.endSeat === (snap.you && snap.you.seat)
      ? '你因连续超时被判负'
      : '对手 ' + oppName + ' 因连续超时被判负';
  } else if (snap.endReason === 'resign') {
    subTxt = snap.endSeat === (snap.you && snap.you.seat) ? '你选择了认输' : '对手 ' + oppName + ' 认输';
  }
  if (sub) sub.textContent = subTxt;
  if (stats) stats.innerHTML = '<div class="rs"><b>' + (S ? S.round : 0) + '</b><span>回合数</span></div>';
  const rec = document.getElementById('resultRecord');
  if (rec) rec.textContent = '正在同步战绩…';
  const again = document.getElementById('againBtn');
  if (again) again.textContent = '再来一局';
  if (!Online.awarded) {
    Online.awarded = true;
    appendAwardChip(win ? awardWallet('onlineWin') : awardWallet('onlineLoss'));
  }
  SFX.play(win ? 'win' : 'lose');
  renderOnlineRecord(rec, win ? snap : null);
}

/* 阵营 id → 中文名（在线战报展示用） */
function factionCn(label) {
  if (!label) return '';
  return String(label).split('+').map((f) => {
    const meta = (typeof FACTIONS !== 'undefined' && FACTIONS[f]) ? FACTIONS[f] : null;
    return meta ? meta.name : f;
  }).join(' + ');
}

function fmtRecordRow(h) {
  const time = new Date(h.at);
  const pad = (n) => (n < 10 ? '0' + n : '' + n);
  const date = (time.getMonth() + 1) + '/' + time.getDate() + ' ' + pad(time.getHours()) + ':' + pad(time.getMinutes());
  const mode = h.mode === 'quick' ? '快速匹配' : '房间码';
  const res = h.win ? '胜' : '负';
  let tag = '';
  if (h.ended === 'timeout') tag = ' · 超时判负';
  else if (h.ended === 'resign') tag = ' · 认输';
  return '<div class="rr-row ' + (h.win ? 'win' : 'lose') + '">'
    + '<b>' + res + '</b><span>' + factionCn(h.factions) + ' ⟷ ' + factionCn(h.oppFactions) + '</span>'
    + '<i>' + escAttr(h.oppUsername || '对手') + ' · 第' + (h.round || 0) + '回合 · ' + mode
    + tag + ' · ' + date + '</i></div>';
}

/* 结算面板：本局结果 + 最近战绩（服务端权威，GET /api/room/history） */
async function renderOnlineRecord(node, currentSnap) {
  let data = null;
  try { data = await onlineApi('/api/room/history', 'GET'); } catch (e) { /* ignore */ }
  const history = (data && Array.isArray(data.history)) ? data.history : [];
  const record = data && data.record;
  let html = '';
  if (record) html += '<div class="rr-sum">在线战绩 <b>' + record.wins + '</b> 胜 <b>' + record.total + '</b> 场</div>';
  if (currentSnap) {
    /* 本局高亮行：服务端尚未写入时兜底自拼，已写入则由 history 首条命中替换 */
    html += '<div class="rr-this">本局 · <b>' + (currentSnap.winnerSeat === currentSnap.you.seat ? '胜利' : '战败') + '</b> · 第 ' + (S ? S.round : 0) + ' 回合</div>';
  }
  const rows = history.slice(0, 5);
  if (rows.length) html += '<div class="rr-list">' + rows.map(fmtRecordRow).join('') + '</div>';
  else if (!record) html += '<div class="rr-empty">暂无在线战绩记录</div>';
  node.innerHTML = html;
}

async function onlineResign() {
  if (!Online.active) return;
  const ok = await askConfirm('确定认输本局？对手将立即获胜。', { title: '认输', ok: '认输' });
  if (!ok) return;
  try { await onlineApi('/api/room/resign', 'POST', {}); } catch (e) { flashHint(e.message); }
}

function resetOnlineState() {
  disconnectFeed();
  stopQuickPolling();
  /* 终局房间保留到 TTL 才删除，重开前先 leave 释放，避免创建/匹配被 409 拦住 */
  if (Online.roomId && Online.phase === 'over') { try { onlineApi('/api/room/leave', 'POST', {}).catch(() => {}); } catch (e) { /* ignore */ } }
  Online.active = false; Online.roomId = null; Online.seat = null; Online.seq = -1;
  Online.phase = null; Online.mulliganDone = false; Online.mulliganShown = false;
  Online.lastTurnSeat = null; Online.quicking = false; Online.pendingIntent = false;
  Online.deck = null; Online.awarded = false;
}

function onlineAgain() {
  resetOnlineState();
  S = null;
  el.result.classList.add('hidden');
  UI.over = false; UI.lock = false;
  openOnlinePanel();
}

function onlineBackToTitle() {
  resetOnlineState();
  backToTitle();
}

/* ---------------- 基础 ---------------- */
/* 本地偏好：折叠状态、动画节奏等小开关 */
const PREFS_KEY = 'k2_prefs';

/* 登录后使用账号独立的存储命名空间，游客继续使用原键名 */
function accountKey(base) {
  try {
    if (typeof Auth !== 'undefined' && Auth.isLoggedIn()) {
      const user = Auth.user();
      if (user && user.id) return base + '.' + user.id;
    }
  } catch (e) { /* 未加载账号模块时按游客处理 */ }
  return base;
}

function readPrefs() {
  try {
    const raw = window.localStorage.getItem(accountKey(PREFS_KEY));
    const obj = raw ? JSON.parse(raw) : null;
    return obj && typeof obj === 'object' ? obj : {};
  } catch (e) { return {}; }
}

function writePref(key, value) {
  try {
    const p = readPrefs();
    p[key] = value;
    window.localStorage.setItem(accountKey(PREFS_KEY), JSON.stringify(p));
    queueAccountSave();
  } catch (e) { /* 隐私模式下只能内存里生效 */ }
}

function readPref(key, fallback) {
  const p = readPrefs();
  return p[key] === undefined ? fallback : p[key];
}

/* 动画节奏：1 标准 / 2 快速 / 3 极快，只影响等待，不改变结算顺序 */
const TEMPO_FACTOR = { 1: 1, 2: 0.45, 3: 0.12 };
const TEMPO_LABEL = { 1: '节奏 标准', 2: '节奏 快速', 3: '节奏 极快' };

function pause(ms) {
  return sleep(ms * (TEMPO_FACTOR[UI.tempo] || 1));
}

function cycleTempo() {
  UI.tempo = UI.tempo >= 3 ? 1 : UI.tempo + 1;
  writePref('tempo', UI.tempo);
  const btn = document.getElementById('tempoBtn');
  if (btn) btn.textContent = TEMPO_LABEL[UI.tempo];
  flashHint(TEMPO_LABEL[UI.tempo]);
  SFX.play('click');
}

function fitStage() {
  /* 桌面保留下限 0.55，避免字太小；触屏设备按完整可见缩放，宁可整体变小也不裁掉战场 */
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const vv = window.visualViewport;
  const w = vv ? vv.width : window.innerWidth;
  const h = vv ? vv.height : window.innerHeight;
  const raw = Math.min(w / 1280, h / 920);
  const s = touch ? raw : Math.max(0.55, raw);
  stageScale = s;
  el.stage.style.transform = `translate(-50%, -50%) scale(${s})`;
}

function findUnitByUid(u) {
  if (!S) return null;
  return unitsOf('player').concat(unitsOf('enemy')).find((x) => x.uid === u) || null;
}

function centerOf(node) {
  const r = node.getBoundingClientRect();
  const sr = el.stage.getBoundingClientRect();
  return {
    x: (r.left - sr.left) / stageScale + r.width / stageScale / 2,
    y: (r.top - sr.top) / stageScale + r.height / stageScale / 2
  };
}

/* ---------------- 渲染 ---------------- */
function hudHtml(side) {
  const me = S[side];
  const f = FACTIONS[me.faction];
  const ally = me.ally ? FACTIONS[me.ally] : null;
  const hqLow = me.hq <= 6 ? 'low' : '';
  const pipCount = Math.max(MAX_KREDITS, me.maxK);
  let pips = '';
  for (let i = 0; i < pipCount; i++) {
    let cls = 'pip';
    if (i < me.k) cls += ' on';
    else if (i < me.maxK) cls += ' spent';
    else cls += ' locked';
    pips += `<span class="${cls}"></span>`;
  }
  const trapChips = me.traps.length
    ? `<div class="pf-traps">${me.traps.map((t) => side === 'enemy'
        ? '<span class="trap-chip" data-trap-hidden="1">？</span>'
        : `<span class="trap-chip" data-card="${t.id}" title="右键查看详情">${CARDS[t.id].name}</span>`).join('')}</div>`
    : '';
  return `
    <div class="profile">
      <div class="pf-top">
        <div class="pf-portrait">${f.emblem}</div>
        <div class="pf-id">
          <div class="pf-name">${f.name}</div>
          <div class="pf-en">${f.en}${ally ? ` · 盟国 ${ally.name}` : ''}</div>
        </div>
      </div>
      <div class="pf-badge">
        <span class="k-num">${me.k}</span><span class="k-k">K</span><span class="k-max">${me.maxK}</span>
      </div>
      <div class="pf-hp"><span>总部</span><b class="${hqLow}">${me.hq}</b><span>/20</span></div>
      <div class="pips">${pips}</div>
      ${trapChips}
      <div class="pf-piles">
        <span>牌库<b>${me.deck.length}</b></span><span>弃牌<b>${me.discard.length}</b></span>${side === 'enemy' ? `<span>手牌<b>${me.hand.length}</b></span>` : (me.intel ? `<span class="pf-intel">情报<b>${me.intel}</b></span>` : '')}
      </div>
    </div>`;
}

/* 总部城市：界面上以战场城市命名基地卡（斯大林格勒 / 但泽 等） */
const HQ_CITIES = {
  germany: { en: 'DANZIG', cn: '但泽' },
  ussr: { en: 'STALINGRAD', cn: '斯大林格勒' },
  uk: { en: 'LONDON', cn: '伦敦' },
  usa: { en: 'WASHINGTON', cn: '华盛顿' },
  japan: { en: 'TOKYO', cn: '东京' },
  france: { en: 'PARIS', cn: '巴黎' },
  italy: { en: 'ROME', cn: '罗马' },
  poland: { en: 'WARSAW', cn: '华沙' },
  finland: { en: 'HELSINKI', cn: '赫尔辛基' },
  anzac: { en: 'CANBERRA', cn: '堪培拉' }
};

function hqTokenHtml(side) {
  const me = S[side];
  const f = FACTIONS[me.faction];
  const ally = me.ally ? FACTIONS[me.ally] : null;
  const city = HQ_CITIES[me.faction] || { en: f.en, cn: f.name };
  return `<div class="hq-card">
      <div class="hq-emblem">${f.emblem}</div>
      <div class="hq-ribbon">${f.en}${ally ? ` · ${ally.en}` : ''}</div>
      <div class="hq-city">${city.en}</div>
      <div class="hq-city-cn">${city.cn}</div>
      <div class="hq-shield">${me.hq}</div>
    </div>`;
}

function renderHqTokens() {
  if (!S || !el.enemyHqToken || !el.playerHqToken) return;
  const targetable = isHqTargetable();
  el.enemyHqToken.className = 'hq-token enemy f-' + S.enemy.faction + (targetable ? ' targetable' : '');
  el.playerHqToken.className = 'hq-token player f-' + S.player.faction;
  el.enemyHqToken.innerHTML = hqTokenHtml('enemy');
  el.playerHqToken.innerHTML = hqTokenHtml('player');
}

/* ---------------- 回合倒计时（仅在线战斗模式） ---------------- */
function stopTurnClock() {
  if (Online.clockTimer) { clearInterval(Online.clockTimer); Online.clockTimer = null; }
}

function startTurnClock() {
  stopTurnClock();
  updateTurnClock();
  Online.clockTimer = setInterval(() => {
    const d = Online.deadline;
    if (!d) { stopTurnClock(); return; }
    const remain = d.at - Date.now();
    if (remain <= 0) {
      stopTurnClock();
      render();
      /* 本地先到期：服务端 1s 内会 tick，同时给出提醒 */
      if (d.phase === 'battle' && d.seat === Online.seat) flashHint('回合超时，服务端正在自动处理…');
      else if (d.phase === 'mulligan' && !Online.mulliganDone) flashHint('调度超时，将自动保留当前手牌…');
      onlineApi('/api/room/state', 'GET').then(applySnapshot).catch(() => {});
      return;
    }
    updateTurnClock();
    updateMulliganClock();
  }, 250);
}

/* 调度阶段就地刷新剩余秒数，避免每秒重拉快照 */
function updateMulliganClock() {
  const d = Online.deadline;
  if (!d || d.phase !== 'mulligan' || Online.mulliganDone) return;
  const n = document.querySelector('#mulliganSub .mg-clock b');
  if (n) n.textContent = Math.max(0, Math.ceil((d.at - Date.now()) / 1000));
}

function onlineClockHtml() {
  const d = Online.deadline;
  if (!d || Online.phase !== 'battle') return '';
  const mine = d.seat === Online.seat;
  const remain = Math.max(0, d.at - Date.now());
  const sec = Math.ceil(remain / 1000);
  const cls = 'turn-clock ' + (remain <= 15000 ? 'danger' : remain <= 30000 ? 'warn' : '') + (mine ? ' mine' : '');
  const label = mine ? sec : '…';
  return `<span class="${cls}" title="${mine ? '本回合剩余时间，超时将自动结束回合' : '等待对手行动'}">⏱ ${label}</span>`;
}

function updateTurnClock() {
  if (!el.turnControls || !Online.active) return;
  const n = el.turnControls.querySelector('.turn-clock');
  if (!n) return;
  const d = Online.deadline;
  if (!d || Online.phase !== 'battle') return;
  const remain = Math.max(0, d.at - Date.now());
  const sec = Math.ceil(remain / 1000);
  n.textContent = '⏱ ' + (d.seat === Online.seat ? sec : '…');
  n.classList.toggle('danger', remain <= 15000);
  n.classList.toggle('warn', remain > 15000 && remain <= 30000);
}

function renderTurnControls() {
  if (!S || !el.turnControls) return;
  const canEnd = S.phase === 'battle' && S.turn === 'player' && !UI.lock && !S.winner;
  el.turnControls.innerHTML = `<button class="end-turn ${canEnd ? 'ready' : ''}" id="endTurnBtn" ${canEnd ? '' : 'disabled'}>结束回合</button>`
    + (Online.active && Online.phase === 'battle' ? onlineClockHtml() : '');
}

/* 战场上不显示的词条：只对构筑/图鉴有意义 */
const KW_OFF_BOARD = { spawnable: 1, veteran: 1, heavyArmor: 1, intel1: 1, intel2: 1, intel3: 1 };

/* 一张卡要列出的词条：已实现的排前面，本回合动态失去/获得的也要反映 */
function kwsForCard(def, unit) {
  const list = cardKwList(def).filter((k) => {
    if (KW_OFF_BOARD[k.id]) return false;
    /* 烟幕 / 冲击在单位行动后消散、隐蔽在显形后消失，场上不再显示 */
    if (unit && (k.id === 'smoke' || k.id === 'shock' || k.id === 'covert') && !unit.keywords.includes(k.id)) return false;
    return true;
  });
  list.sort((a, b) => (b.impl ? 1 : 0) - (a.impl ? 1 : 0));
  if (unit) {
    for (const kw of unit.keywords) {
      if (KW_OFF_BOARD[kw] || !KEYWORDS[kw]) continue;
      if (list.some((k) => k.id === kw)) continue;
      list.push(Object.assign({ id: kw }, KEYWORDS[kw]));
    }
    if (unit.veteranUp) list.push({ id: 'veteranUp', label: '老兵', desc: '已升为老兵：首次行动后获得 +1/+1。', impl: true });
  }
  return list;
}

function chipsFor(u) {
  const def = CARDS[u.id];
  const chips = [`<span class="ut">${UNIT_TYPES[def.ut].label}</span>`];
  for (const k of kwsForCard(def, u)) {
    chips.push(`<span class="kw${k.impl ? '' : ' na'}" title="${escAttr(k.label + '：' + k.desc)}">${k.label}</span>`);
  }
  if (u.armor > 0) {
    chips.push(`<span class="armor" title="${escAttr('重甲：每次受到的伤害减少 ' + u.armor + ' 点。')}">重甲${u.armor}</span>`);
  }
  chips.push(`<span class="op">行动${opOf(u)}</span>`);
  return chips.slice(0, 5).join('');
}

function unitHtml(u) {
  const def = CARDS[u.id];
  const exhausted = !u.ready || u.attacksLeft <= 0;
  const selected = UI.unitSel === u.uid;
  const enemyTarget = isEnemyUnitTargetable(u) || isEnemyOrderTarget(u);
  const allyTarget = isAllyOrderTarget(u);
  const eatk = effAtk(u);
  const weathered = weatherAtkMod(u) !== 0;
  const auraed = (u.auraAtk || 0) > 0;
  let cls = `unit f-${def.faction}`;
  if (exhausted) cls += ' exhausted';
  if (selected) cls += ' selected';
  if (enemyTarget) cls += ' targetable';
  if (allyTarget) cls += ' targetable-ally';
  if (u.keywords.includes('smoke')) cls += ' smoked';
  if (u.keywords.includes('covert')) cls += ' covert';
  if (!exhausted && u.owner === 'player' && S.turn === 'player') cls += ' ready-glow';

  /* 隐蔽：对手视角只看到背面，攻击或受击后显形 */
  if (u.owner === 'enemy' && u.keywords.includes('covert')) {
    return `<div class="${cls} covert-hidden" data-unit="${u.uid}" title="隐蔽单位 · 攻击或受击后显形">
      <div class="u-art covert-art">${cardBackHtml(def.faction)}</div>
      <div class="u-name">隐蔽单位</div>
      <div class="u-kw"><span class="kw">隐蔽</span></div>
      <div class="u-foot">
        <span class="u-stat atk">${ICON_ATTACK}<b>?</b></span>
        <span class="u-stat hp">${ICON_HP}<b>?</b></span>
      </div>
    </div>`;
  }

  return `<div class="${cls}" data-unit="${u.uid}" title="右键查看详情">
    <div class="u-art">
      ${cardArt(def)}
      <div class="u-exhaust">${ICON_EXHAUST}</div>
    </div>
    <div class="u-name">${def.name}</div>
    <div class="u-kw">${chipsFor(u)}</div>
    <div class="u-foot">
      <span class="u-stat atk ${(u.buffed || auraed) ? 'buffed' : ''} ${weathered ? 'weathered' : ''}">${ICON_ATTACK}<b>${eatk}</b></span>
      <span class="u-stat hp ${u.buffed ? 'buffed' : ''}">${ICON_HP}<b>${u.hp}</b></span>
    </div>
    ${u.keywords.includes('guard') ? `<span class="u-guard">${ICON_GUARD}</span>` : ''}
    ${u.keywords.includes('smoke') ? `<span class="u-smoke">烟</span>` : ''}
    ${u.keywords.includes('covert') ? `<span class="u-covert">隐</span>` : ''}
  </div>`;
}

function isDeploySlot(key, i) {
  if (!UI.handSel || !S) return false;
  const card = S.player.hand.find((c) => c.uid === UI.handSel);
  if (!card) return false;
  const def = CARDS[card.id];
  return def.type === 'unit' && key === 'playerSupport' && !S.zones[key][i] && canPlayCard('player', card);
}

function canUnitAdvance(u) {
  if (!u || u.owner !== 'player') return false;
  if (u.zoneKey !== 'playerSupport' || u.moved) return false;
  if (frontControl() === 'enemy') return false;
  const type = UNIT_TYPES[CARDS[u.id].ut];
  if (!type.moveAndAttack && u.attacksLeft <= 0) return false;
  return S.player.k >= opOf(u);
}

function isAdvanceSlot(key, i) {
  if (!UI.unitSel || !S) return false;
  const u = findUnitByUid(UI.unitSel);
  return key === 'playerFront' && !S.zones[key][i] && canUnitAdvance(u);
}

function renderZone(key) {
  const zone = S.zones[key];
  let html = '';
  zone.forEach((u, i) => {
    let cls = 'slot';
    if (!u) cls += ' empty';
    if (isDeploySlot(key, i)) cls += ' deployable';
    if (isAdvanceSlot(key, i)) cls += ' advanceable';
    html += `<div class="${cls}" data-slot="${key}:${i}">${u ? unitHtml(u) : '<span class="slot-mark"></span>'}</div>`;
  });
  slotEls[key].innerHTML = html;
}

function attackingUnit() {
  return UI.unitSel ? findUnitByUid(UI.unitSel) : null;
}

function isEnemyUnitTargetable(u) {
  if (u.owner !== 'enemy') return false;
  const a = attackingUnit();
  if (!a || a.owner !== 'player' || S.turn !== 'player') return false;
  if (S.player.k < opOf(a)) return false;
  return attackTargets(a).some((t) => t.kind === 'unit' && t.uid === u.uid);
}

function isAllyOrderTarget(u) {
  if (u.owner !== 'player' || !UI.handSel) return false;
  const card = S.player.hand.find((c) => c.uid === UI.handSel);
  if (!card) return false;
  const def = CARDS[card.id];
  if (def.type !== 'order' || def.target !== 'friendly') return false;
  return validOrderTargets('player', def).some((x) => x.uid === u.uid);
}

function isEnemyOrderTarget(u) {
  if (u.owner !== 'enemy' || !UI.handSel) return false;
  const card = S.player.hand.find((c) => c.uid === UI.handSel);
  if (!card) return false;
  const def = CARDS[card.id];
  if (def.type !== 'order' || def.target !== 'enemy') return false;
  return validOrderTargets('player', def).some((x) => x.uid === u.uid);
}

function isHqTargetable() {
  if (!S || S.turn !== 'player' || S.winner) return false;
  if (UI.handSel) {
    const card = S.player.hand.find((c) => c.uid === UI.handSel);
    if (card) {
      const def = CARDS[card.id];
      if (def.type === 'order' && def.target === 'any' && canPlayCard('player', card)) return true;
    }
  }
  const a = attackingUnit();
  if (!a || a.owner !== 'player') return false;
  if (S.player.k < opOf(a)) return false;
  return attackTargets(a).some((t) => t.kind === 'hq');
}

function cardHtml(card, opts) {
  const def = CARDS[card.id];
  const isUnit = def.type === 'unit';
  const art = cardArt(def);
  const rar = RARITIES[def.rarity] || RARITIES.standard;
  const foot = def.type === 'counter' ? '反制 · 秘密部署'
    : def.type === 'event' ? '事件 · 每场一次'
    : def.type === 'unit' ? UNIT_TYPES[def.ut].label : '战术指令';
  const stats = isUnit
    ? `<div class="stat atk">${ICON_ATTACK}${def.atk}</div>
       <div class="stat op" title="行动花费">${ICON_OP}${def.op || 0}</div>
       <div class="stat hp">${ICON_HP}${def.hp}</div>`
    : `<div class="order-foot">${foot}</div>`;
  return `<div class="card f-${def.faction} ${isUnit ? '' : 'order'} t-${def.type}" title="右键查看详情">
    <div class="art">${art}</div>
    <div class="cost ${opts && opts.enemyHand ? '' : (S.phase !== 'mulligan' && S.player.k < def.cost ? 'locked' : '')}">${def.cost}</div>
    <div class="rar r-${def.rarity}" title="${rar.label}卡">${rar.label}</div>
    <div class="name">${def.name}</div>
    <div class="en">${def.en}</div>
    <div class="kw-line">${kwTagsHtml(def)}${def.fuzzy ? '<span class="kw-tag simpl" title="本作的结算与卡面原文不同，悬停可见实际执行内容">本作简化</span>' : ''}</div>
    <div class="text">${def.text}</div>
    <div class="stats">${stats}</div>
  </div>`;
}

/* 协力：本回合开始时没有同国友方单位，打出会受士气伤害 */
function bondUnmet(side, def) {
  if (!def || !defHasKw(def, 'bond')) return false;
  return (S[side].turnStartNations || []).indexOf(def.faction) < 0;
}

function renderHand() {
  const hand = S.player.hand;
  const n = hand.length;
  const spacing = n > 1 ? Math.min(150, 940 / (n - 1)) : 0;
  const mid = (n - 1) / 2;
  let html = '';

  hand.forEach((card, i) => {
    const def = CARDS[card.id];
    const playable = S.turn === 'player' && !S.winner && canPlayCard('player', card);
    const warn = S.turn === 'player' && bondUnmet('player', def);
    let cls = 'hand-card';
    if (!playable) cls += ' locked';
    else cls += ' playable';
    if (warn) cls += ' bond-warn';
    if (UI.handSel === card.uid) {
      cls += ' selected';
      if (def.type === 'counter') cls += ' cast-ready';
      else if ((def.type === 'order' || def.type === 'event') && !def.target) cls += ' cast-ready';
    }
    const x = (i - mid) * spacing;
    const rot = (i - mid) * (n > 1 ? Math.min(2.0, 8 / n) : 0);
    const y = Math.pow(Math.abs(i - mid), 1.5) * (n > 7 ? 1.5 : 0.8);
    html += `<div class="${cls}" data-uid="${card.uid}"
      style="left:calc(50% + ${x}px); transform:translateX(-50%) rotate(${rot}deg) translateY(${y}px); z-index:${20 + i}">
      ${cardHtml(card)}
      ${warn ? '<span class="bond-flag" title="协力：回合开始时没有同国友方单位，打出会使总部受到士气伤害">协力未满足</span>' : ''}
    </div>`;
  });
  el.hand.innerHTML = html;
}

function renderFrontline() {
  if (!S) return;
  const st = frontlineState();
  const w = WEATHER[S.weather] || WEATHER.clear;
  if (el.weatherFx) el.weatherFx.className = 'weather-overlay w-' + w.id;
  let jag = 'M0 18';
  for (let x = 0; x < 1000; x += 14) jag += ` L${x + 7} 5 L${x + 14} 18`;
  const controlChanged = UI.frontClass && UI.frontClass !== st.cls;
  UI.frontClass = st.cls;
  el.frontline.className = 'frontline-band ' + st.cls;
  el.frontline.innerHTML = `
    <svg class="fl-jag" viewBox="0 0 1000 24" preserveAspectRatio="none" aria-hidden="true">
      <path d="${jag}" fill="none" stroke="rgba(201,164,79,.38)" stroke-width="1.4"></path>
    </svg>
    <div class="fl-turn ${S.turn === 'enemy' ? 'enemy' : ''}"><span class="t-dot"></span>${S.turn === 'player' ? '你的回合' : '敌方回合'}</div>
    <div class="fl-text"><span class="dot"></span>${st.text}</div>
    <div class="fl-weather w-${w.id}" title="${w.desc}"><span class="w-mark">天</span>${w.name} · ${w.desc}</div>
    <div class="fl-round">第 ${S.round} 回合${Gauntlet.active ? ` · 连战 ${Gauntlet.wins} 胜` : ''}</div>`;
  if (controlChanged) {
    const txt = el.frontline.querySelector('.fl-text');
    if (txt && txt.animate) {
      txt.animate(
        [
          { opacity: .3, transform: 'scale(.94)' },
          { opacity: 1, transform: 'scale(1.02)', offset: .55 },
          { opacity: 1, transform: 'scale(1)' }
        ],
        { duration: 360, easing: 'cubic-bezier(.2,.85,.3,1)' }
      );
    }
  }
}

function hintText() {
  if (!S) return '';
  if (S.winner) return '战斗结束';
  if (hintOverride) return hintOverride;
  if (S.turn === 'enemy') return '敌军指挥官正在行动…';
  if (UI.handSel) {
    const card = S.player.hand.find((c) => c.uid === UI.handSel);
    if (!card) return '';
    const def = CARDS[card.id];
    if (def.type === 'counter') return '再次点击该反制卡，或拖到战场<b>秘密部署</b>到反制区';
    if (def.type === 'event') return '再次点击该事件卡，或拖到战场发动<b>全局效果</b>（每场一次）';
    if (def.type === 'unit') return '把单位拖到<b>我方支援线</b>的空位，或点击金色空位部署';
    if (def.target === 'friendly') return '点击<b>高亮的友方单位</b>施放战术';
    if (def.target === 'any') return '点击<b>高亮敌方单位</b>或<b>敌方总部</b>施放战术';
    if (def.target === 'enemy') return '点击<b>高亮的敌方单位</b>施放战术';
    return '再次点击该战术卡施放';
  }
  if (UI.unitSel) {
    const u = findUnitByUid(UI.unitSel);
    const tip = u ? `（行动花费 ${opOf(u)}K）` : '';
    if (u && u.zoneKey === 'playerSupport') {
      if (frontControl() === 'enemy') return '敌方控制前线，<b>地面单位无法推进</b>；可直接攻击敌方前线单位';
      return `点击<b>高亮敌军</b>发起攻击${tip}；或点击空前线推进`;
    }
    return `点击<b>高亮敌军</b>或<b>敌方总部</b>发起攻击${tip}`;
  }
  return '拖动手牌到战场上打出，或点击手牌后再选择目标';
}

function updateHint() {
  if (!el.hint) return;
  el.hint.innerHTML = hintText();
  el.hint.classList.toggle('alert', !!hintOverride);
}

function flashHint(text) {
  hintOverride = text;
  clearTimeout(hintTimer);
  updateHint();
  hintTimer = setTimeout(() => { hintOverride = null; updateHint(); }, 2000);
}

/* ---------------- 战报面板 ---------------- */
const LOG_FILTER_LABEL = { all: '全部', player: '我方', enemy: '敌方' };

function logRowCls(entry) {
  if (/回合开始/.test(entry.text)) return ' sep';
  if (entry.side === 'system') return ' sys';
  return entry.side === 'player' ? ' p' : ' e';
}

function renderBattleLog() {
  if (!el.battleLog || !el.logList) return;
  if (!S) { el.battleLog.classList.add('hidden'); return; }
  el.battleLog.classList.remove('hidden');
  el.battleLog.classList.toggle('folded', UI.logCollapsed);
  if (el.logToggle) el.logToggle.textContent = UI.logCollapsed ? '▸' : '▾';
  if (el.logFilter) el.logFilter.textContent = LOG_FILTER_LABEL[UI.logFilter];
  const list = S.log.filter((x) => UI.logFilter === 'all' || x.side === UI.logFilter);
  if (el.logCount) el.logCount.textContent = S.log.length ? String(S.log.length) : '';
  if (UI.logCollapsed) { el.logList.innerHTML = ''; UI.logSeen = S.log.length; return; }
  /* 只给本次新增的条目做入场动画，避免每次渲染整列闪动 */
  const newFrom = GameAnim.newLogStart(UI.logSeen, S.log.length);
  /* 本来贴底的才跟着新内容滚，回看历史时不抢滚动条 */
  const nearBottom = el.logList.scrollHeight - el.logList.scrollTop - el.logList.clientHeight < 46;
  el.logList.innerHTML = list.length
    ? list.map((x, i) => `<div class="bl-row${logRowCls(x)}${i >= newFrom ? ' new' : ''}"><span class="bl-txt">${x.text}</span></div>`).join('')
    : '<div class="bl-empty">暂无战报</div>';
  UI.logSeen = S.log.length;
  if (nearBottom) el.logList.scrollTop = el.logList.scrollHeight;
}

function cycleLogFilter() {
  UI.logFilter = UI.logFilter === 'all' ? 'player' : UI.logFilter === 'player' ? 'enemy' : 'all';
  writePref('logFilter', UI.logFilter);
  SFX.play('click');
  renderBattleLog();
}

function toggleBattleLog() {
  UI.logCollapsed = !UI.logCollapsed;
  writePref('logCollapsed', UI.logCollapsed);
  SFX.play('click');
  renderBattleLog();
}

function render() {
  if (!S) return;
  el.enemyHud.innerHTML = hudHtml('enemy');
  el.playerHud.innerHTML = hudHtml('player');
  /* 选中卡牌 / 单位时进入“指定目标”状态，非目标卡面统一压暗，高亮更突出 */
  el.board.classList.toggle('targeting', !S.winner && !!(UI.unitSel || UI.handSel));
  ['playerSupport', 'playerFront', 'enemySupport', 'enemyFront'].forEach(renderZone);
  renderHqTokens();
  renderFrontline();
  renderTurnControls();
  renderHand();
  renderEnemyHand();
  renderEnemyHandBacks();
  renderDeckPile();
  renderBattleLog();
  updateHint();
  bumpStatChanges();
  flushDrawFx();
}

/* ---------------- 发牌动画：牌从牌库飞入手牌 ---------------- */
function flushDrawFx() {
  if (typeof DRAW_EVENTS === 'undefined' || !DRAW_EVENTS.length) return;
  const events = DRAW_EVENTS.splice(0, DRAW_EVENTS.length);
  if (!S || !el.hand || !el.deckPile) return;

  const sr = el.stage.getBoundingClientRect();
  const pile = el.deckPile.getBoundingClientRect();
  const startX = (pile.left + pile.width / 2 - sr.left) / stageScale;
  const startY = (pile.top + pile.height / 2 - sr.top) / stageScale;
  const back = cardBackHtml(S.player.faction);

  let delay = 0;
  events.forEach((ev) => {
    if (ev.side !== 'player') return;
    const node = el.hand.querySelector(`.hand-card[data-uid="${ev.uid}"]`);
    if (!node) return;

    /* 先藏住这张新手牌，等飞行的卡背落位后再翻开 */
    node.classList.add('dealing');
    const r = node.getBoundingClientRect();
    const targetX = (r.left + r.width / 2 - sr.left) / stageScale;
    const targetY = (r.top + r.height / 2 - sr.top) / stageScale;
    const scaleTo = Math.max(0.7, (r.width / stageScale) / 96);
    const dx = targetX - startX;
    const dy = targetY - startY;
    const wait = delay;
    delay += 130;

    setTimeout(() => {
      if (!node.isConnected || !el.stage) return;
      const fly = document.createElement('div');
      fly.className = 'deal-fly';
      fly.style.left = startX + 'px';
      fly.style.top = startY + 'px';
      fly.innerHTML = back;
      el.stage.appendChild(fly);
      SFX.play('draw');

      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        fly.remove();
        node.classList.remove('dealing');
        const face = node.querySelector('.card');
        if (face && face.animate) {
          face.animate(
            [{ transform: 'scale(.9)', opacity: .2 }, { transform: 'scale(1)', opacity: 1 }],
            { duration: 220, easing: 'ease-out' }
          );
        }
        SFX.play('deal');
      };

      const anim = fly.animate([
        { transform: 'translate(0px, 0px) scale(.86) rotate(5deg)', opacity: 0 },
        {
          transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 34}px) scale(${scaleTo * 0.92}) rotate(-5deg)`,
          opacity: 1,
          offset: 0.62
        },
        { transform: `translate(${dx}px, ${dy}px) scale(${scaleTo}) rotate(0deg)`, opacity: 1 }
      ], { duration: 460, easing: 'cubic-bezier(.2,.72,.28,1)', fill: 'forwards' });

      anim.onfinish = finish;
      /* 后台标签页里动画可能不推进，兜底收尾 */
      setTimeout(() => { if (fly.isConnected) finish(); }, 900);
    }, wait);
  });
}

/* ---------------- 卡背 / 敌手牌边缘 / 牌库 ---------------- */
function cardBackHtml(faction) {
  const f = FACTIONS[faction] || FACTIONS.germany;
  return `<div class="card-back"><div class="cb-emblem">${f.emblem}</div></div>`;
}

function renderEnemyHandBacks() {
  if (!el.enemyHandBacks) return;
  const n = S ? Math.min(S.enemy.hand.length, 7) : 0;
  if (!n) { el.enemyHandBacks.innerHTML = ''; return; }
  const mid = (n - 1) / 2;
  const back = cardBackHtml(S.enemy.faction);
  let html = '';
  for (let i = 0; i < n; i += 1) {
    const dx = (i - mid) * 34;
    const rot = (i - mid) * 8;
    html += `<div class="eh-back" style="transform:translateX(${dx}px) rotate(${rot}deg)">${back}</div>`;
  }
  el.enemyHandBacks.innerHTML = html;
}

function renderDeckPile() {
  if (!el.deckPile) return;
  const n = S ? S.player.deck.length : 0;
  el.deckPile.innerHTML = `${n ? cardBackHtml(S.player.faction) : ''}<div class="pile-count">${n}</div><div class="pile-label">牌库</div>`;
}

/* ---------------- 敌方手牌查看（受情报限制） ---------------- */
function renderEnemyHand() {
  if (!el.enemyHandGrid) return;
  if (!S) {
    el.enemyHandGrid.innerHTML = '<div class="eh-empty">尚未开始对局</div>';
    if (el.enemyHandCount) el.enemyHandCount.innerHTML = '';
    return;
  }
  const hand = S.enemy.hand;
  const intel = S.player.intel || 0;
  const visible = Math.min(intel, hand.length);
  if (el.enemyHandCount) {
    el.enemyHandCount.innerHTML = `共 <b>${hand.length}</b> 张 · 情报 <b>${intel}</b> · 可见 <b>${visible}</b> 张`;
  }
  el.enemyHandGrid.innerHTML = hand.length
    ? hand.map((card, i) => (i < visible
      ? `<div class="eh-card" data-card="${card.id}">${cardHtml(card, { enemyHand: true })}</div>`
      : `<div class="eh-card eh-hidden">${cardBackHtml(S.enemy.faction)}</div>`)).join('')
    : '<div class="eh-empty">敌方暂时没有手牌</div>';
}

function openEnemyHand() {
  if (!S || !el.enemyHand) return;
  renderEnemyHand();
  el.enemyHand.classList.remove('hidden');
  SFX.play('click');
}

function closeEnemyHand() {
  if (el.enemyHand) el.enemyHand.classList.add('hidden');
}

/* ---------------- 特效 ---------------- */
function floatText(text, x, y, cls) {
  if (!el.fx) return;
  const d = document.createElement('div');
  d.className = 'floater ' + (cls || '') + GameAnim.floaterSizeClass(text, cls);
  d.textContent = text;
  /* 轻微横向随机，避免连续飘字完全重叠 */
  d.style.left = (x + GameAnim.floaterDrift()) + 'px';
  d.style.top = y + 'px';
  el.fx.appendChild(d);
  setTimeout(() => d.remove(), 1000);
}

/* 数值变化时给 HUD / 总部数字一个短促的弹跳 */
function bumpNode(node, peak) {
  if (!node || !node.animate) return;
  node.animate(
    GameAnim.bumpKeyframes(peak),
    { duration: 320, easing: 'cubic-bezier(.34,1.3,.42,1)' }
  );
}

function bumpStatChanges() {
  if (!S) { UI.statCache = null; return; }
  const next = { pk: S.player.k, pmk: S.player.maxK, phq: S.player.hq, ehq: S.enemy.hq };
  const diff = GameAnim.diffStats(UI.statCache, next);
  if (diff.k) bumpNode(el.playerHud.querySelector('.pf-badge'), 1.16);
  if (diff.playerHq) bumpNode(el.playerHqToken.querySelector('.hq-shield'), 1.22);
  if (diff.enemyHq) bumpNode(el.enemyHqToken.querySelector('.hq-shield'), 1.25);
  UI.statCache = next;
}

/* 受击反馈：一下短促的抖动 + 白闪 */
function shakeHit(node, fast) {
  if (!node || !node.animate) return;
  const ms = fast ? 200 : 300;
  node.animate(
    [
      { transform: 'translateX(0)', filter: 'brightness(1)' },
      { transform: 'translateX(-5px)', filter: 'brightness(2.1) saturate(.55)' },
      { transform: 'translateX(5px)', filter: 'brightness(1.5)' },
      { transform: 'translateX(-2px)', filter: 'brightness(1.1)' },
      { transform: 'translateX(0)', filter: 'brightness(1)' }
    ],
    { duration: ms, easing: 'ease-out' }
  );
}

function spawnImpact(x, y, color) {
  const d = document.createElement('div');
  d.className = 'impact';
  if (color) d.style.background = color;
  d.style.left = x + 'px';
  d.style.top = y + 'px';
  el.fx.appendChild(d);
  setTimeout(() => d.remove(), 600);
}

function spawnMuzzle(x, y) {
  const d = document.createElement('div');
  d.className = 'muzzle';
  d.style.left = x + 'px';
  d.style.top = y + 'px';
  el.fx.appendChild(d);
  setTimeout(() => d.remove(), 500);
}

function spawnTracer(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  const ang = Math.atan2(dy, dx);
  const d = document.createElement('div');
  d.className = 'tracer';
  d.style.left = from.x + 'px';
  d.style.top = from.y + 'px';
  d.style.width = len + 'px';
  d.style.transform = `rotate(${ang}rad)`;
  el.fx.appendChild(d);
  setTimeout(() => d.remove(), 420);
}

function redPulse() {
  const d = document.createElement('div');
  d.className = 'redflash';
  el.fx.appendChild(d);
  setTimeout(() => d.remove(), 650);
}

function shakeHud(side) {
  const token = side === 'player' ? el.playerHqToken : el.enemyHqToken;
  if (!token) return;
  token.classList.remove('shake');
  void token.offsetWidth;
  token.classList.add('shake');
  setTimeout(() => token.classList.remove('shake'), 460);
}

function trapFlash(name) {
  const d = document.createElement('div');
  d.className = 'trap-flash';
  d.innerHTML = `<span>反制触发</span><b>${name}</b>`;
  el.fx.appendChild(d);
  setTimeout(() => d.remove(), 1400);
}

function spawnDeployFX(key, slot) {
  const node = el.fx.ownerDocument.querySelector(`[data-slot="${key}:${slot}"] .unit`);
  if (!node) return;
  const c = centerOf(node);
  spawnImpact(c.x, c.y, 'radial-gradient(circle, rgba(238,218,159,.5), rgba(238,218,159,0) 70%)');
}

/* 扬尘：移动 / 部署时的地面反馈 */
function spawnDust(x, y, strength) {
  if (!el.fx) return;
  const count = Math.max(2, Math.round((strength || 1) * 4));
  for (let i = 0; i < count; i++) {
    const d = document.createElement('span');
    d.className = 'dust';
    d.style.left = (x + (Math.random() * 56 - 28)) + 'px';
    d.style.top = (y + (Math.random() * 12 - 6)) + 'px';
    d.style.setProperty('--dx', Math.round(Math.random() * 44 - 22) + 'px');
    d.style.animationDelay = (i * 30) + 'ms';
    el.fx.appendChild(d);
    setTimeout(() => d.remove(), 900 + i * 30);
  }
}

function unitCenterOf(uid) {
  const node = document.querySelector(`[data-unit="${uid}"]`);
  return node ? centerOf(node) : null;
}

/* 推进：从旧支援位滑入新前线位，带一段扬尘 */
function animateAdvance(uid, from, fast) {
  const node = document.querySelector(`[data-unit="${uid}"]`);
  if (!node || !from) return;
  const to = centerOf(node);
  const dx = from.x - to.x;
  const dy = from.y - to.y;
  if (node.animate) {
    node.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(.92)`, opacity: .72, filter: 'brightness(1.35)' },
        { transform: `translate(${dx * .3}px, ${dy * .3}px) scale(1.03)`, opacity: 1, filter: 'brightness(1.08)', offset: .55 },
        { transform: 'translate(0, 0) scale(1)', opacity: 1, filter: 'brightness(1)' }
      ],
      { duration: fast ? 280 : 400, easing: 'cubic-bezier(.22,.9,.24,1)' }
    );
  }
  spawnDust(to.x, to.y + 28, .9);
}

/* 部署：单位从上方落地，压出一圈尘土 */
function animateDeploy(uid) {
  const node = document.querySelector(`[data-unit="${uid}"]`);
  if (!node) return;
  const c = centerOf(node);
  if (node.animate) {
    node.animate(
      [
        { transform: 'translateY(-18px) scale(.9)', opacity: .35, filter: 'brightness(1.7)' },
        { transform: 'translateY(0) scale(1.04)', opacity: 1, filter: 'brightness(1.1)', offset: .7 },
        { transform: 'translateY(0) scale(1)', opacity: 1, filter: 'brightness(1)' }
      ],
      { duration: 380, easing: 'cubic-bezier(.2,.9,.25,1)' }
    );
  }
  spawnDust(c.x, c.y + 30, .7);
}

function animateOrderFx(res) {
  if (!res) return;
  const def = res.def;
  const uids = res.hitUids || [];
  if (def.effect === 'draw') {
    floatText(`抽牌 +${def.val}`, 640, 610, 'heal');
  }
  if (def.effect === 'buff') {
    const node = document.querySelector(`[data-unit="${uids[0]}"]`);
    if (node) { const c = centerOf(node); floatText(`+${def.val[0]} / +${def.val[1]}`, c.x, c.y, 'heal'); }
  }
  if (def.effect === 'fortify') {
    const node = document.querySelector(`[data-unit="${uids[0]}"]`);
    if (node) { const c = centerOf(node); floatText(`+0 / +${def.val} 守卫`, c.x, c.y, 'heal'); }
  }
  if (def.effect === 'blitzbuff') {
    const node = document.querySelector(`[data-unit="${uids[0]}"]`);
    if (node) { const c = centerOf(node); floatText(`+${def.val} 攻击`, c.x, c.y, 'heal'); }
  }
  if (def.effect === 'assault') {
    uids.forEach((id) => {
      const node = document.querySelector(`[data-unit="${id}"]`);
      if (node) { const c = centerOf(node); floatText('+1 / +1', c.x, c.y, 'heal'); }
    });
  }
  if (def.effect === 'smoke') {
    const node = document.querySelector(`[data-unit="${uids[0]}"]`);
    if (node) { const c = centerOf(node); floatText('烟幕', c.x, c.y, 'heal'); }
  }
  if (def.effect === 'ramp') {
    floatText(`指挥点上限 +${def.val}`, 640, 600, 'heal');
  }
  if (def.effect === 'barrage' || def.effect === 'barrageAll' || def.effect === 'strike' || def.effect === 'hqStrike') {
    const amount = def.effect === 'barrage' ? (def.val || 2) : def.val;
    uids.forEach((id) => {
      const node = document.querySelector(`[data-unit="${id}"]`);
      if (node) {
        const c = centerOf(node);
        spawnImpact(c.x, c.y);
        floatText(`-${amount}`, c.x, c.y - 10, 'dmg');
        shakeHit(node);
      }
    });
    if (res.hqDamage > 0) {
      const foe = otherSide(res.side);
      const node = document.querySelector(`[data-hq="${foe}"]`);
      if (node) {
        const c = centerOf(node);
        floatText(`-${res.hqDamage}`, c.x, c.y, 'hq');
        shakeHit(node);
      }
      redPulse();
      shakeHud(foe);
      SFX.play('hq');
    }
    spawnImpact(640, 470, 'radial-gradient(circle, rgba(255,220,150,.5), rgba(255,120,50,0) 70%)');
  }
}

/* ---------------- 回合调度 ---------------- */
function showBanner(side) {
  el.banner.innerHTML = `<span>${side === 'player' ? '你的回合' : '敌方回合'}</span>`;
  el.banner.classList.remove('show');
  void el.banner.offsetWidth;
  el.banner.classList.add('show');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => el.banner.classList.remove('show'), 1600);
  queueWeatherBanner();
}

/* 回合横幅之后，若本回合天气发生轮转，补弹一条天气横幅并配风声 */
function queueWeatherBanner() {
  const wid = (S && S.weather) ? S.weather : 'clear';
  if (UI.weatherShown === wid) return;
  const first = UI.weatherShown == null;
  UI.weatherShown = wid;
  if (first) return;            /* 开局首个天气不弹横幅，只在变化时提示 */
  clearTimeout(weatherBannerTimer);
  weatherBannerTimer = setTimeout(() => {
    const W = WEATHER[wid] || WEATHER.clear;
    el.banner.innerHTML = `<span class="weather-banner w-${wid}">天气转「${W.name}」 · ${W.desc}</span>`;
    el.banner.classList.remove('show');
    void el.banner.offsetWidth;
    el.banner.classList.add('show');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => el.banner.classList.remove('show'), 1600);
    SFX.play('weather', wid);
  }, 1680);
}

function startGame() {
  /* 构筑页可能留着「未保存的修改」确认框，不强制关闭会叠在调度界面上 */
  forceCloseDialog();
  const deck = selectedDeckId ? findDeck(selectedDeckId) : null;
  const main = deck ? deck.main : (FACTIONS[selectedFaction] ? selectedFaction : 'ussr');
  const ally = deck ? deck.ally : (selectedAlly && selectedAlly !== main ? selectedAlly : null);
  let ids = deck ? deck.ids.slice(0, DECK_SIZE) : null;
  let usedDeck = deck;
  if (!ids || !ids.length || deckErrors(ids, main, ally).length) {
    ids = autoDeck(main, ally);
    usedDeck = null;   // 不合法的卡组退回推荐卡组，战绩也不记在卡组名下
  }
  playerDeck = { main, ally, ids };
  selectedFaction = main;
  selectedAlly = ally;

  const others = PLAYABLE_FACTIONS.filter((f) => f !== main);
  /* 经典对手：苏德对垒，默认对局即呈现斯大林格勒 / 但泽 */
  const RIVALS = { ussr: 'germany', germany: 'ussr' };
  const rival = RIVALS[main];
  const enemyMain = rival && others.indexOf(rival) >= 0
    ? rival
    : others[Math.floor(Math.random() * others.length)];
  const allyPool = ALLY_FACTIONS.filter((f) => f !== enemyMain);
  const enemyAlly = Math.random() < 0.55 ? null : allyPool[Math.floor(Math.random() * allyPool.length)];
  enemyDeck = { main: enemyMain, ally: enemyAlly, ids: autoDeck(enemyMain, enemyAlly) };

  setupGame(playerDeck, enemyDeck);
  UI.battleDeckId = usedDeck ? usedDeck.id : null;
  UI.lock = true;
  UI.handSel = null;
  UI.unitSel = null;
  UI.over = false;
  UI.finishing = false;
  UI.mulliganSel.clear();
  UI.logSeen = 0;
  UI.statCache = null;
  UI.frontClass = '';
  UI.weatherShown = null;
  hintOverride = null;

  el.title.classList.add('hidden');
  el.result.classList.add('hidden');
  el.rules.classList.add('hidden');
  el.deckScreen.classList.add('hidden');
  const againBtn = document.getElementById('againBtn');
  if (againBtn) againBtn.textContent = '再战一场';

  fitStage();
  render();
  openMulligan();
}

/* ---------------- 连战闯关（无尽模式） ---------------- */
/* 难度档：按当前连胜场数选 AI 等级，胜得越多对手越强 */
const GAUNTLET_TIERS = [
  { at: 0, level: 0 },   /* 0–1 胜：新兵 */
  { at: 2, level: 1 },   /* 2–3 胜：标准 */
  { at: 4, level: 2 }    /* 4 胜及以上：精锐 */
];
function gauntletLevelFor(wins) {
  let lv = 0;
  for (const t of GAUNTLET_TIERS) if (wins >= t.at) lv = t.level;
  return lv;
}
function gauntletTierName(level) { return AI_LEVELS[level] ? AI_LEVELS[level].name : ''; }

function startGauntlet() {
  SFX.play('click');
  Gauntlet.active = true;
  Gauntlet.alive = true;
  Gauntlet.wins = 0;
  setAiLevel(gauntletLevelFor(0));
  setAiFirst('random');
  startGame();
  flashHint('连战闯关开始：战胜对手即可晋级，失利则本轮结束');
}

function gauntletNext() {
  if (!Gauntlet.active || !Gauntlet.alive) { startGauntlet(); return; }
  SFX.play('click');
  setAiLevel(gauntletLevelFor(Gauntlet.wins));
  setAiFirst('random');
  startGame();
}

function finalizeGauntletBattle(win) {
  const title = document.getElementById('resultTitle');
  const sub = document.getElementById('resultSub');
  const again = document.getElementById('againBtn');
  if (title) title.textContent = win ? '连战胜利' : '连战结束';
  title && title.classList.toggle('lose', !win);
  if (win) {
    Gauntlet.wins += 1;
    Gauntlet.alive = true;
    const nextLv = gauntletLevelFor(Gauntlet.wins);
    setAiLevel(nextLv);
    if (sub) sub.textContent = `连战 ${Gauntlet.wins} 胜达成！下一关对手：${gauntletTierName(nextLv)}`;
    if (again) again.textContent = '继续挑战';
  } else {
    Gauntlet.alive = false;
    if (sub) sub.textContent = `连胜中断，本轮止步 ${Gauntlet.wins} 胜`;
    if (again) again.textContent = '重新挑战';
  }
  const s = readStats();
  if (Gauntlet.wins > (s.gauntletBest || 0)) { s.gauntletBest = Gauntlet.wins; saveStats(s); }
  const best = Math.max(s.gauntletBest || 0, Gauntlet.wins);
  if (sub) sub.textContent += `　·　历史最高 ${best} 胜`;
  renderTitleRecord();
}

/* ---------------- 开局调度 ---------------- */
function openMulligan() {
  UI.mulliganSel.clear();
  const lv = AI_LEVELS[currentLevel()];
  const mode = AI_FIRST === 'random' ? '随机' : '按设置';
  el.mulliganSub.innerHTML = `本局由<b>${S.first === 'player' ? '你' : '敌方'}</b>先手（${mode}），先手 4 张、后手 5 张起手，对手难度<b>${lv.name}</b>。`
    + '点击手牌可将其洗回牌库并重抽等量新牌。';
  renderMulliganCards();
  el.mulligan.classList.remove('hidden');
  dealOpeningHand();
}

function renderMulliganCards() {
  /* 重新渲染会替换节点，作废仍在飞行中的发牌动画 */
  UI.dealToken += 1;
  el.mulliganCards.innerHTML = S.player.hand.map((card) => {
    const marked = UI.mulliganSel.has(card.uid);
    return `<div class="mulligan-card ${marked ? 'marked' : ''}" data-uid="${card.uid}">
      ${cardHtml(card)}
      <div class="mulligan-tag">${marked ? '洗回' : '保留'}</div>
    </div>`;
  }).join('');
}

/* 开局发牌：卡背从右下牌库堆逐张飞出，落位后翻开成手牌 */
function dealOpeningHand() {
  if (!S || !el.mulliganCards) return;
  const nodes = Array.from(el.mulliganCards.querySelectorAll('.mulligan-card'));
  if (!nodes.length) return;

  const token = UI.dealToken;
  const pile = el.deckPile ? el.deckPile.getBoundingClientRect() : null;
  const startX = pile ? pile.left + pile.width / 2 : window.innerWidth - 60;
  const startY = pile ? pile.top + pile.height / 2 : window.innerHeight - 110;
  const back = cardBackHtml(S.player.faction);
  const deckLeft = S.player.deck.length;
  const total = deckLeft + nodes.length;

  nodes.forEach((node) => node.classList.add('dealing'));
  /* 发牌前先按“整副牌”显示，随后逐张递减，避免数字先小后大 */
  countPile(total);

  nodes.forEach((node, i) => {
    setTimeout(() => {
      if (token !== UI.dealToken || !node.isConnected) return;
      const r = node.getBoundingClientRect();
      const dx = r.left + r.width / 2 - startX;
      const dy = r.top + r.height / 2 - startY;
      const scaleTo = Math.max(0.4, r.width / 86);

      const fly = document.createElement('div');
      fly.className = 'deal-fly deal-fly-open';
      fly.style.left = startX + 'px';
      fly.style.top = startY + 'px';
      fly.innerHTML = back;
      document.body.appendChild(fly);
      SFX.play('draw');
      countPile(Math.max(deckLeft, total - i - 1));

      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        fly.remove();
        if (token !== UI.dealToken || !node.isConnected) return;
        node.classList.remove('dealing');
        const face = node.querySelector('.card');
        if (face && face.animate) {
          face.animate(
            [{ transform: 'scale(.88)', opacity: .25 }, { transform: 'scale(1)', opacity: 1 }],
            { duration: 220, easing: 'ease-out' }
          );
        }
        SFX.play('deal');
        if (i === nodes.length - 1) countPile(deckLeft);
      };

      const anim = fly.animate([
        { transform: 'translate(0px, 0px) scale(.82) rotate(6deg)', opacity: 0 },
        {
          transform: `translate(${dx * 0.55}px, ${dy * 0.55 - 40}px) scale(${(scaleTo + .82) / 2}) rotate(-4deg)`,
          opacity: 1,
          offset: 0.62
        },
        { transform: `translate(${dx}px, ${dy}px) scale(${scaleTo}) rotate(0deg)`, opacity: 1 }
      ], { duration: 480, easing: 'cubic-bezier(.2,.72,.28,1)', fill: 'forwards' });

      anim.onfinish = finish;
      /* 后台标签页里动画可能不推进，兜底收尾 */
      setTimeout(() => { if (fly.isConnected) finish(); }, 1000);
    }, 90 + i * 120);
  });
}

/* 发牌过程中同步递减牌库堆上的张数，表现“牌从牌库移出” */
function countPile(n) {
  const node = el.deckPile && el.deckPile.querySelector('.pile-count');
  if (node) node.textContent = String(n);
}

function aiMulligan() {
  /* 新兵难度不会调度起手 */
  if (!aiTune().smartMulligan) return;
  const ids = S.enemy.hand
    .filter((c) => CARDS[c.id].cost >= 5)
    .slice(0, 3)
    .map((c) => c.uid);
  if (ids.length) mulliganCards('enemy', ids);
}

function beginBattle() {
  const first = S.first;
  beginSideTurn(first);
  UI.lock = first === 'enemy';
  render();
  showBanner(first);
  SFX.play('turn');
  if (first === 'enemy') setTimeout(aiTurn, 900);
  else checkFinish();
}

function confirmMulligan() {
  if (!S || S.phase !== 'mulligan') return;
  if (Online.active) { onlineConfirmMulligan(); return; }
  SFX.play('click');
  el.mulligan.classList.add('hidden');
  mulliganCards('player', [...UI.mulliganSel]);
  UI.mulliganSel.clear();
  aiMulligan();
  beginBattle();
}

function endPlayerTurn() {
  if (!S || UI.lock || S.winner || S.turn !== 'player') return;
  if (Online.active) {
    UI.handSel = null; UI.unitSel = null; UI.lock = true;
    SFX.play('click'); render();
    submitIntent({ kind: 'endTurn' });
    return;
  }
  UI.handSel = null;
  UI.unitSel = null;
  UI.lock = true;
  SFX.play('click');
  beginSideTurn('enemy');
  render();
  showBanner('enemy');
  if (S.winner) { checkFinish(); return; }
  setTimeout(aiTurn, 900);
}

function checkFinish(delay) {
  if (!S || !S.winner || UI.over || UI.finishing) return;
  UI.finishing = true;
  const wait = delay == null ? 650 : delay;
  setTimeout(() => {
    UI.finishing = false;
    finishGame();
  }, wait);
}

function finishGame() {
  if (!S || !S.winner || UI.over) return;
  UI.over = true;
  UI.lock = true;
  render();

  const win = S.winner === 'player';
  const title = document.getElementById('resultTitle');
  const sub = document.getElementById('resultSub');
  const stats = document.getElementById('resultStats');
  title.textContent = win ? '胜利' : '战败';
  title.classList.toggle('lose', !win);
  sub.textContent = win ? '敌军总部已被摧毁，前线归于我方' : '我方总部失守，战线崩溃';
  const enemyName = FACTIONS[S.enemy.faction].name;
  stats.innerHTML = `
    <div class="rs"><b>${S.round}</b><span>回合数</span></div>
    <div class="rs"><b>${S.stats.dealt}</b><span>造成伤害</span></div>
    <div class="rs"><b>${S.stats.killed}</b><span>击毁单位</span></div>`;
  recordBattle(win, S.round, S.stats.killed);
  const award = win ? awardWallet('aiWin') : 0;
  renderResultRecord(win, S.round, S.stats.killed);
  el.result.classList.remove('hidden');
  const subEl = document.getElementById('resultSub');
  if (subEl) subEl.textContent += `　对手：${enemyName}`;
  appendAwardChip(award);
  SFX.play(win ? 'win' : 'lose');
  if (Gauntlet.active) finalizeGauntletBattle(win);
}

/* ---------------- 战斗动画 ---------------- */
async function performAttack(attackerUid, target, fast) {
  const attacker = findUnitByUid(attackerUid);
  if (!attacker) return;
  if (Online.active) {
    UI.handSel = null; UI.unitSel = null;
    SFX.play('attack', CARDS[attacker.id].ut);
    submitIntent({ kind: 'attack', attackerUid, target: target.kind === 'hq' ? 'hq' : { uid: target.uid } });
    return;
  }
  if (S[attacker.owner].k < opOf(attacker)) {
    flashHint(`行动花费不足：攻击需要 ${opOf(attacker)} 点指挥点`);
    return;
  }
  UI.lock = true;
  UI.handSel = null;
  UI.unitSel = null;
  render();

  const aEl = document.querySelector(`[data-unit="${attackerUid}"]`);
  const foe = otherSide(attacker.owner);
  const tEl = target.kind === 'hq'
    ? document.querySelector(`[data-hq="${foe}"]`)
    : document.querySelector(`[data-unit="${target.uid}"]`);
  const aPos = aEl ? centerOf(aEl) : null;
  const tPos = tEl ? centerOf(tEl) : null;

  SFX.play('attack', CARDS[attacker.id].ut);
  if (aEl && aEl.animate) {
    aEl.animate(
      [{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(-7px) scale(1.04)' }, { transform: 'translateY(0) scale(1)' }],
      { duration: fast ? 170 : 280, easing: 'ease-out' }
    );
  }
  if (aPos) spawnMuzzle(aPos.x, aPos.y);
  if (aPos && tPos) spawnTracer(aPos, tPos);

  await pause(fast ? 210 : 320);
  const res = resolveAttack(attackerUid, target);
  if (!res) {
    UI.lock = false;
    render();
    return;
  }

  if (res.trap) {
    SFX.play('trap');
    trapFlash(res.trap.def.name);
    if (aPos) floatText(`-${res.trap.dealt}`, aPos.x, aPos.y - 24, 'dmg');
    if (aEl) shakeHit(aEl, fast);
  }
  if (res.ambush && tPos) {
    floatText('伏击反击', tPos.x, tPos.y - 34, 'heal');
  }
  if (res.revealAttacker && aPos) floatText('显形', aPos.x, aPos.y - 44, 'block');
  if (res.revealDefender && tPos) floatText('显形', tPos.x, tPos.y - 44, 'block');
  if (res.shockUsed && res.targetKind === 'unit' && res.aDamage === 0 && aPos) {
    floatText('冲击 · 免反击', aPos.x, aPos.y - 56, 'block');
  }

  const countered = res.trap && res.trap.killed;
  const ambushed = res.ambushKilled;
  if (!countered && !ambushed) {
    if (tPos) spawnImpact(tPos.x, tPos.y);
    if (tEl) shakeHit(tEl, fast);
    if (target.kind === 'hq') {
      if (res.hqDamage > 0 && tPos) {
        floatText(`-${res.hqDamage}`, tPos.x, tPos.y, 'hq');
        redPulse();
        shakeHud(foe);
        SFX.play('hq');
      }
    } else {
      if (res.tDamage > 0 && tPos) {
        SFX.play(res.killed ? 'kill' : 'hit');
        floatText(`-${res.tDamage}`, tPos.x, tPos.y - 12, 'dmg');
      } else if (tPos) floatText('装甲格挡', tPos.x, tPos.y - 8, 'block');
      if (res.aDamage > 0 && aPos) {
        SFX.play('hit');
        floatText(`-${res.aDamage}`, aPos.x, aPos.y - 10, 'dmg');
      }
      if (res.killed && tPos) floatText('击毁', tPos.x, tPos.y - 34, 'kill');
    }
  } else if (aPos) {
    floatText(countered ? '攻击被反制' : '伏击击杀', aPos.x, aPos.y - 46, 'block');
  }
  if (res.attackerDied && aPos) {
    const d = document.createElement('div');
    d.className = 'ash';
    d.style.left = aPos.x + 'px';
    d.style.top = aPos.y + 'px';
    el.fx.appendChild(d);
    setTimeout(() => d.remove(), 750);
  }
  if (res.veteranUp && aPos) floatText('老兵 +1/+1', aPos.x, aPos.y - 58, 'heal');
  if (res.salvageId && aPos) floatText('收缴复制', aPos.x, aPos.y - 74, 'heal');

  await pause(fast ? 280 : 420);
  render();
  UI.lock = S.turn === 'enemy';
  if (S.turn === 'player' && !S.winner) render();
  checkFinish();
}

/* ---------------- 玩家操作 ---------------- */
/* 手牌拖拽出牌：按住卡牌拖到目标位置松手即打出 */
const DRAG = {
  uid: null,
  node: null,
  startX: 0,
  startY: 0,
  lastX: null,
  pointerId: null,
  active: false,
  ghost: null,
  tip: null,
  hover: null
};
const DRAG_THRESHOLD = 6;

function dragCard() {
  if (!S || !DRAG.uid) return null;
  return S.player.hand.find((c) => c.uid === DRAG.uid) || null;
}

/* 松手位置对应的落点：阵位 / 单位 / 总部 / 战场 */
function dropInfoAt(clientX, clientY) {
  const node = document.elementFromPoint(clientX, clientY);
  if (!node) return null;
  const slot = node.closest('[data-slot]');
  const unit = node.closest('[data-unit]');
  const hq = node.closest('[data-hq]');
  const board = node.closest('#board');
  return { slot, unit, hq, board };
}

/* 这张牌落在落点上是否合法，返回可执行的落点类型 */
function dragTargetFor(card, info) {
  if (!card || !info) return null;
  const def = CARDS[card.id];
  if (!canPlayCard('player', card)) return null;

  if (def.type === 'unit') {
    if (!info.slot) return null;
    const parts = info.slot.dataset.slot.split(':');
    const key = parts[0];
    const index = Number(parts[1]);
    if (key !== 'playerSupport' || S.zones[key][index]) return null;
    return { kind: 'deploy', index, node: info.slot };
  }

  if (def.type === 'counter') {
    return info.board ? { kind: 'counter', node: info.board } : null;
  }

  if (def.type === 'order' || def.type === 'event') {
    if (def.target) {
      if (info.unit) return { kind: 'target', targetUid: info.unit.dataset.unit, node: info.unit };
      if (info.hq) return { kind: 'target', targetUid: 'hq', node: info.hq };
      if (info.board) return { kind: 'select', node: info.board };
      return null;
    }
    return info.board ? { kind: 'cast', node: info.board } : null;
  }
  return null;
}

/* 落点提示文案 */
function dragTipLabel(target) {
  if (!target) return '拖到合法位置';
  if (target.kind === 'deploy') return '松手部署';
  if (target.kind === 'counter') return '松手秘密部署';
  if (target.kind === 'cast') return '松手施放';
  if (target.kind === 'target') return '松手施放于此';
  return '松手后选择目标';
}

function setDragHover(node) {
  if (DRAG.hover === node) return;
  if (DRAG.hover) DRAG.hover.classList.remove('drop-hover');
  DRAG.hover = node || null;
  if (DRAG.hover) {
    DRAG.hover.classList.add('drop-hover');
    SFX.play('dragOver');
  }
}

function setDragTip(target) {
  if (!DRAG.tip) return;
  DRAG.tip.textContent = dragTipLabel(target);
  DRAG.tip.classList.toggle('ok', !!target);
}

/* 拖动不同类型卡牌时给战场不同的“可投放”提示 */
function dragKindClass(def) {
  if (def.type === 'unit') return 'drag-unit';
  if (def.type === 'counter') return 'drag-counter';
  if (def.target) return 'drag-target';
  return 'drag-order';
}

function startDragGhost(e) {
  const card = dragCard();
  if (!card) return;
  DRAG.active = true;
  if (DRAG.node) DRAG.node.classList.add('dragging');
  document.body.classList.add('is-dragging-card', dragKindClass(CARDS[card.id]));
  const g = document.createElement('div');
  g.className = 'drag-ghost f-' + CARDS[card.id].faction;
  g.innerHTML = cardHtml(card, { enemyHand: true }) + '<div class="drag-tip"></div>';
  el.stage.appendChild(g);
  DRAG.ghost = g;
  DRAG.tip = g.querySelector('.drag-tip');
  DRAG.lastX = null;
  setDragTip(null);
  SFX.play('dragStart');
  moveDragGhost(e.clientX, e.clientY);
}

function moveDragGhost(clientX, clientY) {
  if (!DRAG.ghost) return;
  const r = el.stage.getBoundingClientRect();
  const x = (clientX - r.left) / stageScale;
  const y = (clientY - r.top) / stageScale;
  const dx = DRAG.lastX === null ? 0 : clientX - DRAG.lastX;
  DRAG.lastX = clientX;
  /* 依据横向速度轻微侧倾，手感更接近真实纸牌 */
  const tilt = Math.max(-9, Math.min(9, -2 + dx * 0.7));
  DRAG.ghost.style.left = x + 'px';
  DRAG.ghost.style.top = y + 'px';
  DRAG.ghost.style.transform = `translate(-50%, -54%) scale(1.06) rotate(${tilt}deg)`;
}

/* 松手位置的水波纹：金色成功 / 红色失败 */
function spawnDropRing(clientX, clientY, ok) {
  if (!el.fx) return;
  const r = el.stage.getBoundingClientRect();
  const d = document.createElement('div');
  d.className = 'drop-ring ' + (ok ? 'ok' : 'bad');
  d.style.left = (clientX - r.left) / stageScale + 'px';
  d.style.top = (clientY - r.top) / stageScale + 'px';
  el.fx.appendChild(d);
  setTimeout(() => d.remove(), 620);
}

/* 无效拖拽：原卡抖动 + 红框，明确“这张牌没打出去” */
function rejectDragCard(node) {
  if (!node) return;
  const card = node.querySelector('.card');
  node.classList.add('drop-reject');
  setTimeout(() => node.classList.remove('drop-reject'), 340);
  if (!card || !card.animate) return;
  card.animate(
    [
      { transform: 'translateX(0)' },
      { transform: 'translateX(-7px)' },
      { transform: 'translateX(6px)' },
      { transform: 'translateX(-3px)' },
      { transform: 'translateX(0)' }
    ],
    { duration: 260, easing: 'ease-out' }
  );
}

function cleanupDrag() {
  document.removeEventListener('pointermove', onHandPointerMove);
  document.removeEventListener('pointerup', onHandPointerUp);
  document.removeEventListener('pointercancel', onHandPointerCancel);
  setDragHover(null);
  if (DRAG.ghost) { DRAG.ghost.remove(); DRAG.ghost = null; }
  if (DRAG.node) DRAG.node.classList.remove('dragging');
  document.body.classList.remove('is-dragging-card', 'drag-unit', 'drag-counter', 'drag-target', 'drag-order');
  DRAG.uid = null;
  DRAG.node = null;
  DRAG.tip = null;
  DRAG.lastX = null;
  DRAG.active = false;
  DRAG.pointerId = null;
}

function onHandPointerDown(e) {
  if (e.button !== undefined && e.button !== 0) return;
  const node = e.target.closest('.hand-card');
  if (!node) return;
  if (!S || UI.lock || S.winner || S.turn !== 'player') return;
  DRAG.uid = node.dataset.uid;
  DRAG.node = node;
  DRAG.startX = e.clientX;
  DRAG.startY = e.clientY;
  DRAG.pointerId = e.pointerId;
  DRAG.active = false;
  document.addEventListener('pointermove', onHandPointerMove);
  document.addEventListener('pointerup', onHandPointerUp);
  document.addEventListener('pointercancel', onHandPointerCancel);
}

function onHandPointerMove(e) {
  if (!DRAG.uid) return;
  if (!DRAG.active) {
    const dist = Math.abs(e.clientX - DRAG.startX) + Math.abs(e.clientY - DRAG.startY);
    if (dist < DRAG_THRESHOLD) return;
    startDragGhost(e);
  }
  moveDragGhost(e.clientX, e.clientY);
  const card = dragCard();
  const target = dragTargetFor(card, dropInfoAt(e.clientX, e.clientY));
  setDragHover(target ? target.node : null);
  setDragTip(target);
}

function onHandPointerUp(e) {
  if (!DRAG.uid) return;
  const uid = DRAG.uid;
  const wasDrag = DRAG.active;
  const node = DRAG.node;
  const card = dragCard();
  let target = null;
  if (wasDrag && card) target = dragTargetFor(card, dropInfoAt(e.clientX, e.clientY));
  cleanupDrag();

  /* 没拖动 = 普通点击，保留原有的“选中 → 再点目标”流程 */
  if (!wasDrag) { onHandClick(uid); return; }
  if (!card) return;

  spawnDropRing(e.clientX, e.clientY, !!target);

  if (!target) {
    SFX.play('deny');
    rejectDragCard(node);
    const def = CARDS[card.id];
    if (!canPlayCard('player', card)) {
      SFX.play('alert');
      if (def.type === 'unit' && freeSupportSlots('player').length === 0) flashHint('支援线已满，无法部署更多单位');
      else flashHint('指挥点不足，或没有合法目标');
    } else if (def.type === 'unit') flashHint('把单位拖到<b>我方支援线</b>的空位才能部署');
    else if (def.target) flashHint('把战术卡拖到<b>高亮目标</b>上才能施放');
    else flashHint('把卡牌拖到<b>战场</b>上才能打出');
    return;
  }

  SFX.play('dragDrop');
  if (target.kind === 'deploy') {
    UI.handSel = uid;
    onSlotClick('playerSupport', target.index);
  } else if (target.kind === 'counter') {
    playerPlayCounter(uid);
  } else if (target.kind === 'cast') {
    playerCastOrder(uid, null);
  } else if (target.kind === 'target') {
    playerCastOrder(uid, target.targetUid);
  } else if (target.kind === 'select') {
    UI.handSel = uid;
    UI.unitSel = null;
    render();
    flashHint('点击<b>高亮目标</b>施放战术');
  }
}

function onHandPointerCancel() {
  cleanupDrag();
}

function onHandClick(handUid) {
  if (!S || UI.lock || S.winner || S.turn !== 'player') return;
  const card = S.player.hand.find((c) => c.uid === handUid);
  if (!card) return;
  const def = CARDS[card.id];

  if (UI.handSel === handUid) {
    if (def.type === 'counter') {
      playerPlayCounter(handUid);
      return;
    }
    if ((def.type === 'order' || def.type === 'event') && !def.target) {
      playerCastOrder(handUid, null);
    } else {
      UI.handSel = null;
      SFX.play('click');
      render();
    }
    return;
  }

  if (!canPlayCard('player', card)) {
    if (def.type === 'unit' && freeSupportSlots('player').length === 0) {
      flashHint('支援线已满，无法部署更多单位');
    } else {
      flashHint('指挥点不足，或没有合法目标');
    }
    SFX.play('click');
    return;
  }

  UI.handSel = handUid;
  UI.unitSel = null;
  SFX.play('click');
  render();
}

async function playerCastOrder(handUid, targetUid) {
  if (Online.active) {
    UI.handSel = null; UI.unitSel = null; SFX.play('order');
    render();
    submitIntent({ kind: 'order', handUid, targetUid: targetUid || null });
    return;
  }
  const before = S.player.hand.find((c) => c.uid === handUid);
  const bondDmg = before ? bondUnmet('player', CARDS[before.id]) : false;
  const res = castOrder('player', handUid, targetUid);
  if (!res) return;
  UI.lock = true;
  UI.handSel = null;
  UI.unitSel = null;
  render();
  SFX.play('order');
  animateOrderFx(res);
  await pause(560);
  render();
  UI.lock = false;
  if (bondDmg) flashHint('协力未满足：总部受到士气伤害');
  if (!S.winner) render();
  checkFinish();
}

async function playerPlayCounter(handUid) {
  if (Online.active) {
    UI.handSel = null; UI.unitSel = null; SFX.play('trap');
    render();
    submitIntent({ kind: 'counter', handUid });
    return;
  }
  const before = S.player.hand.find((c) => c.uid === handUid);
  const bondDmg = before ? bondUnmet('player', CARDS[before.id]) : false;
  const def = playCounter('player', handUid);
  if (!def) {
    flashHint('反制区已满或指挥点不足');
    SFX.play('click');
    return;
  }
  UI.handSel = null;
  UI.unitSel = null;
  SFX.play('trap');
  render();
  floatText('反制已部署', 640, 628, 'heal');
  await pause(420);
  render();
  if (bondDmg) flashHint('协力未满足：总部受到士气伤害');
}

function onSlotClick(key, index) {
  if (!S || UI.lock || S.winner || S.turn !== 'player') return;
  if (S.zones[key][index]) return;

  if (UI.handSel) {
    if (key !== 'playerSupport') return;
    const card = S.player.hand.find((c) => c.uid === UI.handSel);
    if (!card || CARDS[card.id].type !== 'unit') return;
    if (!canPlayCard('player', card)) {
      flashHint('无法在此部署单位');
      return;
    }
    if (Online.active) {
      const handUid = UI.handSel;
      UI.handSel = null; SFX.play('deploy');
      submitIntent({ kind: 'deploy', handUid, slot: index });
      return;
    }
    const u = deployUnit('player', UI.handSel, index);
    if (!u) return;
    const bondDmg = bondUnmet('player', CARDS[u.id]);
    UI.handSel = null;
    SFX.play('deploy');
    render();
    spawnDeployFX(key, index);
    animateDeploy(u.uid);
    if (bondDmg) flashHint('协力未满足：总部受到士气伤害');
    return;
  }

  if (UI.unitSel) {
    if (key !== 'playerFront') return;
    const u = findUnitByUid(UI.unitSel);
    if (frontControl() === 'enemy') {
      flashHint('敌方控制前线，我方地面单位无法推进');
      return;
    }
    if (u && S.player.k < opOf(u)) {
      flashHint(`行动花费不足：推进需要 ${opOf(u)} 点指挥点`);
      return;
    }
    const uid = UI.unitSel;
    if (Online.active) {
      UI.unitSel = null; SFX.play('advance');
      submitIntent({ kind: 'advance', unitUid: uid, slot: index });
      return;
    }
    const from = unitCenterOf(uid);
    const moved = advanceUnitTo(uid, index);
    if (!moved) {
      flashHint('该单位本回合无法推进');
      return;
    }
    UI.unitSel = null;
    SFX.play('advance');
    render();
    spawnDeployFX(key, index);
    animateAdvance(uid, from);
  }
}

function onUnitClick(uid) {
  if (!S || UI.lock || S.winner || S.turn !== 'player') return;
  const u = findUnitByUid(uid);
  if (!u) return;

  if (UI.handSel) {
    const card = S.player.hand.find((c) => c.uid === UI.handSel);
    if (!card) return;
    const def = CARDS[card.id];
    if (def.type === 'order' && def.target) {
      const valid = validOrderTargets('player', def).some((x) => x.uid === uid);
      if (valid) {
        playerCastOrder(UI.handSel, uid);
        return;
      }
    }
    flashHint('该单位不是这张战术卡的合法目标');
    return;
  }

  if (UI.unitSel) {
    if (uid === UI.unitSel) {
      UI.unitSel = null;
      render();
      return;
    }
    const a = findUnitByUid(UI.unitSel);
    if (!a) { UI.unitSel = null; render(); return; }

    if (u.owner !== a.owner) {
      if (S.player.k < opOf(a)) {
        flashHint(`行动花费不足：攻击需要 ${opOf(a)} 点指挥点`);
        return;
      }
      const t = attackTargets(a).find((x) => x.kind === 'unit' && x.uid === uid);
      if (t) {
        performAttack(a.uid, t, false);
        return;
      }
      flashHint('目标不在攻击范围内');
      return;
    }

    if (u.owner === 'player' && u.attacksLeft > 0) {
      UI.unitSel = uid;
      SFX.play('click');
      render();
    } else if (u.owner === 'player') {
      flashHint('该单位本回合已经行动');
    }
    return;
  }

  if (u.owner === 'player') {
    if (u.attacksLeft > 0) {
      UI.unitSel = uid;
      SFX.play('click');
      render();
    } else {
      flashHint('该单位本回合已经行动');
    }
  } else {
    flashHint('先点击我方就绪的单位，再选择攻击目标');
  }
}

function onHqClick(side) {
  if (!S || UI.lock || S.winner || S.turn !== 'player' || side !== 'enemy') return;
  if (UI.handSel) {
    const card = S.player.hand.find((c) => c.uid === UI.handSel);
    if (card) {
      const def = CARDS[card.id];
      if (def.type === 'order' && def.target === 'any' && canPlayCard('player', card)) {
        playerCastOrder(UI.handSel, 'hq');
        return;
      }
    }
    flashHint('这张卡的效果不能指定敌方总部');
    return;
  }
  if (!UI.unitSel) return;
  const a = findUnitByUid(UI.unitSel);
  if (!a) return;
  if (S.player.k < opOf(a)) {
    flashHint(`行动花费不足：攻击需要 ${opOf(a)} 点指挥点`);
    return;
  }
  const t = attackTargets(a).find((x) => x.kind === 'hq');
  if (!t) {
    flashHint('前线单位才能攻击总部；总部紧邻的守卫会挡住攻击（炮兵/轰炸机除外）');
    return;
  }
  performAttack(a.uid, t, false);
}

/* ---------------- AI 回合 ---------------- */
async function aiTurn() {
  if (Online.active) return;
  if (!S || S.winner) return;
  UI.lock = true;
  UI.handSel = null;
  UI.unitSel = null;
  render();
  await pause(650);

  for (let i = 0; i < 10; i++) {
    if (S.winner) break;
    const pick = aiPickPlay();
    if (!pick) break;

    if (pick.def.type === 'counter') {
      const def = playCounter('enemy', pick.card.uid);
      if (!def) break;
      render();
      SFX.play('trap');
    } else if (pick.def.type === 'unit') {
      const slot = freeSupportSlots('enemy')[0];
      if (typeof slot !== 'number') break;
      const u = deployUnit('enemy', pick.card.uid, slot);
      if (!u) break;
      render();
      spawnDeployFX('enemySupport', slot);
      SFX.play('deploy');
      animateDeploy(u.uid);
    } else {
      let targetUid = null;
      if (pick.def.target) targetUid = aiChooseOrderTarget('enemy', pick.def);
      const res = castOrder('enemy', pick.card.uid, targetUid);
      if (!res) break;
      render();
      SFX.play('order');
      animateOrderFx(res);
    }
    await pause(480);
  }

  if (!S.winner) {
    await aiAdvance();
    render();
    await pause(160);
  }
  if (!S.winner) await aiCombat();

  if (S.winner) {
    UI.lock = true;
    checkFinish();
    return;
  }

  beginSideTurn('player');
  UI.lock = false;
  render();
  showBanner('player');
  SFX.play('turn');
  checkFinish();
}

async function aiCombat() {
  for (let i = 0; i < 16; i++) {
    if (S.winner) return;
    const attacker = unitsOf('enemy').find((u) => u.attacksLeft > 0 && u.atk > 0 && S.enemy.k >= opOf(u));
    if (!attacker) return;
    const t = aiChooseTarget(attacker);
    if (!t) {
      attacker.attacksLeft = 0;
      attacker.ready = false;
      continue;
    }
    await performAttack(attacker.uid, t, true);
    render();
    await pause(240);
  }
}

async function aiAdvance() {
  if (frontControl() === 'player') return;
  const ready = supportUnitsOf('enemy')
    .filter((u) => (u.attacksLeft > 0 || UNIT_TYPES[CARDS[u.id].ut].moveAndAttack) && S.enemy.k >= opOf(u))
    .sort((a, b) => b.atk - a.atk);
  const steps = [];
  for (const u of ready) {
    if (steps.length >= 2) break;
    const from = unitCenterOf(u.uid);
    if (advanceUnitTo(u.uid, null)) steps.push({ uid: u.uid, from });
  }
  if (!steps.length) {
    render();
    return;
  }
  render();
  steps.forEach((s, i) => {
    setTimeout(() => {
      animateAdvance(s.uid, s.from, true);
      SFX.play('advance');
    }, i * 220);
  });
  await pause(340 + steps.length * 220);
}

/* ---------------- 卡组存储（多套自定义卡组） ---------------- */
const DECK_STORE_KEY = 'k2_decks_v3';
const LEGACY_DECK_KEY = 'sf_decks_v2';
/* ---------------- 收藏与军需（抽卡补给站） ---------------- */
const COLLECTION_KEY = 'k2_collection';   /* { cardId: 拥有数量 } */
const WALLET_KEY = 'k2_wallet';           /* { credits: number, freePack: boolean } */
const GACHA = {
  WALLET_START: 600,   /* 新账号起步军需 */
  PACK_COST: 120,      /* 单包价格 */
  PACK_CARDS: 5,       /* 每包张数 */
  AWARD: { aiWin: 30, onlineWin: 40, onlineLoss: 10 }
};
const deckEdit = { deckId: null, name: '', main: 'ussr', ally: null, ids: [], dirty: false };
let deckFilter = 'all';   // all / unit / order / counter
let deckShowMissing = false;  // 卡池是否灰显未拥有的卡（便于浏览缺口、一键去补给站）
let deckQuery = '';
let deckCostFilter = 'all'; // all / 0-1 / 2 / 3 / 4 / 5 / 6+
let deckSetFilter = 'all';
let deckSortMode = 'default';
let deckSearchTimer = 0;
let deckMsg = '';
let deckMsgTimer = null;

const factionLabel = (main, ally) =>
  (FACTIONS[main] ? FACTIONS[main].name : main)
  + (ally && FACTIONS[ally] ? ' · ' + FACTIONS[ally].name : '');

const blankStore = () => ({ seq: 0, active: null, decks: [] });

/* 没填名字时的默认卡组名，新建/迁移/保存三条路径共用同一模板 */
const defaultDeckName = (main, ally) => factionLabel(main, ally) + ' 卡组';

function normalizeDeck(raw, id) {
  if (!raw || !FACTIONS[raw.main]) return null;
  const main = raw.main;
  const ally = raw.ally && FACTIONS[raw.ally] && raw.ally !== main ? raw.ally : null;
  const ids = (Array.isArray(raw.ids) ? raw.ids : []).filter((x) => CARDS[x]);
  return {
    id: String(id),
    name: String(raw.name || defaultDeckName(main, ally)).slice(0, 24),
    main, ally, ids
  };
}

/* v2 存储按「主国__盟国」存单套卡组，迁移成命名卡组 */
function migrateLegacy(map) {
  const out = [];
  let i = 0;
  for (const key of Object.keys(map || {})) {
    const ids = map[key];
    if (!Array.isArray(ids)) continue;
    const parts = key.split('__');
    const main = parts[0];
    const ally = parts[1] && parts[1] !== 'solo' ? parts[1] : null;
    if (!FACTIONS[main]) continue;
    i += 1;
    out.push({ id: 'm' + i, name: defaultDeckName(main, ally), main, ally, ids: ids.filter((x) => CARDS[x]) });
  }
  return out;
}

function readDeckStore() {
  let raw = null;
  try { raw = window.localStorage.getItem(accountKey(DECK_STORE_KEY)); } catch (e) { return blankStore(); }
  if (raw) {
    let obj = null;
    try { obj = JSON.parse(raw); } catch (e) { obj = null; }
    if (obj && typeof obj === 'object') {
      let seq = Number(obj.seq) || 0;
      const decks = (Array.isArray(obj.decks) ? obj.decks : [])
        .map((d) => normalizeDeck(d, d && d.id ? String(d.id) : 'd' + (++seq)))
        .filter(Boolean);
      const store = { seq: Math.max(seq, Number(obj.seq) || 0), active: obj.active || null, decks };
      if (!decks.some((d) => d.id === store.active)) store.active = decks.length ? decks[0].id : null;
      return store;
    }
  }
  if (typeof Auth !== 'undefined' && Auth.isLoggedIn()) {
    return blankStore();
  }
  let legacy = {};
  try {
    const l = window.localStorage.getItem(LEGACY_DECK_KEY);
    legacy = l ? JSON.parse(l) : {};
  } catch (e) { legacy = {}; }
  const decks = migrateLegacy(legacy);
  return { seq: decks.length, active: decks.length ? decks[0].id : null, decks };
}

function writeDeckStore(store) {
  try {
    window.localStorage.setItem(accountKey(DECK_STORE_KEY), JSON.stringify(store));
    queueAccountSave();
    return true;
  } catch (e) {
    flashDeckMsg('本地存储不可用，卡组未能保存');
    return false;
  }
}

/* ---------------- 账号存档：本地缓存 + 服务端同步 ---------------- */
function readAccountJSON(key) {
  try {
    const raw = window.localStorage.getItem(accountKey(key));
    if (!raw) return null;
    const obj = JSON.parse(raw);
    return obj && typeof obj === 'object' ? obj : null;
  } catch (e) { return null; }
}

function buildAccountSave() {
  return {
    v: 1,
    decks: readAccountJSON(DECK_STORE_KEY),
    stats: readAccountJSON(STATS_KEY),
    prefs: readAccountJSON(PREFS_KEY),
    /* 在线战绩由服务端 onEnd 写入；回传本地副本避免被 PUT 全量覆盖丢失 */
    online: readAccountJSON(ONLINE_SAVE_KEY),
    collection: readAccountJSON(COLLECTION_KEY),
    wallet: readAccountJSON(WALLET_KEY),
    savedAt: Date.now()
  };
}

function queueAccountSave() {
  if (typeof Auth === 'undefined' || !Auth.isLoggedIn()) return;
  try { Auth.scheduleSave(buildAccountSave()); } catch (e) { /* 同步失败不影响本地保存 */ }
}

function writeAccountRaw(base, value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    window.localStorage.setItem(accountKey(base), JSON.stringify(value));
    return true;
  } catch (e) { return false; }
}

/* 登录后优先载入服务端存档；成功返回 true */
function applyAccountSave(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
  let applied = false;
  if (writeAccountRaw(DECK_STORE_KEY, payload.decks)) applied = true;
  if (writeAccountRaw(STATS_KEY, payload.stats)) applied = true;
  if (writeAccountRaw(PREFS_KEY, payload.prefs)) applied = true;
  if (payload.online && typeof payload.online === 'object') writeAccountRaw(ONLINE_SAVE_KEY, payload.online);
  if (payload.collection && typeof payload.collection === 'object') writeAccountRaw(COLLECTION_KEY, payload.collection);
  if (payload.wallet && typeof payload.wallet === 'object') writeAccountRaw(WALLET_KEY, payload.wallet);
  return applied;
}

/* 账号还没有云存档时，把当前游客进度复制到账号命名空间 */
function seedAccountFromGuest() {
  let copied = false;
  [DECK_STORE_KEY, STATS_KEY, PREFS_KEY, COLLECTION_KEY, WALLET_KEY].forEach((base) => {
    try {
      const raw = window.localStorage.getItem(base);
      if (raw) {
        window.localStorage.setItem(accountKey(base), raw);
        copied = true;
      }
    } catch (e) { /* 忽略 */ }
  });
  return copied;
}

/* ---------------- 收藏 / 军需 读写 ---------------- */
function readCollection() {
  const c = readAccountJSON(COLLECTION_KEY);
  return c && typeof c === 'object' ? c : {};
}
function writeCollection(c) {
  try {
    window.localStorage.setItem(accountKey(COLLECTION_KEY), JSON.stringify(c && typeof c === 'object' ? c : {}));
    queueAccountSave();
    return true;
  } catch (e) { return false; }
}
function readWallet() {
  const w = readAccountJSON(WALLET_KEY);
  if (!w || typeof w !== 'object') return { credits: 0, freePack: false };
  return { credits: Math.max(0, Math.round(Number(w.credits) || 0)), freePack: !!w.freePack };
}
function writeWallet(w) {
  try {
    const obj = { credits: Math.max(0, Math.round(Number(w && w.credits) || 0)), freePack: !!(w && w.freePack) };
    window.localStorage.setItem(accountKey(WALLET_KEY), JSON.stringify(obj));
    queueAccountSave();
    return true;
  } catch (e) { return false; }
}
function ownedCount(id) { return readCollection()[id] || 0; }
/* 已拥有与同名上限取小，作为构筑可放张数 */
function ownedCap(id) { return DeckLogic.gacha.usableCopies(CARDS[id], readCollection()); }
/* 收藏感知的自动组卡：只用已拥有卡，凑不满 40 张则返回不完整草稿 */
function autoDeckOwned(main, ally) {
  return DeckLogic.fillDeck({
    cards: CARD_IDS.map((id) => CARDS[id]),
    ids: [], main, ally, capFor: ownedCap, size: DECK_SIZE, allyLimit: ALLY_LIMIT
  });
}
/* 首次进入/登录后确保收藏与军需已初始化；老账号迁移补授现有卡组的卡至上限 */
function ensureGachaInit() {
  if (!readAccountJSON(WALLET_KEY)) writeWallet({ credits: GACHA.WALLET_START, freePack: true });
  if (!readAccountJSON(COLLECTION_KEY)) {
    const coll = {};
    try {
      const decks = readDeckStore().decks || [];
      for (const d of decks) for (const id of (d.ids || [])) {
        if (!CARDS[id]) continue;
        coll[id] = Math.max(coll[id] || 0, copyLimit(id));
      }
    } catch (e) { /* 忽略 */ }
    writeCollection(coll);
  }
}
/* 发军需：胜利/安慰奖励，写入钱包并供结算面板展示 */
function awardWallet(kind) {
  const amt = GACHA.AWARD[kind] || 0;
  if (!amt) return 0;
  const w = readWallet();
  writeWallet({ credits: w.credits + amt, freePack: w.freePack });
  UI.lastAward = amt;
  return amt;
}
/* 往结算面板的 stats 区追加一枚“+N 军需” */
function appendAwardChip(amt) {
  if (!amt) return;
  const st = document.getElementById('resultStats');
  if (st) st.insertAdjacentHTML('beforeend', `<div class="rs award"><b>+${amt}</b><span>军需</span></div>`);
}

/* ---------------- 补给站（抽卡）界面 ---------------- */
let gachaRevealTimer = 0;

function renderWalletChip() {
  const chip = document.getElementById('titleWallet');
  if (!chip) return;
  const w = readWallet();
  chip.textContent = '军需 ' + w.credits;
  chip.classList.toggle('hidden', !w.credits);
}

function gachaFactionOptions() {
  return (typeof ALL_FACTIONS !== 'undefined' ? ALL_FACTIONS : FACTION_ORDER.slice());
}

function initGachaNationOptions() {
  const sel = el.gachaNation;
  if (!sel || sel.options.length > 1) return;
  const optAll = document.createElement('option');
  optAll.value = 'all'; optAll.textContent = '全部国家';
  sel.appendChild(optAll);
  gachaFactionOptions().forEach((f) => {
    const o = document.createElement('option');
    o.value = f; o.textContent = FACTIONS[f] ? FACTIONS[f].name : f;
    sel.appendChild(o);
  });
  const ad = activeDeck();
  sel.value = ad && ad.main ? ad.main : 'all';
}

function gachaNations() {
  const v = el.gachaNation ? el.gachaNation.value : 'all';
  return v === 'all' ? null : [v];
}

function renderGachaWallet() {
  if (!el.gachaWallet) return;
  const w = readWallet();
  el.gachaWallet.innerHTML = `<span class="gw-num">${w.credits}</span><span class="gw-label">军需</span>`;
  if (el.gachaCost) {
    el.gachaCost.innerHTML = w.freePack
      ? `<b class="free">首包免费</b>：每包 ${GACHA.PACK_CARDS} 张 · 保底至少 1 张限定+`
      : `每包 <b>${GACHA.PACK_COST}</b> 军需 · ${GACHA.PACK_CARDS} 张 · 保底至少 1 张限定+`;
  }
  const open = document.getElementById('gachaOpen');
  const open5 = document.getElementById('gachaOpen5');
  if (open) { open.disabled = !(w.freePack || w.credits >= GACHA.PACK_COST); open.textContent = w.freePack ? '免费领取首包' : '开一包'; }
  if (open5) { open5.disabled = (w.credits + (w.freePack ? GACHA.PACK_COST : 0)) < GACHA.PACK_COST * 5; }
}

function collectionRarityCounts() {
  const c = readCollection();
  const out = { standard: 0, limited: 0, special: 0, elite: 0, unique: 0 };
  for (const id in c) { const r = CARDS[id] && CARDS[id].rarity; if (r) { out[r] += 1; out.unique += 1; } }
  return out;
}

function renderGachaSummary() {
  if (!el.gachaSummary) return;
  const rc = collectionRarityCounts();
  const total = (typeof CARD_IDS !== 'undefined' ? CARD_IDS.length : 0);
  el.gachaSummary.innerHTML = `<span class="gs-title">收藏进度</span>`
    + RARITY_ORDER.map((r) => `<span class="gs-rar r-${r}">${RARITIES[r].label}<b>${rc[r]}</b></span>`).join('')
    + `<span class="gs-uniq">已收集 <b>${rc.unique}</b>/${total} 种</span>`;
}

/* 概率公示：直接读取 GachaLogic 权重，保证文案与实际抽取一致 */
function renderGachaOdds() {
  if (!el.gachaOdds) return;
  const w = DeckLogic.gacha.RARITY_WEIGHTS;
  const dv = DeckLogic.gacha.DECOMPOSE_VALUE;
  el.gachaOdds.innerHTML = `<span class="od-head">开包概率（每包 ${GACHA.PACK_CARDS} 张，整包保底至少 1 张限定+）</span>`
    + RARITY_ORDER.map((r) => `<span class="od r-${r}"><b>${RARITIES[r].label}</b>${Math.round((w[r] || 0) * 100)}%<i>重复分解 ${dv[r]} 军需</i></span>`).join('');
}

function toggleGachaOdds() {
  if (!el.gachaOdds) return;
  renderGachaOdds();
  const show = el.gachaOdds.classList.contains('hidden');
  el.gachaOdds.classList.toggle('hidden', !show);
  if (el.gachaOddsBtn) el.gachaOddsBtn.classList.toggle('on', show);
  SFX.play('click');
}

function gachaCardFace(item) {
  const def = CARDS[item.id];
  if (!def) return '';
  return `<div class="gr-card r-${def.rarity}${item.dupe ? ' dupe' : ''}">`
    + `<div class="gr-cover"></div>`
    + `<div class="gr-inner">`
    + `<div class="gr-art">${cardArt(def)}</div>`
    + `<div class="gr-cost">${def.cost}</div>`
    + `<div class="gr-name">${escAttr(def.name)}</div>`
    + `<div class="gr-rar">${RARITIES[def.rarity].label}</div>`
    + (item.dupe ? '<div class="gr-dupe">重复 · 已分解</div>' : '')
    + `</div></div>`;
}

function recordGachaRecent(pulled) {
  try {
    let list = [];
    try { list = JSON.parse(window.localStorage.getItem(accountKey('k2_gacha_recent')) || '[]'); } catch (e) { list = []; }
    list = pulled.concat(Array.isArray(list) ? list : []).slice(0, 15);
    window.localStorage.setItem(accountKey('k2_gacha_recent'), JSON.stringify(list));
  } catch (e) { /* 忽略 */ }
}

function renderGachaRecent() {
  if (!el.gachaRecent) return;
  let list = [];
  try { list = JSON.parse(window.localStorage.getItem(accountKey('k2_gacha_recent')) || '[]'); } catch (e) { list = []; }
  if (!Array.isArray(list) || !list.length) { el.gachaRecent.innerHTML = ''; return; }
  el.gachaRecent.innerHTML = '<div class="grc-title">最近抽取</div><div class="grc-row">'
    + list.map((it) => {
      const d = CARDS[it.id]; if (!d) return '';
      return `<span class="grc-chip r-${d.rarity}${it.dupe ? ' dupe' : ''}" title="${escAttr(d.name)}">${escAttr(d.name)}</span>`;
    }).join('') + '</div>';
}

function renderGachaReveal(items, stats) {
  if (!el.gachaReveal) return;
  if (gachaRevealTimer) { clearTimeout(gachaRevealTimer); gachaRevealTimer = 0; }
  renderGachaMsg(null);
  el.gachaReveal.innerHTML = items.map((it) => gachaCardFace(it)).join('');
  const cards = Array.from(el.gachaReveal.querySelectorAll('.gr-card'));
  const fast = UI.tempo >= 2;
  /* 揭示节奏按稀有度分级：普通快、限定/特殊/精英逐张慢下来并加强调 */
  const delay = { standard: fast ? 45 : 110, limited: fast ? 75 : 180, special: fast ? 120 : 320, elite: fast ? 160 : 480 };
  let i = 0;
  const finish = () => {
    gachaRevealTimer = 0;
    renderGachaMsg(stats);
  };
  const step = () => {
    if (i >= cards.length) { finish(); return; }
    const node = cards[i];
    const rar = (items[i] && items[i].rarity) || 'standard';
    node.classList.add('revealed');
    if (rar === 'special' || rar === 'elite') { node.classList.add('hit'); SFX.play('matched'); }
    else SFX.play('deal');
    i += 1;
    gachaRevealTimer = setTimeout(step, delay[rar] || delay.standard);
  };
  if (!cards.length) finish(); else step();
}

/* 开包小结：揭示完成后以分格卡片展示统计（null 则清空隐藏） */
function renderGachaMsg(stats) {
  if (!el.gachaMsg) return;
  el.gachaMsg.classList.add('hidden');
  el.gachaMsg.innerHTML = '';
  if (!stats) return;
  const cells = [];
  cells.push(`<div class="gm-cell total"><b>${stats.total}</b><span>开出</span></div>`);
  cells.push(`<div class="gm-cell new"><b>${stats.newUniq}</b><span>新卡</span></div>`);
  if (stats.dupes) cells.push(`<div class="gm-cell dupe"><b>${stats.dupes}</b><span>重复</span></div>`);
  if (stats.refund > 0) cells.push(`<div class="gm-cell gold"><b>+${stats.refund}</b><span>分解回军需</span></div>`);
  if (stats.topRar && stats.topRar !== 'standard') {
    cells.push(`<div class="gm-cell rar r-${stats.topRar}"><b>${RARITIES[stats.topRar].label}</b><span>最高稀有度</span></div>`);
  }
  el.gachaMsg.innerHTML = `<div class="gm-row">${cells.join('')}</div>`;
  el.gachaMsg.classList.remove('hidden');
}

function doPull(times) {
  times = Math.max(1, (times | 0));
  const w = readWallet();
  let free = w.freePack, credits = w.credits, affords = 0;
  for (let i = 0; i < times; i++) {
    if (free) { free = false; affords++; continue; }
    if (credits >= GACHA.PACK_COST) { credits -= GACHA.PACK_COST; affords++; }
    else break;
  }
  if (!affords) { flashHint('军需不足，先在对战中获胜积攒'); renderGachaWallet(); return; }
  const poolCards = CARD_IDS.map((id) => CARDS[id]);
  const nations = gachaNations();
  let collection = readCollection();
  const revealed = [];
  let refund = 0;
  for (let i = 0; i < affords; i++) {
    const res = DeckLogic.gacha.pullPack(poolCards, { count: GACHA.PACK_CARDS, nations, collection });
    collection = res.collection;
    refund += res.refund;
    for (const c of res.cards) revealed.push(c);
  }
  credits += refund;
  writeCollection(collection);
  writeWallet({ credits, freePack: free });
  recordGachaRecent(revealed);
  const newUniq = revealed.filter((r) => !r.dupe).length;
  const topRar = revealed.reduce((acc, r) =>
    (acc && RARITY_ORDER.indexOf(acc) >= RARITY_ORDER.indexOf(r.rarity)) ? acc : r.rarity, null);
  const stats = { total: revealed.length, newUniq, dupes: revealed.length - newUniq, refund, topRar };
  renderGachaReveal(revealed, stats);
  renderGachaWallet();
  renderGachaSummary();
  renderGachaRecent();
  renderWalletChip();
}

function openGacha() {
  forceCloseDialog();
  ensureGachaInit();
  initGachaNationOptions();
  renderGachaWallet();
  renderGachaSummary();
  renderGachaRecent();
  if (el.gachaReveal) el.gachaReveal.innerHTML = '';
  renderGachaMsg(null);
  if (el.gachaOdds) { el.gachaOdds.classList.add('hidden'); if (el.gachaOddsBtn) el.gachaOddsBtn.classList.remove('on'); }
  if (el.gacha) el.gacha.classList.remove('hidden');
  SFX.play('click');
}

function closeGacha() {
  if (gachaRevealTimer) { clearTimeout(gachaRevealTimer); gachaRevealTimer = 0; }
  if (el.gacha) el.gacha.classList.add('hidden');
  renderWalletChip();
  SFX.play('click');
}

/* 从卡组构筑点击未拥有卡 → 收起构筑面板、打开补给站并定位到该卡国家 */
function gotoGachaFor(id) {
  const def = CARDS[id];
  if (el.deckScreen) el.deckScreen.classList.add('hidden');
  openGacha();
  if (def && el.gachaNation) {
    el.gachaNation.value = def.faction;
    if (el.gachaNation.value !== def.faction) el.gachaNation.value = 'all';
    renderGachaWallet();
  }
  flashHint('前往补给站抽取「' + (def ? def.name : '该卡') + '」');
}

function findDeck(id) {
  if (!id) return null;
  return readDeckStore().decks.find((d) => d.id === id) || null;
}

function activeDeck() {
  const s = readDeckStore();
  return s.active ? s.decks.find((d) => d.id === s.active) || null : null;
}

function deckFor(main, ally) {
  return readDeckStore().decks.find((d) => d.main === main && (d.ally || null) === (ally || null)) || null;
}

/* 把当前编辑器内容写回卡组：没有 deckId 就新建一套 */
function commitDeck(name) {
  const s = readDeckStore();
  let deck = s.decks.find((d) => d.id === deckEdit.deckId);
  if (deck) {
    deck.main = deckEdit.main;
    deck.ally = deckEdit.ally;
    deck.ids = deckEdit.ids.slice();
    if (name) deck.name = name;
  } else {
    s.seq = (Number(s.seq) || 0) + 1;
    deck = {
      id: 'd' + s.seq,
      name: String(name || defaultDeckName(deckEdit.main, deckEdit.ally)).slice(0, 24),
      main: deckEdit.main, ally: deckEdit.ally, ids: deckEdit.ids.slice()
    };
    s.decks.push(deck);
  }
  if (!s.active) s.active = deck.id;
  if (!writeDeckStore(s)) return null;
  deckEdit.deckId = deck.id;
  deckEdit.dirty = false;
  return deck;
}

function removeDeck(id) {
  const s = readDeckStore();
  s.decks = s.decks.filter((d) => d.id !== id);
  if (s.active === id) s.active = s.decks.length ? s.decks[0].id : null;
  writeDeckStore(s);
}

function setActiveDeck(id) {
  const s = readDeckStore();
  if (!s.decks.some((d) => d.id === id)) return null;
  s.active = id;
  writeDeckStore(s);
  return s.decks.find((d) => d.id === id);
}

/* 把卡组载入编辑器 */
function loadDeckIntoEditor(deck) {
  deckEdit.deckId = deck.id;
  deckEdit.main = deck.main;
  deckEdit.ally = deck.ally;
  deckEdit.ids = deck.ids.slice(0, DECK_SIZE * 2);
  deckEdit.dirty = false;
  deckMsg = '';
}

/* ---------------- 卡组构筑界面 ---------------- */
function deckFactions() {
  return [deckEdit.main, deckEdit.ally].filter(Boolean);
}

function deckCounts() {
  const counts = {};
  deckEdit.ids.forEach((id) => { counts[id] = (counts[id] || 0) + 1; });
  return counts;
}

function deckPoolList() {
  const order = deckFactions();
  const q = deckQuery.trim().toLowerCase();
  const list = CARD_IDS
    .map((id) => CARDS[id])
    .filter((def) => order.includes(def.faction))
    .filter((def) => deckShowMissing || ownedCount(def.id) > 0)   /* 收藏门禁：默认只显已拥有，开关打开则灰显未拥有 */
    .filter((def) => deckFilter === 'all' || def.type === deckFilter)
    .filter((def) => DeckLogic.costMatches(def.cost, deckCostFilter))
    .filter((def) => deckSetFilter === 'all' || def.set === deckSetFilter)
    .filter((def) => !q || deckMatchText(def, q));
  list.sort(deckSortCmp(order));
  if (deckShowMissing) {
    /* 已拥有排前、未拥有排后，组内维持上面的排序（V8 sort 稳定） */
    list.sort((a, b) => (ownedCount(b.id) > 0 ? 1 : 0) - (ownedCount(a.id) > 0 ? 1 : 0));
  }
  return list;
}

/* 搜索同时命中中英文名、卡 id、卡面文字与词条名 */
function deckMatchText(def, q) {
  if (String(def.name).toLowerCase().includes(q)) return true;
  if (String(def.en || '').toLowerCase().includes(q)) return true;
  if (String(def.id).toLowerCase().includes(q)) return true;
  if (String(def.text || '').toLowerCase().includes(q)) return true;
  for (const k of cardKwList(def)) {
    if (k.label.toLowerCase().includes(q) || k.id.toLowerCase().includes(q)) return true;
  }
  return false;
}

function deckSortCmp(order) {
  const byNation = (a, b) => order.indexOf(a.faction) - order.indexOf(b.faction);
  const byCost = (a, b) => a.cost - b.cost;
  const byRarity = (a, b) => RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity);
  const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const tie = (f, g) => (a, b) => f(a, b) || g(a, b);
  switch (deckSortMode) {
    case 'costUp': return tie(byCost, byName);
    case 'costDown': return tie((a, b) => b.cost - a.cost, byName);
    case 'atkDown': return tie((a, b) => (b.atk || 0) - (a.atk || 0), byCost);
    case 'rarityDown': return tie((a, b) => byRarity(b, a), byCost);
    case 'name': return byName;
    default: return tie(byNation, tie(byCost, tie(byRarity, byName)));
  }
}

/* 费用曲线：0~11 各一根，12 点及以上归入 12+ */
function renderDeckCurve() {
  if (!el.deckCurve) return;
  const bins = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  let total = 0, weighted = 0, units = 0;
  for (const id of deckEdit.ids) {
    const def = CARDS[id];
    if (!def) continue;
    bins[Math.min(def.cost, 12)] += 1;
    total += 1;
    weighted += def.cost;
    if (def.type === 'unit') units += 1;
  }
  const max = Math.max(1, bins.reduce((m, n) => (n > m ? n : m), 0));
  const bars = bins.map((n, i) => `<span class="dc-bar${i === 12 ? ' hi' : ''}${n ? '' : ' zero'}" ` +
    `title="${i === 12 ? '12 点以上' : i + ' 点'}：${n} 张" style="--h:${Math.round((n / max) * 100)}%">` +
    `<i>${n || ''}</i><em>${i === 12 ? '12+' : i}</em></span>`).join('');
  el.deckCurve.innerHTML = `<div class="dc-head"><span>费用曲线</span>` +
    `<b>均价 ${total ? (weighted / total).toFixed(1) : '0.0'}</b>` +
    `<span class="dc-unit">单位 ${units} / ${total}</span></div>` +
    `<div class="dc-bars">${bars}</div>`;
}

function initDeckSetOptions() {
  const sel = el.deckSet;
  if (!sel || sel.options.length > 1) return;
  codexSets().forEach((s) => {
    const opt = document.createElement('option');
    opt.value = s;
    opt.textContent = '设置：' + s;
    sel.appendChild(opt);
  });
}

function resetDeckFilters() {
  deckQuery = '';
  deckCostFilter = 'all';
  deckSetFilter = 'all';
  deckSortMode = 'default';
  deckFilter = 'all';
  deckShowMissing = false;
  clearTimeout(deckSearchTimer);
  if (el.deckSearch) el.deckSearch.value = '';
  if (el.deckCost) el.deckCost.value = 'all';
  if (el.deckSet) el.deckSet.value = 'all';
  if (el.deckSort) el.deckSort.value = 'default';
  if (el.deckPool) el.deckPool.scrollTop = 0;
  SFX.play('click');
  renderDeckNations();
  renderDeckPool();
}

/* 从已选清单点回卡池：必要时先解除正在隐藏这张卡的筛选 */
function locatePoolCard(id) {
  const def = CARDS[id];
  if (!def || !el.deckPool) return;
  const order = deckFactions();
  if (!order.includes(def.faction) || (deckFilter !== 'all' && deckFilter !== def.type)
    || !DeckLogic.costMatches(def.cost, deckCostFilter)
    || (deckSetFilter !== 'all' && def.set !== deckSetFilter) || deckQuery) {
    deckFilter = 'all';
    deckCostFilter = 'all';
    deckSetFilter = 'all';
    deckQuery = '';
    clearTimeout(deckSearchTimer);
    if (el.deckSearch) el.deckSearch.value = '';
    if (el.deckCost) el.deckCost.value = 'all';
    if (el.deckSet) el.deckSet.value = 'all';
    renderDeckNations();
    renderDeckPool();
  }
  const esc = window.CSS && CSS.escape ? CSS.escape(id) : id;
  const tile = el.deckPool.querySelector('.pool-card[data-card="' + esc + '"]');
  if (!tile) { flashDeckMsg(ownedCount(id) > 0 ? '这张卡不在当前筛选里' : `还没有「${def.name}」，去补给站抽取`); return; }
  tile.scrollIntoView({ block: 'center' });
  tile.classList.remove('flash');
  void tile.offsetWidth;
  tile.classList.add('flash');
  setTimeout(() => tile.classList.remove('flash'), 1000);
  SFX.play('click');
}

/* 卡池瓦片太小，只放前 3 个词条（已实现的优先），完整清单在悬停提示里 */
function poolKwHtml(def) {
  const list = cardKwList(def).sort((a, b) => (b.impl ? 1 : 0) - (a.impl ? 1 : 0));
  if (!list.length) return '';
  const shown = list.slice(0, 3).map((k) =>
    `<span class="kw-tag${k.impl ? '' : ' na'}">${k.label}</span>`
  ).join('');
  const more = list.length > 3 ? `<span class="kw-more">+${list.length - 3}</span>` : '';
  return `<div class="pc-kw">${shown}${more}</div>`;
}

function poolTileHtml(def, count) {
  const cap = copyLimit(def.id);
  const own = ownedCount(def.id);
  const useCap = Math.min(cap, own);
  const isUnit = def.type === 'unit';
  const type = isUnit ? UNIT_TYPES[def.ut].label
    : def.type === 'counter' ? '反制' : def.type === 'event' ? '事件' : '指令';
  const art = cardArt(def);
  const ally = def.faction === deckEdit.ally ? ' ally' : '';
  const stats = isUnit
    ? `<span class="pc-atk">${def.atk}</span><span class="pc-op">${ICON_OP}${def.op || 0}</span><span class="pc-hp">${def.hp}</span>`
    : '<span class="pc-tag">消耗 ' + def.cost + '</span>';
  if (own <= 0) {
    /* 未拥有：灰显锁定，点击整张卡前往补给站抽取该卡 */
    return `<div class="pool-card r-${def.rarity}${ally} locked" data-card="${def.id}" title="未拥有：点击前往补给站抽取">
      <div class="pc-art">${art}</div>
      <div class="pc-cost">${def.cost}</div>
      <div class="pc-owned miss">未拥有</div>
      ${poolKwHtml(def)}
      <div class="pc-name">${def.name}</div>
      <div class="pc-line"><span class="pc-dot"></span><span class="pc-type">${type}</span>${stats}</div>
      <button class="pc-goto" data-goto-gacha="${def.id}">去补给站</button>
    </div>`;
  }
  return `<div class="pool-card r-${def.rarity}${ally}${count ? ' owned' : ''}" data-card="${def.id}" title="${escAttr(cardTipText(def) + '\n右键可查看完整详情')}">
    <div class="pc-art">${art}</div>
    <div class="pc-cost">${def.cost}</div>
    <div class="pc-owned">拥有 ${own}${own < cap ? '/' + cap : ''}</div>
    ${poolKwHtml(def)}
    <div class="pc-name">${def.name}</div>
    <div class="pc-line"><span class="pc-dot"></span><span class="pc-type">${type}</span>${stats}</div>
    <div class="pc-count ${count >= useCap ? 'full' : ''}">${count}/${useCap}</div>
    <div class="pc-tools">
      <button class="pc-minus" data-minus="${def.id}" ${count ? '' : 'disabled'}>−</button>
      <button class="pc-plus" data-plus="${def.id}" ${count >= useCap ? 'disabled' : ''}>＋</button>
    </div>
  </div>`;
}

function renderDeckNations() {
  if (!el.deckNations) return;
  const mains = PLAYABLE_FACTIONS.map((id) =>
    `<button class="nat-btn f-${id} ${deckEdit.main === id ? 'on' : ''}" data-main="${id}">${FACTIONS[id].name}</button>`
  ).join('');
  const allyPool = [''].concat(ALLY_FACTIONS.filter((id) => id !== deckEdit.main));
  const allies = allyPool.map((id) => {
    const on = id ? deckEdit.ally === id : !deckEdit.ally;
    return `<button class="nat-btn ally ${on ? 'on' : ''}" data-ally="${id}">${id ? FACTIONS[id].name : '无盟国'}</button>`;
  }).join('');
  const filters = [['all', '全部'], ['unit', '单位'], ['order', '指令'], ['counter', '反制']].map(([key, label]) =>
    `<button class="filter-btn ${deckFilter === key ? 'on' : ''}" data-filter="${key}">${label}</button>`
  ).join('');
  const ownToggle = `<button class="filter-btn ${deckShowMissing ? 'on' : ''}" data-missing="1">显示未拥有</button>`;
  el.deckNations.innerHTML = `
    <div class="nat-row"><span class="nat-label">主国</span><div class="nat-opts">${mains}</div></div>
    <div class="nat-row"><span class="nat-label">盟国</span><div class="nat-opts">${allies}</div></div>
    <div class="nat-row"><span class="nat-label">筛选</span><div class="nat-opts">${filters}</div></div>
    <div class="nat-row"><span class="nat-label">收藏</span><div class="nat-opts">${ownToggle}</div></div>`;
}

function renderDeckPool() {
  if (!el.deckPool) return;
  const counts = deckCounts();
  const prevTop = el.deckPool.scrollTop;
  const list = deckPoolList();
  el.deckPool.innerHTML = list
    .map((def) => poolTileHtml(def, counts[def.id] || 0))
    .join('') || '<div class="ds-empty">该筛选下没有卡牌</div>';
  el.deckPool.scrollTop = prevTop;
  if (el.deckCount) {
    el.deckCount.textContent = list.length + ' 张';
    el.deckCount.title = '当前筛选结果 ' + list.length + ' 张';
  }
}

/* 卡池可能有上百张卡，增删时只修补对应瓦片，不整片重绘 */
function patchTile(id) {
  if (!el.deckPool) return;
  const esc = window.CSS && CSS.escape ? CSS.escape(id) : id;
  const tile = el.deckPool.querySelector('.pool-card[data-card="' + esc + '"]');
  if (!tile) return;
  const cap = copyLimit(id);
  const own = ownedCount(id);
  const useCap = Math.min(cap, own);
  const count = deckEdit.ids.filter((x) => x === id).length;
  tile.classList.toggle('owned', count > 0);
  const badge = tile.querySelector('.pc-count');
  if (badge) {
    badge.textContent = count + '/' + useCap;
    badge.classList.toggle('full', count >= useCap);
    /* 增删时让角标弹一下，眼睛能立刻确认操作生效 */
    badge.classList.remove('bump');
    void badge.offsetWidth;
    badge.classList.add('bump');
  }
  const minus = tile.querySelector('[data-minus]');
  const plus = tile.querySelector('[data-plus]');
  if (minus) minus.disabled = !count;
  if (plus) plus.disabled = count >= useCap;
}

function renderDeckStats() {
  if (!el.deckStats) return;
  const ids = deckEdit.ids;
  const prevListTop = el.deckStats.querySelector('.ds-list');
  const prevTop = prevListTop ? prevListTop.scrollTop : 0;
  const counts = deckCounts();
  const order = deckFactions();
  const allyCount = deckEdit.ally
    ? ids.filter((id) => CARDS[id] && CARDS[id].faction === deckEdit.ally).length : 0;
  const rar = { standard: 0, limited: 0, special: 0, elite: 0 };
  ids.forEach((id) => { if (CARDS[id]) rar[CARDS[id].rarity] += 1; });
  const bars = RARITY_ORDER.map((r) =>
    `<span class="ds-rar r-${r}">${RARITIES[r].label}<b>${rar[r]}</b></span>`
  ).join('');
  const rows = Object.keys(counts)
    .sort((a, b) => {
      const fa = order.indexOf(CARDS[a].faction) - order.indexOf(CARDS[b].faction);
      if (fa) return fa;
      if (CARDS[a].cost !== CARDS[b].cost) return CARDS[a].cost - CARDS[b].cost;
      return CARDS[a].name.localeCompare(CARDS[b].name);
    })
    .map((id) => `<button class="ds-row" data-remove="${id}" title="${escAttr(cardTipText(CARDS[id]) + '\n点击名称可回到卡池定位·右键可查看完整详情')}">
        <span class="ds-cost">${CARDS[id].cost}</span>
        <span class="ds-name" data-locate="${id}">${CARDS[id].name}</span>
        <span class="ds-kw">${cardKwList(CARDS[id]).map((k) => k.label).join(' ')}</span>
        <b>×${counts[id]}</b>
      </button>`)
    .join('') || '<div class="ds-empty">点击左侧卡池添加卡牌</div>';
  const countHint = DeckLogic.countHint(ids.length, DECK_SIZE);
  el.deckStats.innerHTML = `
    <div class="ds-head"><span>卡组张数${countHint}</span><b class="${ids.length === DECK_SIZE ? 'ok' : 'bad'}">${ids.length}<i>/${DECK_SIZE}</i></b></div>
    ${deckEdit.ally ? `<div class="ds-sub"><span>盟国卡</span><b class="${allyCount > ALLY_LIMIT ? 'bad' : ''}">${allyCount}<i>/${ALLY_LIMIT}</i></b></div>` : ''}
    <div class="ds-rars">${bars}</div>
    <div class="ds-list">${rows}</div>`;
  const nextList = el.deckStats.querySelector('.ds-list');
  if (nextList) nextList.scrollTop = prevTop;
  renderDeckName();
  renderDeckCurve();
}

function renderDeckErrors() {
  if (!el.deckErrors) return;
  const errs = deckErrors(deckEdit.ids, deckEdit.main, deckEdit.ally);
  const head = deckMsg
    ? `<div class="de-msg">${deckMsg}</div>`
    : errs.length
      ? '<div class="de-title">需要修正</div>'
      : '<div class="de-ok">卡组合法，可以出击</div>';
  const list = errs.slice(0, 6).map((e) => `<div class="de-item">${e}</div>`).join('');
  el.deckErrors.innerHTML = head + list;
  /* 不合法时给保存 / 出战按钮一个明确的状态提示，但仍可点击查看原因 */
  const locked = errs.length > 0;
  const reason = locked ? '需要修正：' + errs[0] : '';
  if (el.deckSave) {
    el.deckSave.classList.toggle('locked', locked);
    el.deckSave.title = locked ? reason : '保存这套卡组';
  }
  if (el.deckUse) {
    el.deckUse.classList.toggle('locked', locked);
    el.deckUse.title = locked ? '卡组合法后才能设为出战' : '保存并设为出战卡组';
  }
}

/* 智能推荐：按费用曲线与单位占比给出可加的合法卡牌，并支持一键补齐 */
function renderDeckSuggest() {
  if (!el.deckSuggest) return;
  const missing = DECK_SIZE - deckEdit.ids.length;
  if (missing <= 0) {
    el.deckSuggest.innerHTML = `<div class="dsg-head"><span>智能推荐</span>`
      + `<span class="dsg-hint">卡组已满 ${DECK_SIZE} 张，可继续微调</span></div>`;
    return;
  }
  const suggestions = DeckLogic.suggestCards({
    cards: CARD_IDS.map((id) => CARDS[id]),
    ids: deckEdit.ids,
    main: deckEdit.main,
    ally: deckEdit.ally,
    capFor: ownedCap,
    size: DECK_SIZE,
    allyLimit: ALLY_LIMIT,
    limit: 5
  });
  const chips = suggestions.map((s) => {
    const def = CARDS[s.id];
    if (!def) return '';
    return `<div class="dsg-chip" title="${escAttr(cardTipText(def))}">`
      + `<span class="dsg-cost">${def.cost}</span>`
      + `<span class="dsg-name">${escAttr(def.name)}</span>`
      + `<span class="dsg-reason">${s.reason}</span>`
      + `<button class="dsg-add" data-suggest-add="${def.id}" title="加入 1 张">＋</button>`
      + '</div>';
  }).join('');
  el.deckSuggest.innerHTML = `<div class="dsg-head">`
    + `<span>智能推荐</span><span class="dsg-hint">按费用曲线与卡组缺口</span>`
    + `<button class="dsg-fill" data-deck-fill title="自动补齐到 ${DECK_SIZE} 张">一键补齐 ${missing} 张</button>`
    + `</div><div class="dsg-row">${chips || '<span class="dsg-empty">没有更多合法卡牌可补，试试调整主国 / 盟国</span>'}</div>`;
}

function fillDeckFromSuggestions() {
  if (deckEdit.ids.length >= DECK_SIZE) { flashDeckMsg(`卡组已满 ${DECK_SIZE} 张`); return; }
  const before = deckEdit.ids.length;
  deckEdit.ids = DeckLogic.fillDeck({
    cards: CARD_IDS.map((id) => CARDS[id]),
    ids: deckEdit.ids,
    main: deckEdit.main,
    ally: deckEdit.ally,
    capFor: ownedCap,
    size: DECK_SIZE,
    allyLimit: ALLY_LIMIT
  });
  deckEdit.dirty = true;
  deckMsg = '';
  SFX.play('click');
  renderDeckScreen();
  const added = deckEdit.ids.length - before;
  flashDeckMsg(added
    ? `已智能补齐 ${added} 张，当前 ${deckEdit.ids.length}/${DECK_SIZE}`
    : '没有可补齐的合法卡牌，请调整主国 / 盟国或手动添加');
}

function renderDeckScreen() {
  initDeckSetOptions();
  renderDeckListBar();
  renderDeckNations();
  renderDeckPool();
  renderDeckStats();
  renderDeckErrors();
  renderDeckSuggest();
}

/* 头部名字牌：多套卡组 + 草稿态下必须让用户知道现在改的是哪套 */
function renderDeckName() {
  if (!el.deckName) return;
  const name = deckEdit.name || defaultDeckName(deckEdit.main, deckEdit.ally);
  el.deckName.innerHTML = `<span class="dn-name">${escAttr(name)}</span>`
    + `<span class="dn-nation">${escAttr(factionLabel(deckEdit.main, deckEdit.ally))}</span>`
    + (deckEdit.dirty ? '<span class="dn-dirty">未保存</span>' : '')
    + '<span class="dn-edit">✎</span>';
}

async function renameCurrentDeck() {
  const name = await askText(deckEdit.deckId
    ? '改个名字（最长 24 字）：'
    : '这套草稿还没入列，先起个名字（最长 24 字）：', {
    title: deckEdit.deckId ? '重命名卡组' : '命名草稿', ok: '保存',
    value: deckEdit.name || defaultDeckName(deckEdit.main, deckEdit.ally)
  });
  if (name === null || !name) return;
  deckEdit.name = name.slice(0, 24);
  if (deckEdit.deckId) {
    const s = readDeckStore();
    const deck = s.decks.find((d) => d.id === deckEdit.deckId);
    if (deck) { deck.name = deckEdit.name; writeDeckStore(s); }
    renderTitleDeck();
  } else {
    deckEdit.dirty = true;
  }
  SFX.play('click');
  renderDeckListBar();
  renderDeckName();
  flashDeckMsg(`名称已改为「${deckEdit.name}」`);
}

function flashDeckMsg(text) {
  deckMsg = text;
  renderDeckErrors();
  clearTimeout(deckMsgTimer);
  deckMsgTimer = setTimeout(() => { deckMsg = ''; renderDeckErrors(); }, 2400);
}

function deckAdd(id) {
  const def = CARDS[id];
  if (!def) return;
  if (deckEdit.ids.length >= DECK_SIZE) { flashDeckMsg(`卡组已满 ${DECK_SIZE} 张，请先移除卡牌`); return; }
  const count = deckEdit.ids.filter((x) => x === id).length;
  const own = ownedCount(id);
  const useCap = Math.min(copyLimit(id), own);
  if (own <= 0) { flashDeckMsg(`还没有「${def.name}」，去补给站抽取`); return; }
  if (count >= useCap) {
    flashDeckMsg(useCap < copyLimit(id)
      ? `「${def.name}」已拥有 ${own} 张（同名上限 ${copyLimit(id)}），可去补给站抽更多`
      : `「${def.name}」是${RARITIES[def.rarity].label}卡，最多 ${copyLimit(id)} 张`);
    return;
  }
  if (deckEdit.ally && def.faction === deckEdit.ally) {
    if (def.rarity === 'elite') { flashDeckMsg('盟国卡不能使用精英卡'); return; }
    const allyCount = deckEdit.ids.filter((x) => CARDS[x].faction === deckEdit.ally).length;
    if (allyCount >= ALLY_LIMIT) { flashDeckMsg(`盟国卡最多 ${ALLY_LIMIT} 张`); return; }
  }
  deckEdit.ids.push(id);
  deckEdit.dirty = true;
  deckMsg = '';
  SFX.play('click');
  patchTile(id);
  renderDeckStats();
  renderDeckErrors();
  renderDeckSuggest();
  bumpNode(el.deckStats.querySelector('.ds-head b'), 1.18);
}

function deckRemove(id) {
  const at = deckEdit.ids.lastIndexOf(id);
  if (at < 0) return;
  deckEdit.ids.splice(at, 1);
  deckEdit.dirty = true;
  deckMsg = '';
  SFX.play('click');
  patchTile(id);
  renderDeckStats();
  renderDeckErrors();
  renderDeckSuggest();
  bumpNode(el.deckStats.querySelector('.ds-head b'), 1.12);
}

/* ---------------- 页内对话框 ---------------- */
/* 代替 window.prompt / confirm：不阻塞主线程、样式跟随卡面、支持 Enter / Esc */
const dlg = { token: 0, kind: 'text', resolve: null };

function isDialogOpen() {
  return !!(el.dialog && !el.dialog.classList.contains('hidden'));
}

/* opts: { title, ok, cancel, value, placeholder, code, area, hideCancel } */
function ask(kind, msg, opts) {
  const o = opts || {};
  return new Promise((resolve) => {
    if (!el.dialog) { resolve(kind === 'confirm' ? false : null); return; }
    dlg.token++;
    dlg.kind = kind;
    dlg.resolve = resolve;
    const text = kind === 'text';
    const area = text && !!(o.code || o.area);
    el.dlgTitle.textContent = o.title || (text ? '请输入' : '请确认');
    el.dlgMsg.textContent = msg || '';
    el.dlgInput.classList.toggle('hidden', !text || area);
    el.dlgArea.classList.toggle('hidden', !area);
    el.dlgArea.classList.toggle('pick', text && !!o.code);
    el.dlgInput.maxLength = o.maxlength || 24;
    if (text) {
      const box = area ? el.dlgArea : el.dlgInput;
      box.value = o.value || '';
      box.placeholder = o.placeholder || '';
    }
    el.dlgOk.textContent = o.ok || '确定';
    el.dlgCancel.textContent = o.cancel || '取消';
    el.dlgCancel.classList.toggle('hidden', !!o.hideCancel);
    el.dialog.classList.remove('hidden');
    if (text) {
      const box = area ? el.dlgArea : el.dlgInput;
      box.focus();
      box.select();
    } else el.dlgOk.focus();
  });
}

function askText(msg, opts) { return ask('text', msg, opts); }
function askConfirm(msg, opts) { return ask('confirm', msg, opts); }

function settleDialog(value) {
  if (!isDialogOpen()) return;
  el.dialog.classList.add('hidden');
  const done = dlg.resolve;
  dlg.resolve = null;
  if (done) done(value);
}

/* 取消的返回值对齐原生语义：prompt 关掉给 null，confirm 取消给 false */
function dialogCancelValue() { return dlg.kind === 'text' ? null : false; }
function dialogOkValue() {
  if (dlg.kind !== 'text') return true;
  return (el.dlgArea.classList.contains('hidden') ? el.dlgInput.value : el.dlgArea.value).trim();
}

/* 视图切换时强制收口对话框：
   dialogScreen 是挂在 body 下的根级全屏 overlay，层级高于对战 / 调度界面，
   而各视图切换函数只隐藏自己的面板，不收它就会被带进新界面（串场）。
   按「用户取消」结算挂起的 Promise，等待它的 async 流程会收到 false / null
   自行中止，不会把半确认的卡组编辑结果写进即将离开的视图。 */
function forceCloseDialog() {
  if (!isDialogOpen()) return;
  settleDialog(dialogCancelValue());
}

/* 有未保存修改时先问一句；这个弹窗必须在视图切换时被 forceCloseDialog 收口 */
async function ensureDeckDiscard() {
  if (!deckEdit.dirty) return true;
  return askConfirm('当前卡组有未保存的修改，放弃这些修改？', { title: '未保存的修改', ok: '放弃修改' });
}

/* 换国家：已有该组合的卡组就直接编辑它，否则生成草稿，不覆盖原卡组 */
function switchDeckNation() {
  const exist = deckFor(deckEdit.main, deckEdit.ally);
  if (exist) {
    loadDeckIntoEditor(exist);
    deckEdit.name = exist.name;
    flashDeckMsg(`已载入「${exist.name}」`);
    return;
  }
  deckEdit.deckId = null;
  deckEdit.name = '';
  deckEdit.ids = autoDeckOwned(deckEdit.main, deckEdit.ally);
  deckEdit.dirty = true;
  flashDeckMsg('已生成推荐卡组草稿，保存时创建为新卡组');
}

async function pickDeckMain(main) {
  if (!FACTIONS[main] || !PLAYABLE_FACTIONS.includes(main) || main === deckEdit.main) return;
  if (!(await ensureDeckDiscard())) return;
  deckEdit.main = main;
  if (deckEdit.ally === main) deckEdit.ally = null;
  switchDeckNation();
  SFX.play('click');
  renderDeckScreen();
}

async function pickDeckAlly(ally) {
  const next = ally && ally !== deckEdit.main && FACTIONS[ally] ? ally : null;
  if (next === deckEdit.ally) return;
  if (!(await ensureDeckDiscard())) return;
  deckEdit.ally = next;
  switchDeckNation();
  SFX.play('click');
  renderDeckScreen();
}

/* 在当前主国/盟国下开一套空草稿 */
async function newDeckDraft() {
  if (!(await ensureDeckDiscard())) return;
  const name = await askText('给新卡组起个名字，留空则按国家自动命名：', {
    title: '新建卡组', ok: '创建', value: defaultDeckName(deckEdit.main, deckEdit.ally)
  });
  if (name === null) return;
  deckEdit.deckId = null;
  deckEdit.name = name.slice(0, 24);
  deckEdit.ids = autoDeckOwned(deckEdit.main, deckEdit.ally);
  deckEdit.dirty = true;
  SFX.play('click');
  renderDeckScreen();
  flashDeckMsg('已生成新卡组草稿，点「保存卡组」加入列表');
}

function openDeckScreen() {
  forceCloseDialog();
  const deck = (selectedDeckId && findDeck(selectedDeckId))
    || activeDeck()
    || deckFor(FACTIONS[selectedFaction] ? selectedFaction : 'ussr', selectedAlly);
  if (deck) {
    loadDeckIntoEditor(deck);
    deckEdit.name = deck.name;
  } else {
    deckEdit.deckId = null;
    deckEdit.name = '';
    deckEdit.main = FACTIONS[selectedFaction] ? selectedFaction : 'ussr';
    deckEdit.ally = selectedAlly && selectedAlly !== deckEdit.main ? selectedAlly : null;
    deckEdit.ids = autoDeckOwned(deckEdit.main, deckEdit.ally);
    deckEdit.dirty = true;
  }
  deckMsg = '';
  renderDeckScreen();
  el.deckScreen.classList.remove('hidden');
  SFX.play('click');
}

async function closeDeckScreen() {
  if (!(await ensureDeckDiscard())) return;
  el.deckScreen.classList.add('hidden');
  deckMsg = '';
  SFX.play('click');
}

function deckSaveAndClose() {
  const errs = deckErrors(deckEdit.ids, deckEdit.main, deckEdit.ally);
  if (errs.length) { flashDeckMsg('卡组不合法，请修正后再保存'); return; }
  /* 刚建好的新卡组直接出战；改已有卡组不动出战指针 */
  const isNew = !readDeckStore().decks.some((d) => d.id === deckEdit.deckId);
  const deck = commitDeck(deckEdit.name);
  if (!deck) return;
  if (isNew) setActiveDeck(deck.id);
  const act = activeDeck();
  selectedDeckId = act ? act.id : deck.id;
  const shown = findDeck(selectedDeckId) || deck;
  selectedFaction = shown.main;
  selectedAlly = shown.ally;
  syncTitleSelection();
  renderTitleDeck();
  /* 出战指针可能刚被新卡组改变，卡组条同步重绘 */
  renderDeckListBar();
  el.deckScreen.classList.add('hidden');
  deckMsg = '';
  SFX.play('click');
}

/* 保存并设为出战卡组 */
function useCurrentDeck() {
  const errs = deckErrors(deckEdit.ids, deckEdit.main, deckEdit.ally);
  if (errs.length) { flashDeckMsg('卡组不合法，不能设为出战'); return; }
  const deck = commitDeck(deckEdit.name);
  if (!deck) return;
  setActiveDeck(deck.id);
  selectedDeckId = deck.id;
  selectedFaction = deck.main;
  selectedAlly = deck.ally;
  syncTitleSelection();
  renderTitleDeck();
  renderDeckListBar();
  flashDeckMsg(`「${deck.name}」已设为出战卡组`);
  SFX.play('click');
}

/* ---------------- 卡组分享码 ---------------- */
/* 格式：K2 + 主国(1) + 盟国(1) + 张数(2) + 每张卡索引(2×N) + 校验位(1)，均用 36 进制 */
/* 索引取自排序后的卡 id 列表，重新生成卡池顺序变了也不会解错 */
const CODE_ALPHA = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
let __codeIds = null;
const codeIds = () => (__codeIds || (__codeIds = CARD_IDS.slice().sort()));
const codeNations = () => Object.keys(FACTIONS).sort();

function b36pad(n, len) {
  let s = '';
  for (let i = 0; i < len; i++) { s = CODE_ALPHA[n % 36] + s; n = Math.floor(n / 36); }
  return s;
}

function b36read(str, pos, len) {
  let n = 0;
  for (let i = 0; i < len; i++) {
    const d = CODE_ALPHA.indexOf(str.charAt(pos + i));
    if (d < 0) return -1;
    n = n * 36 + d;
  }
  return n;
}

function b36sum(str) {
  let s = 0;
  for (let i = 0; i < str.length; i++) s += CODE_ALPHA.indexOf(str.charAt(i));
  return s;
}

function encodeDeckCode(deck) {
  const ids = codeIds();
  const nations = codeNations();
  const mi = nations.indexOf(deck.main);
  if (mi < 0) return '';
  const ai = deck.ally ? nations.indexOf(deck.ally) : nations.length;
  if (deck.ally && (ai < 0 || ai === mi)) return '';
  const list = deck.ids.filter((id) => ids.indexOf(id) >= 0).sort();
  if (list.length !== deck.ids.length || list.length > DECK_SIZE) return '';
  let body = '';
  for (const id of list) body += b36pad(ids.indexOf(id), 2);
  const payload = b36pad(mi, 1) + b36pad(ai, 1) + b36pad(list.length, 2) + body;
  return 'K2' + payload + b36pad(b36sum(payload) % 36, 1);
}

function decodeDeckCode(raw) {
  const s = String(raw || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (s.indexOf('K2') !== 0) return { error: '分享码应以 K2 开头' };
  const body = s.slice(2);
  if (body.length < 5) return { error: '分享码太短，不完整' };
  const payload = body.slice(0, -1);
  const check = body.slice(-1);
  if (check !== b36pad(b36sum(payload) % 36, 1)) return { error: '校验位不符，可能有字符错漏' };
  const nations = codeNations();
  const ids = codeIds();
  const mi = b36read(payload, 0, 1);
  const ai = b36read(payload, 1, 1);
  const cnt = b36read(payload, 2, 2);
  if (mi < 0 || mi >= nations.length) return { error: '主国代码无效' };
  if (ai > nations.length) return { error: '盟国代码无效' };
  const main = nations[mi];
  const ally = ai === nations.length ? null : nations[ai];
  if (ally && ally === main) return { error: '盟国不能与主国相同' };
  if (payload.length !== 4 + cnt * 2) return { error: '张数与长度不符' };
  if (cnt > DECK_SIZE) return { error: '超过单套上限 ' + DECK_SIZE + ' 张' };
  const out = [];
  for (let i = 0; i < cnt; i++) {
    const n = b36read(payload, 4 + i * 2, 2);
    if (n < 0 || n >= ids.length) return { error: '含有无法识别的卡牌' };
    out.push(ids[n]);
  }
  return { deck: { main, ally, ids: out } };
}

/* 剪贴板在无焦点 / 非安全上下文下会 reject，必须吃掉异常再报结果 */
async function copyToClipboard(text) {
  try {
    if (!window.navigator.clipboard || !window.navigator.clipboard.writeText) return false;
    await window.navigator.clipboard.writeText(String(text));
    return true;
  } catch (e) { return false; }
}

async function exportDeckCode() {
  if (!deckEdit.ids.length) { flashDeckMsg('卡组是空的，没有可导出的内容'); return; }
  const code = encodeDeckCode({ main: deckEdit.main, ally: deckEdit.ally, ids: deckEdit.ids });
  if (!code) { flashDeckMsg('导出失败：卡组里有无法编码的卡'); return; }
  SFX.play('click');
  const asked = askText(`共 ${code.length} 个字符，点一下就能全选，再按 Ctrl+C 发给别人：`, {
    title: '卡组分享码', ok: '关闭', hideCancel: true, value: code, code: true
  });
  const copied = await copyToClipboard(code);
  flashDeckMsg(copied ? '分享码已生成并复制到剪贴板' : `分享码已生成（${code.length} 字符），请在弹框里手动复制`);
  await asked;
}

async function importDeckCode() {
  const raw = await askText('粘贴对方发来的卡组分享码（整串以 K2 开头，可以直接 Ctrl+V）：', {
    title: '导入卡组', ok: '导入', area: true, placeholder: 'K2…'
  });
  if (raw === null || !raw.trim()) {
    if (raw !== null) flashDeckMsg('分享码是空的');
    return;
  }
  const res = decodeDeckCode(raw);
  if (res.error) { flashDeckMsg('导入失败：' + res.error); SFX.play('deny'); return; }
  if (!(await ensureDeckDiscard())) return;
  deckEdit.deckId = null;
  deckEdit.main = res.deck.main;
  deckEdit.ally = res.deck.ally;
  deckEdit.ids = res.deck.ids;
  deckEdit.name = defaultDeckName(res.deck.main, res.deck.ally).slice(0, 20) + '（导入）';
  deckEdit.dirty = true;
  deckMsg = '';
  SFX.play('click');
  renderDeckScreen();
  const errs = deckErrors(deckEdit.ids, deckEdit.main, deckEdit.ally);
  flashDeckMsg(errs.length
    ? `已导入 ${deckEdit.ids.length} 张，但有 ${errs.length} 处不合法，修正后可保存`
    : `已导入 ${deckEdit.ids.length} 张，点「保存卡组」即可入卡组列表`);
}

/* ---------------- 卡组列表 ---------------- */
function renderDeckListBar() {
  const box = el.deckList;
  if (!box) return;
  const s = readDeckStore();
  const chips = s.decks.map((d) => {
    const on = d.id === deckEdit.deckId;
    const act = d.id === s.active;
    return `<div class="dl-item${on ? ' on' : ''}${act ? ' active' : ''}" data-deck="${d.id}" title="点击载入这套卡组">
      <div class="dl-name">${act ? '<b class="dl-star">★</b>' : ''}${escAttr(d.name)}</div>
      <div class="dl-sub">${escAttr(factionLabel(d.main, d.ally))} · ${d.ids.length} 张</div>
      <div class="dl-btns">
        <button data-deck-act="use" data-deck-id="${d.id}" title="设为出战卡组">★</button>
        <button data-deck-act="dup" data-deck-id="${d.id}" title="复制为一套新卡组">⧉</button>
        <button data-deck-act="rename" data-deck-id="${d.id}" title="重命名">✎</button>
        <button data-deck-act="del" data-deck-id="${d.id}" title="删除这套卡组">✕</button>
      </div>
    </div>`;
  }).join('');
  box.innerHTML = `<span class="dl-label">我的卡组</span>`
    + (chips || '<span class="dl-empty">还没有保存的卡组</span>')
    + '<button class="dl-new" data-deck-act="new">＋ 新建卡组</button>';
}

async function editDeckFromList(id) {
  const deck = findDeck(id);
  if (!deck || deck.id === deckEdit.deckId) return;
  if (!(await ensureDeckDiscard())) return;
  loadDeckIntoEditor(deck);
  deckEdit.name = deck.name;
  SFX.play('click');
  renderDeckScreen();
  flashDeckMsg(`已载入「${deck.name}」`);
}

async function deckAction(act, id) {
  if (act === 'new') { await newDeckDraft(); return; }
  const s = readDeckStore();
  const deck = s.decks.find((d) => d.id === id);
  if (!deck) { renderDeckListBar(); return; }

  if (act === 'use') {
    setActiveDeck(deck.id);
    selectedDeckId = deck.id;
    selectedFaction = deck.main;
    selectedAlly = deck.ally;
    syncTitleSelection();
    renderTitleDeck();
    renderDeckListBar();
    flashDeckMsg(`「${deck.name}」已设为出战卡组`);
  } else if (act === 'dup') {
    s.seq = (Number(s.seq) || 0) + 1;
    const copy = { id: 'd' + s.seq, name: (deck.name + ' 副本').slice(0, 24), main: deck.main, ally: deck.ally, ids: deck.ids.slice() };
    s.decks.push(copy);
    writeDeckStore(s);
    renderDeckListBar();
    renderTitleDeck();
    flashDeckMsg(`已复制为「${copy.name}」`);
  } else if (act === 'rename') {
    const name = await askText('改个名字（最长 24 字）：', { title: '重命名卡组', ok: '保存', value: deck.name });
    if (name === null || !name) return;
    deck.name = name.slice(0, 24);
    writeDeckStore(s);
    if (deckEdit.deckId === deck.id) deckEdit.name = deck.name;
    renderDeckListBar();
    renderTitleDeck();
  } else if (act === 'del') {
    if (!(await askConfirm(`删除「${deck.name}」？此操作不可撤销。`, { title: '删除卡组', ok: '删除' }))) return;
    removeDeck(deck.id);
    if (deckEdit.deckId === deck.id) { deckEdit.deckId = null; deckEdit.dirty = true; }
    if (selectedDeckId === deck.id) {
      const next = activeDeck();
      selectedDeckId = next ? next.id : null;
      selectedFaction = next ? next.main : selectedFaction;
      selectedAlly = next ? next.ally : selectedAlly;
      syncTitleSelection();
    }
    renderDeckListBar();
    renderTitleDeck();
  }
  SFX.play('click');
}

/* ---------------- 卡牌图鉴 ---------------- */
const CODEX_PAGE = 120;
const codex = { q: '', nation: 'all', type: 'all', rarity: 'all', set: 'all', kw: 'all', owned: 'all', sort: 'default', shown: CODEX_PAGE };

const NATION_ORDER = PLAYABLE_FACTIONS.concat(ALLY_FACTIONS.filter((id) => !PLAYABLE_FACTIONS.includes(id)));
const nationIdx = (f) => { const i = NATION_ORDER.indexOf(f); return i < 0 ? 99 : i; };

function codexSets() {
  const s = new Set();
  for (const id of CARD_IDS) { if (CARDS[id].set) s.add(CARDS[id].set); }
  return Array.from(s).sort();
}

function codexKwCount() {
  const c = {};
  for (const id of CARD_IDS) {
    for (const k of cardKwIds(CARDS[id])) c[k] = (c[k] || 0) + 1;
  }
  return c;
}

function codexMatch(def) {
  if (codex.nation !== 'all' && def.faction !== codex.nation) return false;
  if (codex.type !== 'all' && def.type !== codex.type) return false;
  if (codex.rarity !== 'all' && def.rarity !== codex.rarity) return false;
  if (codex.set !== 'all' && def.set !== codex.set) return false;
  if (codex.kw !== 'all' && !(def.kws || []).includes(codex.kw)) return false;
  if (codex.owned !== 'all') {
    const has = ownedCount(def.id) > 0;
    if (codex.owned === 'owned' && !has) return false;
    if (codex.owned === 'miss' && has) return false;
  }
  const q = codex.q.trim().toLowerCase();
  if (!q) return true;
  if (String(def.name).toLowerCase().includes(q)) return true;
  if (String(def.en || '').toLowerCase().includes(q)) return true;
  if (String(def.id).toLowerCase().includes(q)) return true;
  if (String(def.text || '').toLowerCase().includes(q)) return true;
  for (const k of cardKwList(def)) {
    if (k.label.toLowerCase().includes(q) || k.id.toLowerCase().includes(q)) return true;
  }
  return false;
}

const CODEX_SORT = {
  default: (a, b) => nationIdx(a.faction) - nationIdx(b.faction) || a.cost - b.cost || (a.name < b.name ? -1 : 1),
  costUp: (a, b) => a.cost - b.cost || nationIdx(a.faction) - nationIdx(b.faction) || (a.name < b.name ? -1 : 1),
  costDown: (a, b) => b.cost - a.cost || nationIdx(a.faction) - nationIdx(b.faction) || (a.name < b.name ? -1 : 1),
  atkDown: (a, b) => (b.atk || 0) - (a.atk || 0) || a.cost - b.cost || (a.name < b.name ? -1 : 1),
  rarityDown: (a, b) => RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity)
    || a.cost - b.cost || (a.name < b.name ? -1 : 1),
  name: (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
};

function codexList() {
  const list = CARD_IDS.map((id) => CARDS[id]).filter(codexMatch);
  list.sort(CODEX_SORT[codex.sort] || CODEX_SORT.default);
  return list;
}

/* 复用卡池瓦片的视觉，但不带增删按钮：点卡片不编卡组，只看 */
function codexTileHtml(def) {
  const isUnit = def.type === 'unit';
  const typeLabel = isUnit ? UNIT_TYPES[def.ut].label
    : def.type === 'counter' ? '反制' : def.type === 'event' ? '事件' : '指令';
  const stats = isUnit
    ? `<span class="pc-atk">${def.atk}</span><span class="pc-op">${ICON_OP}${def.op || 0}</span><span class="pc-hp">${def.hp}</span>`
    : `<span class="pc-tag">${typeLabel}</span>`;
  const own = ownedCount(def.id);
  const cap = copyLimit(def.id);
  const ownBadge = own > 0
    ? `<div class="cx-own">拥有 ${own}${own < cap ? '/' + cap : ''}</div>`
    : '<div class="cx-own miss">未拥有</div>';
  return `<div class="pool-card cx-card r-${def.rarity}${own > 0 ? '' : ' cx-miss'}" data-card="${def.id}" title="${escAttr(cardTipText(def) + '\n右键可查看完整详情')}">
    <div class="pc-art">${cardArt(def)}</div>
    <div class="pc-cost">${def.cost}</div>
    ${ownBadge}
    ${poolKwHtml(def)}
    <div class="pc-name">${def.name}</div>
    <div class="pc-line"><span class="pc-dot"></span><span class="pc-type">${FACTIONS[def.faction].name}</span>${stats}</div>
    <div class="cx-set">${def.set || '—'}</div>
  </div>`;
}

const cxChip = (kind, value, label, on, title) =>
  `<button class="cx-chip${on ? ' on' : ''}" data-cx-${kind}="${value}"${title ? ` title="${escAttr(title)}"` : ''}>${label}</button>`;

function renderCodexChips() {
  if (el.cxNation) {
    const btns = NATION_ORDER.map((id) =>
      cxChip('nation', id, FACTIONS[id].name, codex.nation === id)).join('');
    el.cxNation.innerHTML = `<span class="cx-label">国家</span>${cxChip('nation', 'all', '全部', codex.nation === 'all')}${btns}`;
  }
  if (el.cxType) {
    const types = [['all', '全部'], ['unit', '单位'], ['order', '指令'], ['counter', '反制'], ['event', '事件']];
    el.cxType.innerHTML = `<span class="cx-label">类型</span>`
      + types.map(([v, l]) => cxChip('type', v, l, codex.type === v)).join('');
  }
  if (el.cxRarity) {
    const rows = [['all', '全部']].concat(RARITY_ORDER.map((r) => [r, RARITIES[r].label]));
    el.cxRarity.innerHTML = `<span class="cx-label">稀有度</span>`
      + rows.map(([v, l]) => cxChip('rarity', v, l, codex.rarity === v)).join('');
  }
  if (el.cxOwned) {
    const ownedRows = [['all', '全部'], ['owned', '已拥有'], ['miss', '未拥有']];
    el.cxOwned.innerHTML = `<span class="cx-label">收藏</span>`
      + ownedRows.map(([v, l]) => cxChip('owned', v, l, codex.owned === v)).join('');
  }
  if (el.cxKw) {
    const counts = codexKwCount();
    const ids = Object.keys(KEYWORDS);
    ids.sort((a, b) => (counts[b] || 0) - (counts[a] || 0));
    el.cxKw.innerHTML = `<span class="cx-label">词条</span>${cxChip('kw', 'all', '全部', codex.kw === 'all')}`
      + ids.map((k) => cxChip('kw', k, KEYWORDS[k].label, codex.kw === k,
        KEYWORDS[k].desc + ' · ' + (counts[k] || 0) + ' 张' + (KEYWORDS[k].impl ? '' : '（本作未实现）'))).join('');
  }
}

function renderCodex() {
  if (!el.codexGrid) return;
  const list = codexList();
  const cap = Math.min(codex.shown, list.length);
  el.codexGrid.innerHTML = cap
    ? list.slice(0, cap).map(codexTileHtml).join('')
    : '<div class="ds-empty cx-none">没有符合筛选条件的卡牌</div>';
  if (el.codexTotal) {
    const ownedInList = list.filter((d) => ownedCount(d.id) > 0).length;
    el.codexTotal.innerHTML = `共 <b>${list.length}</b> / ${CARD_IDS.length} 张`
      + (codex.owned === 'all' && list.length ? `<i class="cx-own-cnt">已拥有 ${ownedInList}</i>` : '')
      + (cap < list.length ? `<i>已显示前 ${cap} 张</i>` : '');
  }
  if (el.codexMore) el.codexMore.classList.toggle('hidden', cap >= list.length);
}

function codexInitFilters() {
  const sel = el.codexSet;
  if (!sel || sel.options.length > 1) return;
  codexSets().forEach((s) => {
    const opt = document.createElement('option');
    opt.value = s;
    opt.textContent = '设置：' + s;
    sel.appendChild(opt);
  });
}

function resetCodex() {
  codex.q = '';
  codex.nation = codex.type = codex.rarity = codex.set = codex.kw = codex.owned = 'all';
  codex.sort = 'default';
  codex.shown = CODEX_PAGE;
  if (el.codexSearch) el.codexSearch.value = '';
  if (el.codexSet) el.codexSet.value = 'all';
  if (el.codexSort) el.codexSort.value = 'default';
  SFX.play('click');
  renderCodexChips();
  renderCodex();
}

function openCodex() {
  forceCloseDialog();
  codexInitFilters();
  renderCodexChips();
  renderCodex();
  el.codex.classList.remove('hidden');
  SFX.play('click');
}

function closeCodex() {
  el.codex.classList.add('hidden');
  SFX.play('click');
}

function codexFilterAction(kind, value) {
  codex[kind] = value;
  codex.shown = CODEX_PAGE;
  if (el.codexGrid) el.codexGrid.scrollTop = 0;
  SFX.play('click');
  renderCodexChips();
  renderCodex();
}

/* ---------------- 标题界面状态 ---------------- */
function factionHeroArt(faction) {
  const pool = CARD_IDS.map((id) => CARDS[id])
    .filter((d) => d.faction === faction && d.type === 'unit' && d.art);
  if (!pool.length) return '';
  pool.sort((a, b) => (b.rarity === 'elite' ? 1 : 0) - (a.rarity === 'elite' ? 1 : 0) || b.cost - a.cost);
  return pool[0].art;
}

/* 规则页的词条总览：直接由 KEYWORDS 生成，避免文档与实现脱节 */
function renderKwGlossary() {
  const box = document.getElementById('kwGlossary');
  if (!box) return;
  const counts = {};
  for (const cid of CARD_IDS) {
    for (const k of cardKwIds(CARDS[cid])) counts[k] = (counts[k] || 0) + 1;
  }
  const ids = Object.keys(KEYWORDS);
  ids.sort((a, b) => {
    const ai = KEYWORDS[a].impl === false ? 1 : 0;
    const bi = KEYWORDS[b].impl === false ? 1 : 0;
    return ai - bi || (counts[b] || 0) - (counts[a] || 0);
  });
  box.innerHTML = ids.map((id) => {
    const k = KEYWORDS[id];
    return `<div class="kw-item${k.impl === false ? ' na' : ''}">
      <span class="kw-chip">${k.label}</span>
      <p>${k.desc}<b class="kw-cnt">${(counts[id] || 0)} 张</b></p>
    </div>`;
  }).join('');
}

function renderFactionCards() {
  const box = document.getElementById('factionSelect');
  if (!box) return;
  box.innerHTML = PLAYABLE_FACTIONS.map((id) => {
    const f = FACTIONS[id];
    const hero = factionHeroArt(id);
    return `<button class="faction-card" data-faction="${id}">
      <div class="fc-art"><img src="${hero}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()"></div>
      <div class="fc-shade"></div>
      <div class="fc-body">
        <div class="fc-emblem" style="color:${f.color}">${f.emblem}</div>
        <div class="fc-name">${f.name}</div>
        <div class="fc-en">${f.en}</div>
        <div class="fc-desc">${f.desc}</div>
      </div>
      <div class="fc-mark">已选择</div>
    </button>`;
  }).join('');
  syncTitleSelection();
}

function renderAllyChips() {
  const box = document.getElementById('allySelect');
  if (!box) return;
  const ids = [''].concat(ALLY_FACTIONS.filter((id) => id !== selectedFaction));
  box.innerHTML = `<span class="ally-label">盟国</span>` + ids.map((id) => {
    const on = id ? selectedAlly === id : !selectedAlly;
    return `<button class="ally-chip ${on ? 'on' : ''}" data-ally="${id}">${id ? FACTIONS[id].name : '无盟国'}</button>`;
  }).join('');
}

function syncTitleSelection() {
  document.querySelectorAll('#factionSelect .faction-card').forEach((btn) => {
    btn.classList.toggle('selected', btn.dataset.faction === selectedFaction);
  });
  renderAllyChips();
}

/* 标题界面：当前出战卡组 + 卡组切换 */
function renderDeckPicker(store, deck) {
  const box = el.deckPicker;
  if (!box) return;
  const chips = store.decks.map((d) => {
    const on = deck && d.id === deck.id;
    return `<button class="deck-chip${on ? ' on' : ''}${d.id === store.active ? ' active' : ''}" data-title-deck="${d.id}" title="${escAttr(factionLabel(d.main, d.ally) + ' · ' + d.ids.length + ' 张')}">${escAttr(d.name)}</button>`;
  }).join('');
  box.innerHTML = `<span class="dp-label">卡组</span>`
    + (chips || '<span class="dp-empty">暂无自定义卡组，可在「卡组构筑」里保存</span>')
    + `<button class="deck-chip auto${deck ? '' : ' on'}" data-title-deck="">推荐卡组</button>`;
}

function renderTitleDeck() {
  const store = readDeckStore();
  const deck = selectedDeckId ? store.decks.find((d) => d.id === selectedDeckId) : null;
  const node = document.getElementById('titleDeckInfo');
  if (node) {
    if (deck) {
      const bad = deckErrors(deck.ids, deck.main, deck.ally);
      node.innerHTML = `出战卡组「${escAttr(deck.name)}」 · ${factionLabel(deck.main, deck.ally)} · ${deck.ids.length} 张`
        + (bad.length ? '<b> · 卡组不合法，将改用推荐卡组</b>' : '<b> · 自定义卡组</b>');
    } else {
      const main = FACTIONS[selectedFaction] || FACTIONS.ussr;
      const ally = selectedAlly ? FACTIONS[selectedAlly] : null;
      node.innerHTML = `主国 ${main.name}${ally ? ' · 盟国 ' + ally.name : ' · 无盟国'}<b> · 推荐卡组（自动生成）</b>`;
    }
  }
  renderDeckPicker(store, deck);
}

/* ---------------- 登录 / 注册与账号切换 ---------------- */
let authMode = 'login';

function setAuthError(message) {
  if (el.authError) el.authError.textContent = message || '';
}

function setAuthMode(mode) {
  authMode = mode === 'register' ? 'register' : 'login';
  const isRegister = authMode === 'register';
  if (el.authTitle) el.authTitle.textContent = isRegister ? '注册账号' : '登录';
  if (el.authDesc) {
    el.authDesc.textContent = isRegister
      ? '创建账号后，卡组、战绩与设置会保存到服务器'
      : '登录后卡组、战绩与设置会保存到服务器';
  }
  if (el.authSubmit) el.authSubmit.textContent = isRegister ? '注册并登录' : '登录';
  if (el.authMode) el.authMode.textContent = isRegister ? '已有账号？登录' : '没有账号？注册';
  if (el.authPass) el.authPass.autocomplete = isRegister ? 'new-password' : 'current-password';
  setAuthError('');
}

function setAuthBusy(busy) {
  if (!el.authSubmit) return;
  el.authSubmit.disabled = !!busy;
  el.authSubmit.textContent = busy
    ? (authMode === 'register' ? '注册中…' : '登录中…')
    : (authMode === 'register' ? '注册并登录' : '登录');
}

function renderTitleAccount() {
  if (!el.titleAccount) return;
  const user = (typeof Auth !== 'undefined') ? Auth.user() : null;
  if (user) {
    const syncLabel = Auth.status() === 'saving' ? '同步中…'
      : Auth.status() === 'error' ? '同步失败' : '已同步';
    el.titleAccount.innerHTML = `<span>账号 <b>${escAttr(user.username)}</b> · ${syncLabel}</span>`
      + '<button class="ta-link" data-account-logout type="button">退出</button>';
  } else {
    el.titleAccount.innerHTML = '<span>游客模式 · 存档仅保存在本机</span>'
      + '<button class="ta-link" data-account-login type="button">登录 / 注册</button>';
  }
}

function showAuth(mode, message) {
  setAuthMode(mode || 'login');
  if (message) setAuthError(message);
  if (el.authScreen) el.authScreen.classList.remove('hidden');
  renderTitleAccount();
  setTimeout(() => { if (el.authUser) el.authUser.focus(); }, 60);
}

function hideAuth() {
  if (el.authScreen) el.authScreen.classList.add('hidden');
  if (el.authPass) el.authPass.value = '';
  setAuthError('');
  renderTitleAccount();
}

/* 把存档中的偏好与出战卡组重新应用到标题界面 */
function applyPrefsToUI() {
  const prefs = readPrefs();
  UI.tempo = TEMPO_FACTOR[prefs.tempo] ? Number(prefs.tempo) : 1;
  UI.logCollapsed = !!prefs.logCollapsed;
  UI.logFilter = LOG_FILTER_LABEL[prefs.logFilter] ? prefs.logFilter : 'all';
  setAiLevel(prefs.level === undefined ? 1 : prefs.level);
  setAiFirst(prefs.first === undefined ? 'random' : prefs.first);
  const tempoBtn = document.getElementById('tempoBtn');
  if (tempoBtn) tempoBtn.textContent = TEMPO_LABEL[UI.tempo];
  const deck = activeDeck();
  if (deck) {
    selectedDeckId = deck.id;
    selectedFaction = deck.main;
    selectedAlly = deck.ally;
  } else {
    selectedDeckId = null;
  }
  /* 音效偏好随存档生效（切账号时也会重新应用） */
  SFX.enabled = prefs.sound === undefined ? true : !!prefs.sound;
  SFX.setVolume(prefs.vol === undefined ? SFX.volume : Number(prefs.vol) / 100);
  syncSoundUI();
}

function refreshAccountUI() {
  applyPrefsToUI();
  syncTitleSelection();
  renderTitleDeck();
  renderTitleSettings();
  renderTitleRecord();
  renderTitleAccount();
  renderWalletChip();
  syncPresenceForAuth();
}

/* 登录成功后载入账号存档；首次登录则把游客进度迁入账号 */
async function adoptAccountSession() {
  let save = null;
  try {
    save = await Auth.loadSave();
  } catch (e) {
    Auth.clearSession();
    showAuth('login', e.message || '账号存档读取失败，请重试');
    return false;
  }
  const applied = applyAccountSave(save);
  const seeded = applied ? false : seedAccountFromGuest();
  ensureGachaInit();
  hideAuth();
  refreshAccountUI();
  if (seeded) queueAccountSave();
  return true;
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  const username = el.authUser ? el.authUser.value.trim() : '';
  const password = el.authPass ? el.authPass.value : '';
  if (!username) { setAuthError('请输入账号'); return; }
  if (!password) { setAuthError('请输入密码'); return; }
  setAuthError('');
  setAuthBusy(true);
  try {
    if (authMode === 'register') await Auth.register(username, password);
    else await Auth.login(username, password);
    const ok = await adoptAccountSession();
    if (ok) SFX.play('click');
  } catch (e) {
    setAuthError(e.message || '登录失败，请稍后再试');
    if (e.status === 401) Auth.clearSession();
  } finally {
    setAuthBusy(false);
  }
}

function enterGuestMode() {
  Auth.enterGuest();
  hideAuth();
  refreshAccountUI();
  SFX.play('click');
}

async function logoutAccount() {
  try { await Auth.logout(); } catch (e) { /* 退出时保存失败也继续切回游客 */ }
  refreshAccountUI();
  SFX.play('click');
}

function bindAuthEvents() {
  if (el.authForm) el.authForm.addEventListener('submit', handleAuthSubmit);
  if (el.authMode) {
    el.authMode.addEventListener('click', () => {
      setAuthMode(authMode === 'login' ? 'register' : 'login');
    });
  }
  if (el.authGuest) el.authGuest.addEventListener('click', enterGuestMode);
  if (el.titleAccount) {
    el.titleAccount.addEventListener('click', (e) => {
      if (e.target.closest('[data-account-login]')) { showAuth('login'); return; }
      if (e.target.closest('[data-account-logout]')) logoutAccount();
    });
  }
}

async function initAuthFlow() {
  Auth.onStatus(() => renderTitleAccount());
  renderTitleAccount();
  if (Auth.portalTask) {
    const result = await Auth.portalTask;
    if (result && result.ok) {
      await adoptAccountSession();
      return;
    }
    showAuth('login', (result && result.error) || '主账号登录失败，请重新登录');
    return;
  }
  if (Auth.token()) {
    setAuthError('正在恢复登录状态…');
    const restored = await Auth.restore();
    if (restored.ok) {
      await adoptAccountSession();
      return;
    }
    if (Auth.token()) {
      showAuth('login', restored.error || '无法连接服务器，请稍后重试');
    } else {
      showAuth('login', '登录状态已失效，请重新登录');
    }
    return;
  }
  if (Auth.isGuest()) {
    hideAuth();
    return;
  }
  showAuth('login');
}

/* 选国家时自动定位到该组合的卡组，没有就回到推荐卡组 */
function syncDeckWithNations() {
  const d = deckFor(selectedFaction, selectedAlly);
  selectedDeckId = d ? d.id : null;
  if (d) setActiveDeck(d.id);
}

function pickFaction(faction) {
  if (!FACTIONS[faction] || !PLAYABLE_FACTIONS.includes(faction)) return;
  selectedFaction = faction;
  if (selectedAlly === faction) selectedAlly = null;
  syncDeckWithNations();
  syncTitleSelection();
  renderTitleDeck();
  SFX.play('click');
}

function pickAlly(ally) {
  const next = ally && ally !== selectedFaction && FACTIONS[ally] ? ally : null;
  selectedAlly = next;
  syncDeckWithNations();
  syncTitleSelection();
  renderTitleDeck();
  SFX.play('click');
}

/* ---------------- 对战设置与战绩统计 ---------------- */
const STATS_KEY = 'k2_stats';
/* 在线战报本地缓存（服务端 onEnd 写入账号存档，此处仅供同步时回传免被覆盖） */
const ONLINE_SAVE_KEY = 'k2_online';
const FIRST_OPTIONS = [['random', '随机'], ['player', '我方先手'], ['enemy', '敌方先手']];

function readStats() {
  try {
    const raw = window.localStorage.getItem(accountKey(STATS_KEY));
    const s = raw ? JSON.parse(raw) : null;
    if (!s || typeof s !== 'object') return emptyStats();
    return {
      played: Number(s.played) || 0,
      wins: Number(s.wins) || 0,
      rounds: Number(s.rounds) || 0,
      kills: Number(s.kills) || 0,
      best: Number(s.best) || 0,
      fast: Number.isFinite(s.fast) && s.fast > 0 ? s.fast : null,
      gauntletBest: Number(s.gauntletBest) || 0,
      byDeck: s.byDeck && typeof s.byDeck === 'object' ? s.byDeck : {}
    };
  } catch (e) { return emptyStats(); }
}

function emptyStats() {
  return { played: 0, wins: 0, rounds: 0, kills: 0, best: 0, fast: null, gauntletBest: 0, byDeck: {} };
}

function saveStats(s) {
  try {
    window.localStorage.setItem(accountKey(STATS_KEY), JSON.stringify(s));
    queueAccountSave();
  } catch (e) { /* 存不上就算了 */ }
}

/* 每套卡组（含“推荐卡组”）各记一场胜败，键用出战时的卡组标识 */
function battleDeckKey() {
  if (!UI.battleDeckId) return 'auto';
  const d = findDeck(UI.battleDeckId);
  return d ? d.id : 'auto';
}

function battleDeckLabel(key) {
  if (key === 'auto') return '推荐卡组';
  const d = findDeck(key);
  return d ? d.name : '已删除的卡组';
}

function recordBattle(win, rounds, kills) {
  const s = readStats();
  s.played += 1;
  if (win) {
    s.wins += 1;
    if (!s.fast || rounds < s.fast) s.fast = rounds;
  }
  s.rounds += rounds;
  s.kills += kills;
  if (kills > s.best) s.best = kills;
  const key = battleDeckKey();
  const bd = s.byDeck[key] || { played: 0, wins: 0 };
  bd.played += 1;
  if (win) bd.wins += 1;
  s.byDeck[key] = bd;
  saveStats(s);
  return s;
}

function resetStats() {
  saveStats(emptyStats());
  renderTitleRecord();
  SFX.play('click');
}

const pct = (w, n) => (n ? Math.round((w / n) * 100) : 0);

/* 战绩概要：一行总数（withReset 时带上清零按钮） */
function statsLine(s, withReset) {
  if (!s.played) return '<span class="tr-empty">尚无战绩 —— 开始第一场战役后再来看</span>';
  const loss = s.played - s.wins;
  return `<span class="tr-item"><b>${s.played}</b>场</span>`
    + `<span class="tr-item win"><b>${s.wins}</b>胜</span>`
    + `<span class="tr-item lose"><b>${loss}</b>负</span>`
    + `<span class="tr-item">胜率 <b>${pct(s.wins, s.played)}%</b></span>`
    + `<span class="tr-item">平均 <b>${(s.rounds / s.played).toFixed(1)}</b> 回合</span>`
    + `<span class="tr-item">场均击毁 <b>${(s.kills / s.played).toFixed(1)}</b></span>`
    + `<span class="tr-item">最高击毁 <b>${s.best}</b></span>`
    + (s.fast ? `<span class="tr-item">最快胜利 <b>${s.fast}</b> 回合</span>` : '')
    + (s.gauntletBest ? `<span class="tr-item gauntlet">连战最高 <b>${s.gauntletBest}</b> 胜</span>` : '')
    + (withReset ? '<button class="tr-reset" data-act="reset-stats" title="清空本地战绩">清零</button>' : '');
}

function statsDeckLine(s) {
  const keys = Object.keys(s.byDeck);
  if (!keys.length) return '';
  const top = keys
    .map((k) => ({ k, v: s.byDeck[k] }))
    .filter((x) => x.v && x.v.played > 0)
    .sort((a, b) => b.v.played - a.v.played)
    .slice(0, 3);
  if (!top.length) return '';
  return '<span class="tr-sub">常用卡组</span>' + top.map((x) => {
    const nm = battleDeckLabel(x.k);
    return `<span class="tr-deck" title="${escAttr(nm)}">${escAttr(nm.length > 8 ? nm.slice(0, 8) + '…' : nm)}`
      + `<b>${x.v.wins}/${x.v.played}</b></span>`;
  }).join('');
}

function renderTitleRecord() {
  if (!el.titleRecord) return;
  const s = readStats();
  el.titleRecord.innerHTML = `<div class="tr-line">${statsLine(s, true)}</div>`
    + `<div class="tr-line tr-decks">${statsDeckLine(s)}</div>`;
}

/* 难度与先后手选项条 */
function renderTitleSettings() {
  if (el.diffOpts) {
    el.diffOpts.innerHTML = AI_LEVELS.map((lv, i) =>
      `<button class="ts-chip${i === currentLevel() ? ' on' : ''}" data-diff="${i}" title="${escAttr(lv.desc)}">${lv.name}</button>`).join('');
  }
  if (el.firstOpts) {
    el.firstOpts.innerHTML = FIRST_OPTIONS.map(([v, t]) =>
      `<button class="ts-chip${AI_FIRST === v ? ' on' : ''}" data-first="${v}">${t}</button>`).join('');
  }
  if (el.diffDesc) {
    const lv = AI_LEVELS[currentLevel()];
    el.diffDesc.textContent = lv.desc;
  }
  renderTitleRecord();
}

function pickLevel(i) {
  setAiLevel(i);
  writePref('level', currentLevel());
  renderTitleSettings();
  SFX.play('click');
}

function pickFirst(v) {
  setAiFirst(v);
  writePref('first', AI_FIRST);
  renderTitleSettings();
  SFX.play('click');
}

function currentLevel() {
  return clamp(AI_LEVEL | 0, 0, AI_LEVELS.length - 1);
}

/* 结算界面补一行本局信息与累计战绩 */
function renderResultRecord(win, rounds, kills) {
  if (!el.resultRecord) return;
  const s = readStats();
  const lv = AI_LEVELS[currentLevel()];
  el.resultRecord.innerHTML = `<div class="rr-this">难度<b>${lv.name}</b> · 本局<b>${rounds}</b>回合 · 击毁<b>${kills}</b>个单位</div>`
    + `<div class="tr-line">${statsLine(s, false)}</div>`;
}

/* ---------------- 界面入口 ---------------- */
function openRules() {
  el.rules.classList.remove('hidden');
  SFX.play('click');
}

function backToTitle() {
  forceCloseDialog();
  Gauntlet.active = false;
  Gauntlet.alive = false;
  Gauntlet.wins = 0;
  S = null;
  UI.over = false;
  UI.lock = false;
  UI.handSel = null;
  UI.unitSel = null;
  el.result.classList.add('hidden');
  el.mulligan.classList.add('hidden');
  if (el.weatherFx) el.weatherFx.className = 'weather-overlay';
  if (el.enemyHand) el.enemyHand.classList.add('hidden');
  el.title.classList.remove('hidden');
  renderTitleDeck();
  renderTitleSettings();
  SFX.play('click');
}

function toggleSound() {
  SFX.enabled = !SFX.enabled;
  syncSoundUI();
  writePref('sound', SFX.enabled);
  if (SFX.enabled) SFX.play('click');
}

/* 音量滑杆：即时生效 + 写入偏好；拖拽中不逐格写盘，松手/change 再存 */
function onVolumeInput(node) {
  const v = Number(node.value) / 100;
  SFX.setVolume(v);
  const out = document.getElementById('volOut');
  if (out) out.textContent = Math.round(v * 100);
  if (v > 0 && !SFX.enabled) { SFX.enabled = true; syncSoundUI(); }
}
function saveVolumePref() {
  writePref('vol', Math.round(SFX.volume * 100));
}

/* 把开关/音量同步到菜单 UI（启动、切账号时也会调用） */
function syncSoundUI() {
  const btn = document.getElementById('soundBtn');
  if (btn) btn.textContent = SFX.enabled ? '音效 开' : '音效 关';
  const slider = document.getElementById('volSlider');
  if (slider) slider.value = String(Math.round(SFX.volume * 100));
  const out = document.getElementById('volOut');
  if (out) out.textContent = String(Math.round(SFX.volume * 100));
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.style.setProperty('--sfx-vol', String(SFX.volume));
  }
}

/* 悬停反馈音：只在“可行动”元素首次进入时播一下，避免划过即响的噪声感 */
function initHoverSfx() {
  let lastEl = null;
  document.addEventListener('pointerover', (e) => {
    const t = e.target;
    if (!t || t === lastEl || !t.closest) return;
    const hot = t.closest('.hand-card.playable, .card.ready-glow, .btn-start, .faction-card');
    lastEl = t;
    if (hot) SFX.play('hover');
  });
}

/* ---------------- 右键查看详情（全局） ---------------- */
function isInspectOpen() {
  return !!(el.inspect && !el.inspect.classList.contains('hidden'));
}

function closeInspect() {
  if (el.inspect) el.inspect.classList.add('hidden');
}

function openInspect(x, y, html) {
  if (!el.inspect || !el.inspectBody) return;
  el.inspectBody.innerHTML = html;
  el.inspect.classList.remove('hidden');
  /* 先渲染再量尺寸，保证面板不超出窗口 */
  const w = el.inspect.offsetWidth;
  const h = el.inspect.offsetHeight;
  el.inspect.style.left = Math.max(12, Math.min(x + 16, window.innerWidth - w - 12)) + 'px';
  el.inspect.style.top = Math.max(12, Math.min(y + 12, window.innerHeight - h - 12)) + 'px';
}

const ipRow = (label, value) => `<div class="ip-row"><span>${label}</span><b>${value}</b></div>`;

/* 右键目标 → 卡牌定义（场上单位额外带上当前对象） */
function inspectSource(target) {
  const node = target && target.closest ? target : null;
  if (!node) return null;

  const unit = node.closest('[data-unit]');
  if (unit) {
    const u = findUnitByUid(unit.dataset.unit);
    /* 敌方隐蔽单位不透露卡面信息 */
    if (u && u.owner === 'enemy' && u.keywords.includes('covert')) return { covert: true };
    if (u) return { def: CARDS[u.id], u };
  }
  const tile = node.closest('[data-card]');
  if (tile && CARDS[tile.dataset.card]) return { def: CARDS[tile.dataset.card] };

  const row = node.closest('[data-remove]');
  if (row && CARDS[row.dataset.remove]) return { def: CARDS[row.dataset.remove] };

  const held = node.closest('[data-uid]');
  if (held && S) {
    const c = S.player.hand.find((x) => x.uid === held.dataset.uid);
    if (c) return { def: CARDS[c.id] };
  }

  const hidden = node.closest('[data-trap-hidden]');
  if (hidden && S) return { unknown: true, n: S.enemy.traps.length };
  return null;
}

function inspectUnknownHtml(n) {
  return `<div class="ip-info">
    <div class="ip-name">敌方反制<i>COUNTERMEASURE</i></div>
    <div class="ip-rows">${ipRow('埋伏张数', n)}</div>
    <div class="ip-block"><h4>说明</h4><p>反制卡秘密部署，要等它触发（敌方单位发起攻击时）才会揭晓。本作所有反制都是：对攻击者造成伤害。</p></div>
  </div>`;
}

function inspectCovertHtml() {
  return `<div class="ip-info">
    <div class="ip-name">隐蔽单位<i>COVERT UNIT</i></div>
    <div class="ip-rows">${ipRow('状态', '背面朝上 · 卡面隐藏')}</div>
    <div class="ip-block"><h4>说明</h4><p>该单位处于隐蔽状态：卡面信息对你隐藏，也不会被敌方指令指定。它发起攻击或被攻击后即会显形。</p></div>
  </div>`;
}

/* 场上单位的实时状态 */
function unitStateParts(u) {
  const parts = [];
  parts.push(u.owner === 'player' ? '我方' : '敌方');
  parts.push(u.zoneKey.endsWith('Front') ? '前线' : '支援线');
  parts.push(u.attacksLeft > 0 ? `可攻击 ${u.attacksLeft} 次` : '本回合已行动');
  if (u.moved) parts.push('已移动');
  if (u.pinned) parts.push('被压制');
  if (u.keywords.includes('smoke')) parts.push('烟幕中');
  if (u.keywords.includes('shock')) parts.push('冲击未用');
  if (u.keywords.includes('covert')) parts.push('隐蔽中');
  if (u.veteranUp) parts.push('老兵 +1/+1');
  if (u.keywords.includes('ambush') && !u.ambushUsed) parts.push('伏击可用');
  if (u.buffed) parts.push('已被增益');
  if (isGuardProtected(u)) parts.push('受相邻守卫保护');
  if (u.slot === HQ_GUARD_SLOT && hqGuarded(u.owner)) parts.push('保护总部');
  return parts;
}

function inspectCardHtml(def, u) {
  const f = FACTIONS[def.faction] || { name: def.faction, color: '#c9a44f' };
  const rar = RARITIES[def.rarity] || { label: '普通' };
  const typeLabel = def.type === 'unit' ? UNIT_TYPES[def.ut].label
    : def.type === 'counter' ? '反制卡' : def.type === 'event' ? '事件卡' : '指令卡';
  const rows = [
    ipRow('国家', `<span style="color:${f.color}">${f.name}</span>`),
    ipRow('类型', typeLabel),
    ipRow('稀有度', `${rar.label}（同名上限 ${copyLimit(def.id)} 张）`),
    ipRow('指挥点', def.cost)
  ];
  if (def.type === 'unit') {
    rows.push(ipRow('攻击 / 防御', u ? `${effAtk(u)} / ${u.hp} <i>（卡面 ${def.atk} / ${def.hp}）</i>` : `${def.atk} / ${def.hp}`));
    rows.push(ipRow('行动花费', u ? opOf(u) : (def.op || 0)));
    rows.push(ipRow('重甲', (u ? u.armor : def.armor) || 0));
  } else if (Array.isArray(def.val)) {
    rows.push(ipRow('效果数值', `+${def.val[0]} / +${def.val[1]}`));
  } else if (typeof def.val === 'number') {
    rows.push(ipRow('效果数值', def.val));
  }
  if (def.set) rows.push(ipRow('设置', def.set));

  const kws = cardKwList(def);
  const kwHtml = kws.length
    ? kws.map((k) => `<div class="ip-kw${k.impl ? '' : ' na'}"><span class="kw-tag${k.impl ? '' : ' na'}">${k.label}</span><p>${k.desc}${k.impl ? '' : '<i>（本作未实现，仅作图鉴）</i>'}</p></div>`).join('')
    : '<div class="ip-none">这张卡没有词条</div>';

  const sim = def.sim ? def.sim.replace(/^本作生效：/, '') : '';
  const blocks = [`<div class="ip-block"><h4>卡面原文（官网）</h4><p>${def.text || '（官网未提供卡面文字）'}</p></div>`];
  if (sim && sim !== def.text) {
    blocks.push(`<div class="ip-block sim"><h4>本作执行</h4><p>${sim}</p>`
      + (def.fuzzy ? '<p class="ip-warn">官网机制本作未完整还原，按上面的简化规则结算。</p>' : '') + '</div>');
  }

  return `<div class="ip-card">
    <div class="ip-art">${cardArt(def)}</div>
    <div class="ip-info">
      <div class="ip-name">${def.name}<i>${def.en}</i></div>
      <div class="ip-rows">${rows.join('')}</div>
      ${u ? `<div class="ip-state">${unitStateParts(u).join(' · ')}</div>` : ''}
      <div class="ip-sub">词条</div>
      <div class="ip-kws">${kwHtml}</div>
      ${blocks.join('')}
    </div>
  </div>`;
}

function bindInspect() {
  document.addEventListener('contextmenu', (e) => {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    e.preventDefault();
    if (el.inspect && el.inspect.contains(t)) return;
    if (t && t.closest && t.closest('#inspectClose')) { closeInspect(); return; }
    const src = inspectSource(t);
    if (!src) { closeInspect(); return; }
    if (src.unknown) openInspect(e.clientX, e.clientY, inspectUnknownHtml(src.n));
    else if (src.covert) openInspect(e.clientX, e.clientY, inspectCovertHtml());
    else if (src.def) openInspect(e.clientX, e.clientY, inspectCardHtml(src.def, src.u));
  });

  /* 左键点面板外就收起；右键交给 contextmenu 直接刷新内容 */
  document.addEventListener('pointerdown', (e) => {
    if (!isInspectOpen() || e.button === 2) return;
    if (el.inspect && el.inspect.contains(e.target)) return;
    closeInspect();
  }, true);

  onNode('inspectClose', 'click', closeInspect);
}

/* ---------------- 事件绑定 ---------------- */
function onNode(id, type, fn) {
  const node = document.getElementById(id);
  if (node) node.addEventListener(type, fn);
}

function bindEvents() {
  /* 右上齿轮菜单：点按钮展开，点菜单项或空白处收起 */
  const gearBtn = document.getElementById('gearBtn');
  const toolsMenu = document.getElementById('toolsMenu');
  if (gearBtn && toolsMenu) {
    const closeMenu = () => {
      toolsMenu.classList.add('hidden');
      gearBtn.classList.remove('open');
    };
    gearBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = toolsMenu.classList.contains('hidden');
      toolsMenu.classList.toggle('hidden', !willOpen);
      gearBtn.classList.toggle('open', willOpen);
      if (willOpen) SFX.play('click');
    });
    toolsMenu.addEventListener('click', closeMenu);
    document.addEventListener('click', closeMenu);
  }
  onNode('soundBtn', 'click', toggleSound);
  onNode('onlineCountChip', 'click', togglePresencePop);
  const volSlider = document.getElementById('volSlider');
  if (volSlider) {
    volSlider.addEventListener('input', () => onVolumeInput(volSlider));
    volSlider.addEventListener('change', () => { saveVolumePref(); SFX.play('dragOver'); });
  }
  onNode('rulesBtn', 'click', openRules);
  onNode('titleRulesBtn', 'click', openRules);
  onNode('codexBtn', 'click', openCodex);
  onNode('codexBtn2', 'click', openCodex);
  onNode('gachaBtn', 'click', openGacha);
  onNode('gachaBtn2', 'click', openGacha);
  onNode('gachaClose', 'click', closeGacha);
  onNode('gachaOpen', 'click', () => doPull(1));
  onNode('gachaOpen5', 'click', () => doPull(5));
  onNode('gachaOddsBtn', 'click', toggleGachaOdds);
  onNode('gachaNation', 'change', renderGachaWallet);
  onNode('enemyHandBtn', 'click', openEnemyHand);
  onNode('enemyHandClose', 'click', closeEnemyHand);
  onNode('codexClose', 'click', closeCodex);
  onNode('codexReset', 'click', resetCodex);
  onNode('codexMore', 'click', () => {
    codex.shown += CODEX_PAGE;
    SFX.play('click');
    renderCodex();
  });
  if (el.codexSearch) {
    el.codexSearch.addEventListener('input', () => {
      codex.q = el.codexSearch.value;
      codex.shown = CODEX_PAGE;
      if (el.codexGrid) el.codexGrid.scrollTop = 0;
      renderCodex();
    });
  }
  if (el.codexSet) {
    el.codexSet.addEventListener('change', () => codexFilterAction('set', el.codexSet.value));
  }
  if (el.codexSort) {
    el.codexSort.addEventListener('change', () => {
      codex.sort = el.codexSort.value;
      codex.shown = CODEX_PAGE;
      if (el.codexGrid) el.codexGrid.scrollTop = 0;
      renderCodex();
    });
  }
  if (el.codex) {
    el.codex.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-cx-nation],[data-cx-type],[data-cx-rarity],[data-cx-kw],[data-cx-owned]');
      if (!chip) return;
      const d = chip.dataset;
      if (d.cxNation !== undefined) codexFilterAction('nation', d.cxNation);
      else if (d.cxType !== undefined) codexFilterAction('type', d.cxType);
      else if (d.cxRarity !== undefined) codexFilterAction('rarity', d.cxRarity);
      else if (d.cxOwned !== undefined) codexFilterAction('owned', d.cxOwned);
      else if (d.cxKw !== undefined) codexFilterAction('kw', d.cxKw);
    });
  }
  onNode('closeRulesBtn', 'click', () => el.rules.classList.add('hidden'));
  onNode('startBtn', 'click', () => { Gauntlet.active = false; Gauntlet.alive = false; Gauntlet.wins = 0; SFX.play('click'); startGame(); });
  onNode('gauntletBtn', 'click', () => { startGauntlet(); });
  onNode('onlineBtn', 'click', openOnlinePanel);
  onNode('buildBtn', 'click', openDeckScreen);
  onNode('againBtn', 'click', () => { if (Online.active) { onlineAgain(); return; } if (Gauntlet.active) { gauntletNext(); return; } SFX.play('click'); startGame(); });
  onNode('backTitleBtn', 'click', () => { if (Online.active) { onlineBackToTitle(); return; } backToTitle(); });
  onNode('mulliganConfirm', 'click', confirmMulligan);
  onNode('logToggle', 'click', toggleBattleLog);
  onNode('logFilter', 'click', cycleLogFilter);
  onNode('tempoBtn', 'click', cycleTempo);

  /* 难度 / 先后手 / 战绩清零 */
  if (el.titleSettings) {
    el.titleSettings.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-diff],[data-first]');
      if (chip) {
        if (chip.dataset.diff !== undefined) pickLevel(chip.dataset.diff);
        else pickFirst(chip.dataset.first);
        return;
      }
      const rst = e.target.closest('[data-act="reset-stats"]');
      if (rst) resetStats();
    });
  }

  onNode('deckClose', 'click', closeDeckScreen);
  onNode('deckSave', 'click', deckSaveAndClose);
  onNode('deckUse', 'click', useCurrentDeck);
  onNode('deckNew', 'click', newDeckDraft);
  onNode('deckExport', 'click', exportDeckCode);
  onNode('deckImport', 'click', importDeckCode);
  onNode('deckReset', 'click', resetDeckFilters);
  if (el.deckSearch) {
    /* 输入时稍作等待再筛选，避免每敲一个字就整片重绘卡池 */
    el.deckSearch.addEventListener('input', () => {
      deckQuery = el.deckSearch.value;
      clearTimeout(deckSearchTimer);
      deckSearchTimer = setTimeout(renderDeckPool, 120);
    });
    el.deckSearch.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      e.stopPropagation();
      clearTimeout(deckSearchTimer);
      renderDeckPool();
    });
  }
  if (el.deckCost) {
    el.deckCost.addEventListener('change', () => {
      deckCostFilter = el.deckCost.value;
      SFX.play('click');
      renderDeckPool();
    });
  }
  if (el.deckSet) {
    el.deckSet.addEventListener('change', () => {
      deckSetFilter = el.deckSet.value;
      SFX.play('click');
      renderDeckPool();
    });
  }
  if (el.deckSort) {
    el.deckSort.addEventListener('change', () => {
      deckSortMode = el.deckSort.value;
      SFX.play('click');
      renderDeckPool();
    });
  }
  onNode('deckAuto', 'click', async () => {
    if (deckEdit.ids.length && !(await askConfirm('自动组卡会替换当前卡组里的全部卡牌，继续？', {
      title: '自动组卡', ok: '替换'
    }))) return;
    deckEdit.ids = autoDeckOwned(deckEdit.main, deckEdit.ally);
    deckEdit.dirty = true;
    deckMsg = '';
    SFX.play('click');
    renderDeckScreen();
  });
  onNode('deckClear', 'click', async () => {
    if (deckEdit.ids.length && !(await askConfirm('清空当前卡组里的全部卡牌？', {
      title: '清空卡组', ok: '清空'
    }))) return;
    deckEdit.ids = [];
    deckEdit.dirty = true;
    deckMsg = '';
    SFX.play('click');
    renderDeckScreen();
  });

  if (el.deckName) onNode('deckName', 'click', renameCurrentDeck);

  if (el.deckList) {
    el.deckList.addEventListener('click', (e) => {
      const act = e.target.closest('[data-deck-act]');
      if (act) { deckAction(act.dataset.deckAct, act.dataset.deckId || null); return; }
      const item = e.target.closest('[data-deck]');
      if (item) editDeckFromList(item.dataset.deck);
    });
  }

  /* 页内对话框：点遮罩 / Esc 等于取消，Enter 等于确定 */
  if (el.dialog) {
    el.dialog.addEventListener('click', (e) => {
      if (e.target === el.dialog) { SFX.play('click'); settleDialog(dialogCancelValue()); }
    });
    onNode('dlgOk', 'click', () => { SFX.play('click'); settleDialog(dialogOkValue()); });
    onNode('dlgCancel', 'click', () => { SFX.play('click'); settleDialog(dialogCancelValue()); });
    el.dlgInput.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      const ok = e.key === 'Enter';
      if (ok) SFX.play('click'); else SFX.play('deny');
      settleDialog(ok ? dialogOkValue() : dialogCancelValue());
    });
    el.dlgArea.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        SFX.play('deny');
        settleDialog(dialogCancelValue());
        return;
      }
      /* 没有换行时 Enter 等于确定（导入粘完就能提交），分享码展示框则等于关闭 */
      if (e.key !== 'Enter' || e.shiftKey || el.dlgArea.value.indexOf('\n') >= 0) return;
      e.preventDefault();
      e.stopPropagation();
      SFX.play('click');
      settleDialog(dialogOkValue());
    });
  }

  if (el.deckPicker) {
    el.deckPicker.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-title-deck]');
      if (!btn) return;
      const id = btn.dataset.titleDeck || null;
      /* 选中的卡组就是出战卡组（写盘，刷新不丢）；选「推荐卡组」只是本局临时覆盖 */
      if (id) setActiveDeck(id);
      selectedDeckId = id;
      const d = id ? findDeck(id) : null;
      if (d) {
        selectedFaction = d.main;
        selectedAlly = d.ally;
      }
      syncTitleSelection();
      renderTitleDeck();
      SFX.play('click');
    });
  }

  const factionSelect = document.getElementById('factionSelect');
  if (factionSelect) {
    factionSelect.addEventListener('click', (e) => {
      const btn = e.target.closest('.faction-card');
      if (btn) pickFaction(btn.dataset.faction);
    });
  }

  const allySelect = document.getElementById('allySelect');
  if (allySelect) {
    allySelect.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-ally]');
      if (chip) pickAlly(chip.dataset.ally || null);
    });
  }

  if (el.deckNations) {
    el.deckNations.addEventListener('click', (e) => {
      const filterBtn = e.target.closest('[data-filter]');
      if (filterBtn) {
        deckFilter = filterBtn.dataset.filter;
        SFX.play('click');
        renderDeckNations();
        renderDeckPool();
        return;
      }
      const missBtn = e.target.closest('[data-missing]');
      if (missBtn) {
        deckShowMissing = !deckShowMissing;
        SFX.play('click');
        renderDeckNations();
        renderDeckPool();
        return;
      }
      const mainBtn = e.target.closest('[data-main]');
      if (mainBtn) { pickDeckMain(mainBtn.dataset.main); return; }
      const allyBtn = e.target.closest('[data-ally]');
      if (allyBtn) pickDeckAlly(allyBtn.dataset.ally || null);
    });
  }

  if (el.deckPool) {
    el.deckPool.addEventListener('click', (e) => {
      const goto = e.target.closest('[data-goto-gacha]');
      if (goto) { gotoGachaFor(goto.dataset.gotoGacha); return; }
      const minus = e.target.closest('[data-minus]');
      if (minus) { deckRemove(minus.dataset.minus); return; }
      const plus = e.target.closest('[data-plus]');
      if (plus) { deckAdd(plus.dataset.plus); return; }
      const tile = e.target.closest('[data-card]');
      if (tile) {
        if (tile.classList.contains('locked')) gotoGachaFor(tile.dataset.card);
        else deckAdd(tile.dataset.card);
      }
    });
  }

  if (el.deckSuggest) {
    el.deckSuggest.addEventListener('click', (e) => {
      const fill = e.target.closest('[data-deck-fill]');
      if (fill) { fillDeckFromSuggestions(); return; }
      const add = e.target.closest('[data-suggest-add]');
      if (add) deckAdd(add.dataset.suggestAdd);
    });
  }

  if (el.deckStats) {
    el.deckStats.addEventListener('click', (e) => {
      const name = e.target.closest('[data-locate]');
      if (name) { locatePoolCard(name.dataset.locate); return; }
      const row = e.target.closest('[data-remove]');
      if (row) deckRemove(row.dataset.remove);
    });
  }

  if (el.hand) {
    /* 按住手牌拖动出牌；没拖动则视为点击，保留“选中 → 点目标”的流程 */
    el.hand.addEventListener('pointerdown', onHandPointerDown);
    el.hand.addEventListener('dragstart', (e) => e.preventDefault());
  }

  if (el.mulliganCards) {
    el.mulliganCards.addEventListener('click', (e) => {
      const card = e.target.closest('.mulligan-card');
      if (!card) return;
      const id = card.dataset.uid;
      if (UI.mulliganSel.has(id)) UI.mulliganSel.delete(id);
      else UI.mulliganSel.add(id);
      SFX.play('click');
      renderMulliganCards();
    });
  }

  if (el.turnControls) {
    el.turnControls.addEventListener('click', (e) => {
      if (e.target.closest('#endTurnBtn')) endPlayerTurn();
    });
  }

  if (el.board) {
    el.board.addEventListener('click', (e) => {
      const unit = e.target.closest('[data-unit]');
      if (unit) { onUnitClick(unit.dataset.unit); return; }
      const hq = e.target.closest('[data-hq]');
      if (hq) { onHqClick(hq.dataset.hq); return; }
      const slot = e.target.closest('[data-slot]');
      if (slot) {
        const parts = slot.dataset.slot.split(':');
        onSlotClick(parts[0], Number(parts[1]));
      }
    });
  }

  document.addEventListener('keydown', (e) => {
    if (isDialogOpen()) {
      /* 弹窗打开时吃掉快捷键，输入框自己的 Enter / Esc 在上面的监听里处理 */
      if (e.key === 'Escape') { e.preventDefault(); settleDialog(dialogCancelValue()); }
      return;
    }
    if (e.key === 'Escape') {
      if (isInspectOpen()) { closeInspect(); return; }
      if (el.enemyHand && !el.enemyHand.classList.contains('hidden')) { closeEnemyHand(); return; }
      if (el.deckScreen && !el.deckScreen.classList.contains('hidden')) { closeDeckScreen(); return; }
      if (el.rules && !el.rules.classList.contains('hidden')) { el.rules.classList.add('hidden'); return; }
      if (el.codex && !el.codex.classList.contains('hidden')) { closeCodex(); return; }
      if (!S || UI.lock || S.winner) return;
      UI.handSel = null;
      UI.unitSel = null;
      render();
      return;
    }
    if (e.key === 'Enter' && S && S.phase === 'battle' && S.turn === 'player' && !UI.lock && !S.winner) {
      endPlayerTurn();
    }
  });

  bindInspect();

  /* 在线对战大厅 */
  onNode('onlineCreateBtn', 'click', onlineCreate);
  onNode('onlineJoinBtn', 'click', onlineJoin);
  onNode('onlineQuickBtn', 'click', onlineQuick);
  onNode('onlineQuickCancel', 'click', onlineCancelQuick);
  onNode('onlineLeaveLobby', 'click', onlineLeaveLobby);
  onNode('onlineClose', 'click', onlineCloseLobby);
  onNode('onlineCopyBtn', 'click', () => {
    const code = Online.roomId || '';
    if (!code) return;
    const done = () => onlineMsg('房间码已复制');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(done, () => onlineMsg('房间码：' + code));
    else onlineMsg('房间码：' + code);
  });
  const onlineCodeInput = document.getElementById('onlineCode');
  if (onlineCodeInput) {
    onlineCodeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); onlineJoin(); } });
  }

  /* 齿轮菜单里的“认输”：仅在线对局中生效 */
  onNode('resignBtn', 'click', () => { if (Online.active) onlineResign(); else flashHint('当前不是在线对局'); });

  window.addEventListener('resize', fitStage);
  window.addEventListener('orientationchange', fitStage);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', fitStage);
}

function boot() {
  ensureGachaInit();
  applyPrefsToUI();
  bindEvents();
  bindAuthEvents();
  fitStage();
  renderKwGlossary();
  renderFactionCards();
  syncTitleSelection();
  renderTitleDeck();
  renderTitleSettings();
  renderTitleAccount();
  renderWalletChip();
  syncSoundUI();
  initHoverSfx();
  initAuthFlow();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
