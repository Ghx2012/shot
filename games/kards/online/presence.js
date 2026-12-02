'use strict';

/* =========================================================
   Kards 2.0 · 在线对战 · 在线人数与列表（服务端内存存在表）
   - 客户端登录后定时心跳 beat()；超过 TTL 未心跳自动过期
   - “对局中 / 匹配中”状态不靠心跳上报，由房间管理器实时覆盖，
     避免客户端谎报状态；beat 只决定“是否在线”
   - 单进程内存模型，与房间/账号存储保持一致；重启即清空
   ========================================================= */

const PRESENCE_TTL_MS = 60 * 1000;   /* 距最后一次心跳超过该时长视为离线 */
const SWEEP_MS = 30 * 1000;

function managerOptions(options) {
  const opts = options || {};
  return {
    ttl: opts.ttl || PRESENCE_TTL_MS,
    /* 房间实时名单钩子：() => { battle: [{userId,username}], quick: [...], waiting: [...] } */
    rosterOverride: opts.rosterOverride || null
  };
}

function createPresence(options) {
  const OPT = managerOptions(options);
  const USERS = new Map(); // userId -> { userId, username, status, seenAt }

  function beat(user, status) {
    if (!user || !user.userId) return;
    const now = Date.now();
    const prev = USERS.get(user.userId);
    if (prev) {
      prev.seenAt = now;
      prev.username = user.username || prev.username;
      /* 对局中/匹配中以房间为准，客户端不能把非对局状态升级成对局状态 */
      if (status === 'battle' || status === 'quick') prev.status = 'lobby';
      else if (status) prev.status = status;
    } else {
      USERS.set(user.userId, {
        userId: user.userId,
        username: user.username || '指挥官',
        status: (status === 'battle' || status === 'quick') ? 'lobby' : (status || 'lobby'),
        seenAt: now
      });
    }
  }

  function offline(userId) { USERS.delete(userId); }

  function snapshot() {
    const roster = OPT.rosterOverride ? OPT.rosterOverride() : { battle: [], quick: [], waiting: [] };
    const inBattle = new Set(roster.battle.map((p) => p.userId));
    const inQuick = new Set(roster.quick.map((p) => p.userId));
    const inWaiting = new Set((roster.waiting || []).map((p) => p.userId));
    const names = new Map(); // 房间侧 userId -> username（可能含刚进房还没心跳的人）
    roster.battle.concat(roster.quick).concat(roster.waiting || []).forEach((p) => names.set(p.userId, p.username));

    const quick = [];
    const battle = [];
    const waiting = [];
    const lobby = [];
    const counted = new Set();
    for (const u of USERS.values()) {
      counted.add(u.userId);
      const item = { userId: u.userId, username: u.username };
      if (inBattle.has(u.userId)) battle.push(item);
      else if (inQuick.has(u.userId)) quick.push(item);
      else if (inWaiting.has(u.userId)) waiting.push(item);
      else lobby.push(item);
    }
    /* 已建房但还没发过心跳的用户（如对手刚点加入）也要出现在列表里 */
    for (const [id, name] of names) {
      if (counted.has(id)) continue;
      counted.add(id);
      const item = { userId: id, username: name };
      if (inBattle.has(id)) battle.push(item);
      else if (inQuick.has(id)) quick.push(item);
      else waiting.push(item);
    }
    return {
      total: counted.size,
      lobby, quick, battle, waiting,
      at: Date.now()
    };
  }

  /* 只给游客等无权限场景返回脱敏计数 */
  function countOnly() {
    return { total: snapshot().total };
  }

  function sweep() {
    const now = Date.now();
    for (const [id, u] of Array.from(USERS.entries())) {
      if (now - u.seenAt > OPT.ttl) USERS.delete(id);
    }
  }
  const sweeper = setInterval(sweep, SWEEP_MS);
  if (sweeper.unref) sweeper.unref();

  function dispose() {
    clearInterval(sweeper);
    USERS.clear();
  }

  return { beat, offline, snapshot, countOnly, sweep, dispose, _users: USERS };
}

module.exports = { createPresence, PRESENCE_TTL_MS };
