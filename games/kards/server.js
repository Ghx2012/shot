'use strict';

/* =========================================================
   Kards 2.0 · 静态资源 + 账号 API 服务
   仅使用 Node 内置模块，账号与存档保存在 data 目录。
   ========================================================= */

const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { createRoomManager } = require('./online/room.js');
const { createPresence } = require('./online/presence.js');

const ROOT = __dirname;
const MAX_BODY = 1024 * 1024;
const MAX_SAVE = 512 * 1024;
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const AUTH_WINDOW_MS = 15 * 60 * 1000;
const AUTH_LIMIT = 20;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf'
};

const USERNAME_RE = /^[\p{L}\p{N}_-]+$/u;

function sendJson(res, status, body, extraHeaders) {
  const raw = JSON.stringify(body);
  res.writeHead(status, Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(raw),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  }, extraHeaders || {}));
  res.end(raw);
}

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function readJson(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) { tooLarge = true; chunks.length = 0; return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) return reject(httpError(413, '请求内容过大'));
      if (!chunks.length) return resolve({});
      let obj;
      try {
        obj = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch (e) {
        return reject(httpError(400, '请求格式错误'));
      }
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
        return reject(httpError(400, '请求格式错误'));
      }
      resolve(obj);
    });
    req.on('error', reject);
  });
}

function validateUsername(value) {
  const name = String(value == null ? '' : value).trim();
  if (name.length < 2 || name.length > 20) throw httpError(400, '账号长度需为 2–20 个字符');
  if (!USERNAME_RE.test(name)) throw httpError(400, '账号只能包含中文、字母、数字、下划线和短横线');
  return name;
}

function validatePassword(value) {
  const password = String(value == null ? '' : value);
  if (password.length < 6 || password.length > 72) throw httpError(400, '密码长度需为 6–72 个字符');
  if (!password.trim()) throw httpError(400, '密码不能全为空格');
  return password;
}

function hashPassword(password, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (err, key) => {
      if (err) reject(err);
      else resolve(key.toString('hex'));
    });
  });
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function loadSecret(file) {
  try {
    const raw = fs.readFileSync(file, 'utf8').trim();
    if (raw.length >= 32) return raw;
  } catch (e) { /* 首次启动或文件缺失 */ }
  const secret = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(file, secret + '\n', { mode: 0o600 });
  return secret;
}

function loadDb(file) {
  if (!fs.existsSync(file)) return { version: 1, users: [] };
  const obj = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!obj || !Array.isArray(obj.users)) throw new Error('账号数据文件格式不正确');
  return { version: 1, users: obj.users };
}

function publicUser(user) {
  return { id: user.id, username: user.username, createdAt: user.createdAt };
}

const PORTAL_PORT = Number(process.env.PORTAL_PORT || 4200);

function verifyPortalToken(token) {
  return new Promise((resolve) => {
    if (typeof token !== 'string' || !token || token.length > 4096) {
      resolve(null);
      return;
    }
    const req = http.get({
      host: '127.0.0.1',
      port: PORTAL_PORT,
      path: '/portal-api/sso/verify?token=' + encodeURIComponent(token),
      headers: { Accept: 'application/json' },
      timeout: 3000
    }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        body += chunk;
        if (body.length > 8192) req.destroy();
      });
      res.on('end', () => {
        if (res.statusCode !== 200) {
          console.warn('[portal-sso] verify rejected', res.statusCode, String(body).slice(0, 200));
          resolve(null);
          return;
        }
        try { resolve(JSON.parse(body)); } catch (e) { resolve(null); }
      });
    });
    req.on('timeout', () => req.destroy());
    req.on('error', (error) => {
      console.warn('[portal-sso] verify failed', error.message);
      resolve(null);
    });
  });
}

function otherSeatKey(seat) { return seat === 'A' ? 'B' : 'A'; }

