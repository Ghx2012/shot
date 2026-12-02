'use strict';
/* =========================================================
   Kards 2.0 · 单位异能官方化复刻（第一批）
   从官网卡面文本解析"无条件、可自动结算"的 部署/亡计 效果并真实触发。
   保守原则：只有整段文本与已知官方句式完全匹配才生成效果；
   任何带条件（若/每当/每有…）、需要玩家选择目标、或涉及本作
   未实现机制（预报/开发/洗入卡组/撤退/抑制…）的段落维持原简化处理。
   ========================================================= */

const ABILITY_CACHE = {};
const NAME_INDEX = {};

/* 卡名 → 卡 id（同名取第一张；含运行时生成的收缴复制之外的官方卡名） */
function cardIdByName(name) {
  if (NAME_INDEX[name] !== undefined) return NAME_INDEX[name];
  let found = null;
  for (const id of CARD_IDS) {
    const d = CARDS[id];
    if (d && d.name === name) { found = id; break; }
  }
  NAME_INDEX[name] = found;
  return found;
}

/* 中文单位类别 → 判定（基于 ut 与地面/空军分类） */
function defMatchCat(def, cat) {
  if (!def || def.type !== 'unit') return false;
  const ut = def.ut;
  switch (cat) {
    case '坦克': return ut === 'tank';
    case '步兵': return ut === 'infantry';
    case '炮兵': return ut === 'artillery';
    case '轰炸机': return ut === 'bomber';
    case '战斗机': return ut === 'fighter';
    case '空军': return ut === 'fighter' || ut === 'bomber';
    case '陆军': {
      const t = UNIT_TYPES[ut] || UNIT_TYPES.infantry;
      return !!t.ground;
    }
    default: return false;
  }
}

