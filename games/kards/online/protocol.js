'use strict';

/* =========================================================
   Kards 2.0 · 在线对战 · 状态视角化与遮蔽
   引擎内部固定 A=player / B=enemy。下发给某个玩家前：
   1) orient：把状态重排成“以该玩家为 player 视角”，B 座位需整体翻转，
      这样前端现有 render()（默认“我是 player”）几乎不用改就能复用；
   2) mask：抹掉对手私有信息（手牌、牌库构成、反制卡身份），
      仅按“情报(intel)”机制合法揭示对手手牌前 N 张。
   状态全部是 JSON 可序列化数据（无函数 / 无 DOM 节点），可安全深拷贝。
   ========================================================= */

const deepClone = (S) => JSON.parse(JSON.stringify(S));

const swapSide = (x) => (x === 'player' ? 'enemy' : x === 'enemy' ? 'player' : x);

function flipState(v) {
  const out = Object.assign({}, v);
  /* 顶层成对字段互换 */
  const topPairs = [['player', 'enemy'], ['playerFaction', 'enemyFaction'],
    ['playerAlly', 'enemyAlly'], ['playerDeckDef', 'enemyDeckDef']];
  for (const [a, b] of topPairs) { out[a] = v[b]; out[b] = v[a]; }

  /* 四个阵地区整体互换 */
  out.zones = Object.assign({}, v.zones);
  const zonePairs = [['playerSupport', 'enemySupport'], ['playerFront', 'enemyFront']];
  for (const [a, b] of zonePairs) { out.zones[a] = v.zones[b]; out.zones[b] = v.zones[a]; }

  /* 换区后按“新所在区的归属方”重设每个单位的 owner / zoneKey（slot 不变，整区搬移） */
  for (const zk of ['playerSupport', 'playerFront', 'enemySupport', 'enemyFront']) {
    const owner = zk.indexOf('player') === 0 ? 'player' : 'enemy';
    for (const u of out.zones[zk]) if (u) { u.owner = owner; u.zoneKey = zk; }
  }

  out.first = swapSide(v.first);
  out.turn = swapSide(v.turn);
  out.winner = v.winner ? swapSide(v.winner) : null;
  out.log = (v.log || []).map((e) => Object.assign({}, e, { side: swapSide(e.side) }));
  return out;
}

/* seat A：player 视角即原样；seat B：整体翻转 */
function orientState(S, seat) {
  const v = deepClone(S);
  return seat === 'A' ? v : flipState(v);
}

/* 遮蔽对手私有信息；visible 数量与前端 renderEnemyHand 完全一致 */
function maskForSeat(view) {
  const opp = view.enemy;
  const me = view.player;
  if (opp) {
    const intel = me ? (me.intel || 0) : 0;
    const visible = Math.min(intel, opp.hand.length);
    /* 只揭示情报允许的前 N 张，其余用牌背占位（保留数组长度） */
    opp.hand = opp.hand.map((c, i) => (i < visible ? { uid: c.uid, id: c.id } : { uid: 'hidden', id: null, hidden: true }));
    /* 牌库构成不可见，仅保留张数 */
    opp.deck = new Array(opp.deck.length).fill(null);
    /* 反制卡身份不可见，仅保留数量 */
    opp.traps = opp.traps.map((t) => ({ uid: t.uid, id: null, hidden: true }));
  }
  /* 对手整副卡组表不可见（保留国家 / 盟国用于 HUD 展示） */
  if (view.enemyDeckDef) view.enemyDeckDef = { main: view.enemyDeckDef.main, ally: view.enemyDeckDef.ally, ids: [] };
  return view;
}

function buildView(S, seat) {
  return maskForSeat(orientState(S, seat));
}

/* 引擎侧事件（DRAW_EVENTS 等）按座位归一化后再广播，便于播放动画 */
function orientDrawEvents(events, seat) {
  return events.map((e) => (seat === 'A' ? e : { side: swapSide(e.side), uid: e.uid }));
}

module.exports = { orientState, maskForSeat, buildView, flipState, orientDrawEvents, swapSide };
