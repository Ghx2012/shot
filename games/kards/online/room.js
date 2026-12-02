'use strict';

/* =========================================================
   Kards 2.0 · 在线对战 · 房间管理（服务端权威状态机）
   - 房间保存在进程内存 Map；单进程模型（与现有 server 一致）
   - 引擎在各自 vm context 内运行，A=player / B=enemy
   - 每个玩家只收到 buildView(S, seat)：按自己视角重排 + 遮蔽后的状态
   - 所有动作在此校验：必须是当前回合座位、只能操作自己的单位/手牌
   ========================================================= */

const crypto = require('node:crypto');
const { createEngine, SEAT_SIDE, otherSeat } = require('./engine-host.js');
const { buildView, swapSide } = require('./protocol.js');

/* 只读校验用的共享引擎（autoDeck / deckErrors 不触碰 S，可安全共用） */
let __validator = null;
function validator() {
  if (!__validator) __validator = createEngine().K;
  return __validator;
}

const CODE_ALPHABET = 'ACDEFGHJKLMNPQRSTUVWXYZ23456789'; // 去掉易混字符
function genRoomId(exists) {
  for (let attempt = 0; attempt < 8; attempt++) {
    let s = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) s += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    if (!exists(s)) return s;
  }
  return Date.now().toString(36).toUpperCase();
}

/* 生命周期常量 */
const WAIT_TTL_MS = 15 * 60 * 1000;   // 等人加入
const OVER_TTL_MS = 5 * 60 * 1000;    // 终局保留
const IDLE_TTL_MS = 30 * 60 * 1000;   // 对局静默
const SWEEP_MS = 60 * 1000;
const HEARTBEAT_MS = 20 * 1000;

/* 回合计时：调度阶段每人一次；战斗阶段每回合限时，超时自动结束回合，连续超时判负 */
const MULLIGAN_MS = 60 * 1000;
const TURN_MS = 90 * 1000;
const TIMEOUT_LIMIT = 3;
const TICK_MS = 1000;

/* 单人对局里 startGame 只取前 DECK_SIZE 张并做校验，非法退回推荐卡组——在线保持一致 */
function resolveDeck(raw) {
  const V = validator();
  const size = V.DECK_SIZE;
  let main = raw && raw.main;
  if (!V.FACTIONS[main]) main = 'ussr';
  let ally = raw && raw.ally;
  if (!ally || ally === main || !V.FACTIONS[ally]) ally = null;
  let ids = Array.isArray(raw && raw.ids) ? raw.ids.slice(0, size) : [];
  const bad = !ids.length || V.deckErrors(ids, main, ally).length > 0;
  if (bad) { ids = V.autoDeck(main, ally); }
  return { main, ally, ids };
}

function managerOptions(options) {
  const opts = options || {};
  return {
    waitTtl: opts.waitTtl || WAIT_TTL_MS,
    overTtl: opts.overTtl || OVER_TTL_MS,
    idleTtl: opts.idleTtl || IDLE_TTL_MS,
    mulliganMs: (opts.mulliganMs === 0 ? 0 : opts.mulliganMs) || MULLIGAN_MS,
    turnMs: (opts.turnMs === 0 ? 0 : opts.turnMs) || TURN_MS,
    timeoutLimit: opts.timeoutLimit || TIMEOUT_LIMIT,
    onEnd: opts.onEnd || null // (result) => {} 供战绩记录钩子
  };
}

