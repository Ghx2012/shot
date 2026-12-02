/* =========================================================
   Kards 2.0 · 卡组构筑纯逻辑
   与 DOM 无关，供 game-ui.js 调用，也便于单元测试。
   ========================================================= */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DeckLogic = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* 费用筛选：all / 0-1 / 单点费用 / 6+ */
  function costMatches(cost, filter) {
    const c = Number(cost);
    if (!filter || filter === 'all') return true;
    if (filter === '0-1') return c <= 1;
    if (filter === '6+') return c >= 6;
    return c === Number(filter);
  }

  /* 卡组张数提示：还差 / 超出 / 已满 */
  function countHint(count, size) {
    const delta = Number(size) - Number(count);
    if (delta > 0) return ' · 还差 ' + delta;
    if (delta < 0) return ' · 超出 ' + (-delta);
    return ' · 已满';
  }

  /* 费用曲线分档：低 / 中 / 高 */
  const SUGGEST_BUCKETS = [
    { lo: 0, hi: 2, share: 0.42, label: '低费' },
    { lo: 3, hi: 4, share: 0.36, label: '中费' },
    { lo: 5, hi: Infinity, share: 0.22, label: '高费' }
  ];
  const RARITY_BONUS = { standard: 0, limited: 0.15, special: 0.3, elite: 0.45 };

  function bucketIndex(cost) {
    const c = Number(cost) || 0;
    if (c <= 2) return 0;
    if (c <= 4) return 1;
    return 2;
  }

  /* 依据费用曲线与单位占比，给出一组合法补牌建议 */
  function suggestCards(opts) {
    const o = opts || {};
    const cards = Array.isArray(o.cards) ? o.cards : [];
    const ids = Array.isArray(o.ids) ? o.ids : [];
    const main = o.main;
    const ally = o.ally && o.ally !== main ? o.ally : null;
    const capFor = typeof o.capFor === 'function' ? o.capFor : function () { return 99; };
    const size = Number(o.size) > 0 ? Number(o.size) : 40;
    const allyLimit = Number(o.allyLimit) >= 0 ? Number(o.allyLimit) : 12;
    const limit = Number(o.limit) > 0 ? Number(o.limit) : 5;
    if (ids.length >= size) return [];

    const byId = new Map(cards.map(function (c) { return [c.id, c]; }));
    const counts = new Map();
    const bucketCounts = [0, 0, 0];
    let allyCount = 0;
    let unitCount = 0;
    for (const id of ids) {
      const def = byId.get(id);
      if (!def) continue;
      counts.set(id, (counts.get(id) || 0) + 1);
      bucketCounts[bucketIndex(def.cost)] += 1;
      if (def.type === 'unit') unitCount += 1;
      if (ally && def.faction === ally) allyCount += 1;
    }

    const targetUnits = Math.round(size * 0.65);
    const targetNon = size - targetUnits;
    const bucketTargets = SUGGEST_BUCKETS.map(function (b) { return Math.round(size * b.share); });
    const unitNeed = Math.max(0, targetUnits - unitCount) / Math.max(1, targetUnits);
    const nonNeed = Math.max(0, targetNon - (ids.length - unitCount)) / Math.max(1, targetNon);

    const out = [];
    for (const def of cards) {
      if (!def || !def.id) continue;
      if (def.faction !== main && !(ally && def.faction === ally)) continue;
      if (ally && def.faction === ally && (def.rarity === 'elite' || allyCount >= allyLimit)) continue;
      if ((counts.get(def.id) || 0) >= capFor(def.id)) continue;

      const b = bucketIndex(def.cost);
      const bucketNeed = Math.max(0, bucketTargets[b] - bucketCounts[b]) / Math.max(1, size);
      const typeNeed = def.type === 'unit' ? unitNeed : nonNeed;
      const quality = def.type === 'unit'
        ? Math.min(1, ((Number(def.atk) || 0) + (Number(def.hp) || 0)) / 16)
        : (RARITY_BONUS[def.rarity] || 0);
      const score = bucketNeed * 2.2 + typeNeed * 1.3 + quality * 0.35;

      const typeLabel = def.type === 'unit' ? '单位' : def.type === 'order' ? '指令' : '反制';
      let reason;
      if (bucketNeed > 0 && typeNeed > 0) reason = '补' + SUGGEST_BUCKETS[b].label + typeLabel;
      else if (bucketNeed > 0) reason = '补' + SUGGEST_BUCKETS[b].label + '曲线';
      else if (typeNeed > 0) reason = '补' + typeLabel;
      else reason = '优化结构';

      out.push({ id: def.id, reason: reason, score: score });
    }

    out.sort(function (a, b) {
      return b.score - a.score
        || (byId.get(a.id).cost - byId.get(b.id).cost)
        || byId.get(a.id).name.localeCompare(byId.get(b.id).name);
    });
    return out.slice(0, limit);
  }

  /* 反复取最优建议，把卡组补到目标张数；无合法卡可补时提前停止 */
  function fillDeck(opts) {
    const o = opts || {};
    const out = Array.isArray(o.ids) ? o.ids.slice() : [];
    const size = Number(o.size) > 0 ? Number(o.size) : 40;
    let steps = 0;
    const maxSteps = Math.max(0, size - out.length) * 8 + 8;
    while (out.length < size && steps < maxSteps) {
      steps += 1;
      const next = suggestCards(Object.assign({}, o, { ids: out, limit: 1 }));
      if (!next.length) break;
      out.push(next[0].id);
    }
    return out;
  }

  /* ============ 抽卡（补给站）纯逻辑，与 DOM 无关，可单测 ============ */
  /* 稀有度上限与 game-data.js 的 RARITIES[*].cap 一致（本模块不依赖 game-data，本地声明） */
  const RARITY_ORDER = ['standard', 'limited', 'special', 'elite'];
  const RARITY_CAP = { standard: 4, limited: 3, special: 2, elite: 1 };
  const RARITY_WEIGHTS = { standard: 0.68, limited: 0.22, special: 0.08, elite: 0.02 };
  const DECOMPOSE_VALUE = { standard: 5, limited: 8, special: 15, elite: 30 };

  const capOf = function (def) { return RARITY_CAP[def && def.rarity] || RARITY_CAP.standard; };

  /* 已拥有与同名上限取小，得到可放入卡组的最多张数 */
  function usableCopies(def, collection) {
    return Math.min(capOf(def), (collection && collection[def.id]) || 0);
  }

  /* 按权重选一个稀有度；权重总合为 0 时返回 null */
  function pickRarity(rng, weights) {
    const w = weights || RARITY_WEIGHTS;
    let total = 0;
    for (const k of RARITY_ORDER) total += (w[k] || 0);
    if (total <= 0) return null;
    let r = rng() * total;
    for (const k of RARITY_ORDER) {
      r -= (w[k] || 0);
      if (r < 0) return k;
    }
    return RARITY_ORDER[RARITY_ORDER.length - 1];
  }

  /* 卡包池：nations 为空=全部；否则只取所选国家的卡 */
  function packPool(cards, nations) {
    const list = Array.isArray(cards) ? cards : [];
    if (!nations || !nations.length) return list.slice();
    const set = {}; for (const n of nations) set[n] = 1;
    return list.filter(function (d) { return d && set[d.faction]; });
  }

  /* 开一包：逐张加权抽取 + 整包至少一张限定+ 保底 + 重复分解回军需
     返回 { cards:[{id,rarity,dupe}], refund, collection(更新后) } */
  function pullPack(cards, options) {
    const o = options || {};
    const rng = typeof o.rng === 'function' ? o.rng : Math.random;
    const count = Number(o.count) > 0 ? Number(o.count) : 5;
    const weights = Object.assign({}, RARITY_WEIGHTS, o.weights || {});
    const collection = o.collection || {};
    const pool = packPool(cards, o.nations);
    const owned = {};
    for (const k in collection) owned[k] = collection[k];
    const results = [];
    let refund = 0;
    if (!pool.length) return { cards: results, refund: 0, collection: owned };

    const byRarity = {};
    for (const d of pool) { if (!byRarity[d.rarity]) byRarity[d.rarity] = []; byRarity[d.rarity].push(d); }
    const pickFrom = function (arr) { return arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))]; };

    for (let i = 0; i < count; i++) {
      let rarity;
      let arr;
      const hasHighSoFar = results.some(function (r) { return r.rarity !== 'standard'; });
      if (i === count - 1 && !hasHighSoFar) {
        /* 保底：末位强制限定及以上（仅当池内存在非普通卡） */
        const highWeights = {};
        let any = false;
        for (const r of ['limited', 'special', 'elite']) {
          if (byRarity[r] && byRarity[r].length) { highWeights[r] = weights[r] || 1; any = true; }
        }
        if (!any) { rarity = pickRarity(rng, weights); arr = byRarity[rarity] || pool; }
        else {
          rarity = pickRarity(rng, highWeights) || 'limited';
          arr = byRarity[rarity] || pool.filter(function (d) { return d.rarity !== 'standard'; });
        }
      } else {
        rarity = pickRarity(rng, weights);
        arr = byRarity[rarity];
        if (!arr || !arr.length) arr = pool; /* 此稀有度在此国家无卡 → 回退全池 */
      }
      const def = pickFrom(arr);
      const cap = capOf(def);
      const have = owned[def.id] || 0;
      if (have >= cap) { refund += DECOMPOSE_VALUE[def.rarity] || 0; results.push({ id: def.id, rarity: def.rarity, dupe: true }); }
      else { owned[def.id] = have + 1; results.push({ id: def.id, rarity: def.rarity, dupe: false }); }
    }
    return { cards: results, refund: refund, collection: owned };
  }

  return {
    costMatches, countHint, suggestCards, fillDeck,
    gacha: {
      RARITY_ORDER: RARITY_ORDER, RARITY_CAP: RARITY_CAP,
      RARITY_WEIGHTS: RARITY_WEIGHTS, DECOMPOSE_VALUE: DECOMPOSE_VALUE,
      capOf: capOf, usableCopies: usableCopies, pickRarity: pickRarity,
      packPool: packPool, pullPack: pullPack
    }
  };
});
