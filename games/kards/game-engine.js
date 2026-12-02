/* =========================================================
   Kards 2.0 · 规则引擎（纯逻辑，不直接操作 DOM）
   规则来自 KARDS 战场手册：
   · 共享前线：同一时间只有一方能控制前线，控制方阻止对方地面单位推进
   · 行动花费：移动与攻击都要支付单位的「行动花费」
   · 兵种差异：步兵 / 坦克 / 炮兵 / 战斗机 / 轰炸机
   ========================================================= */
'use strict';

const HAND_LIMIT = 9;
const MAX_KREDITS = 12;        // 自然增长上限
const KREDIT_HARD_CAP = 24;    // 卡牌效果可提升到的上限
const ATK_CAP = 99;
const HP_CAP = 99;
const HQ_START = 20;
const SUPPORT_SLOTS = 5;
const FRONT_SLOTS = 5;
const TRAP_LIMIT = 3;
const HQ_GUARD_SLOT = 0;       // 总部紧邻支援线 0 号位，该位守卫可保护总部

let S = null;

/* 抽牌事件队列：手牌新增时记录，界面据此播放“牌从牌库飞出”的动画 */
const DRAW_EVENTS = [];

const otherSide = (side) => (side === 'player' ? 'enemy' : 'player');
const hasKw = (u, kw) => u.keywords.includes(kw);
/* 卡面定义上的词条：合并线上 keywords 与官网全量 kws */
function defKwIds(def) {
  const ids = [];
  for (const k of def.keywords || []) if (ids.indexOf(k) < 0) ids.push(k);
  for (const k of def.kws || []) if (ids.indexOf(k) < 0) ids.push(k);
  return ids;
}
const defHasKw = (def, kw) => defKwIds(def).indexOf(kw) >= 0;
const utDef = (u) => UNIT_TYPES[CARDS[u.id].ut] || UNIT_TYPES.infantry;
const isGround = (u) => utDef(u).ground;
const isAir = (u) => utDef(u).air;
const ignoresGuard = (u) => utDef(u).ignoresGuard;
const opOf = (u) => (u.opZero ? 0 : Math.max(0, (CARDS[u.id].op || 0) + weatherOpMod(u)));
const log = (side, text) => {
  S.log.push({ side, text });
  if (S.log.length > 80) S.log.shift();
};

/* ---------------- 对战设置：AI 难度与先后手 ---------------- */
/* handPenalty：敌方起手少抽的张数（负数=多抽）
   missPlay / missAttack：从候选里随机挑而不是择优的概率
   extraDraw：敌方每个回合额外抽牌 */
const AI_LEVELS = [
  { id: 'green', name: '新兵', desc: '起手少 1 张，出牌与进攻经常失手' },
  { id: 'regular', name: '标准', desc: '按卡牌与目标评分择优行动' },
  { id: 'elite', name: '精锐', desc: '起手多 1 张，每回合额外抽 1 张' }
];
const AI_TUNE = {
  green: { handPenalty: 1, missPlay: 0.55, missAttack: 0.4, extraDraw: 0, smartMulligan: false },
  regular: { handPenalty: 0, missPlay: 0, missAttack: 0, extraDraw: 0, smartMulligan: true },
  elite: { handPenalty: -1, missPlay: 0, missAttack: 0, extraDraw: 1, smartMulligan: true }
};
const AI_FIRST_OPTIONS = ['random', 'player', 'enemy'];
let AI_LEVEL = 1;
let AI_FIRST = 'random';

function setAiLevel(n) {
  AI_LEVEL = clamp(Number(n) | 0, 0, AI_LEVELS.length - 1);
  return AI_LEVEL;
}
function aiTune() { return AI_TUNE[AI_LEVELS[clamp(AI_LEVEL, 0, AI_LEVELS.length - 1)].id]; }
function setAiFirst(v) {
  AI_FIRST = AI_FIRST_OPTIONS.includes(v) ? v : 'random';
  return AI_FIRST;
}
function resolveFirst() {
  if (AI_FIRST === 'player' || AI_FIRST === 'enemy') return AI_FIRST;
  return Math.random() < 0.5 ? 'player' : 'enemy';
}

/* ---------------- 初始化 ---------------- */
function normalizeDeck(deck) {
  if (!deck) return { main: 'ussr', ally: null, ids: autoDeck('ussr', null) };
  if (Array.isArray(deck)) {
    return { main: 'ussr', ally: null, ids: deck.slice() };
  }
  const main = FACTIONS[deck.main] ? deck.main : 'ussr';
  const ally = deck.ally && deck.ally !== main && FACTIONS[deck.ally] ? deck.ally : null;
  const ids = Array.isArray(deck.ids) && deck.ids.length ? deck.ids.slice() : autoDeck(main, ally);
  return { main, ally, ids };
}

function makeSide(deck) {
  return {
    faction: deck.main,
    ally: deck.ally || null,
    deckIds: deck.ids.slice(),
    hq: HQ_START,
    maxHp: HQ_START,
    maxK: 0,
    k: 0,
    deck: [],
    hand: [],
    discard: [],
    traps: [],
    onceUsed: {},
    turnsTaken: 0,
    fatigue: 0,
    intel: 0,                 // 情报累计：决定敌手牌可见张数
    turnStartNations: []      // 回合开始时的友方单位国家（协力判定）
  };
}

