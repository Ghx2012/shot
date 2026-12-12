/* =========================================================
   Kards 2.0 · 账号与云存档
   账号密码由服务端校验，浏览器只保存会话令牌。
   ========================================================= */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Auth = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const TOKEN_KEY = 'k2_token';
  const USER_KEY = 'k2_user';
  const GUEST_KEY = 'k2_guest';
  const USERNAME_RE = /^[\p{L}\p{N}_-]+$/u;
  const SAVE_DELAY = 800;

  let status = 'idle';
  let statusListener = null;
  let pendingPayload = null;
  let saveTimer = null;
  let flushing = false;

  function lsGet(key) {
    try { return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null; }
    catch (e) { return null; }
  }

  function lsSet(key, value) {
    try {
      if (typeof window !== 'undefined') window.localStorage.setItem(key, value);
      return true;
    } catch (e) { return false; }
  }

  function lsRemove(key) {
    try {
      if (typeof window !== 'undefined') window.localStorage.removeItem(key);
    } catch (e) { /* 忽略 */ }
  }

  function setStatus(next) {
    status = next;
    try { if (statusListener) statusListener(next); } catch (e) { /* 忽略 */ }
  }

  function validateUsername(value) {
    const name = String(value == null ? '' : value).trim();
    if (name.length < 2 || name.length > 20) return '账号长度需为 2–20 个字符';
    if (!USERNAME_RE.test(name)) return '账号只能包含中文、字母、数字、下划线和短横线';
    return '';
  }

  function validatePassword(value) {
    const password = String(value == null ? '' : value);
    if (password.length < 6 || password.length > 72) return '密码长度需为 6–72 个字符';
    if (!password.trim()) return '密码不能全为空格';
    return '';
  }

  function token() {
    return lsGet(TOKEN_KEY) || '';
  }

  function user() {
    const raw = lsGet(USER_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return parsed && parsed.id ? parsed : null;
    } catch (e) { return null; }
  }

  function isLoggedIn() {
    return !!(token() && user());
  }

  function isGuest() {
    return lsGet(GUEST_KEY) === '1';
  }

  function setSession(nextToken, nextUser) {
    lsSet(TOKEN_KEY, nextToken);
    lsSet(USER_KEY, JSON.stringify(nextUser));
    lsRemove(GUEST_KEY);
    setStatus('saved');
  }

  function clearSession() {
    lsRemove(TOKEN_KEY);
    lsRemove(USER_KEY);
    pendingPayload = null;
    clearTimeout(saveTimer);
    saveTimer = null;
    setStatus('idle');
  }

  async function request(path, options) {
    const opts = options || {};
    const headers = {};
    let body;
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.body);
    }
    const currentToken = token();
    if (currentToken) headers.Authorization = 'Bearer ' + currentToken;

    let res;
    try {
      res = await fetch(path, { method: opts.method || 'GET', headers, body });
    } catch (e) {
      throw new Error('无法连接服务器，请稍后再试');
    }
    let data = {};
    try { data = await res.json(); } catch (e) { data = {}; }
    if (!res.ok) {
      const err = new Error(data.error || ('请求失败（' + res.status + '）'));
      err.status = res.status;
      throw err;
    }
    return data;
  }

  async function register(username, password) {
    const nameError = validateUsername(username);
    if (nameError) throw new Error(nameError);
    const passError = validatePassword(password);
    if (passError) throw new Error(passError);
    const data = await request('/api/auth/register', {
      method: 'POST',
      body: { username: String(username).trim(), password: String(password) }
    });
    setSession(data.token, data.user);
    return data.user;
  }

  async function login(username, password) {
    if (!String(username || '').trim()) throw new Error('请输入账号');
    if (!String(password || '')) throw new Error('请输入密码');
    const data = await request('/api/auth/login', {
      method: 'POST',
      body: { username: String(username).trim(), password: String(password) }
    });
    setSession(data.token, data.user);
    return data.user;
  }

  async function loginWithPortal(portalToken) {
    const data = await request('/api/auth/portal', {
      method: 'POST',
      body: { token: String(portalToken || '') }
    });
    setSession(data.token, data.user);
    return data.user;
  }

  async function restore() {
    if (!token()) return { ok: false, reason: 'none' };
    try {
      const data = await request('/api/auth/me');
      if (!data.user) throw new Error('登录已失效');
      lsSet(USER_KEY, JSON.stringify(data.user));
      return { ok: true, user: data.user };
    } catch (e) {
      if (e.status === 401) clearSession();
      return { ok: false, error: e.message };
    }
  }

  async function loadSave() {
    const data = await request('/api/save');
    return data.data || null;
  }

  async function flushSave() {
    if (!pendingPayload || !isLoggedIn() || flushing) return true;
    const payload = pendingPayload;
    pendingPayload = null;
    flushing = true;
    setStatus('saving');
    try {
      await request('/api/save', { method: 'PUT', body: { data: payload } });
      setStatus(pendingPayload ? 'saving' : 'saved');
      return true;
    } catch (e) {
      if (!pendingPayload) pendingPayload = payload;
      setStatus('error');
      return false;
    } finally {
      flushing = false;
    }
  }

  function scheduleSave(payload) {
    if (!isLoggedIn()) return;
    pendingPayload = payload;
    setStatus('saving');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      flushSave();
    }, SAVE_DELAY);
  }

  async function logout() {
    await flushSave();
    clearSession();
    lsSet(GUEST_KEY, '1');
  }

  function enterGuest() {
    clearSession();
    lsSet(GUEST_KEY, '1');
  }

  function onStatus(listener) {
    statusListener = typeof listener === 'function' ? listener : null;
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', () => {
      if (!pendingPayload || !isLoggedIn()) return;
      try {
        fetch('/api/save', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + token()
          },
          body: JSON.stringify({ data: pendingPayload }),
          keepalive: true
        });
      } catch (e) { /* 页面关闭中，尽力而为 */ }
    });
  }

  return {
    validateUsername,
    validatePassword,
    token,
    user,
    isLoggedIn,
    isGuest,
    setSession,
    clearSession,
    register,
    login,
    loginWithPortal,
    restore,
    loadSave,
    scheduleSave,
    flushSave,
    logout,
    enterGuest,
    onStatus,
    status() { return status; }
  };
});

/* 主账号跳转：带 portal_token 时先完成换取会话，再由界面决定显示登录还是直接进入 */
if (typeof window !== 'undefined' && window.Auth) {
  try {
    const params = new URLSearchParams(window.location.search);
    const portalToken = params.get('portal_token');
    if (portalToken) {
      params.delete('portal_token');
      const query = params.toString();
      const clean = window.location.pathname + (query ? '?' + query : '') + window.location.hash;
      const screen = document.getElementById('authScreen');
      if (screen) screen.classList.add('hidden');
      window.Auth.clearSession();
      window.Auth.portalTask = window.Auth.loginWithPortal(portalToken)
        .then(() => {
          try {
            window.history.replaceState(null, '', clean);
          } catch (e) { /* 忽略 */ }
          return { ok: true };
        })
        .catch((error) => {
          try {
            window.history.replaceState(null, '', clean);
          } catch (e) { /* 忽略 */ }
          return {
            ok: false,
            error: (error && error.message) || '主账号登录失败，请重新登录'
          };
        });
    }
  } catch (e) { /* 忽略 */ }
}