/* 官方句式全表锚定匹配：body → ops 数组（匹配失败返回 null） */
const LQ = '\u201c'; /* “ */
const RQ = '\u201d'; /* ” */
const AB_RULES = [
  [(/^移至前线[。]?$/), () => [{ do: 'moveFront' }]],
  [/^抽\s*(\d+)\s*张牌[。]?$/, (m) => [{ do: 'draw', n: +m[1] }]],
  [/^敌方抽\s*(\d+)\s*张牌[。]?$/, (m) => [{ do: 'enemyDraw', n: +m[1] }]],
  [/^对敌方总部造成\s*(\d+)\s*点伤害[。]?$/, (m) => [{ do: 'dmgHQ', n: +m[1] }]],
  [/^对敌方总部造成\s*(\d+)\s*点伤害，使友方总部获得 \+(\d+) 防御力[。]?$/,
    (m) => [{ do: 'dmgHQ', n: +m[1] }, { do: 'healHQ', n: +m[2] }]],
  [/^使友方总部获得 \+(\d+) 防御力[。]?$/, (m) => [{ do: 'healHQ', n: +m[1] }]],
  [/^对所有敌方目标造成\s*(\d+)\s*点伤害[。]?$/, (m) => [{ do: 'dmgAllEnemy', n: +m[1], hq: true }]],
  [/^对所有敌方单位造成\s*(\d+)\s*点伤害[。]?$/, (m) => [{ do: 'dmgAllEnemy', n: +m[1], hq: false }]],
  [/^随机对\s*1\s*个敌方单位造成\s*(\d+)\s*点伤害[。]?$/, (m) => [{ do: 'dmgRandomEnemy', n: +m[1] }]],
  [/^造成\s*(\d+)\s*点伤害，随机分配至所有敌方目标[。]?$/, (m) => [{ do: 'dmgSpreadEnemy', n: +m[1] }]],
  [/^获得 \+(\d+)\+(\d+) 和闪击[。]?$/, (m) => [{ do: 'selfBuff', a: +m[1], b: +m[2] }, { do: 'grantBlitz' }]],
  [/^获得 \+(\d+)\+(\d+)[。]?$/, (m) => [{ do: 'selfBuff', a: +m[1], b: +m[2] }]],
  [/^压制所有敌方空军[。]?$/, () => [{ do: 'pinAllAir' }]],
  [/^消灭所有敌方空军[。]?$/, () => [{ do: 'destroyAllAir' }]],
  [new RegExp('^将\\s*(\\d+)\\s*个' + LQ + '([^' + RQ + ']+)' + RQ + '加入支援阵线[。]?$'),
    (m) => { const id = cardIdByName(m[2].trim()); return id && CARDS[id].type === 'unit' ? [{ do: 'summon', id, n: +m[1] }] : null; }],
  [new RegExp('^将\\s*(\\d+)\\s*张' + LQ + '([^' + RQ + ']+)' + RQ + '加入(?:手牌|手中)[。]?$'),
    (m) => { const id = cardIdByName(m[2].trim()); return id ? [{ do: 'addCard', id, n: +m[1] }] : null; }],
  [/^本回合行动花费为\s*0[。]?$/, () => [{ do: 'opZero' }]],
  [/^对友方总部造成\s*(\d+)\s*点伤害[。]?$/, (m) => [{ do: 'dmgOwnHQ', n: +m[1] }]],
  [/^敌方额外获得\s*(\d+)\s*个指挥点槽[。]?$/, (m) => [{ do: 'enemyRamp', n: +m[1] }]],
  [new RegExp('^抽\\s*(\\d+)\\s*张' + LQ + '([^' + RQ + ']+)' + RQ + '[。]?$'),
    (m) => { const id = cardIdByName(m[2].trim()); return id ? [{ do: 'addCard', id, n: +m[1] }] : null; }],
  [/^使其他友方(坦克|步兵|炮兵|空军|陆军|轰炸机|战斗机)获得 \+(\d+) 攻击力和 \+(\d+) 重甲[。]?$/,
    (m) => [{ do: 'buffFriendlyCat', cat: m[1], a: +m[2], b: 0, armor: +m[3], exclSelf: true }]],
  [/^使其他友方(坦克|步兵|炮兵|空军|陆军|轰炸机|战斗机)获得 \+(\d+)\+(\d+)[。]?$/,
    (m) => [{ do: 'buffFriendlyCat', cat: m[1], a: +m[2], b: +m[3], armor: 0, exclSelf: true }]],
  [/^敌方随机弃掉?\s*(\d+)\s*张(坦克|步兵|炮兵|空军|陆军|轰炸机|战斗机)[。]?$/,
    (m) => [{ do: 'enemyDiscard', n: +m[1], cat: m[2] }]],
  [/^敌方随机弃掉?\s*(\d+)\s*张牌[。]?$/, (m) => [{ do: 'enemyDiscard', n: +m[1], cat: null }]],
  /* —— 新机制：牌库操作 / 撤退 / 返回手牌（均无条件、无选目标、引用牌须在池内）—— */
  [/^洗切卡组[。]?$/, () => [{ do: 'deckShuffleSelf' }]],
  [new RegExp('^将\\s*(\\d+)\\s*张' + LQ + '([^' + RQ + ']+)' + RQ + '洗入卡组[。]?$'),
    (m) => { const id = cardIdByName(m[2].trim()); return id ? [{ do: 'deckInject', id, n: +m[1], top: false }] : null; }],
  [new RegExp('^将\\s*(\\d+)\\s*张' + LQ + '([^' + RQ + ']+)' + RQ + '置于卡组顶[。]?$'),
    (m) => { const id = cardIdByName(m[2].trim()); return id ? [{ do: 'deckInject', id, n: +m[1], top: true }] : null; }],
  [/^使前线所有单位撤退[。]?$/, () => [{ do: 'retreatAllFront' }]],
  [/^将所有敌方单位返回手牌[。]?$/, () => [{ do: 'bounceEnemyAll' }]],
  /* —— 回合开始时触发的无条件持续效果（每回合循环，无遗留条件）—— */
  [/^攻击力翻倍[。]?$/, () => [{ do: 'doubleAtk' }]],
  [/^完全修复本单位[。]?$/, () => [{ do: 'repairSelf' }]],
  [/^失去\s*(\d+)\s*个指挥点[。]?$/, (m) => [{ do: 'loseKredit', n: +m[1] }]],
  [/^使友方单位获得 \+(\d+) 攻击力[。]?$/, (m) => [{ do: 'buffFriendlyAll', a: +m[1], b: 0 }]],
  [/^使所有友方非法国单位获得 \+(\d+)\+(\d+)[。]?$/,
    (m) => [{ do: 'buffFriendlyAll', a: +m[1], b: +m[2], exclNation: 'france' }]],
  [/^使本单位和相邻陆军获得 \+(\d+)\+(\d+)[。]?$/,
    (m) => [{ do: 'buffSelfAndAdjGround', a: +m[1], b: +m[2] }]]
];