/* 先手 4 张起手，后手 5 张；难度会调整敌方起手张数，随后双方各有一次调度机会 */
function setupGame(playerDeck, enemyDeck) {
  const pd = normalizeDeck(playerDeck);
  const ed = normalizeDeck(enemyDeck);
  const first = resolveFirst();
  S = {
    playerFaction: pd.main,
    playerAlly: pd.ally,
    enemyFaction: ed.main,
    enemyAlly: ed.ally,
    playerDeckDef: pd,
    enemyDeckDef: ed,
    player: makeSide(pd),
    enemy: makeSide(ed),
    zones: {
      playerSupport: new Array(SUPPORT_SLOTS).fill(null),
      playerFront: new Array(FRONT_SLOTS).fill(null),
      enemySupport: new Array(SUPPORT_SLOTS).fill(null),
      enemyFront: new Array(FRONT_SLOTS).fill(null)
    },
    first,
    turn: first,
    round: 0,
    phase: 'mulligan',
    weather: WEATHER_IDS[Math.floor(Math.random() * WEATHER_IDS.length)],
    winner: null,
    log: [],
    stats: { dealt: 0, killed: 0, lost: 0 }
  };
  S.player.deck = shuffle(pd.ids.slice());
  S.enemy.deck = shuffle(ed.ids.slice());

  const pen = aiTune().handPenalty;
  const second = otherSide(first);
  drawCards(first, 4 - (first === 'enemy' ? pen : 0), true);
  drawCards(second, 5 - (second === 'enemy' ? pen : 0), true);
  log('system', `对手难度「${AI_LEVELS[clamp(AI_LEVEL, 0, AI_LEVELS.length - 1)].name}」，${first === 'player' ? '我方' : '敌方'}先手`);
  return S;
}

/* 全手牌调度：选中任意数量洗回牌库，再抽等量 */
function mulliganCards(side, handUids) {
  const me = S[side];
  const ids = handUids || [];
  if (!ids.length) return 0;
  const back = me.hand.filter((c) => ids.includes(c.uid));
  if (!back.length) return 0;
  me.hand = me.hand.filter((c) => !ids.includes(c.uid));
  me.deck.push(...back.map((c) => c.id));
  shuffle(me.deck);
  drawCards(side, back.length, true);
  return back.length;
}

/* ---------------- 查询 ---------------- */
function unitsOf(side) {
  return [...S.zones[side + 'Support'], ...S.zones[side + 'Front']].filter(Boolean);
}
function frontUnitsOf(side) {
  return S.zones[side + 'Front'].filter(Boolean);
}
function supportUnitsOf(side) {
  return S.zones[side + 'Support'].filter(Boolean);
}
function freeSupportSlots(side) {
  return S.zones[side + 'Support'].map((u, i) => (u ? -1 : i)).filter((i) => i >= 0);
}
function freeFrontSlots(side) {
  return S.zones[side + 'Front'].map((u, i) => (u ? -1 : i)).filter((i) => i >= 0);
}
function findUnit(ref) {
  for (const key of ['playerSupport', 'playerFront', 'enemySupport', 'enemyFront']) {
    const hit = S.zones[key].find((u) => u && (u === ref || u.uid === ref));
    if (hit) return hit;
  }
  return null;
}
function findHandCard(side, handUid) {
  const i = S[side].hand.findIndex((c) => c.uid === handUid);
  return i >= 0 ? { card: S[side].hand[i], index: i } : null;
}
function hasGuardIn(list) {
  return list.some((u) => u && hasKw(u, 'guard'));
}

/* ---------------- 前线控制 ---------------- */
/* 同一时间只有一方能控制前线：控制方拥有前线单位，另一方地面单位无法推进 */
function frontControl() {
  if (!S) return null;
  if (S.zones.playerFront.some(Boolean)) return 'player';
  if (S.zones.enemyFront.some(Boolean)) return 'enemy';
  return null;
}
function canAdvanceSide(side) {
  return frontControl() !== otherSide(side) && freeFrontSlots(side).length > 0;
}

/* ---------------- 天气 / 有效攻击 ---------------- */
function weatherAtkMod(u) {
  const type = utDef(u);
  if (S.weather === 'clear' && type.id === 'artillery') return 1;
  if (S.weather === 'rain' && type.air) return -1;
  if (S.weather === 'snow' && type.ground) return -1;
  if (S.weather === 'storm' && type.air) return -2;
  return 0;
}

/* 天气对行动花费（机动性）的影响：浓雾中地面单位推进受阻 */
function weatherOpMod(u) {
  if (!S || !u || !CARDS[u.id]) return 0;
  const type = utDef(u);
  if (S.weather === 'fog' && type.ground) return 1;
  return 0;
}

function effAtk(u) {
  recomputeAuras();
  return Math.max(0, Math.min(ATK_CAP, u.atk + (u.auraAtk || 0) + weatherAtkMod(u)));
}

/* 守卫只保护同一阵线上相邻的友军 */
function isGuardProtected(u) {
  if (!u || hasKw(u, 'guard')) return false;
  const zone = S.zones[u.zoneKey];
  if (!zone) return false;
  return [u.slot - 1, u.slot + 1].some((i) => zone[i] && zone[i].owner === u.owner && hasKw(zone[i], 'guard'));
}

/* 守卫同样保护紧邻的总部 */
function hqGuarded(side) {
  const u = S.zones[side + 'Support'][HQ_GUARD_SLOT];
  return !!(u && hasKw(u, 'guard'));
}

/* ---------------- 抽牌 / 伤害 ---------------- */
function drawCards(side, n, silent) {
  const me = S[side];
  for (let i = 0; i < n; i++) {
    if (me.deck.length === 0) {
      me.fatigue += 1;
      damageHQ(side, me.fatigue);
      if (!silent) log(side, `补给中断，总部受到 ${me.fatigue} 点伤害`);
      continue;
    }
    const id = me.deck.pop();
    if (me.hand.length >= HAND_LIMIT) {
      me.discard.push(id);
      if (!silent) log(side, `手牌已满，${CARDS[id].name} 被销毁`);
    } else {
      const cardUid = uid('h');
      me.hand.push({ uid: cardUid, id });
      if (!silent) DRAW_EVENTS.push({ side, uid: cardUid });
    }
  }
}