function createApp(options) {
  const opts = options || {};
  const dataDir = path.resolve(opts.dataDir || process.env.K2_DATA_DIR || path.join(ROOT, 'data'));
  ensureDir(dataDir);
  const dbFile = path.join(dataDir, 'accounts.json');
  const secretFile = path.join(dataDir, 'secret.key');
  const secret = loadSecret(secretFile);
  const db = loadDb(dbFile);

  let chain = Promise.resolve();
  function withLock(fn) {
    const run = chain.then(fn, fn);
    chain = run.then(() => {}, () => {});
    return run;
  }

  async function persist() {
    const tmp = dbFile + '.tmp';
    await fsp.writeFile(tmp, JSON.stringify(db, null, 2), 'utf8');
    await fsp.rename(tmp, dbFile);
  }

  function tokenFor(userId) {
    const payload = { u: userId, exp: Date.now() + SESSION_MS };
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
    return body + '.' + sig;
  }

  function verifyToken(token) {
    if (typeof token !== 'string' || token.length > 2048) return null;
    const dot = token.lastIndexOf('.');
    if (dot <= 0) return null;
    const body = token.slice(0, dot);
    const sig = token.slice(dot + 1);
    const expect = crypto.createHmac('sha256', secret).update(body).digest('base64url');
    if (!safeEqual(sig, expect)) return null;
    let payload;
    try { payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch (e) { return null; }
    if (!payload || typeof payload.u !== 'string' || Number(payload.exp) < Date.now()) return null;
    return db.users.find((u) => u.id === payload.u) || null;
  }

  function currentUser(req) {
    const header = String(req.headers.authorization || '');
    const match = header.match(/^Bearer\s+(.+)$/i);
    return match ? verifyToken(match[1].trim()) : null;
  }

  /* 在线对战房间管理器（进程内存，随 app 生命周期创建/销毁）；
     终局回调把战报写进账号存档的 online.history（与 PUT /api/save 同一存储与锁） */
  const MAX_HISTORY = 50;
  function factionLabel(deck) {
    if (!deck || !deck.main) return '';
    return deck.ally ? deck.main + '+' + deck.ally : deck.main;
  }
  function recordBattle(result) {
    return withLock(async () => {
      const seats = { A: result.a, B: result.b };
      for (const seat of ['A', 'B']) {
        const u = db.users.find((x) => x.id === seats[seat].userId);
        if (!u) continue;
        if (!u.save || typeof u.save !== 'object') u.save = { v: 1 };
        const online = u.save.online && typeof u.save.online === 'object' ? u.save.online : {};
        const history = Array.isArray(online.history) ? online.history : [];
        history.unshift({
          roomId: result.roomId || null,
          mode: result.mode || 'private',
          at: Date.now(),
          seat,
          win: result.winnerSeat === seat,
          factions: factionLabel(seats[seat].deck),
          oppFactions: factionLabel(seats[otherSeatKey(seat)].deck),
          oppUserId: seats[otherSeatKey(seat)].userId,
          oppUsername: seats[otherSeatKey(seat)].username,
          round: result.round,
          turns: result.turns,
          resigned: result.resigned === seat ? seat : (result.resigned || null),
          ended: result.ended || 'normal'
        });
        if (history.length > MAX_HISTORY) history.length = MAX_HISTORY;
        online.history = history;
        online.record = {           /* 汇总战绩，供结算/大厅展示 */
          total: history.length,
          wins: history.filter((h) => h.win).length
        };
        u.save.online = online;
        u.updatedAt = Date.now();
      }
      await persist();
    }).catch(() => { /* 战绩写入失败不影响对局 */ });
  }
  /* 回合时限可用环境变量微调（单位：秒）；0 表示不限时 */
  const turnSec = process.env.TURN_SECONDS ? Number(process.env.TURN_SECONDS) : undefined;
  const mgSec = process.env.MULLIGAN_SECONDS ? Number(process.env.MULLIGAN_SECONDS) : undefined;
  const toLimit = process.env.TIMEOUT_LIMIT ? Number(process.env.TIMEOUT_LIMIT) : undefined;
  const rooms = createRoomManager({
    onEnd: recordBattle,
    turnMs: turnSec === undefined ? undefined : turnSec * 1000,
    mulliganMs: mgSec === undefined ? undefined : mgSec * 1000,
    timeoutLimit: toLimit
  });

  /* 在线人数/列表：心跳决定在不在线，房间名单决定状态（防客户端谎报） */
  const presence = createPresence({ rosterOverride: () => rooms.roster() });

  /* 房间接口统一取当前登录用户：普通请求走 Authorization: Bearer，
     SSE（EventSource）无法带自定义头，退化为 ?token= 查询串校验 */
  function roomActor(req, url) {
    const direct = currentUser(req);
    const user = direct || verifyToken(String((url.searchParams && url.searchParams.get('token')) || ''));
    if (!user) throw httpError(401, '登录已失效，请重新登录');
    return { userId: user.id, username: user.username };
  }

  const hits = new Map();
  function tooManyAuth(ip) {
    const now = Date.now();
    let entry = hits.get(ip);
    if (!entry || now >= entry.reset) {
      entry = { count: 0, reset: now + AUTH_WINDOW_MS };
      hits.set(ip, entry);
    }
    entry.count += 1;
    return entry.count > AUTH_LIMIT;
  }

  async function register(req, res) {
    const body = await readJson(req, MAX_BODY);
    const username = validateUsername(body.username);
    const password = validatePassword(body.password);
    const usernameKey = username.normalize('NFKC').toLowerCase();

    return withLock(async () => {
      if (db.users.some((u) => u.usernameKey === usernameKey)) {
        throw httpError(409, '该账号已被注册');
      }
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = await hashPassword(password, salt);
      if (db.users.some((u) => u.usernameKey === usernameKey)) {
        throw httpError(409, '该账号已被注册');
      }
      const user = {
        id: crypto.randomUUID(),
        username,
        usernameKey,
        salt,
        hash,
        createdAt: new Date().toISOString(),
        updatedAt: null,
        save: null
      };
      db.users.push(user);
      await persist();
      sendJson(res, 201, { token: tokenFor(user.id), user: publicUser(user) });
    });
  }

  async function login(req, res) {
    const body = await readJson(req, MAX_BODY);
    const username = String(body.username == null ? '' : body.username).trim();
    const password = String(body.password == null ? '' : body.password);
    if (!username || !password) throw httpError(400, '请输入账号和密码');
    const usernameKey = username.normalize('NFKC').toLowerCase();
    const user = db.users.find((u) => u.usernameKey === usernameKey);
    const salt = user ? user.salt : '00000000000000000000000000000000';
    const derived = await hashPassword(password, salt);
    if (!user || !safeEqual(derived, user.hash)) {
      throw httpError(401, '账号或密码错误');
    }
    sendJson(res, 200, { token: tokenFor(user.id), user: publicUser(user) });
  }

  async function portalLogin(req, res) {
    const body = await readJson(req, MAX_BODY);
    const payload = await verifyPortalToken(String(body.token == null ? '' : body.token));
    if (!payload || payload.gameId !== 'kards' || typeof payload.userId !== 'string') {
      throw httpError(401, '主账号登录已失效，请回到大厅重试');
    }

    return withLock(async () => {
      let user = db.users.find((item) => item.portalId === payload.userId);
      if (!user) {
        let base = String(payload.username || 'player').trim().slice(0, 20).replace(/[^\p{L}\p{N}_-]/gu, '_');
        if (base.length < 2) base = 'player';
        let username = base;
        let suffix = 1;
        while (db.users.some((item) => item.usernameKey === username.normalize('NFKC').toLowerCase())) {
          const tail = '_' + suffix++;
          username = base.slice(0, 20 - tail.length) + tail;
        }
        const salt = crypto.randomBytes(16).toString('hex');
        const hash = await hashPassword(crypto.randomBytes(24).toString('hex'), salt);
        user = {
          id: crypto.randomUUID(),
          username,
          usernameKey: username.normalize('NFKC').toLowerCase(),
          salt,
          hash,
          createdAt: new Date().toISOString(),
          updatedAt: null,
          save: null,
          portalId: payload.userId,
          portalProfileId: payload.profileId || null
        };
        db.users.push(user);
        await persist();
      }
      sendJson(res, 200, { token: tokenFor(user.id), user: publicUser(user) });
    });
  }

  async function handleApi(req, res, url) {
    const pathname = url.pathname;
    const ip = req.socket.remoteAddress || 'unknown';

    if (pathname.startsWith('/api/room/')) {
      return handleRoom(req, res, url, pathname);
    }

    if (pathname === '/api/presence' && req.method === 'GET') {
      /* 游客只能拿到脱敏总数；登录用户可看在线列表 */
      const user = currentUser(req);
      if (!user) return sendJson(res, 200, { countOnly: true, ...presence.countOnly() });
      return sendJson(res, 200, Object.assign({ countOnly: false }, presence.snapshot()));
    }

    if (pathname === '/api/presence/beat' && req.method === 'POST') {
      const user = roomActor(req, url);
      presence.beat(user, url.searchParams.get('status') === 'quick' ? 'quick' : 'lobby');
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/auth/portal' && req.method === 'POST') {
      if (tooManyAuth(ip)) throw httpError(429, '尝试次数过多，请稍后再试');
      return portalLogin(req, res);
    }

    if (pathname === '/api/auth/register' && req.method === 'POST') {
      if (tooManyAuth(ip)) throw httpError(429, '尝试次数过多，请稍后再试');
      return register(req, res);
    }

    if (pathname === '/api/auth/login' && req.method === 'POST') {
      if (tooManyAuth(ip)) throw httpError(429, '尝试次数过多，请稍后再试');
      return login(req, res);
    }

    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/auth/me' && req.method === 'GET') {
      const user = currentUser(req);
      if (!user) throw httpError(401, '登录已失效，请重新登录');
      return sendJson(res, 200, { user: publicUser(user) });
    }

    if (pathname === '/api/save' && req.method === 'GET') {
      const user = currentUser(req);
      if (!user) throw httpError(401, '登录已失效，请重新登录');
      return sendJson(res, 200, { data: user.save || null, updatedAt: user.updatedAt || null });
    }

    if (pathname === '/api/save' && req.method === 'PUT') {
      const user = currentUser(req);
      if (!user) throw httpError(401, '登录已失效，请重新登录');
      const body = await readJson(req, MAX_BODY);
      const data = body.data;
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        throw httpError(400, '存档格式错误');
      }
      if (Buffer.byteLength(JSON.stringify(data)) > MAX_SAVE) {
        throw httpError(413, '存档内容过大');
      }
      return withLock(async () => {
        user.save = data;
        user.updatedAt = Date.now();
        await persist();
        sendJson(res, 200, { ok: true, updatedAt: user.updatedAt });
      });
    }

    throw httpError(404, '接口不存在');
  }

  /* 动作体较小，单独收紧上限 */
  const ROOM_BODY = 64 * 1024;

  async function handleRoom(req, res, url, pathname) {
    const q = url.searchParams;
    const user = roomActor(req, url);

    /* SSE 长连接：必须先写事件头，且不能 res.end；断连时摘除订阅 */
    if (pathname === '/api/room/events' && req.method === 'GET') {
      if (!rooms.hasRoom(user)) throw httpError(404, '你没有进行中的房间');
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      res.write(': stream open\n\n');
      const lastEventId = req.headers['last-event-id'] || q.get('lastEventId') || null;
      const attached = rooms.attachFeed(user, res, lastEventId);
      rooms.heartbeat(attached.room, attached.seat, res);
      req.on('close', () => { rooms.detachFeed(user); });
      return;
    }

    if (pathname === '/api/room/state' && req.method === 'GET') {
      return sendJson(res, 200, rooms.getState(user));
    }

    /* 账号战绩：房间可能已被 TTL 清理，故不依赖 roomOf，直接读存档 */
    if (pathname === '/api/room/history' && req.method === 'GET') {
      const full = db.users.find((x) => x.id === user.userId) || null;
      const online = (full && full.save && full.save.online) || null;
      return sendJson(res, 200, { record: (online && online.record) || null, history: (online && online.history) || [] });
    }

    if (pathname === '/api/room/create' && req.method === 'POST') {
      const body = await readJson(req, ROOM_BODY);
      return sendJson(res, 200, rooms.createPrivate(user, body.deck));
    }

    if (pathname === '/api/room/join' && req.method === 'POST') {
      const body = await readJson(req, ROOM_BODY);
      return sendJson(res, 200, rooms.joinPrivate(body.roomId, user, body.deck));
    }

    if (pathname === '/api/room/quick' && req.method === 'POST') {
      const body = await readJson(req, ROOM_BODY);
      return sendJson(res, 200, rooms.quick(user, body.deck));
    }

    if (pathname === '/api/room/quick/status' && req.method === 'GET') {
      return sendJson(res, 200, rooms.quickStatus(user));
    }

    if (pathname === '/api/room/quick/cancel' && req.method === 'POST') {
      return sendJson(res, 200, rooms.cancelQuick(user));
    }

    if (pathname === '/api/room/action' && req.method === 'POST') {
      const body = await readJson(req, ROOM_BODY);
      const result = rooms.action(user, body.action || body);
      return sendJson(res, result && result.ok ? 200 : 400, result || { ok: false });
    }

    if (pathname === '/api/room/resign' && req.method === 'POST') {
      return sendJson(res, 200, rooms.resign(user));
    }

    if (pathname === '/api/room/leave' && req.method === 'POST') {
      return sendJson(res, 200, rooms.leave(user));
    }

    throw httpError(404, '接口不存在');
  }

  function staticAllowed(rel) {
    if (rel.includes('..')) return false;
    if (rel === 'server.js') return false;
    return rel === 'index.html'
      || rel === 'style.css'
      || /^[^/]+\.js$/.test(rel)
      || /^assets\/.+/i.test(rel);
  }

  /* HTML / 顶层 JS / CSS 每次向源站再验证（命中 ETag 则 304，几乎零开销），
     避免改了代码却因 max-age 在浏览器里一小时内不生效；图片等资产仍走长缓存。 */
  function cachePolicy(rel) {
    if (rel === 'index.html' || /^[^/]+\.(js|css)$/i.test(rel)) return 'no-cache';
    return 'public, max-age=3600';
  }

  async function serveStatic(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') throw httpError(405, '不支持的请求方法');
    let rel;
    try { rel = decodeURIComponent(pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '')); }
    catch (e) { throw httpError(400, '路径格式错误'); }
    if (!rel || rel.includes('\0') || !staticAllowed(rel)) throw httpError(404, '文件不存在');
    const full = path.resolve(ROOT, rel);
    if (!full.startsWith(path.resolve(ROOT) + path.sep)) throw httpError(403, '禁止访问');
    let stat;
    try { stat = await fsp.stat(full); } catch (e) { throw httpError(404, '文件不存在'); }
    if (!stat.isFile()) throw httpError(404, '文件不存在');
    const type = MIME[path.extname(full).toLowerCase()] || 'application/octet-stream';
    /* 基于 mtime + size 的强校验器，文件一改 ETag 就变，配合 no-cache 保证刷新即拿到新代码 */
    const etag = 'W/"' + stat.size.toString(16) + '-' + Math.floor(stat.mtimeMs).toString(16) + '"';
    const ifNoneMatch = req.headers['if-none-match'];
    if (ifNoneMatch && ifNoneMatch.split(',').some((t) => t.trim() === etag)) {
      res.writeHead(304, { 'ETag': etag, 'Cache-Control': cachePolicy(rel) });
      return res.end();
    }
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': stat.size,
      'Cache-Control': cachePolicy(rel),
      'ETag': etag,
      'Last-Modified': stat.mtime.toUTCString(),
      'X-Content-Type-Options': 'nosniff'
    });
    if (req.method === 'HEAD') return res.end();
    return new Promise((resolve, reject) => {
      const stream = fs.createReadStream(full);
      stream.on('error', reject);
      stream.on('end', resolve);
      stream.pipe(res);
    });
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url);
      } else {
        await serveStatic(req, res, url.pathname);
      }
    } catch (err) {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      const status = Number(err.status) || 500;
      const message = status >= 500 ? '服务器内部错误' : err.message;
      sendJson(res, status, { error: message });
    }
  });

  return {
    server,
    db,
    dataDir,
    rooms,
    presence,
    close() {
      try { rooms.dispose(); } catch (e) { /* ignore */ }
      try { presence.dispose(); } catch (e) { /* ignore */ }
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    }
  };
}