/* 单条子句匹配：命中某条官方句式返回 ops，否则 null */
function matchClause(clause) {
  for (const [re, fn] of AB_RULES) {
    const m = clause.match(re);
    if (!m) continue;
    const ops = fn(m);
    if (ops && ops.length) return ops;
  }
  return null;
}

/* 单位卡文本 → [{ on:'deploy'|'death'|'turnStart', ops:[...] }]；不可安全解析的段落跳过 */
function parseUnitAbilities(def) {
  const out = [];
  if (!def || def.type !== 'unit' || !def.text) return out;
  /* 先按 。与；切分：官方常把“被动句。部署：效果。”写在一张卡上 */
  for (const raw of def.text.split(/[；。]/)) {
    const seg = raw.trim();
    let on = null, body = null;
    const hm = seg.match(/^(部署|亡计)[：:](.*)$/);
    if (hm) { on = hm[1] === '部署' ? 'deploy' : 'death'; body = hm[2].trim(); }
    else {
      /* “友方回合开始时，…”：每回合循环触发（“下个…回合”延迟一次性不在此列） */
      const ts = seg.match(/^友方回合开始时[，,](.*)$/);
      if (ts) {
        /* 若全卡含计数升级/老兵纠缠（如“第二次后升为老兵”“第三次后消灭本单位”），
           仅实现循环部分会强于官方 → 保守整张跳过 */
        if (/第[二三四五六]次|升为老兵|消灭本单位/.test(def.text)) continue;
        on = 'turnStart'; body = ts[1].trim();
      }
      else continue;
    }
    if (!body) continue;
    /* 1) 整句匹配单条官方句式 */
    let ops = matchClause(body);
    /* 2) 多子句全或无：按 ，、 拆分，仅当每个子句都是已知无条件句式才合并（保守） */
    if (!ops) {
      const parts = body.split(/[，、]/).map((x) => x.trim()).filter(Boolean);
      if (parts.length >= 2) {
        const all = [];
        let ok = true;
        for (const p of parts) {
          const po = matchClause(p.endsWith('。') ? p : p + '。') || matchClause(p);
          if (!po) { ok = false; break; }
          all.push(...po);
        }
        if (ok) ops = all;
      }
    }
    if (ops && ops.length) out.push({ on, ops, body });
  }
  return out;
}

function abilitiesFor(def) {
  if (!ABILITY_CACHE[def.id]) ABILITY_CACHE[def.id] = parseUnitAbilities(def);
  return ABILITY_CACHE[def.id];
}