function damageHQ(side, amount) {
  if (S.winner || amount <= 0) return 0;
  S[side].hq = Math.max(0, S[side].hq - amount);
  if (S[side].hq === 0 && !S.winner) S.winner = otherSide(side);
  return amount;
}

function damageUnit(u, amount) {
  const real = Math.max(0, amount - (u.armor || 0));
  u.hp -= real;
  return real;
}

function removeDead() {
  let removed = false;
  const ZONES = ['playerSupport', 'playerFront', 'enemySupport', 'enemyFront'];
  /* 亡计级联：先把本轮死亡单位移出战场，再触发亡计（效果可能造成新伤害），
     反复扫描直到没有新死亡；趟数上限防止异常文本导致死循环 */
  let pass = 0;
  while (pass < 8) {
    const dying = [];
    for (const key of ZONES) {
      const zone = S.zones[key];
      for (let i = 0; i < zone.length; i++) {
        const u = zone[i];
        if (u && u.hp <= 0) {
          zone[i] = null;
          S[u.owner].discard.push(u.id);
          if (u.owner === 'player') S.stats.lost += 1;
          else S.stats.killed += 1;
          log(u.owner, `${CARDS[u.id].name} 阵亡`);
          if (abilitiesFor(CARDS[u.id]).some((a) => a.on === 'death')) dying.push(u);
          removed = true;
        }
      }
    }
    if (!dying.length) break;
    for (const u of dying) {
      runUnitAbilities(u, 'death');
      if (S.winner) break;
    }
    pass += 1;
  }
  return removed;
}

/* ---------------- 词条效果辅助 ---------------- */
/* 协力：出牌时若回合开始时没有同国的友方单位，总部受到递增的士气伤害 */
function applyBond(side, def) {
  if (!defHasKw(def, 'bond')) return 0;
  const me = S[side];
  if ((me.turnStartNations || []).indexOf(def.faction) >= 0) return 0;
  me.fatigue += 1;
  const dealt = damageHQ(side, me.fatigue);
  const fname = FACTIONS[def.faction] ? FACTIONS[def.faction].name : def.faction;
  log(side, `协力未满足（回合开始时没有${fname}单位），总部受到 ${dealt} 点士气伤害`);
  return dealt;
}

/* 情报：累加可见的敌方手牌张数 */
function applyIntel(side, def) {
  let n = 0;
  for (const k of defKwIds(def)) {
    const m = /^intel(\d)$/.exec(k);
    if (m) n += Number(m[1]);
  }
  if (!n) return 0;
  S[side].intel += n;
  log(side, `获得 ${n} 点情报（累计 ${S[side].intel}）`);
  return n;
}

/* 隐蔽：攻击或被攻击后显形 */
function revealCovert(u) {
  if (!u || !hasKw(u, 'covert')) return false;
  u.keywords = u.keywords.filter((k) => k !== 'covert');
  log(u.owner, `${CARDS[u.id].name} 结束隐蔽，显形`);
  return true;
}

/* 老兵（近似）：首次行动后获得 +1/+1 */
function upgradeVeteran(u) {
  if (!u || !hasKw(u, 'veteran') || u.veteranUp) return false;
  u.veteranUp = true;
  applyBuff(u, 1, 1);
  log(u.owner, `${CARDS[u.id].name} 升为老兵（+1/+1）`);
  return true;
}

/* 收缴：生成被消灭单位的 1/1 复制（花费至多 3） */
function salvageTokenId(def) {
  const key = 'salvage_' + def.id;
  if (!CARDS[key]) {
    CARDS[key] = Object.assign({}, def, {
      id: key,
      name: `${def.name} · 收缴`,
      en: `${def.en || ''} (SALVAGE)`,
      cost: Math.min(3, def.cost || 0),
      atk: 1,
      hp: 1,
      op: 0,
      armor: 0,
      keywords: [],
      kws: [],
      text: '收缴复制：1/1，花费至多 3 点指挥点。',
      sim: '本作生效：收缴复制（1/1）',
      fuzzy: false
    });
  }
  return key;
}

function addSalvageCopy(side, def) {
  const id = salvageTokenId(def);
  const me = S[side];
  if (me.hand.length >= HAND_LIMIT) {
    me.discard.push(id);
    log(side, '手牌已满，收缴复制被销毁');
    return null;
  }
  const cardUid = uid('h');
  me.hand.push({ uid: cardUid, id });
  DRAW_EVENTS.push({ side, uid: cardUid });
  log(side, `收缴：获得 ${CARDS[id].name}`);
  return id;
}

/* ---------------- 回合 ---------------- */
function beginSideTurn(side) {
  S.turn = side;
  S.phase = 'battle';
  const me = S[side];
  me.maxK = Math.min(KREDIT_HARD_CAP, me.maxK + 1);
  me.k = me.maxK;
  me.turnsTaken += 1;
  if (side === 'player') { S.round += 1; rollWeather(); }
  for (const u of unitsOf(side)) {
    u.opZero = false;
    if (u.pinned) { u.pinned = false; u.ready = false; u.attacksLeft = 0; u.moved = false; continue; }
    u.attacksLeft = hasKw(u, 'fury') ? 2 : 1;
    u.ready = true;
    u.moved = false;
  }
  // 伏击：每回合第一次受到攻击时生效，回合开始时重置
  for (const key of ['playerSupport', 'playerFront', 'enemySupport', 'enemyFront']) {
    for (const u of S.zones[key]) if (u) u.ambushUsed = false;
  }
  /* 协力判定基准：本回合开始时场上的友方单位国家 */
  me.turnStartNations = unitsOf(side).map((u) => CARDS[u.id].faction);
  if (me.turnsTaken > 1) drawCards(side, 1 + (side === 'enemy' ? aiTune().extraDraw : 0));
  /* 官方异能：“友方回合开始时”触发的每回合循环持续效果（增益/抽牌/失去指挥点等） */
  let tsAct = false;
  for (const u of unitsOf(side)) if (runUnitAbilities(u, 'turnStart')) tsAct = true;
  if (tsAct) removeDead();
  log(side, side === 'player' ? `第 ${S.round} 回合开始` : '敌方回合开始');
}