/* ---------------- 启动与局域网监听 ---------------- */

function parseArgs(argv) {
  const out = { port: undefined, host: undefined, help: false };
  const list = argv || [];
  for (let i = 0; i < list.length; i++) {
    const a = String(list[i]);
    if (a === '--port') out.port = Number(list[++i]);
    else if (a.startsWith('--port=')) out.port = Number(a.slice(7));
    else if (a === '--host') out.host = String(list[++i]);
    else if (a.startsWith('--host=')) out.host = a.slice(7);
    else if (a === '--lan') out.host = '0.0.0.0';
    else if (a === '--local') out.host = '127.0.0.1';
    else if (a === '--help' || a === '-h') out.help = true;
  }
  return out;
}

/* 本机可用的局域网 IPv4 地址（过滤回环与链路本地地址），用于打印给好友的访问链接 */
function lanAddresses() {
  const os = require('os');
  const nets = os.networkInterfaces ? os.networkInterfaces() : {};
  const out = [];
  for (const name of Object.keys(nets)) {
    for (const info of nets[name] || []) {
      if (info.family !== 'IPv4' && info.family !== 4) continue;
      if (info.internal) continue;
      if (info.address.startsWith('169.254.')) continue;
      out.push({ name, address: info.address });
    }
  }
  return out;
}

