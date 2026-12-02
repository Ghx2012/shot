/* =========================================================
   Kards 2.0 · 动画辅助逻辑
   与 DOM 无关的纯函数，供 game-ui.js 调用，也便于单元测试。
   ========================================================= */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameAnim = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* 伤害飘字：按数值分档，大数字更大更重 */
  function floaterSizeClass(text, cls) {
    if (cls !== 'dmg' && cls !== 'hq') return '';
    const n = Number(String(text).replace(/[^\d.]/g, '')) || 0;
    if (n >= 9) return ' huge';
    if (n >= 5) return ' big';
    return '';
  }

  /* 飘字横向随机偏移：范围 [-5, 5)，避免连续数字完全重叠 */
  function floaterDrift(random) {
    const rng = typeof random === 'function' ? random : Math.random;
    return rng() * 10 - 5;
  }

  /* HUD / 总部数字弹跳的关键帧 */
  function bumpKeyframes(peak) {
    const scale = Number(peak) || 1.15;
    return [
      { transform: 'scale(1)' },
      { transform: 'scale(' + scale + ')', offset: 0.38 },
      { transform: 'scale(1)' }
    ];
  }

  /* 对比两次数值快照，决定哪些 HUD 数字需要弹跳 */
  function diffStats(prev, next) {
    if (!prev || !next) return { init: true, k: false, playerHq: false, enemyHq: false };
    return {
      init: false,
      k: prev.pk !== next.pk || prev.pmk !== next.pmk,
      playerHq: prev.phq !== next.phq,
      enemyHq: prev.ehq !== next.ehq
    };
  }

  /* 战报只给新增条目做动画：返回新条目起始下标，没有新增时返回 Infinity */
  function newLogStart(prevSeen, total) {
    const prev = Number(prevSeen) || 0;
    return total > prev ? prev : Infinity;
  }

  return { floaterSizeClass, floaterDrift, bumpKeyframes, diffStats, newLogStart };
});