/* 天气轮转：每个新回合有约一半概率变化，避免频繁骤变；变化时记日志供界面弹横幅 */
function rollWeather() {
  const prev = S.weather;
  if (Math.random() < 0.5) { S.weatherChanged = false; return; }
  const pool = WEATHER_IDS.filter((w) => w !== prev);
  const w = pool[Math.floor(Math.random() * pool.length)];
  S.weather = w;
  S.weatherChanged = true;
  const W = WEATHER[w];
  log('system', `天气转为「${W.name}」：${W.desc}`);
}

/* ---------------- 可玩性 ---------------- */
function validOrderTargets(side, def) {
  if (!def.target) return [];
  if (def.target === 'friendly') return unitsOf(side);
  /* 隐蔽单位不受敌方指令指定 */
  return unitsOf(otherSide(side)).filter((u) => !hasKw(u, 'covert'));
}

function canPlayCard(side, card) {
  const def = CARDS[card.id];
  const me = S[side];
  if (me.k < def.cost) return false;
  if (def.type === 'unit') return freeSupportSlots(side).length > 0;
  if (def.type === 'counter') return me.traps.length < TRAP_LIMIT;
  if (def.type === 'event' && def.once && me.onceUsed[def.id]) return false;
  if (def.target === 'any') return true; // 总部始终可作为“对目标生效”的目标
  if (def.target) return validOrderTargets(side, def).length > 0;
  switch (def.effect) {
    case 'barrage': return S.zones[otherSide(side) + 'Front'].some((u) => u && !hasKw(u, 'covert'));
    case 'barrageAll': return unitsOf(otherSide(side)).some((u) => !hasKw(u, 'covert'));
    case 'assault': return S.zones[side + 'Front'].some(Boolean);
    case 'ramp': return me.maxK < KREDIT_HARD_CAP;
    case 'destroy': return unitsOf(otherSide(side)).some((u) => !hasKw(u, 'covert'));
    case 'buffAll': return unitsOf(side).length > 0;
    default: return true;
  }
}

/* ---------------- 部署 / 施放 ---------------- */
function deployUnit(side, handUid, slot) {
  const me = S[side];
  const found = findHandCard(side, handUid);
  if (!found) return null;
  const def = CARDS[found.card.id];
  if (def.type !== 'unit' || me.k < def.cost) return null;
  const zone = S.zones[side + 'Support'];
  if (zone[slot]) return null;

  me.k -= def.cost;
  me.hand.splice(found.index, 1);

  const kwIds = defKwIds(def);
  const canAct = kwIds.includes('blitz');
  const u = {
    uid: uid('unit'),
    id: def.id,
    owner: side,
    zoneKey: side + 'Support',
    slot,
    atk: def.atk,
    baseAtk: def.atk,
    hp: def.hp,
    maxHp: def.hp,
    baseHp: def.hp,
    armor: def.armor || 0,
    keywords: kwIds,
    attacksLeft: canAct ? (kwIds.includes('fury') ? 2 : 1) : 0,
    ready: canAct,
    moved: false,
    pinned: false,
    buffed: false,
    ambushUsed: false,
    veteranUp: false
  };
  zone[slot] = u;
  log(side, `部署 ${def.name}`);
  /* 山地：战场上每有另一个友方山地单位，本单位获得 +1/+1 */
  const alpine = countAlpine(side, u);
  if (alpine > 0) {
    applyBuff(u, alpine, alpine);
    log(side, `${def.name} 山地加成 +${alpine}/+${alpine}`);
  }
  applyBond(side, def);
  applyIntel(side, def);
  /* 官方异能：无条件部署效果（抽牌/伤害/移动等），可能致死触发 removeDead 级联 */
  if (runUnitAbilities(u, 'deploy')) removeDead();
  return u;
}

/* 场上（含前线）其他友方山地单位数量 */
function countAlpine(side, self) {
  const isAlpine = (x) => {
    const d = CARDS[x.id];
    return !!(d && d.kws && d.kws.includes('alpine'));
  };
  let n = 0;
  for (const x of unitsOf(side)) if (x !== self && isAlpine(x)) n += 1;
  return n;
}

function applyBuff(u, atkAdd, hpAdd) {
  u.atk = Math.min(ATK_CAP, u.atk + atkAdd);
  u.maxHp = Math.min(HP_CAP, u.maxHp + hpAdd);
  u.hp = Math.min(HP_CAP, u.hp + hpAdd);
  u.buffed = true;
}