function listenErrorHint(err) {
  if (err && err.code === 'EADDRINUSE') return '端口已被占用（可加 --port 3000 换端口）';
  if (err && (err.code === 'EACCES' || err.code === 'EPERM')) return '权限不足，无法监听该地址（可换端口或改用 --host 127.0.0.1）';
  return err ? err.message : '未知错误';
}

function start(options) {
  const opts = options || {};
  const cli = parseArgs(opts.argv || process.argv.slice(2));
  if (cli.help) {
    console.log('用法：node server.js [--port 8080] [--host 0.0.0.0|--lan|--local]');
    console.log('  --lan    监听所有网卡，同一局域网内的玩家可直接访问（默认行为）');
    console.log('  --local  仅本机 127.0.0.1，不对外开放');
    return Promise.resolve({ help: true });
  }
  const port = cli.port || opts.port || Number(process.env.PORT) || 8080;
  const host = cli.host || opts.host || process.env.HOST || '0.0.0.0';
  const app = createApp(Object.assign({}, opts, { port, host }));
  return new Promise((resolve, reject) => {
    app.server.once('error', (err) => {
      err.listenHint = listenErrorHint(err);
      reject(err);
    });
    app.server.listen(port, host, () => {
      const actual = app.server.address().port;
      const addrs = [
        { label: '本机', url: 'http://127.0.0.1:' + actual },
        { label: '本机', url: 'http://localhost:' + actual }
      ].concat(lanAddresses().map((n) => ({ label: '局域网 · ' + n.name, url: 'http://' + n.address + ':' + actual })));
      resolve(Object.assign({}, app, { port: actual, host, url: 'http://127.0.0.1:' + actual, addresses: addrs }));
    });
  });
}

if (require.main === module) {
  start().then((app) => {
    if (app.help) return;
    console.log('Kards 2.0 服务已启动');
    app.addresses.forEach((a) => console.log('  [' + a.label + '] ' + a.url));
    console.log('账号数据目录：' + app.dataDir);
    if (app.host !== '127.0.0.1' && app.addresses.length > 2) {
      console.log('局域网联机已开启：同网段玩家用浏览器打开上方任一局域网地址即可；两名玩家各开一个浏览器，登录后用房间码或快速匹配对战。');
      console.log('提示：Windows 首次监听可能弹出防火墙授权，请勾选“专用网络”放行；若被拦截，以管理员运行：netsh advfirewall firewall add rule name="Kards 2.0" dir=in action=allow protocol=TCP localport=' + app.port);
    }
  }).catch((err) => {
    console.error('服务启动失败：' + (err.listenHint || err.message));
    process.exitCode = 1;
  });
}

module.exports = { createApp, start, validateUsername, validatePassword, parseArgs, lanAddresses };