/* ---------------- 效果结算（依赖引擎原语，同幅作用域） ---------------- */
function abilityExecOp(unit, op) {
  const side = unit.owner;
  const foe = otherSide(side);
  const name = CARDS[unit.id].name;
  switch (op.do) {
    case 'moveFront': {
      if (unit.zoneKey === side + 'Support' && frontControl() !== foe) {
        const free = freeFrontSlots(side);
        if (free.length) {
          S.zones[side + 'Support'][unit.slot] = null;
          unit.zoneKey = side + 'Front';
          unit.slot = free[0];
          S.zones[side + 'Front'][unit.slot] = unit;
          log(side, `${name} 部署效果：移至前线`);
        }
      }
      break;
    }
    case 'draw': drawCards(side, op.n); log(side, `${name} 异能：抽 ${op.n} 张牌`); break;
    case 'enemyDraw': drawCards(foe, op.n); log(side, `${name} 异能：敌方抽 ${op.n} 张牌`); break;
    case 'dmgHQ': {
      const dealt = damageHQ(foe, op.n);
      if (dealt) log(side, `${name} 异能：对敌方总部造成 ${dealt} 点伤害`);
      break;
    }
    case 'dmgOwnHQ': {
      const dealt = damageHQ(side, op.n);
      if (dealt) log(side, `${name} 异能：对友方总部造成 ${dealt} 点伤害`);
      break;
    }
    case 'healHQ': {
      S[side].maxHp += op.n;
      S[side].hq += op.n;
      log(side, `${name} 异能：友方总部 +${op.n} 防御力`);
      break;
    }
    case 'dmgAllEnemy': {
      for (const u of unitsOf(foe)) {
        if (!hasKw(u, 'covert')) damageUnit(u, op.n);
      }
      if (op.hq) damageHQ(foe, op.n);
      log(side, `${name} 异能：对所有敌方${op.hq ? '目标' : '单位'}造成 ${op.n} 点伤害`);
      break;
    }
    case 'dmgRandomEnemy': {
      const pool = unitsOf(foe).filter((u) => !hasKw(u, 'covert'));
      if (pool.length) {
        const t = pool[Math.floor(Math.random() * pool.length)];
        damageUnit(t, op.n);
        log(side, `${name} 异能：随机对 ${CARDS[t.id].name} 造成 ${op.n} 点伤害`);
      }
      break;
    }
    case 'dmgSpreadEnemy': {
      for (let i = 0; i < op.n; i++) {
        const pool = [];
        for (const u of unitsOf(foe)) if (!hasKw(u, 'covert')) pool.push(u);
        if (!S.winner) pool.push('hq');
        if (!pool.length) break;
        const pick = pool[Math.floor(Math.random() * pool.length)];
        if (pick === 'hq') damageHQ(foe, 1);
        else damageUnit(pick, 1);
      }
      log(side, `${name} 异能：${op.n} 点伤害随机分配至敌方目标`);
      break;
    }
    case 'selfBuff': applyBuff(unit, op.a, op.b); log(side, `${name} 异能：获得 +${op.a}/+${op.b}`); break;
    case 'grantBlitz':
      if (!hasKw(unit, 'blitz')) unit.keywords = unit.keywords.concat(['blitz']);
      if (side === S.turn) { unit.ready = true; unit.attacksLeft = hasKw(unit, 'fury') ? 2 : 1; }
      log(side, `${name} 异能：获得闪击`);
      break;
    case 'pinAllAir': {
      let n = 0;
      for (const u of unitsOf(foe)) {
        if (isAir(u) && !hasKw(u, 'covert')) { u.pinned = true; u.ready = false; u.attacksLeft = 0; n++; }
      }
      if (n) log(side, `${name} 异能：压制 ${n} 个敌方空军`);
      break;
    }
    case 'destroyAllAir': {
      let n = 0;
      for (const u of unitsOf(foe)) if (isAir(u)) { damageUnit(u, HP_CAP); n++; }
      if (n) log(side, `${name} 异能：消灭 ${n} 个敌方空军`);
      break;
    }
    case 'summon': {
      const tdef = CARDS[op.id];
      const free = freeSupportSlots(side);
      for (let i = 0; i < op.n && free.length; i++) {
        const slot = free.shift();
        const canAct = defHasKw(tdef, 'blitz');
        const t = {
          uid: uid('unit'), id: tdef.id, owner: side, zoneKey: side + 'Support', slot,
          atk: tdef.atk, baseAtk: tdef.atk, hp: tdef.hp, maxHp: tdef.hp, baseHp: tdef.hp,
          armor: tdef.armor || 0, keywords: defKwIds(tdef),
          attacksLeft: canAct ? 1 : 0, ready: canAct, moved: false, pinned: false,
          buffed: false, ambushUsed: false, veteranUp: false
        };
        S.zones[side + 'Support'][slot] = t;
      }
      if (free.length < op.n || op.n) log(side, `${name} 异能：召唤 ${op.n} 个 ${tdef.name}`);
      break;
    }
    case 'addCard': {
      for (let i = 0; i < op.n; i++) {
        if (S[side].hand.length >= HAND_LIMIT) { S[side].discard.push(op.id); break; }
        const cardUid = uid('h');
        S[side].hand.push({ uid: cardUid, id: op.id });
        DRAW_EVENTS.push({ side, uid: cardUid });
      }
      log(side, `${name} 异能：获得 ${CARDS[op.id].name}`);
      break;
    }
    case 'opZero': unit.opZero = true; log(side, `${name} 异能：本回合行动花费为 0`); break;
    case 'enemyRamp':
      S[foe].maxK = Math.min(KREDIT_HARD_CAP, S[foe].maxK + op.n);
      log(side, `${name} 异能：敌方额外获得 ${op.n} 个指挥点槽`);
      break;
    case 'buffFriendlyCat': {
      let n = 0;
      for (const u of unitsOf(side)) {
        if (u === unit && op.exclSelf) continue;
        if (!defMatchCat(CARDS[u.id], op.cat)) continue;
        if (op.a || op.b) applyBuff(u, op.a || 0, op.b || 0);
        if (op.armor) u.armor = (u.armor || 0) + op.armor;
        n++;
      }
      if (n) log(side, `${name} 异能：使 ${n} 个友方${op.cat}获得 +${op.a}+${op.b}${op.armor ? ` 和 +${op.armor} 重甲` : ''}`);
      break;
    }
    case 'enemyDiscard': {
      let n = 0;
      for (let i = 0; i < op.n; i++) {
        const hand = S[foe].hand;
        let pool = hand;
        if (op.cat) pool = hand.filter((c) => defMatchCat(CARDS[c.id], op.cat));
        if (!pool.length) break;
        const pick = pool[Math.floor(Math.random() * pool.length)];
        const idx = hand.indexOf(pick);
        hand.splice(idx, 1);
        S[foe].discard.push(pick.id);
        n++;
      }
      if (n) log(side, `${name} 异能：敌方随机弃 ${n} 张牌`);
      break;
    }
    case 'deckShuffleSelf':
      shuffle(S[side].deck);
      log(side, `${name} 异能：洗切卡组`);
      break;
    case 'deckInject': {
      for (let i = 0; i < op.n; i++) S[side].deck.push(op.id);
      if (!op.top) shuffle(S[side].deck);
      log(side, `${name} 异能：将 ${op.n} 张 ${CARDS[op.id].name} ${op.top ? '置于卡组顶' : '洗入卡组'}`);
      break;
    }
    case 'retreatAllFront': {
      /* 前线所有单位退回己方支援阵线（双方均算）；支援已满则原地留下 */
      let n = 0;
      for (const sd of ['player', 'enemy']) {
        const front = S.zones[sd + 'Front'];
        for (const u of front.filter(Boolean)) {
          const free = freeSupportSlots(sd);
          if (!free.length) continue;
          front[u.slot] = null;
          u.zoneKey = sd + 'Support';
          u.slot = free[0];
          S.zones[sd + 'Support'][u.slot] = u;
          u.moved = true; u.ready = false; u.attacksLeft = 0;
          n++;
        }
      }
      if (n) log(side, `${name} 异能：使 ${n} 个前线单位撤退`);
      break;
    }
    case 'bounceEnemyAll': {
      /* 敌方在场单位全部返回手牌（转为卡）；手牌已满则销毁 */
      let n = 0;
      for (const u of unitsOf(foe)) {
        S.zones[u.zoneKey][u.slot] = null;
        if (S[foe].hand.length >= HAND_LIMIT) {
          S[foe].discard.push(u.id);
        } else {
          S[foe].hand.push({ uid: uid('h'), id: u.id });
        }
        n++;
      }
      if (n) log(side, `${name} 异能：将 ${n} 个敌方单位返回手牌`);
      break;
    }
    case 'doubleAtk':
      unit.atk = Math.min(ATK_CAP, unit.atk * 2);
      log(side, `${name} 异能：攻击力翻倍`);
      break;
    case 'repairSelf':
      unit.hp = unit.maxHp;
      log(side, `${name} 异能：完全修复本单位`);
      break;
    case 'loseKredit':
      S[side].k = Math.max(0, S[side].k - op.n);
      log(side, `${name} 异能：失去 ${op.n} 个指挥点`);
      break;
    case 'buffFriendlyAll': {
      let n = 0;
      for (const u of unitsOf(side)) {
        if (op.exclNation && CARDS[u.id].faction === op.exclNation) continue;
        if (op.a || op.b) applyBuff(u, op.a || 0, op.b || 0);
        n++;
      }
      if (n) log(side, `${name} 异能：使 ${n} 个友方单位获得 +${op.a}+${op.b}`);
      break;
    }
    case 'buffSelfAndAdjGround': {
      applyBuff(unit, op.a, op.b);
      let n = 1;
      for (const nb of auraRowNeighbors(unit)) {
        if (isGroundUnit(nb)) { applyBuff(nb, op.a, op.b); n++; }
      }
      log(side, `${name} 异能：使本单位和 ${n - 1} 个相邻陆军获得 +${op.a}+${op.b}`);
      break;
    }
    default: break;
  }
}