function castOrder(side, handUid, targetUid) {
  const me = S[side];
  const found = findHandCard(side, handUid);
  if (!found) return null;
  const def = CARDS[found.card.id];
  if (me.k < def.cost) return null;

  const foe = otherSide(side);
  const toHQ = targetUid === 'hq';
  let tUnit = null;
  if (!toHQ && def.target === 'enemy' && targetUid) {
    tUnit = unitsOf(foe).find((u) => u.uid === targetUid && !hasKw(u, 'covert')) || null;
  } else if (!toHQ && def.target === 'friendly' && targetUid) {
    tUnit = unitsOf(side).find((u) => u.uid === targetUid) || null;
  } else if (!toHQ && def.target === 'any' && targetUid) {
    tUnit = unitsOf(foe).find((u) => u.uid === targetUid && !hasKw(u, 'covert')) || null;
  }
  if (def.target === 'any' && !toHQ && !tUnit) return null;
  if (def.target && def.target !== 'any' && !tUnit) return null;

  me.k -= def.cost;
  me.hand.splice(found.index, 1);
  me.discard.push(def.id);
  if (def.once) me.onceUsed[def.id] = true;
  applyBond(side, def);
  applyIntel(side, def);

  const hitUids = [];
  let hqDamage = 0;
  switch (def.effect) {
    case 'barrage': {
      const dmg = def.val || 2;
      for (const u of S.zones[foe + 'Front']) {
        if (u && !hasKw(u, 'covert')) {
          damageUnit(u, dmg);
          hitUids.push(u.uid);
        }
      }
      break;
    }
    case 'barrageAll': {
      for (const u of unitsOf(foe)) {
        if (hasKw(u, 'covert')) continue;
        damageUnit(u, def.val);
        hitUids.push(u.uid);
      }
      break;
    }
    case 'strike':
    case 'hqStrike': {
      if (toHQ) {
        hqDamage = damageHQ(foe, def.val);
        if (side === 'player') S.stats.dealt += hqDamage;
      } else {
        damageUnit(tUnit, def.val);
        hitUids.push(tUnit.uid);
      }
      break;
    }
    case 'buff': {
      applyBuff(tUnit, def.val[0], def.val[1]);
      hitUids.push(tUnit.uid);
      break;
    }
    case 'fortify': {
      applyBuff(tUnit, 0, def.val);
      if (!hasKw(tUnit, 'guard')) tUnit.keywords.push('guard');
      hitUids.push(tUnit.uid);
      break;
    }
    case 'blitzbuff': {
      applyBuff(tUnit, def.val, 0);
      tUnit.ready = true;
      tUnit.attacksLeft = hasKw(tUnit, 'fury') ? 2 : 1;
      hitUids.push(tUnit.uid);
      break;
    }
    case 'assault': {
      for (const u of S.zones[side + 'Front']) {
        if (u) {
          applyBuff(u, 1, 1);
          hitUids.push(u.uid);
        }
      }
      break;
    }
    case 'draw': {
      drawCards(side, def.val);
      break;
    }
    case 'smoke': {
      if (!hasKw(tUnit, 'smoke')) tUnit.keywords.push('smoke');
      hitUids.push(tUnit.uid);
      break;
    }
    case 'ramp': {
      me.maxK = Math.min(KREDIT_HARD_CAP, me.maxK + def.val);
      me.k = Math.min(me.maxK, me.k + def.val);
      break;
    }
    case 'destroy': {
      if (tUnit) {
        tUnit.hp = 0;
        hitUids.push(tUnit.uid);
        log(side, `${CARDS[tUnit.id].name} 被消灭`);
      }
      break;
    }
    case 'heal': {
      if (tUnit) {
        const before = tUnit.hp;
        tUnit.hp = Math.min(tUnit.maxHp, tUnit.hp + def.val);
        hitUids.push(tUnit.uid);
        log(side, `${CARDS[tUnit.id].name} 恢复 ${tUnit.hp - before} 点生命`);
      }
      break;
    }
    case 'pin': {
      if (tUnit) {
        tUnit.pinned = true;
        tUnit.ready = false;
        tUnit.attacksLeft = 0;
        hitUids.push(tUnit.uid);
        log(side, `${CARDS[tUnit.id].name} 被压制`);
      }
      break;
    }
    case 'weaken': {
      if (tUnit) {
        applyBuff(tUnit, -def.val, 0);
        hitUids.push(tUnit.uid);
      }
      break;
    }
    case 'buffAll': {
      for (const u of unitsOf(side)) {
        applyBuff(u, def.val[0], def.val[1]);
        hitUids.push(u.uid);
      }
      break;
    }
    default: break;
  }
  removeDead();
  log(side, `施放 ${def.name}`);
  return { def, side, hitUids, targetUid: toHQ ? 'hq' : (tUnit ? tUnit.uid : null), hqDamage };
}

/* ---------------- 反制卡（陷阱） ---------------- */
function playCounter(side, handUid) {
  const me = S[side];
  const found = findHandCard(side, handUid);
  if (!found) return null;
  const def = CARDS[found.card.id];
  if (def.type !== 'counter' || me.k < def.cost || me.traps.length >= TRAP_LIMIT) return null;
  me.k -= def.cost;
  me.hand.splice(found.index, 1);
  me.traps.push({ uid: uid('trap'), id: def.id });
  applyBond(side, def);
  applyIntel(side, def);
  log(side, `秘密部署反制卡`);
  return def;
}

/* 防守方触发最早布置的、条件为“敌方单位攻击”的陷阱 */
function triggerTrap(side, attacker) {
  const idx = S[side].traps.findIndex((t) => CARDS[t.id].trap === 'unitAttack');
  if (idx < 0) return null;
  const trap = S[side].traps.splice(idx, 1)[0];
  const def = CARDS[trap.id];
  S[side].discard.push(trap.id);
  const dealt = damageUnit(attacker, def.val);
  const killed = attacker.hp <= 0;
  log(side, `反制「${def.name}」触发，${CARDS[attacker.id].name} 受到 ${dealt} 点伤害`);
  removeDead();
  return { def, trapUid: trap.uid, dealt, killed, attackerId: attacker.id };
}