function createRoomManager(options) {
  const OPT = managerOptions(options);
  const ROOMS = new Map();
  const QUICK = [];
  const PENDING = new Map(); // userId -> {roomId, seat}：排队方配对成功后待领取

  /* ---------- 内部工具 ---------- */
  function findRoomOwned(userId) {
    for (const r of ROOMS.values()) {
      for (const seat of ['A', 'B']) if (r.players[seat] && r.players[seat].userId === userId) return { room: r, seat };
    }
    return null;
  }
  function userInQuick(userId) { return QUICK.some((q) => q.userId === userId); }

  function push(room, seat, obj) {
    const p = room.players[seat];
    if (!p || !p.res || p.res.writableEnded) return;
    try { p.res.write('id: ' + room.seq + '\ndata: ' + JSON.stringify(obj) + '\n\n'); } catch (e) { /* 连接已断 */ }
  }
  function opponentOf(room, seat) { return room.players[otherSeat(seat)] || null; }

  /* 组一份发给某座位的完整快照 */
  function snapshot(room, seat) {
    const me = room.players[seat];
    const opp = opponentOf(room, seat);
    const base = {
      type: 'state', seq: room.seq, roomId: room.id, phase: room.phase,
      you: { seat, username: me ? me.username : null },
      opp: opp ? { username: opp.username, connected: !!opp.res } : { username: null, connected: false },
      youSeatSide: SEAT_SIDE[seat]
    };
    if (room.engine && room.S0) {
      const S = room.engine.K.getState();
      base.view = buildView(S, seat);
      base.turnSeat = S.turn === 'player' ? 'A' : 'B';
      base.winnerSeat = S.winner ? (S.winner === 'player' ? 'A' : 'B') : null;
    }
    if (room.phase === 'over' && room.endInfo) {
      base.endReason = room.endInfo.reason;
      base.endSeat = room.endInfo.seat;
    }
    /* 计时信息：未到期的回合附带截止时间，前端据此渲染倒计时 */
    if (room.deadline && room.deadline.seat && room.phase !== 'over') {
      const rem = room.deadline.at - Date.now();
      if (rem > 0) {
        base.deadline = { seat: room.deadline.seat, at: room.deadline.at, remainMs: rem,
          phase: room.phase === 'mulligan' ? 'mulligan' : 'battle', timeoutLimit: OPT.timeoutLimit };
      }
    }
    return base;
  }

  function broadcast(room) { push(room, 'A', snapshot(room, 'A')); push(room, 'B', snapshot(room, 'B')); }
  function bump(room) { room.seq += 1; room.lastActivity = Date.now(); }

  /* 终局统一处理：置 over → 广播 → 触发战绩钩子（钩子异常不影响对局） */
  function finishRoom(room, winnerSide, resignedSeat, endReason) {
    room.phase = 'over';
    room.deadline = null;
    room.endInfo = { reason: endReason || 'normal', seat: resignedSeat || null };
    bump(room);
    broadcast(room);
    if (!OPT.onEnd) return;
    const S = room.engine.K.getState();
    try {
      OPT.onEnd({
        roomId: room.id, mode: room.mode,
        winnerSeat: winnerSide === 'player' ? 'A' : 'B',
        a: { userId: room.players.A.userId, username: room.players.A.username, deck: room.players.A.deck },
        b: { userId: room.players.B.userId, username: room.players.B.username, deck: room.players.B.deck },
        round: S.round, turns: S.player.turnsTaken + S.enemy.turnsTaken,
        resigned: resignedSeat || null,
        ended: endReason || 'normal'
      });
    } catch (e) { /* ignore */ }
  }

  /* ---------- 建房 ---------- */
  function makeRoom(mode) {
    const room = {
      id: genRoomId((rid) => ROOMS.has(rid)), mode, phase: 'waiting', createdAt: Date.now(), lastActivity: Date.now(),
      players: { A: null, B: null }, engine: null, S0: false, seq: 0,
      mulliganReady: { A: false, B: false }, deadline: null, timeouts: { A: 0, B: 0 }, endInfo: null
    };
    ROOMS.set(room.id, room);
    return room;
  }

  /* 两名玩家到齐即开局 */
  function startIfReady(room) {
    if (!room.players.A || !room.players.B || room.engine) return;
    const engine = createEngine();
    const K = engine.K;
    K.setAiLevel(1);          // 标准调参 → 无起手惩罚、无额外抽牌，双人对称
    K.setAiFirst('random');
    const pd = room.players.A.deck;
    const ed = room.players.B.deck;
    const S = K.setupGame({ main: pd.main, ally: pd.ally, ids: pd.ids }, { main: ed.main, ally: ed.ally, ids: ed.ids });
    /* 去掉单人那行“AI 难度”日志，换成中性的对战开始提示 */
    S.log = [{ side: 'system', text: `在线对战开始 · ${room.players.A.username} 对 ${room.players.B.username} · ${S.first === 'player' ? room.players.A.username : room.players.B.username} 先手` }];
    room.engine = engine;
    room.S0 = true;
    room.phase = 'mulligan';
    room.mulliganReady = { A: false, B: false };
    room.timeouts = { A: 0, B: 0 };
    /* 调度限时：双方共用一个截止点，到时各自自动跳过 */
    if (OPT.mulliganMs > 0) room.deadline = { seat: 'AB', at: Date.now() + OPT.mulliganMs };
    bump(room);
    broadcast(room);
  }

  /* 双方 mulligan 就绪 → 进入战斗，先手方开始回合 */
  function maybeBeginBattle(room) {
    if (room.phase !== 'mulligan') return;
    if (!room.mulliganReady.A || !room.mulliganReady.B) return;
    const K = room.engine.K;
    const S = K.getState();
    K.beginSideTurn(S.first);
    room.phase = 'battle';
    armTurnDeadline(room);
    bump(room);
    broadcast(room);
  }

  /* ---------- 回合计时 ---------- */
  function currentSeat(room) {
    const t = room.engine.K.getState().turn;
    return t === 'player' ? 'A' : 'B';
  }

  function armTurnDeadline(room) {
    if (OPT.turnMs <= 0) { room.deadline = null; return; }
    room.deadline = { seat: currentSeat(room), at: Date.now() + OPT.turnMs };
  }

  function applyTimeout(room, seat) {
    const K = room.engine.K;
    const S = K.getState();
    room.timeouts[seat] = (room.timeouts[seat] || 0) + 1;
    if (room.timeouts[seat] >= OPT.timeoutLimit) {
      S.winner = swapSide(SEAT_SIDE[seat]);           // 当前局内即时生效，重连快照可见
      finishRoom(room, S.winner, seat, 'timeout');    // 连续超时判负
      return;
    }
    K.beginSideTurn(swapSide(SEAT_SIDE[seat]));        // 单次超时：自动结束回合
    armTurnDeadline(room);
    bump(room);
    const after = K.getState();
    if (after.winner) finishRoom(room, after.winner, null, 'normal');
    else broadcast(room);
  }

  /* 每秒扫描所有房间的截止点；由 setInterval 驱动，也供测试直接调用 */
  function tick() {
    const now = Date.now();
    for (const room of Array.from(ROOMS.values())) {
      if (!room.deadline || room.phase === 'over' || !ROOMS.has(room.id)) continue;
      if (now < room.deadline.at) continue;
      const d = room.deadline;
      if (room.phase === 'mulligan') {
        let changed = false;
        for (const seat of ['A', 'B']) {
          if (!room.mulliganReady[seat] && room.players[seat]) {
            room.mulliganReady[seat] = true;
            changed = true;
          }
        }
        room.deadline = null;
        bump(room);
        maybeBeginBattle(room);
        if (room.phase === 'mulligan' && changed) broadcast(room);
        continue;
      }
      if (room.phase === 'battle') {
        const seat = d.seat && d.seat !== 'AB' ? d.seat : currentSeat(room);
        room.deadline = null; // 防重入：applyTimeout 会重新 arm
        applyTimeout(room, seat);
      }
    }
  }

  /* ---------- 归属校验 ---------- */
  function unitOwner(K, uid) {
    const S = K.getState();
    for (const zk of ['playerSupport', 'playerFront', 'enemySupport', 'enemyFront']) {
      for (const u of S.zones[zk]) if (u && u.uid === uid) return u.owner;
    }
    return null;
  }

  /* ---------- 动作分发 ---------- */
  function applyAction(room, actorSeat, action) {
    if (!room.engine) return { ok: false, error: '对局尚未开始' };
    const side = SEAT_SIDE[actorSeat];
    const K = room.engine.K;
    const S = K.getState();
    const kind = action && action.kind;

    if (room.phase === 'mulligan') {
      if (kind !== 'mulligan' && kind !== 'endTurn') return { ok: false, error: '当前是调度阶段' };
      if (room.mulliganReady[actorSeat]) return { ok: false, error: '你已完成调度' };
      const uids = Array.isArray(action.uids) ? action.uids.filter((u) => S[side].hand.some((c) => c.uid === u)) : [];
      K.mulliganCards(side, uids);
      room.mulliganReady[actorSeat] = true;
      bump(room);
      maybeBeginBattle(room);
      if (room.phase === 'mulligan') broadcast(room); // 尚未开赛：只回自己调度结果
      return { ok: true };
    }

    if (room.phase === 'over') return { ok: false, error: '对局已结束' };

    /* 战斗阶段：必须是当前回合座位，且未处于超时截止之后（竞态保护：tick 处理前的空窗） */
    if (S.turn !== side) return { ok: false, error: '还没到你的回合' };
    if (room.deadline && room.deadline.seat === actorSeat && Date.now() > room.deadline.at) {
      return { ok: false, error: '本回合已超时' };
    }

    let changed = false;
    switch (kind) {
      case 'deploy': {
        const u = K.deployUnit(side, String(action.handUid || ''), Number(action.slot));
        changed = !!u;
        break;
      }
      case 'order': {
        const r = K.castOrder(side, String(action.handUid || ''), action.targetUid ? String(action.targetUid) : null);
        changed = !!r;
        break;
      }
      case 'counter': {
        const d = K.playCounter(side, String(action.handUid || ''));
        changed = !!d;
        break;
      }
      case 'advance': {
        const uid = String(action.unitUid || '');
        if (unitOwner(K, uid) !== side) return { ok: false, error: '不是你的单位' };
        changed = K.advanceUnitTo(uid, action.slot == null ? undefined : Number(action.slot));
        break;
      }
      case 'attack': {
        const uid = String(action.attackerUid || '');
        if (unitOwner(K, uid) !== side) return { ok: false, error: '不是你的单位' };
        const target = action.target === 'hq' ? { kind: 'hq' }
          : { kind: 'unit', uid: String((action.target && action.target.uid) || action.targetUid || '') };
        const res = K.resolveAttack(uid, target);
        changed = !!res;
        break;
      }
      case 'endTurn': {
        K.beginSideTurn(swapSide(side));
        changed = true;
        break;
      }
      default:
        return { ok: false, error: '未知操作' };
    }

    if (!changed) return { ok: false, error: '非法操作' };

    /* 成功行动即视为摆脱挂机，重置该座位连续超时计数 */
    room.timeouts[actorSeat] = 0;
    if (room.phase === 'battle' && !K.getState().winner) armTurnDeadline(room);

    const after = K.getState();
    if (after.winner) finishRoom(room, after.winner);
    else {
      bump(room);
      broadcast(room);
    }
    return { ok: true };
  }

  /* ---------- 对外 API ---------- */
  function createPrivate(user, deck) {
    if (findRoomOwned(user.userId)) throw httpErr(409, '你已在一个房间里，请先离开');
    if (userInQuick(user.userId)) throw httpErr(409, '你正在快速匹配中，请先取消');
    const room = makeRoom('private');
    room.players.A = { userId: user.userId, username: user.username, deck: resolveDeck(deck), res: null };
    return { roomId: room.id, seat: 'A' };
  }

  function joinPrivate(roomId, user, deck) {
    const room = ROOMS.get(String(roomId || '').toUpperCase());
    if (!room) throw httpErr(404, '房间不存在');
    const owned = findRoomOwned(user.userId);
    if (owned) throw httpErr(409, '你已在一个房间里，请先离开');
    if (userInQuick(user.userId)) throw httpErr(409, '你正在快速匹配中，请先取消');
    if (room.phase !== 'waiting' || room.players.B) throw httpErr(409, '房间已满或已开始');
    room.players.B = { userId: user.userId, username: user.username, deck: resolveDeck(deck), res: null };
    startIfReady(room);
    return { roomId: room.id, seat: 'B' };
  }

  function quick(user, deck) {
    const owned = findRoomOwned(user.userId);
    if (owned) throw httpErr(409, '你已在对局中');
    const existing = QUICK.findIndex((q) => q.userId === user.userId);
    if (existing >= 0) QUICK.splice(existing, 1); // 重入队刷新卡组
    // 队列里已有别人 → 直接成局；当前调用者是 B，排队的 A 靠 quickStatus 轮询领取
    if (QUICK.length) {
      const other = QUICK.shift();
      const room = makeRoom('quick');
      room.players.A = { userId: other.userId, username: other.username, deck: other.deck, res: null };
      room.players.B = { userId: user.userId, username: user.username, deck: resolveDeck(deck), res: null };
      startIfReady(room);
      PENDING.set(other.userId, { roomId: room.id, seat: 'A' });
      return { matched: true, roomId: room.id, seat: 'B' };
    }
    QUICK.push({ userId: user.userId, username: user.username, deck: resolveDeck(deck), at: Date.now() });
    return { matched: false };
  }

  /* 排队方领取配对结果：成局后返回 {matched,roomId,seat}，否则 {matched:false} 继续等 */
  function quickStatus(user) {
    const owned = findRoomOwned(user.userId);
    if (owned) { PENDING.delete(user.userId); return { matched: true, roomId: owned.room.id, seat: owned.seat }; }
    const p = PENDING.get(user.userId);
    if (p) { PENDING.delete(user.userId); return Object.assign({ matched: true }, p); }
    return { matched: false };
  }

  function cancelQuick(user) {
    const i = QUICK.findIndex((q) => q.userId === user.userId);
    PENDING.delete(user.userId);
    if (i >= 0) { QUICK.splice(i, 1); return { ok: true }; }
    return { ok: false };
  }

  function roomOf(user) {
    const owned = findRoomOwned(user.userId);
    if (!owned) throw httpErr(404, '你没有进行中的房间');
    return owned;
  }

  function getState(user) {
    const { room, seat } = roomOf(user);
    return snapshot(room, seat);
  }

  function action(user, act) {
    const { room, seat } = roomOf(user);
    return applyAction(room, seat, act);
  }

  function resign(user) {
    const owned = findRoomOwned(user.userId);
    if (!owned) return { ok: true };
    const { room, seat } = owned;
    /* 未开局/已终局：直接释放房间（结算面板退场时清掉 over 残留） */
    if (!room.engine || room.phase === 'over') { removeRoom(room); return { ok: true }; }
    const K = room.engine.K;
    const S = K.getState();
    const loser = SEAT_SIDE[seat];
    S.winner = swapSide(loser);
    /* 认输后保留房间到 overTtl：对手可刷新/重连查到结算快照 */
    finishRoom(room, S.winner, seat, 'resign');
    return { ok: true };
  }

  /* 主动离开：waiting 阶段直接解散；对局中视为认输 */
  function leave(user) {
    const owned = findRoomOwned(user.userId);
    if (!owned) return { ok: true };
    const { room } = owned;
    if (room.phase === 'waiting' || room.phase === 'over') { removeRoom(room); return { ok: true }; }
    return resign(user);
  }

  function attachFeed(user, res, lastEventId) {
    const { room, seat } = roomOf(user);
    const p = room.players[seat];
    p.res = res;
    room.lastActivity = Date.now();
    // 首帧：hello（含完整快照，供刷新/重连恢复）
    try { res.write('retry: 3000\n\n'); } catch (e) { /* ignore */ }
    const snap = snapshot(room, seat);
    snap.type = 'hello';
    snap.lastEventId = lastEventId || null;
    push(room, seat, snap);
    // 通知对手有人（重）连
    bump(room);
    broadcast(room);
    return { room, seat };
  }

  function detachFeed(user) {
    const owned = findRoomOwned(user.userId);
    if (!owned) return;
    const { room, seat } = owned;
    const p = room.players[seat];
    if (p) { if (p.heartbeat) clearInterval(p.heartbeat); p.res = null; p.heartbeat = null; }
    bump(room);
    broadcast(room);
  }

  function heartbeat(room, seat, res) {
    const p = room.players[seat];
    if (p && p.heartbeat) clearInterval(p.heartbeat);
    if (p) p.heartbeat = setInterval(() => {
      try { if (res && !res.writableEnded) res.write(': ping\n\n'); } catch (e) { /* ignore */ }
    }, HEARTBEAT_MS);
  }

  function removeRoom(room) {
    for (const seat of ['A', 'B']) {
      const p = room.players[seat];
      if (p) {
        if (p.heartbeat) clearInterval(p.heartbeat);
        if (p.res && !p.res.writableEnded) { try { p.res.end(); } catch (e) { /* ignore */ } }
      }
    }
    ROOMS.delete(room.id);
  }

  function sweep() {
    const now = Date.now();
    for (const room of Array.from(ROOMS.values())) {
      const idle = now - room.lastActivity;
      if (room.phase === 'waiting' && idle > OPT.waitTtl) removeRoom(room);
      else if (room.phase === 'over' && idle > OPT.overTtl) removeRoom(room);
      else if ((room.phase === 'battle' || room.phase === 'mulligan') && idle > OPT.idleTtl) removeRoom(room);
    }
    // 快速匹配队列超时
    for (let i = QUICK.length - 1; i >= 0; i--) if (now - QUICK[i].at > OPT.waitTtl) QUICK.splice(i, 1);
  }
  const sweeper = setInterval(sweep, SWEEP_MS);
  if (sweeper.unref) sweeper.unref();
  const ticker = setInterval(tick, TICK_MS);
  if (ticker.unref) ticker.unref();

  function dispose() {
    clearInterval(sweeper);
    clearInterval(ticker);
    for (const room of Array.from(ROOMS.values())) removeRoom(room);
    ROOMS.clear();
    QUICK.length = 0;
  }

  /* 实时房间名单：供在线状态模块把心跳用户映射为对局中/匹配中/等人中 */
  function roster() {
    const battle = []; const quick = []; const waiting = [];
    for (const r of ROOMS.values()) {
      for (const seat of ['A', 'B']) {
        const p = r.players[seat];
        if (!p) continue;
        const item = { userId: p.userId, username: p.username };
        if (r.phase === 'waiting') waiting.push(item);
        else if (r.phase === 'mulligan' || r.phase === 'battle') battle.push(item);
      }
    }
    for (const q of QUICK) quick.push({ userId: q.userId, username: q.username });
    return { battle, quick, waiting };
  }

  return {
    createPrivate, joinPrivate, quick, quickStatus, cancelQuick, getState, action, resign, leave,
    attachFeed, detachFeed, heartbeat, sweep, tick, dispose, roster,
    hasRoom: (user) => !!findRoomOwned(user.userId),
    _rooms: ROOMS, _quick: QUICK
  };
}

function httpErr(status, message) { const e = new Error(message); e.status = status; return e; }

module.exports = { createRoomManager, resolveDeck };