/* 触发某单位在特定时机的全部异能；返回是否触发了任何效果 */
function runUnitAbilities(unit, when) {
  const abs = abilitiesFor(CARDS[unit.id]);
  let acted = false;
  for (const a of abs) {
    if (a.on !== when) continue;
    for (const op of a.ops) abilityExecOp(unit, op);
    acted = true;
    if (S.winner) break;
  }
  return acted;
}

/* =========================================================
   持续型被动光环（本批：仅“攻击力”加成、无选目标、由场面实时决定）
   实现：给在场单位挂瞬时 u.auraAtk（每次 recomputeAuras 先清零再按当前场面累加），
   由 effAtk 统一并入，不污染永久 buff（applyBuff 改 u.atk）。
   官方英文已核实语义（见 tools/kards-raw.json 的 textEn）：
     3rd_yokosuka  Has +1 attack for each adjacent Japanese unit.
     sd_kfz_222    Adjacent ground units have +1 attack.
     31e_algriens  Adjacent non-French units have +2 attack.
     220th_rifles  Has +2 attack for each damaged unit on the battlefield.
     panzer_iiil   Has +1 attack for each non-tank unit type you control.
   “相邻”仅同侧同行 slot±1（敌我单位不同行，故不会给敌方加成）。
   ========================================================= */