/* ---------------- 推进（移动） ---------------- */
function advanceUnitTo(unitUid, slot) {
  const u = findUnit(unitUid);
  if (!u || S.winner) return false;
  if (u.zoneKey !== u.owner + 'Support') return false;
  if (u.moved) return false;
  const tank = utDef(u).moveAndAttack;
  if (!tank && u.attacksLeft <= 0) return false;
  if (frontControl() === otherSide(u.owner)) return false;   // 敌方控制前线
  const cost = opOf(u);
  if (S[u.owner].k < cost) return false;

  const support = S.zones[u.owner + 'Support'];
  const front = S.zones[u.owner + 'Front'];
  let target = slot;
  if (target == null || front[target]) target = front.findIndex((x) => !x);
  if (target < 0) return false;

  S[u.owner].k -= cost;
  support[support.indexOf(u)] = null;
  front[target] = u;
  u.zoneKey = u.owner + 'Front';
  u.slot = target;
  u.moved = true;
  if (!tank) {
    u.attacksLeft = 0;
    u.ready = false;
  }
  const hadSmoke = hasKw(u, 'smoke');
  if (hadSmoke) u.keywords = u.keywords.filter((k) => k !== 'smoke');
  log(u.owner, `${CARDS[u.id].name} 推进至前线${hadSmoke ? '，烟幕消散' : ''}`);
  upgradeVeteran(u);
  return true;
}

/* ---------------- 攻击范围 ---------------- */
function targetableInZone(key, ignoreGuardKw) {
  const list = [];
  S.zones[key].forEach((u) => {
    if (!u) return;
    if (hasKw(u, 'smoke')) return;                    // 烟幕：无法被敌方单位指定
    if (!ignoreGuardKw && isGuardProtected(u)) return; // 守卫保护相邻友军
    list.push({ kind: 'unit', unit: u, uid: u.uid });
  });
  return list;
}

/* 攻击者能触及的敌方阵线 */
function attackZoneKeys(attacker) {
  const foe = otherSide(attacker.owner);
  const type = utDef(attacker);
  if (type.id === 'artillery' || type.air) return [foe + 'Front', foe + 'Support'];
  return [attacker.zoneKey === attacker.owner + 'Front' ? foe + 'Support' : foe + 'Front'];
}

function hqAttackable(attacker) {
  if (attacker.zoneKey !== attacker.owner + 'Front') return false;
  if (ignoresGuard(attacker)) return true;
  return !hqGuarded(otherSide(attacker.owner));
}

function attackTargets(attacker) {
  if (!attacker || effAtk(attacker) <= 0 || !S || S.winner) return [];
  const type = utDef(attacker);
  const ignore = type.ignoresGuard;
  const targets = [];
  for (const key of attackZoneKeys(attacker)) {
    let list = targetableInZone(key, ignore);
    // 战斗机拦截：同阵线有战斗机时，轰炸机只能先打战斗机
    if (type.id === 'bomber') {
      const fighters = list.filter((t) => utDef(t.unit).id === 'fighter');
      if (fighters.length) list = fighters;
    }
    targets.push(...list);
  }
  if (hqAttackable(attacker)) targets.push({ kind: 'hq' });
  return targets;
}

/* 是否会被反击伤害 */
function canRetaliate(defender, attacker) {
  if (utDef(defender).id === 'bomber') return false;          // 轰炸机防御时不造成伤害
  const atkType = utDef(attacker).id;
  if (atkType === 'artillery') return false;                  // 炮兵攻击不受反击
  if (atkType === 'bomber') return utDef(defender).id === 'fighter'; // 仅战斗机反击轰炸机
  return true;
}

function canPayAction(side, u) {
  return S[side].k >= opOf(u);
}

