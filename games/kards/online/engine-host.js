'use strict';

/* =========================================================
   Kards 2.0 · 在线对战 · 引擎沙箱桥
   把浏览器端那套 DOM-free 引擎（game-cards/game-data/game-engine/deck-logic）
   在 Node 的 vm 里加载，作为服务端权威的唯一规则实现。

   要点：这些文件用顶层 const/let/function 声明全局，浏览器里多个 <script>
   共享同一份“全局词法环境”；Node vm 里 const/let 不跨 runInContext 共享、
   也不挂到 global。因此把它们按浏览器加载顺序拼接成单一脚本一次执行，
   使词法作用域等价共享；脚本末尾再挂一个 __K 桥到 globalThis 供宿主调用。
   ========================================================= */

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
/* 顺序必须与 index.html 里的 <script> 一致 */
const ENGINE_FILES = ['game-cards.js', 'game-data.js', 'game-engine.js', 'game-abilities.js', 'deck-logic.js'];

/* 脚本尾部桥：把引擎内部会被重新赋值的 S 用闭包读写，函数引用一次性导出 */
const BRIDGE = `
;globalThis.__K = {
  setupGame: function (p, e) { return setupGame(p, e); },
  mulliganCards: function (side, uids) { return mulliganCards(side, uids); },
  beginSideTurn: function (side) { return beginSideTurn(side); },
  deployUnit: function (side, handUid, slot) { return deployUnit(side, handUid, slot); },
  castOrder: function (side, handUid, targetUid) { return castOrder(side, handUid, targetUid); },
  playCounter: function (side, handUid) { return playCounter(side, handUid); },
  advanceUnitTo: function (unitUid, slot) { return advanceUnitTo(unitUid, slot); },
  resolveAttack: function (attackerUid, target) { return resolveAttack(attackerUid, target); },
  canPlayCard: function (side, card) { return canPlayCard(side, card); },
  attackTargets: function (u) { return attackTargets(u); },
  freeSupportSlots: function (side) { return freeSupportSlots(side); },
  validOrderTargets: function (side, def) { return validOrderTargets(side, def); },
  unitsOf: function (side) { return unitsOf(side); },
  deckErrors: function (ids, main, ally) { return deckErrors(ids, main, ally); },
  autoDeck: function (main, ally) { return autoDeck(main, ally); },
  setAiLevel: function (n) { return setAiLevel(n); },
  setAiFirst: function (v) { return setAiFirst(v); },
  drainDrawEvents: function () { var c = DRAW_EVENTS.slice(); DRAW_EVENTS.length = 0; return c; },
  abilitiesFor: function (def) { return abilitiesFor(def); },
  runUnitAbilities: function (unit, when) { return runUnitAbilities(unit, when); },
  effAtk: function (u) { return effAtk(u); },
  recomputeAuras: function () { return recomputeAuras(); },
  getState: function () { return S; },
  CARDS: CARDS,
  CARD_IDS: CARD_IDS,
  FACTIONS: FACTIONS,
  DECK_SIZE: DECK_SIZE,
  HQ_START: HQ_START,
  HAND_LIMIT: HAND_LIMIT
};
`;

let compiledScript = null;

function loadEngineSource() {
  return ENGINE_FILES.map((f) => {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    return '/* ==== ' + f + ' ==== */\n' + src;
  }).join('\n') + BRIDGE;
}

function getScript() {
  if (!compiledScript) compiledScript = new vm.Script(loadEngineSource(), { filename: 'kards-engine-bundle.js' });
  return compiledScript;
}

/* 最小浏览器环境桩：加载期引擎不碰 DOM，仅个别运行期分支需要 window，兜底即可 */
function makeStubs() {
  const noop = () => {};
  const el = new Proxy({}, { get: () => noop });
  return {
    console,
    setTimeout, clearTimeout, setInterval, clearInterval,
    Math, JSON, Date, Object, Array, String, Number, Boolean, RegExp, Error, Map, Set,
    performance: { now: () => Date.now() },
    requestAnimationFrame: (cb) => setTimeout(() => cb(Date.now()), 16),
    window: {},
    document: { getElementById: () => null, createElement: () => el, querySelector: () => null },
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    navigator: { userAgent: 'kards-server' }
  };
}

/* 每局一份独立 context，房间之间互不串状态（S / __uidSeed / CARDS 扩展键都隔离） */
function createEngine() {
  const context = vm.createContext(makeStubs());
  getScript().runInContext(context);
  const K = context.__K;
  if (!K) throw new Error('引擎桥接初始化失败');
  return { context, K };
}

/* 座位 → 引擎侧：A 恒为 player，B 恒为 enemy（与前端视角重排一致） */
const SEAT_SIDE = { A: 'player', B: 'enemy' };
const otherSeat = (seat) => (seat === 'A' ? 'B' : 'A');

module.exports = { createEngine, SEAT_SIDE, otherSeat };