/* 同行（同一 zone 数组）左右相邻单位 */
function auraRowNeighbors(u) {
  const zone = S.zones[u.zoneKey];
  if (!zone) return [];
  const res = [];
  for (const i of [u.slot - 1, u.slot + 1]) {
    if (i >= 0 && i < zone.length && zone[i]) res.push(zone[i]);
  }
  return res;
}
function auraAllUnits() { return unitsOf('player').concat(unitsOf('enemy')); }
function isGroundUnit(u) { const t = UNIT_TYPES[CARDS[u.id].ut] || UNIT_TYPES.infantry; return !!t.ground; }

/* 每个光环返回 [{ unit, atk }] 贡献列表（同一单位可被多个光环叠加） */
const AURA_DEFS = {
  '3rd_yokosuka': (self) => {
    let n = 0;
    for (const nb of auraRowNeighbors(self)) if (CARDS[nb.id].faction === 'japan') n++;
    return [{ unit: self, atk: n }];
  },
  'sd_kfz_222': (self) => auraRowNeighbors(self).filter(isGroundUnit).map((nb) => ({ unit: nb, atk: 1 })),
  '31e_algriens': (self) => auraRowNeighbors(self).filter((nb) => CARDS[nb.id].faction !== 'france').map((nb) => ({ unit: nb, atk: 2 })),
  '220th_rifles': (self) => {
    let n = 0;
    for (const u of auraAllUnits()) if (u.hp < u.maxHp) n++;
    return [{ unit: self, atk: 2 * n }];
  },
  'panzer_iiil': (self) => {
    const types = {};
    for (const u of unitsOf(self.owner)) { const t = CARDS[u.id].ut; if (t !== 'tank') types[t] = 1; }
    return [{ unit: self, atk: Object.keys(types).length }];
  }
};

/* 全清重算所有在场单位的瞬时光环加成 */
function recomputeAuras() {
  if (!S) return;
  const board = auraAllUnits();
  for (const u of board) u.auraAtk = 0;
  for (const u of board) {
    const fn = AURA_DEFS[u.id];
    if (!fn) continue;
    for (const c of fn(u)) {
      if (c.unit && c.atk) c.unit.auraAtk = Math.min(ATK_CAP, (c.unit.auraAtk || 0) + c.atk);
    }
  }
}