/* ---------------- 战斗 ---------------- */
function resolveAttack(attackerUid, target) {
  const attacker = unitsOf('player').concat(unitsOf('enemy')).find((u) => u.uid === attackerUid);
  if (!attacker || attacker.attacksLeft <= 0 || S.winner) return null;
  const legal = attackTargets(attacker).some((t) => (
    target.kind === 'hq' ? t.kind === 'hq' : t.kind === 'unit' && t.uid === (target.unit ? target.unit.uid : target.uid)
  ));
  if (!legal) return null;
  const cost = opOf(attacker);
  if (S[attacker.owner].k < cost) return null;
  S[attacker.owner].k -= cost;

  /* 冲击：本次攻击不受反击伤害（含伏击反击），攻击后失去 */
  const shockFirst = hasKw(attacker, 'shock');
  const foe = otherSide(attacker.owner);
  const res = {
    attacker,
    attackerUid,
    cost,
    targetKind: target.kind,
    targetUid: target.kind === 'unit' ? (target.unit ? target.unit.uid : target.uid) : null,
    tDamage: 0,
    aDamage: 0,
    hqDamage: 0,
    killed: false,
    killedId: null,
    attackerDied: false,
    trap: null,
    ambush: false,
    ambushKilled: false,
    shockUsed: shockFirst,
    revealAttacker: false,
    revealDefender: false,
    veteranUp: false,
    salvageId: null
  };

  /* 隐蔽：发起攻击即显形 */
  res.revealAttacker = revealCovert(attacker);

  // 防守方反制卡先于攻击结算
  const trap = triggerTrap(foe, attacker);
  if (trap) {
    res.trap = trap;
    if (trap.killed) {
      res.attackerDied = true;
      attacker.attacksLeft = Math.max(0, attacker.attacksLeft - 1);
      attacker.ready = attacker.attacksLeft > 0;
      return res;
    }
  }

  if (target.kind === 'hq') {
    res.hqDamage = damageHQ(foe, effAtk(attacker));
    if (attacker.owner === 'player') S.stats.dealt += res.hqDamage;
    log(attacker.owner, `${CARDS[attacker.id].name} 攻击敌方总部 ${res.hqDamage} 点`);
  } else {
    const defender = findUnit(target.unit ? target.unit : target.uid);
    if (!defender) return null;
    /* 隐蔽：成为攻击目标即显形 */
    res.revealDefender = revealCovert(defender);

    if (!shockFirst && hasKw(defender, 'ambush') && !defender.ambushUsed && canRetaliate(defender, attacker)) {
      defender.ambushUsed = true;
      res.ambush = true;
      res.aDamage = damageUnit(attacker, effAtk(defender));
      log(defender.owner, `${CARDS[defender.id].name} 伏击反击，造成 ${res.aDamage} 点伤害`);
      if (attacker.hp <= 0) {
        res.attackerDied = true;
        res.ambushKilled = true;
        attacker.attacksLeft = Math.max(0, attacker.attacksLeft - 1);
        attacker.ready = attacker.attacksLeft > 0;
        removeDead();
        return res;
      }
    }

    res.tDamage = damageUnit(defender, effAtk(attacker));
    if (!shockFirst && canRetaliate(defender, attacker)) res.aDamage += damageUnit(attacker, effAtk(defender));
    res.killed = defender.hp <= 0;
    if (res.killed) res.killedId = defender.id;
    res.attackerDied = attacker.hp <= 0;
    if (attacker.owner === 'player') S.stats.dealt += res.tDamage;
    log(attacker.owner, `${CARDS[attacker.id].name} 攻击 ${CARDS[defender.id].name}`);
  }

  // 烟幕与冲击在主动攻击后消散
  if (shockFirst) {
    attacker.keywords = attacker.keywords.filter((k) => k !== 'shock');
    log(attacker.owner, `${CARDS[attacker.id].name} 的冲击在攻击后消散`);
  }
  if (hasKw(attacker, 'smoke')) attacker.keywords = attacker.keywords.filter((k) => k !== 'smoke');
  res.veteranUp = upgradeVeteran(attacker);
  attacker.attacksLeft = Math.max(0, attacker.attacksLeft - 1);
  attacker.ready = attacker.attacksLeft > 0;
  removeDead();
  /* 收缴：本单位消灭敌方单位后，获得其 1/1 复制 */
  if (res.killedId && hasKw(attacker, 'salvage')) {
    res.salvageId = addSalvageCopy(attacker.owner, CARDS[res.killedId]);
  }
  return res;
}

/* ---------------- 前线状态 ---------------- */
function frontlineState() {
  const c = frontControl();
  if (c === 'player') return { cls: 'player', text: '我方控制前线 · 敌方地面单位无法推进' };
  if (c === 'enemy') return { cls: 'enemy', text: '敌方控制前线 · 我方地面单位无法推进' };
  return { cls: 'empty', text: '前线空虚 · 双方都可推进' };
}

/* ---------------- AI 评估 ---------------- */
const TYPE_AI_BONUS = { infantry: 0, tank: 0.6, artillery: 1.2, fighter: 0.8, bomber: 1.1 };

function aiRateCard(card) {
  const def = CARDS[card.id];
  const me = S.enemy;
  const foe = S.player;
  if (!canPlayCard('enemy', card)) return -Infinity;

  if (def.type === 'counter') return 3.4 + def.val * 0.4;

  if (def.type === 'unit') {
    let s = 2.5 + def.atk * 1.25 + def.hp * 1.15;
    if ((def.keywords || []).includes('guard')) s += 1.2;
    if ((def.keywords || []).includes('blitz')) s += 1.4;
    if ((def.keywords || []).includes('ambush')) s += 1.1;
    if ((def.keywords || []).includes('smoke')) s += 0.5;
    s += (def.armor || 0) * 1.2;
    s += TYPE_AI_BONUS[def.ut] || 0;
    s -= (def.op || 0) * 0.35;
    if (me.hq <= 8) s += 0.8;
    return s;
  }

  const foeFront = S.zones.playerFront.filter(Boolean);
  const foeAll = unitsOf('player');
  const mine = unitsOf('enemy');

  switch (def.effect) {
    case 'barrage':
      if (foeFront.length >= 2) return 11;
      if (foeFront.length === 1) return 4.5;
      return -Infinity;
    case 'barrageAll': {
      const n = foeAll.length;
      if (n >= 2) return 11 + n;
      if (n === 1) return 5;
      return -Infinity;
    }
    case 'hqStrike': {
      if (def.val >= foe.hq) return 999;
      const killables = foeAll.filter((u) => u.hp <= def.val);
      if (killables.length) return 7 + Math.max(...killables.map((u) => u.atk + u.hp));
      if (foe.hq <= 10) return 8;
      return 4;
    }
    case 'smoke': {
      if (!mine.length) return -Infinity;
      const best = Math.max(...mine.map((u) => u.hp + u.atk));
      return 3.5 + best * 0.4;
    }
    case 'fortify': {
      if (!mine.length) return -Infinity;
      const best = Math.max(...mine.map((u) => u.hp + u.atk));
      return 3 + best * 0.5;
    }
    case 'ramp':
      return me.maxK < KREDIT_HARD_CAP ? 6.5 : 1.5;
    case 'strike': {
      if (!foeAll.length) return -Infinity;
      const killable = foeAll.filter((u) => u.hp <= def.val);
      if (killable.length) return 8 + Math.max(...killable.map((u) => u.atk + u.hp));
      const best = Math.max(...foeAll.map((u) => u.atk + u.hp));
      return best >= 5 ? 5 : 1.5;
    }
    case 'buff': {
      if (!mine.length) return -Infinity;
      const bestAtk = Math.max(...mine.map((u) => u.atk));
      return 3 + bestAtk * 0.7;
    }
    case 'blitzbuff': {
      if (!mine.length) return -Infinity;
      const idle = mine.filter((u) => !u.ready && u.atk >= 2);
      if (idle.length) return 6 + Math.max(...idle.map((u) => u.atk));
      return 2;
    }
    case 'assault': {
      const front = S.zones.enemyFront.filter(Boolean);
      if (front.length >= 2) return 10;
      if (front.length === 1) return 4.5;
      return -Infinity;
    }
    case 'draw':
      return me.hand.length <= 5 ? 5.5 : 1.2;
    case 'destroy':
      if (!foeAll.length) return -Infinity;
      return 9 + Math.max(...foeAll.map((u) => u.atk + u.hp));
    case 'heal':
      if (!mine.length) return -Infinity;
      return 2 + Math.max(...mine.map((u) => u.maxHp - u.hp)) * 0.8;
    case 'pin':
      if (!foeAll.length) return -Infinity;
      return 3.5 + Math.max(...foeAll.map((u) => u.atk)) * 0.6;
    case 'weaken':
      if (!foeAll.length) return -Infinity;
      return 2.5 + Math.max(...foeAll.map((u) => u.atk)) * 0.4;
    case 'buffAll':
      if (!mine.length) return -Infinity;
      return 2 + mine.length * 1.4;
    default:
      return 0;
  }
}

function aiPickPlay() {
  const plays = [];
  for (const card of S.enemy.hand) {
    const def = CARDS[card.id];
    const score = aiRateCard(card);
    if (score > 0) plays.push({ card, def, score: score + def.cost * 0.05 });
  }
  plays.sort((a, b) => b.score - a.score);
  if (!plays.length) return null;
  /* 低难度：常常在前列候选里随手挑一张，而不总是最优 */
  const miss = aiTune().missPlay;
  if (miss > 0 && Math.random() < miss) {
    const pool = plays.slice(0, Math.min(plays.length, 4));
    return pool[Math.floor(Math.random() * pool.length)];
  }
  return plays[0];
}

function aiChooseOrderTarget(side, def) {
  const isEnemy = def.target === 'enemy' || def.target === 'any';
  /* 隐蔽单位不受敌方指令指定 */
  const pool = unitsOf(isEnemy ? otherSide(side) : side)
    .filter((u) => !(isEnemy && hasKw(u, 'covert')));

  if (def.target === 'any') {
    const foe = otherSide(side);
    if (S[foe].hq <= def.val) return 'hq';
    if (pool.length) {
      const killable = pool.filter((u) => u.hp <= def.val);
      const list = killable.length ? killable : pool;
      return list.reduce((best, u) => (u.atk + u.hp > (best ? best.atk + best.hp : -1) ? u : best), null).uid;
    }
    return S[foe].hq > 0 ? 'hq' : null;
  }

  if (!pool.length) return null;

  if (def.effect === 'strike') {
    const killable = pool.filter((u) => u.hp <= def.val);
    const list = killable.length ? killable : pool;
    return list.reduce((best, u) => {
      const score = u.atk * 1.2 + u.hp * 0.8 + (hasKw(u, 'guard') ? 2 : 0);
      const bestScore = best ? best.atk * 1.2 + best.hp * 0.8 + (hasKw(best, 'guard') ? 2 : 0) : -1;
      return score > bestScore ? u : best;
    }, null).uid;
  }

  if (def.effect === 'blitzbuff') {
    const idle = pool.filter((u) => !u.ready);
    const list = idle.length ? idle : pool;
    return list.reduce((best, u) => (u.atk > (best ? best.atk : -1) ? u : best), null).uid;
  }

  if (def.effect === 'buff' || def.effect === 'fortify') {
    return pool.reduce((best, u) => (u.atk + u.hp > (best ? best.atk + best.hp : -1) ? u : best), null).uid;
  }

  if (def.effect === 'destroy' || def.effect === 'pin' || def.effect === 'weaken') {
    return pool.reduce((best, u) => (u.atk + u.hp > (best ? best.atk + best.hp : -1) ? u : best), null).uid;
  }

  if (def.effect === 'heal') {
    return pool.reduce((best, u) => ((u.maxHp - u.hp) > (best ? best.maxHp - best.hp : -1) ? u : best), null).uid;
  }
  return pool[0].uid;
}

function aiTargetScore(attacker, target) {
  if (target.kind === 'hq') {
    if (effAtk(attacker) >= S.player.hq) return 999;
    return 9;
  }
  const e = target.unit;
  const dmgToE = Math.max(0, effAtk(attacker) - (e.armor || 0));
  const dmgToA = canRetaliate(e, attacker) ? Math.max(0, effAtk(e) - (attacker.armor || 0)) : 0;
  const killsE = dmgToE >= e.hp;
  const diesA = dmgToA >= attacker.hp;
  let score = 0;
  if (killsE) {
    score += 7 + e.atk * 0.9 + e.hp * 0.5 + (hasKw(e, 'guard') ? 2 : 0);
  } else {
    score += dmgToE * 0.6;
  }
  if (diesA) score -= attacker.atk * 1.1 + attacker.hp * 0.6;
  if (!killsE && diesA) score -= 3;
  if (dmgToA === 0) score += 1.5;
  return score;
}

function aiChooseTarget(attacker) {
  const targets = attackTargets(attacker);
  if (!targets.length) return null;
  /* 低难度：有一定概率随手打，不看换血比 */
  const miss = aiTune().missAttack;
  if (miss > 0 && Math.random() < miss) {
    return targets[Math.floor(Math.random() * targets.length)];
  }
  let best = null;
  let score = -Infinity;
  for (const t of targets) {
    const s = aiTargetScore(attacker, t);
    if (s > score) { score = s; best = t; }
  }
  if (!best || score < -2) return null;
  return best;
}
