/* =========================================================
   Kards 2.0 · 数据层：阵营 / 稀有度 / 兵种 / 卡牌 / 卡组 / 音效
   ========================================================= */
'use strict';

/* ---------------- 阵营（5 主国 + 5 小国 + ANZAC，名称与分组取自官网构筑页） ---------------- */
const FACTIONS = {
  germany: {
    id: 'germany', name: '德意志', en: 'GERMANY', color: '#6d7a84', major: true,
    desc: '装甲与闪击 · 虎式坦克、88 炮与俯冲轰炸机',
    emblem: `<svg viewBox="0 0 48 48"><path d="M19 3h10v13h13v10H29v13H19V26H6V16h13z" fill="currentColor"/></svg>`
  },
  uk: {
    id: 'uk', name: '英国', en: 'BRITAIN', color: '#8a7340', major: true,
    desc: '海权与空防 · 丘吉尔、喷火与兰开斯特',
    emblem: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="18.5" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="24" cy="24" r="10.5" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="24" cy="24" r="3.6" fill="currentColor"/><path d="M24 4v6M24 38v6M4 24h6M38 24h6" stroke="currentColor" stroke-width="2.4"/></svg>`
  },
  ussr: {
    id: 'ussr', name: '苏联', en: 'SOVIET UNION', color: '#b5382a', major: true,
    desc: '钢铁洪流 · 近卫步兵、T-34 与喀秋莎',
    emblem: `<svg viewBox="0 0 48 48"><path d="M24 3l5.8 13.4 14.4 1.3-11 9.6 3.2 14.1L24 33.6 11.6 41.4l3.2-14.1-11-9.6 14.4-1.3z" fill="currentColor"/></svg>`
  },
  usa: {
    id: 'usa', name: '美国', en: 'UNITED STATES', color: '#5b7355', major: true,
    desc: '工业与空权 · 谢尔曼、野马与飞行堡垒',
    emblem: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="19" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M24 8l4.2 10.2 11 .5-8.5 7.3 2.9 10.6L24 30.7l-9.6 5.9 2.9-10.6-8.5-7.3 11-.5z" fill="currentColor"/></svg>`
  },
  japan: {
    id: 'japan', name: '日本', en: 'JAPAN', color: '#9c5b46', major: true,
    desc: '海军航空 · 零战、长门与海军陆战队',
    emblem: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="9" fill="currentColor"/><g stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M24 4v8M24 36v8M4 24h8M36 24h8M10 10l5.6 5.6M32.4 32.4L38 38M38 10l-5.6 5.6M15.6 32.4L10 38"/></g></svg>`
  },
  france: {
    id: 'france', name: '法国', en: 'FRANCE', color: '#4f6f9b', major: false,
    desc: '盟国 · 戴高乐自由法国与殖民地军团',
    emblem: `<svg viewBox="0 0 48 48"><path d="M24 5v34M17 15h14M19 24h10" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" fill="none"/><circle cx="24" cy="24" r="19" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`
  },
  italy: {
    id: 'italy', name: '意大利', en: 'ITALY', color: '#5f7d63', major: false,
    desc: '盟国 · 地中海舰队与山地步兵',
    emblem: `<svg viewBox="0 0 48 48"><path d="M24 6l15 5v13c0 9-6.6 15.4-15 18-8.4-2.6-15-9-15-18V11z" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M24 15v17M17 22h14" stroke="currentColor" stroke-width="2.4"/></svg>`
  },
  poland: {
    id: 'poland', name: '波兰', en: 'POLAND', color: '#a3455a', major: false,
    desc: '盟国 · 流亡军与华沙起义者',
    emblem: `<svg viewBox="0 0 48 48"><path d="M24 5l17 6v12c0 10-7.4 17.2-17 20-9.6-2.8-17-10-17-20V11z" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M24 16v18M18 21h12" stroke="currentColor" stroke-width="2.6"/></svg>`
  },
  finland: {
    id: 'finland', name: '芬兰', en: 'FINLAND', color: '#4a7f8c', major: false,
    desc: '盟国 · 冬季战争与雪地狙击手',
    emblem: `<svg viewBox="0 0 48 48"><path d="M19 5h10v14h14v10H29v14H19V29H5V19h14z" fill="none" stroke="currentColor" stroke-width="3.6"/></svg>`
  },
  anzac: {
    id: 'anzac', name: '澳新军团', en: 'ANZAC', color: '#8c7a4e', major: false,
    desc: '盟国 · 澳大利亚与新西兰远征军',
    emblem: `<svg viewBox="0 0 48 48"><path d="M24 4l5.4 12.4L43 17.6l-10.2 9 3 13.2L24 33l-11.8 6.8 3-13.2-10.2-9 13.6-1.2z" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="24" cy="24" r="4" fill="currentColor"/></svg>`
  }
};

/* 主国：只能从这五国里选；盟国：其余十国任选一国，盟国卡最多 12 张且不能用精英 */
const PLAYABLE_FACTIONS = ['germany', 'uk', 'ussr', 'usa', 'japan'];
const ALLY_FACTIONS = ['germany', 'uk', 'ussr', 'usa', 'japan', 'france', 'italy', 'poland', 'finland', 'anzac'];
const FACTION_ORDER = ['germany', 'uk', 'ussr', 'usa', 'japan', 'france', 'italy', 'poland', 'finland', 'anzac'];

/* ---------------- 稀有度（决定同名卡上限） ---------------- */
const RARITIES = {
  standard: { id: 'standard', label: '普通', cap: 4, color: '#b8ae94' },
  limited:  { id: 'limited',  label: '限定', cap: 3, color: '#8fb7c9' },
  special:  { id: 'special',  label: '特殊', cap: 2, color: '#c9a44f' },
  elite:    { id: 'elite',    label: '精英', cap: 1, color: '#d9736a' }
};
const RARITY_ORDER = ['standard', 'limited', 'special', 'elite'];

/* ---------------- 兵种（决定行动与攻击规则） ---------------- */
const UNIT_TYPES = {
  infantry: {
    id: 'infantry', label: '步兵', ground: true, air: false,
    ignoresGuard: false, noRetaliation: false,
    desc: '每次行动只能在移动或攻击中选一项，只能攻击相邻阵线的敌人。'
  },
  tank: {
    id: 'tank', label: '坦克', ground: true, air: false,
    ignoresGuard: false, noRetaliation: false, moveAndAttack: true,
    desc: '同一回合内可以移动并攻击（顺序不限），只能攻击相邻阵线的敌人。'
  },
  artillery: {
    id: 'artillery', label: '炮兵', ground: true, air: false,
    ignoresGuard: true, noRetaliation: true,
    desc: '可以攻击敌方前线的单位，攻击不受反击并无视守卫，但自身防御脆弱。'
  },
  fighter: {
    id: 'fighter', label: '战斗机', ground: false, air: true,
    ignoresGuard: false, noRetaliation: false,
    desc: '可以攻击任意阵线的敌人，并拦截敌方轰炸机对同阵线的攻击。'
  },
  bomber: {
    id: 'bomber', label: '轰炸机', ground: false, air: true,
    ignoresGuard: true, noRetaliation: true,
    desc: '可以攻击任意阵线，攻击无视守卫且不受反击（战斗机除外）；防御时不造成伤害。'
  }
};

/* ---------------- 微型图标 ---------------- */
const ICON_ATTACK = `<svg viewBox="0 0 16 16" fill="currentColor"><path d="M8 1l5 6H9.4v8H6.6V7H3z"/></svg>`;
const ICON_HP     = `<svg viewBox="0 0 16 16" fill="currentColor"><path d="M8 1.1l5.4 2v4.2c0 3.3-2.4 5.6-5.4 6.9-3-1.3-5.4-3.6-5.4-6.9V3.1z"/></svg>`;
const ICON_GUARD  = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M8 2l4.5 1.6v3.2c0 2.7-1.9 4.6-4.5 5.8-2.6-1.2-4.5-3.1-4.5-5.8V3.6z"/></svg>`;
const ICON_EXHAUST= `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M4 2h8M4 14h8M4 2c0 3 4 4 4 6s-4 3-4 6M12 2c0 3-4 4-4 6s4 3 4 6"/></svg>`;
const ICON_OP     = `<svg viewBox="0 0 16 16" fill="currentColor"><path d="M8 1.4c2.9 3.4 4.6 5.7 4.6 8a4.6 4.6 0 1 1-9.2 0c0-2.3 1.7-4.6 4.6-8z"/></svg>`;

/* ---------------- 词条（官网 attributes 全量） ---------------- */
/* impl: 本作引擎是否真正实现该词条；false 时仅作为卡面图鉴展示 */
const KEYWORDS = {
  blitz:      { label: '闪击', impl: true,  desc: '部署当回合即可行动。' },
  guard:      { label: '守卫', impl: true,  desc: '相邻的非守卫友军（含紧邻的总部）无法被敌方单位攻击，炮兵与轰炸机除外。' },
  heavyArmor: { label: '重甲', impl: true,  desc: '每次受到的伤害减少对应点数。' },
  fury:       { label: '奋战', impl: true,  desc: '每回合可以攻击两次。' },
  ambush:     { label: '伏击', impl: true,  desc: '每回合第一次被攻击时先反击；若击杀攻击者则不受伤害。' },
  smoke:      { label: '烟幕', impl: true,  desc: '移动或攻击之前无法被敌方单位指定；行动后消散，指令与触发效果仍可命中。' },
  alpine:     { label: '山地', impl: true,  desc: '部署时，战场上每有另一个友方山地单位，获得 +1/+1。' },
  shock:      { label: '冲击', impl: true,  desc: '首次攻击时不受反击伤害（含伏击反击），攻击后失去冲击；再次获得可再次生效。' },
  bond:       { label: '协力', impl: true,  desc: '打出时，若回合开始时没有同国的友方单位，总部受到递增的士气伤害。' },
  covert:     { label: '隐蔽', impl: true,  desc: '背面朝上部署，卡面信息对对手隐藏；攻击或被攻击后显形；隐蔽时不受敌方指令与效果指定。' },
  salvage:    { label: '收缴', impl: true,  desc: '本单位消灭敌方单位时，将它的 1/1 复制置入手牌，复制花费至多 3 点。' },
  intel1:     { label: '情报 1', impl: true, desc: '打出后使敌方手牌中 1 张对你可见；情报累计，决定可见张数。' },
  intel2:     { label: '情报 2', impl: true, desc: '打出后使敌方手牌中 2 张对你可见；情报累计，决定可见张数。' },
  intel3:     { label: '情报 3', impl: true, desc: '打出后使敌方手牌中 3 张对你可见；情报累计，决定可见张数。' },
  spawnable:  { label: '仅生成', impl: true,  desc: '标记：该单位通常由其他卡牌效果生成；本作可直接部署，无额外效果。' },
  veteran:    { label: '老兵化', impl: true,  desc: '近似实现：本单位首次行动（攻击或推进）后获得 +1/+1。' }
};

function kwInfo(id) {
  return KEYWORDS[id] || { label: id, impl: false, desc: '官网词条，本作未实现。' };
}

/* 卡牌词条 id 列表：新数据用 kws，老数据回退到 keywords */
function cardKwIds(def) {
  if (def.kws && def.kws.length) return def.kws.slice();
  const ids = [];
  for (const k of def.keywords || []) if (ids.indexOf(k) < 0) ids.push(k === 'smoke' ? 'smoke' : k);
  if (def.armor) ids.push('heavyArmor');
  return ids;
}

function cardKwList(def) {
  return cardKwIds(def).map((id) => {
    const k = kwInfo(id);
    return {
      id,
      label: id === 'heavyArmor' ? '重甲' + (def.armor || 1) : k.label,
      desc: k.desc,
      impl: k.impl !== false
    };
  });
}

/* 本作实际执行的说明：词条生效后自动拼进提示，避免旧 sim 文案说“无关键词” */
function cardSimText(def) {
  const labels = cardKwList(def)
    .filter((k) => k.impl && k.id !== 'spawnable' && k.id !== 'heavyArmor')
    .map((k) => k.label);
  const base = def.sim || '';
  if (/^无关键词/.test(base)) {
    return labels.length ? '本作生效：' + labels.join('、') : base;
  }
  if (labels.length) return base + ' · 词条：' + labels.join('、');
  return base || def.text;
}

function escAttr(s) {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/\n/g, '&#10;');
}

/* 卡面词条标签（未实现的词条用 .na 样式区分） */
function kwTagsHtml(def) {
  const list = cardKwList(def);
  if (!list.length) return '';
  return list.map((k) =>
    `<span class="kw-tag${k.impl ? '' : ' na'}" title="${escAttr(k.label + '：' + k.desc)}">${k.label}</span>`
  ).join('');
}

/* 悬停提示：基本信息 + 卡面原文 + 本作实际执行 + 词条解释 */
function cardTipText(def) {
  const f = FACTIONS[def.faction] || { name: def.faction };
  const lines = [`${f.name} · ${def.name}（${def.en || ''}）`];
  lines.push(`${def.sub} · ${RARITIES[def.rarity] ? RARITIES[def.rarity].label : ''} · 指挥点 ${def.cost}`);
  if (def.type === 'unit') lines.push(`攻击 ${def.atk} · 防御 ${def.hp} · 行动花费 ${def.op || 0}`);
  if (def.text) lines.push('卡面：' + def.text);
  const sim = cardSimText(def);
  if (sim && sim !== def.text) lines.push('本作执行：' + sim.replace(/^本作生效：/, ''));
  const kws = cardKwList(def);
  if (kws.length) lines.push(kws.map((k) => `${k.label}：${k.desc}`).join('\n'));
  return lines.join('\n');
}

/* ---------------- 天气（按兵种生效，每回合可能轮转） ---------------- */
const WEATHER = {
  clear: { id: 'clear', name: '晴天', desc: '炮兵单位攻击 +1' },
  rain:  { id: 'rain',  name: '雨天', desc: '空中单位攻击 -1' },
  snow:  { id: 'snow',  name: '风雪', desc: '地面单位攻击 -1' },
  fog:   { id: 'fog',   name: '浓雾', desc: '地面单位行动花费 +1' },
  storm: { id: 'storm', name: '暴风雨', desc: '空中单位攻击 -2' }
};
const WEATHER_IDS = ['clear', 'rain', 'snow', 'fog', 'storm'];

/* ---------------- 构筑规则 ---------------- */
const DECK_SIZE = 40;
const ALLY_LIMIT = 12;

const copyLimit = (id) => RARITIES[CARDS[id].rarity].cap;

/* 返回不符合构筑规则的问题列表；空数组代表合法 */
function deckErrors(ids, main, ally) {
  const errs = [];
  if (!DECK_SIZE || !Array.isArray(ids)) return ['卡组数据无效'];
  const counts = {};
  let allyCount = 0;
  for (const id of ids) {
    const def = CARDS[id];
    if (!def) { errs.push(`未知卡牌：${id}`); continue; }
    counts[id] = (counts[id] || 0) + 1;
    if (ally && def.faction === ally) {
      allyCount += 1;
      if (def.rarity === 'elite') errs.push(`「${def.name}」是精英卡，不能作为盟国卡`);
    } else if (def.faction !== main) {
      errs.push(`「${def.name}」不属于主国或盟国`);
    }
  }
  if (ids.length !== DECK_SIZE) errs.push(`卡组需要 ${DECK_SIZE} 张，当前 ${ids.length} 张`);
  if (allyCount > ALLY_LIMIT) errs.push(`盟国卡最多 ${ALLY_LIMIT} 张，当前 ${allyCount} 张`);
  for (const id of Object.keys(counts)) {
    const cap = copyLimit(id);
    if (counts[id] > cap) {
      errs.push(`「${CARDS[id].name}」为${RARITIES[CARDS[id].rarity].label}卡，最多 ${cap} 张`);
    }
  }
  return errs;
}

/* 从卡池里按费用曲线抽牌凑够指定张数；盟国卡不用精英卡 */
function buildDeckHalf(faction, total, skipElite) {
  const pool = CARD_IDS.map((id) => CARDS[id]).filter((d) => d.faction === faction);
  const units = pool.filter((d) => d.type === 'unit')
    .sort((a, b) => (a.cost - b.cost) || ((b.atk + b.hp) - (a.atk + a.hp)));
  const others = pool.filter((d) => d.type !== 'unit')
    .sort((a, b) => (a.cost - b.cost) || (a.name < b.name ? -1 : 1));
  const out = [];
  const counts = {};
  const room = (d) => (skipElite && d.rarity === 'elite' ? 0 : copyLimit(d.id) - (counts[d.id] || 0));
  const take = (d, n) => {
    const k = Math.max(0, Math.min(n, room(d)));
    for (let i = 0; i < k; i++) { out.push(d.id); counts[d.id] = (counts[d.id] || 0) + 1; }
    return k;
  };

  // 单位：按 1–2 / 3 / 4–5 / 6+ 费用阶梯分配
  const unitQuota = Math.min(total, Math.round(total * 0.68));
  const curve = [[0, 2, 0.46], [3, 3, 0.26], [4, 5, 0.2], [6, 99, 0.08]];
  for (const [lo, hi, share] of curve) {
    let want = Math.round(unitQuota * share);
    let guard = 0;
    while (want > 0 && out.length < unitQuota && guard < 400) {
      guard += 1;
      const list = units.filter((d) => d.cost >= lo && d.cost <= hi && room(d) > 0);
      if (!list.length) break;
      const d = list[(guard - 1) % list.length];
      const k = take(d, Math.min(2, want));
      want -= k;
      if (!k && list.length === 1) break;
    }
  }

  // 其余名额给指令 / 反制，低费优先
  let guard = 0;
  let idx = 0;
  while (out.length < total && guard < 600) {
    guard += 1;
    const list = others.filter((d) => room(d) > 0);
    if (!list.length) break;
    const d = list[idx % list.length];
    idx += 1;
    if (!take(d, 1)) continue;
  }

  // 剩余名额用单位补齐
  guard = 0;
  while (out.length < total && guard < 600) {
    guard += 1;
    const list = units.filter((d) => room(d) > 0);
    if (!list.length) break;
    take(list[guard % list.length], 1);
  }

  return out.slice(0, total);
}

/* 主国先凑 28 张，盟国补 12 张 */
function autoDeck(main, ally) {
  const hasAlly = ally && ally !== main && FACTIONS[ally];
  const allyIds = hasAlly ? buildDeckHalf(ally, ALLY_LIMIT, true) : [];
  const mainIds = buildDeckHalf(main, DECK_SIZE - allyIds.length, false);
  return mainIds.concat(allyIds).slice(0, DECK_SIZE);
}

/* ---------------- 卡面插图 ---------------- */
/* unitArt 只负责兜底剪影；真实插画由 cardArt 叠在上面（加载失败时自动露出剪影） */
function unitArt(def) {
  const f = FACTIONS[def.faction] || FACTIONS.ussr;
  const shapes = {
    infantry: `<g fill="#0c0e0b">
      <ellipse cx="72" cy="106" rx="17" ry="5"/><path d="M62 104l4-36 6-7 6 5 4 38z"/>
      <circle cx="72" cy="50" r="8"/><path d="M62 58h20l3 10H59z"/>
      <path d="M80 64l26-10 2 4-26 11z"/>
      <ellipse cx="132" cy="108" rx="15" ry="4"/><path d="M124 106l3-30 6-6 5 5 3 31z"/>
      <circle cx="132" cy="58" r="7"/><path d="M124 65h17l2 9h-20z"/>
    </g>`,
    tank: `<g fill="#0c0e0b">
      <path d="M36 84h132l-8 18H44z"/><rect x="66" y="60" width="56" height="24" rx="5"/>
      <path d="M118 66h40v8h-40z"/><rect x="140" y="62" width="10" height="16" rx="2"/>
      <circle cx="58" cy="98" r="11"/><circle cx="92" cy="98" r="11"/><circle cx="126" cy="98" r="11"/><circle cx="156" cy="98" r="11"/>
    </g>`,
    artillery: `<g fill="#0c0e0b">
      <path d="M50 92h88l-8 14H58z"/><path d="M96 62l64-16 4 8-62 20z"/>
      <circle cx="72" cy="100" r="14"/><circle cx="124" cy="100" r="14"/>
      <rect x="66" y="78" width="38" height="9" rx="3"/><path d="M150 48l14-8 4 6-12 10z"/>
    </g>`,
    fighter: `<g fill="#0c0e0b">
      <path d="M26 82l64-10 30-20 12 8-10 16 30 8-6 9-28-3-16 18-12-5 7-14-54 9-9-7z"/>
      <circle cx="104" cy="70" r="5" fill="#2b2d24"/>
    </g>`,
    bomber: `<g fill="#0c0e0b">
      <path d="M20 78l54-8 24-20 14 6-6 18 46 12-5 9-48-5-16 20-14-6 8-16-50 8-7-7z"/>
      <rect x="64" y="62" width="16" height="8" rx="4"/><rect x="88" y="58" width="16" height="8" rx="4"/>
      <circle cx="72" cy="66" r="4" fill="#2b2d24"/><circle cx="96" cy="62" r="4" fill="#2b2d24"/>
    </g>`
  };
  return `<svg class="unit-art" viewBox="0 0 200 125" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs><linearGradient id="ua-${def.id}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${f.color}" stop-opacity=".55"/>
      <stop offset=".55" stop-color="${f.color}" stop-opacity=".18"/>
      <stop offset="1" stop-color="#0a0b08" stop-opacity=".95"/>
    </linearGradient></defs>
    <rect width="200" height="125" fill="#11120e"/>
    <rect width="200" height="125" fill="url(#ua-${def.id})"/>
    <path d="M0 96h200" stroke="rgba(0,0,0,.55)" stroke-width="2"/>
    ${shapes[def.ut] || shapes.infantry}
  </svg>`;
}

/* ---------------- 战术卡图形 ---------------- */
function orderArt(effect, faction) {
  const accent = (FACTIONS[faction] && FACTIONS[faction].color) || '#c2583c';
  const gold = '#d7b262';
  const icons = {
    barrage: `
      <g fill="none" stroke="${gold}" stroke-width="2.4" stroke-linecap="round" opacity=".9">
        <path d="M22 100 Q64 26 104 62"/><path d="M50 108 Q92 34 132 70"/><path d="M80 114 Q122 42 162 78"/>
      </g>
      <g fill="${accent}">
        <circle cx="104" cy="62" r="9"/><circle cx="132" cy="70" r="6"/><circle cx="162" cy="78" r="4"/>
      </g>
      <path d="M140 30l8 8m0-8l-8 8" stroke="${gold}" stroke-width="1.6" opacity=".8"/>
    `,
    buff: `
      <g fill="none" stroke="${gold}" stroke-width="2.2">
        <path d="M100 22l6.5 14.6 15.9 1.4-12.1 10.6 3.5 15.6L100 56.8l-13.8 7.4 3.5-15.6L77.6 38l15.9-1.4z"/>
        <path d="M30 104 Q100 84 170 104" stroke="${accent}"/>
      </g>
      <g fill="${gold}" opacity=".85">
        <circle cx="38" cy="42" r="3"/><circle cx="168" cy="48" r="2.5"/><circle cx="56" cy="88" r="2"/>
      </g>
    `,
    fortify: `
      <g fill="none" stroke="${gold}" stroke-width="2.2">
        <path d="M100 20l42 15v30c0 20-18 32-42 40-24-8-42-20-42-40V35z"/>
        <path d="M100 40v46M78 56h44" stroke="${accent}"/>
      </g>
      <path d="M40 96l16-16m-16 0l16 16" stroke="${gold}" stroke-width="1.6" opacity=".7"/>
    `,
    strike: `
      <g fill="none" stroke="${gold}" stroke-width="2">
        <circle cx="100" cy="62" r="27"/><circle cx="100" cy="62" r="10" stroke="${accent}"/>
        <path d="M100 22v18M100 84v18M60 62h18M122 62h18"/>
      </g>
      <circle cx="100" cy="62" r="3" fill="${accent}"/>
      <path d="M140 28l4 8 8 4-8 4-4 8-4-8-8-4 8-4z" fill="${gold}" opacity=".75"/>
    `,
    draw: `
      <g fill="none" stroke="${gold}" stroke-width="2">
        <rect x="44" y="34" width="42" height="60" transform="rotate(-8 65 64)"/>
        <rect x="70" y="28" width="42" height="60" transform="rotate(4 91 58)"/>
        <rect x="96" y="34" width="42" height="60" transform="rotate(12 117 64)" stroke="${accent}"/>
        <path d="M148 36l14 14m0-14l-14 14" stroke="${gold}" stroke-width="1.8"/>
      </g>
    `,
    blitzbuff: `
      <path d="M108 16L70 68h24l-10 40 44-56h-26z" fill="${accent}" opacity=".9"/>
      <path d="M108 16L70 68h24l-10 40 44-56h-26z" fill="none" stroke="${gold}" stroke-width="1.6"/>
      <g stroke="${gold}" stroke-width="1.6" opacity=".7">
        <path d="M34 96h34M26 84h26M42 108h46"/>
      </g>
    `,
    strike_air: `
      <g fill="none" stroke="${gold}" stroke-width="2" opacity=".9">
        <path d="M32 28l30 20M26 48l30 18M46 16l26 22"/>
      </g>
      <g fill="${accent}">
        <ellipse cx="108" cy="72" rx="16" ry="26" transform="rotate(24 108 72)"/>
        <path d="M118 48l14-6-6 12zM96 96l-14 6 6-12z"/>
      </g>
      <path d="M150 40l12 12m0-12l-12 12" stroke="${gold}" stroke-width="1.6"/>
    `,
    assault: `
      <g fill="${accent}" opacity=".85">
        <rect x="54" y="70" width="92" height="22" rx="4"/>
        <rect x="78" y="52" width="44" height="20" rx="4"/>
        <path d="M132 70h22l-4 14h-18z"/>
      </g>
      <g fill="none" stroke="${gold}" stroke-width="2">
        <circle cx="76" cy="94" r="10"/><circle cx="104" cy="94" r="10"/><circle cx="132" cy="94" r="10"/>
        <path d="M158 52l10 8-10 8M158 40l10 8-10 8" stroke-linecap="round"/>
      </g>
    `,
    draw_supply: `
      <g fill="none" stroke="${gold}" stroke-width="2">
        <path d="M64 70l36-16 36 16-36 16z"/>
        <path d="M64 70v28l36 16 36-16V70M100 86v28"/>
        <path d="M80 42q20-26 40 0M88 44q12-16 24 0" stroke="${accent}"/>
        <path d="M100 44v16" stroke="${accent}"/>
      </g>
    `,
    unitAttack: `
      <g fill="none" stroke="${gold}" stroke-width="2">
        <circle cx="100" cy="62" r="30"/><circle cx="100" cy="62" r="19" stroke="${accent}"/>
        <path d="M100 24v26M100 74v26M62 62h26M112 62h26"/>
      </g>
      <g fill="none" stroke="${accent}" stroke-width="2.4" opacity=".9">
        <path d="M100 52v-18M100 72v18"/>
      </g>
      <path d="M142 30l14 14m0-14l-14 14" stroke="${gold}" stroke-width="1.8"/>
    `,
    hqStrike: `
      <g fill="none" stroke="${gold}" stroke-width="2">
        <path d="M64 96h72M70 96V56l30-20 30 20v40"/>
        <path d="M86 96V74h24v22"/>
        <circle cx="100" cy="46" r="4" fill="${accent}"/>
      </g>
      <g fill="none" stroke="${accent}" stroke-width="2.2" opacity=".9">
        <path d="M34 24l30 30M30 42l22 14M48 20l12 24"/>
      </g>
      <path d="M150 26l6 12 12 6-12 6-6 12-6-12-12-6 12-6z" fill="${gold}" opacity=".8"/>
    `,
    barrageAll: `
      <g fill="none" stroke="${gold}" stroke-width="1.8" opacity=".8">
        <path d="M24 36h152M24 62h152M24 88h152"/>
      </g>
      <g fill="${accent}" opacity=".9">
        <circle cx="56" cy="36" r="7"/><circle cx="110" cy="62" r="9"/><circle cx="152" cy="88" r="6"/>
      </g>
      <g fill="none" stroke="${gold}" stroke-width="1.8">
        <path d="M56 22v-8M56 58v-8M110 48v-8M110 84v-8M152 74v-8M152 104v-8"/>
      </g>
    `,
    ramp: `
      <g fill="none" stroke="${gold}" stroke-width="2.2">
        <path d="M100 100V42M100 42l-18 18M100 42l18 18"/>
        <path d="M78 82l-14 10M122 82l14 10"/>
      </g>
      <g fill="${accent}" opacity=".9">
        <rect x="58" y="74" width="18" height="8"/><rect x="76" y="62" width="18" height="8"/>
        <rect x="94" y="50" width="18" height="8"/>
      </g>
      <path d="M132 34l6 12 12 6-12 6-6 12-6-12-12-6 12-6z" fill="${gold}" opacity=".7"/>
    `,
    smoke: `
      <g fill="none" stroke="${gold}" stroke-width="2">
        <path d="M52 84q-16-4-14-18t16-16q2-18 20-18 12-16 30-6 16-8 26 6 18 2 14 20 8 16-8 26"/>
        <path d="M60 96q22 8 44 0 22-8 40 2" stroke="${accent}"/>
      </g>
      <g fill="${gold}" opacity=".7">
        <circle cx="76" cy="46" r="3"/><circle cx="120" cy="40" r="4"/><circle cx="140" cy="60" r="2.5"/>
      </g>
    `
  };
  const key = effect === 'draw' && faction === 'germany' ? 'draw_supply'
            : effect === 'strike' && faction === 'germany' ? 'strike_air'
            : effect === 'draw' ? 'draw' : effect;
  const icon = icons[key] || icons.strike;

  const hatch = [];
  for (let x = -120; x < 220; x += 18) {
    hatch.push(`<path d="M${x} 130 L${x + 90} -10" stroke="#4a4a3c" stroke-width="1" opacity=".35"/>`);
  }

  return `<svg class="order-art" viewBox="0 0 200 125" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="200" height="125" fill="#15160f"/>
    <g>${hatch.join('')}</g>
    <circle cx="100" cy="62" r="46" fill="${accent}" opacity=".07"/>
    <circle cx="100" cy="62" r="64" fill="none" stroke="#5a4f33" stroke-width="1" opacity=".5"/>
    ${icon}
  </svg>`;
}

/* 卡面插画：优先用官网卡图，加载失败则露出程序化剪影 */
function cardArt(def) {
  const fallback = def.type === 'unit'
    ? unitArt(def)
    : orderArt(def.type === 'counter' ? def.trap : def.effect, def.faction);
  if (!def.art) return fallback;
  return `<img class="card-img" src="${def.art}" alt="" loading="lazy" decoding="async"
    referrerpolicy="no-referrer" onerror="this.remove()">` + fallback;
}

/* ---------------- 工具函数 ---------------- */
let __uidSeed = 0;
const uid = (p = 'u') => `${p}_${++__uidSeed}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/* ---------------- 合成音效 ---------------- */
const SFX = {
  ctx: null,
  enabled: true,
  volume: 0.8,
  bus: null,          /* 主总线：所有声音经此叠加后出口，支持实时音量/静音 */
  init() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
      this.bus = null; this.limiter = null; this.revIn = null;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (!this.bus) {
      const c = this.ctx;
      /* 主总线 → 压缩限幅 → 输出：多声叠加时不爆音，整体更有“成品”响度 */
      this.limiter = c.createDynamicsCompressor();
      this.limiter.threshold.value = -10; this.limiter.knee.value = 8;
      this.limiter.ratio.value = 12; this.limiter.attack.value = 0.003; this.limiter.release.value = 0.25;
      this.limiter.connect(c.destination);
      this.bus = c.createGain();
      this.bus.gain.value = this.volume * this.volume;
      this.bus.connect(this.limiter);
      /* 战场混响：合成的衰减噪声脉冲响应，爆炸/号声/金属声经此产生空间回声 */
      this.revIn = c.createConvolver();
      this.revIn.buffer = this._makeIR(1.9, 2.8);
      const revOut = c.createGain(); revOut.gain.value = 0.85;
      this.revIn.connect(revOut); revOut.connect(this.limiter);
    }
    return this.ctx;
  },
  /* 合成一段立体声混响脉冲响应：指数衰减白噪 + 起始短淡入去咖哒 */
  _makeIR(dur, decay) {
    const c = this.ctx; const rate = c.sampleRate; const len = Math.max(1, Math.floor(rate * dur));
    const buf = c.createBuffer(2, len, rate);
    const atk = Math.max(1, Math.floor(rate * 0.008));
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        let v = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
        if (i < atk) v *= i / atk;
        d[i] = v;
      }
    }
    return buf;
  },
  /* 把发声节点接到主总线；send>0 时再并送一路到混响，形成空间感 */
  route(node, send) {
    node.connect(this.bus || this.ctx.destination);
    if (send && this.revIn) {
      const s = this.ctx.createGain();
      s.gain.value = send;
      node.connect(s); s.connect(this.revIn);
    }
  },
  /* 主音量：即时生效，0 等效静音 */
  setVolume(v) {
    this.volume = clamp(Number(v) || 0, 0, 1);
    if (this.bus && this.ctx) this.bus.gain.setTargetAtTime(this.volume * this.volume, this.ctx.currentTime, 0.02);
  },
  /* 音色微变化：高频重复音效（点击/命中）对音高与增益做小幅随机，避免机关枪式听疲劳 */
  vary(opts) {
    const o = Object.assign({}, opts || {});
    if (o.vary) {
      const amt = o.vary === true ? 0.05 : Number(o.vary) || 0.05;
      o.pitch = (o.pitch || 1) * (1 + (Math.random() * 2 - 1) * amt);
      o.gainMul = (o.gainMul || 1) * (1 + (Math.random() * 2 - 1) * amt);
    }
    return o;
  },
  /* 噪声缓冲：linear=幅度线性衰减（撞击/爆炸质感），hold=保持增益（引擎/履带持续声） */
  __noiseBuf(mode, dur) {
    const c = this.ctx;
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = mode === 'hold' ? 1 : Math.pow(1 - i / len, mode === 'linear' ? 1 : 2);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    return buf;
  },
  /* sweep：带通中心频率随时间滑动，用来做炮弹呼啸、引擎加速、履带摩擦 */
  noise(dur, gain, freq, type, opts) {
    const c = this.ctx;
    const o = this.vary(opts);
    const src = c.createBufferSource();
    src.buffer = this.__noiseBuf(o.mode || 'exp', dur);
    const f = c.createBiquadFilter();
    f.type = type || 'lowpass';
    f.Q.value = o.q || 1;
    f.frequency.setValueAtTime(freq * (o.pitch || 1), c.currentTime);
    if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(30, o.to), c.currentTime + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(gain * (o.gainMul || 1), c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
    src.connect(f); f.connect(g); this.route(g, o.rev);
    src.start(o.delay ? o.delay / 1000 : 0);
  },
  tone(freq, dur, type, gain, slideTo, opts) {
    const c = this.ctx;
    const o = this.vary(opts);
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type || 'sine';
    const p = o.pitch || 1;
    if (o.from) {
      /* 滑音入口：从 o.from 滑向 freq（仅少数音效使用） */
      osc.frequency.setValueAtTime(o.from * p, c.currentTime);
      osc.frequency.exponentialRampToValueAtTime(freq * p, c.currentTime + Math.min(dur, o.fromDur || dur));
    } else {
      osc.frequency.setValueAtTime(freq * p, c.currentTime);
    }
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo * p, c.currentTime + dur);
    const atk = o.attack == null ? 0.004 : o.attack;
    const peak = gain * (o.gainMul || 1);
    if (atk > 0) {
      g.gain.setValueAtTime(0.0001, c.currentTime);
      g.gain.linearRampToValueAtTime(peak, c.currentTime + atk);
    } else {
      g.gain.setValueAtTime(peak, c.currentTime);
    }
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
    osc.connect(g); this.route(g, o.rev);
    osc.start(o.delay ? o.delay / 1000 : 0);
    osc.stop(c.currentTime + (o.delay ? o.delay / 1000 : 0) + dur + 0.02);
  },
  /* 军鼓：一段噪声经带通 + 频率下坠，模拟鼓皮被敲闷响 */
  drum(dur, gain, f0, f1, delay) {
    this.tone(f0, dur, 'triangle', gain, f1, { delay: delay || 0, attack: 0.001, rev: 0.16 });
    this.noise(dur * 0.6, gain * 0.5, 1800, 'bandpass', { mode: 'linear', q: 0.7, delay: delay || 0, rev: 0.16 });
  },
  /* 爆炸：低频冲击 + 宽频炸点 + 尾段碎屑沙沙 */
  explosion(dur, gain) {
    this.tone(92, dur, 'sine', gain, 34, { attack: 0.002, rev: 0.42 });
    this.noise(dur * 0.45, gain * 0.8, 900, 'lowpass', { mode: 'linear', to: 180, rev: 0.4 });
    this.noise(0.1, gain * 0.5, 3000, 'highpass', { mode: 'linear', delay: 18, rev: 0.3 });
    this.noise(dur * 0.7, gain * 0.3, 2400, 'bandpass', { mode: 'linear', q: 0.6, to: 620, delay: dur * 420, rev: 0.4 });
  },
  /* 金属撞击：高频失谐方波叠加，像弹壳或钢盔落地 */
  clang(f, gain, dur, opts) {
    const o = Object.assign({ rev: 0.2 }, opts || {});
    this.tone(f, dur, 'square', gain, f * 0.86, o);
    this.tone(f * 1.47, dur * 0.7, 'square', gain * 0.55, f * 1.3, o);
    this.tone(f * 2.31, dur * 0.4, 'sine', gain * 0.4, null, o);
  },
  /* 军哨：两个小方波做 vibrato，模拟哨音；slide 小于 1 时为下坠（收哨/落弹） */
  whistle(freq, dur, gain, delay, slide) {
    const c = this.ctx;
    if (!c) return;
    const osc = c.createOscillator();
    const g = c.createGain();
    const lfo = c.createOscillator();
    const lg = c.createGain();
    const t0 = c.currentTime + (delay || 0) / 1000;
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, t0);
    if (slide && slide !== 1) osc.frequency.exponentialRampToValueAtTime(freq * slide, t0 + dur);
    lfo.frequency.value = 34;
    lg.gain.value = freq * 0.02;
    lfo.connect(lg); lg.connect(osc.frequency);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.018);
    g.gain.setValueAtTime(gain, t0 + dur * 0.65);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq * 1.4;
    f.Q.value = 1.6;
    osc.connect(f); f.connect(g); this.route(g, 0.26);
    osc.start(t0); lfo.start(t0);
    osc.stop(t0 + dur + 0.02); lfo.stop(t0 + dur + 0.02);
  },
  attackSound(ut) {
    switch (ut) {
      case 'tank':
        /* 履带碾地 + 引擎轰鸣，随后一记低沉炮击 */
        this.noise(0.36, 0.14, 480, 'bandpass', { mode: 'hold', q: 0.9, to: 300 });
        this.tone(68, 0.4, 'sawtooth', 0.07, 46, { mode: 'hold' });
        this.explosion(0.34, 0.16);
        break;
      case 'artillery':
        /* 炮弹呼啸离开 → 短暂引信 → 远处爆炸 */
        this.noise(0.3, 0.07, 2400, 'bandpass', { q: 6, to: 600 });
        this.tone(520, 0.12, 'square', 0.03, 300);
        setTimeout(() => this.explosion(0.5, 0.2), 210);
        break;
      case 'bomber':
        /* 俯冲引擎嘶吼（频率上挑再坠）→ 投弹呼啸 → 爆炸 */
        this.tone(96, 0.4, 'sawtooth', 0.055, 260, { mode: 'hold' });
        this.noise(0.4, 0.07, 800, 'bandpass', { mode: 'hold', q: 2, to: 1600 });
        setTimeout(() => {
          this.noise(0.28, 0.07, 2200, 'bandpass', { q: 7, to: 520 });
          setTimeout(() => this.explosion(0.55, 0.22), 200);
        }, 280);
        break;
      case 'fighter':
        /* 机枪点射：三发带金属质感的干脆枪声 */
        [0, 75, 145].forEach((d) => {
          this.noise(0.06, 0.16, 1400, 'bandpass', { mode: 'linear', q: 0.8, to: 500, delay: d, rev: 0.22 });
          this.tone(320, 0.05, 'square', 0.06, 140, { delay: d, attack: 0.001, rev: 0.18 });
        });
        break;
      default:
        /* 步兵：拉枪栓 → 单发步枪枪声 */
        this.clang(1800, 0.03, 0.04);
        this.noise(0.09, 0.2, 1200, 'bandpass', { mode: 'linear', q: 0.8, to: 380, delay: 70, rev: 0.24 });
        this.tone(260, 0.08, 'square', 0.07, 90, { delay: 70, attack: 0.001, rev: 0.2 });
        this.noise(0.22, 0.04, 320, 'lowpass', { mode: 'linear', delay: 85, rev: 0.2 });
    }
  },
  play(name, variant) {
    if (!this.enabled) return;
    if (!this.init()) return;
    switch (name) {
      case 'click':
        /* 按钮：开关拨动的干脆金属轻响（每次微变调，同一位置连点不会听腻） */
        this.clang(1500, 0.03, 0.035, { vary: 0.07 });
        this.noise(0.02, 0.03, 3000, 'highpass', { mode: 'linear', vary: 0.08 }); break;
      case 'hover':
        /* 悬停：几乎不可闻的丝绒掠过声，只在可行动元素上触发 */
        this.noise(0.035, 0.012, 2600, 'bandpass', { mode: 'linear', q: 1.4, vary: 0.12 }); break;
      case 'alert':
        /* 提醒（抽到不可用牌/轮到你行动）：双短哨，比 deny 柔和 */
        this.whistle(1050, 0.11, 0.04);
        this.whistle(880, 0.13, 0.035, 140); break;
      case 'dragStart':
        /* 抓牌：手扫过牌堆的干涩摩擦 */
        this.noise(0.16, 0.055, 900, 'bandpass', { mode: 'linear', q: 0.8, to: 1900 });
        this.tone(300, 0.13, 'triangle', 0.035, 520); break;
      case 'dragOver':
        /* 进入合法落点：弹壳落地的轻响 */
        this.clang(1250, 0.03, 0.06); break;
      case 'dragDrop':
        /* 松手出牌：牌扣在沙盘桌面上，带一点木质闷响 */
        this.noise(0.07, 0.07, 2600, 'highpass', { mode: 'linear' });
        this.drum(0.07, 0.05, 180, 90); break;
      case 'draw':
        /* 发牌：从牌库抽出的摩擦 + 末页轻弹 */
        this.noise(0.14, 0.05, 1100, 'bandpass', { mode: 'linear', q: 0.9, to: 2100 });
        this.tone(430, 0.1, 'sine', 0.025, 660); break;
      case 'deal':
        /* 落位翻面：牌拍在沙盘上 */
        this.noise(0.05, 0.05, 2800, 'highpass', { mode: 'linear' });
        this.drum(0.06, 0.05, 200, 100); break;
      case 'deploy':
        /* 单位入场：引擎启动 + 履带拖动 */
        this.tone(62, 0.26, 'sawtooth', 0.06, 88, { mode: 'hold' });
        this.noise(0.3, 0.1, 420, 'bandpass', { mode: 'hold', q: 1.2, to: 900 });
        this.clang(900, 0.02, 0.05); break;
      case 'advance':
        /* 推进：军靴踩泥 + 装备碰撞 */
        this.noise(0.12, 0.09, 300, 'lowpass', { mode: 'linear', to: 140 });
        this.drum(0.1, 0.06, 120, 70, 120);
        this.noise(0.1, 0.04, 2600, 'bandpass', { mode: 'linear', q: 1.5, delay: 60 }); break;
      case 'attack': this.attackSound(variant); break;
      case 'hit':
        /* 命中：子弹砸钢板的金属脆响（随机音高更像真实跳弹） */
        this.clang(2100, 0.07, 0.07, { vary: 0.08 });
        this.noise(0.07, 0.12, 2600, 'bandpass', { mode: 'linear', q: 0.9, to: 900, vary: 0.08 }); break;
      case 'kill':
        /* 摧毁：爆炸 + 垮塌碎屑 + 钢梁悲鸣 */
        this.explosion(0.5, 0.2);
        this.noise(0.4, 0.08, 2200, 'bandpass', { mode: 'linear', q: 0.5, to: 500, delay: 140 });
        this.tone(300, 0.34, 'sawtooth', 0.04, 90, { delay: 160 });
        this.clang(700, 0.04, 0.16, { delay: 200 }); break;
      case 'hq':
        /* 指挥部受击：重型爆炸 + 下坠的炮弹呼啸 */
        this.explosion(0.6, 0.24);
        this.noise(0.34, 0.05, 2800, 'bandpass', { q: 8, to: 700, delay: 300 });
        this.whistle(900, 0.3, 0.03, 300, 0.45); break;
      case 'order':
        /* 下达指令：军哨 + 军鼓一击 */
        this.whistle(1250, 0.2, 0.05);
        this.drum(0.18, 0.07, 160, 90, 140); break;
      case 'trap':
        /* 反制触发：绊发机构咔哒 → 紧绷弹簧哨 → 闷爆 */
        this.clang(2400, 0.05, 0.04);
        this.tone(1400, 0.12, 'square', 0.04, 700, { delay: 60 });
        setTimeout(() => this.explosion(0.32, 0.14), 150); break;
      case 'turn':
        /* 回合开始：进攻哨声 */
        this.whistle(1400, 0.16, 0.055);
        this.whistle(1750, 0.2, 0.05, 160); break;
      case 'weather':
        /* 天气轮转：旷野风声掠过（带通上下扫），雨/暴点缀远雷 */
        this.noise(0.55, 0.05, 650, 'bandpass', { mode: 'linear', q: 0.6, to: 1500, rev: 0.32 });
        if (variant === 'storm' || variant === 'rain') this.tone(70, 0.5, 'sine', 0.05, 40, { delay: 130, rev: 0.42 });
        if (variant === 'snow') this.noise(0.4, 0.03, 3200, 'highpass', { mode: 'linear', delay: 80, rev: 0.28 });
        if (variant === 'fog') this.tone(180, 0.6, 'sine', 0.035, 120, { mode: 'hold', rev: 0.34 });
        break;
      case 'win':
        /* 胜利：军号三连音 + 鼓点 + 礼炮 */
        [0, 180, 360].forEach((d, i) => this.tone([392, 523, 659][i], 0.3, 'sawtooth', 0.075, null, { delay: d }));
        this.tone(1176, 0.5, 'sawtooth', 0.05, null, { delay: 560 });
        [0, 200, 400, 600].forEach((d) => this.drum(0.14, 0.07, 140, 80, d));
        setTimeout(() => this.explosion(0.5, 0.13), 620); break;
      case 'lose':
        /* 失败：低沉号声逐级下行 + 远处坍塌 */
        [0, 220, 440].forEach((d, i) => this.tone([330, 262, 196][i], 0.42, 'sawtooth', 0.07, null, { delay: d }));
        this.tone(98, 0.8, 'sawtooth', 0.05, 82, { delay: 660 });
        setTimeout(() => { this.explosion(0.6, 0.12); this.noise(0.5, 0.05, 1800, 'bandpass', { mode: 'linear', q: 0.5, to: 400, delay: 120 }); }, 700); break;
      case 'deny':
        /* 被拒：上膛卡壳的双次金属硬响 */
        this.clang(700, 0.05, 0.06);
        this.clang(520, 0.05, 0.07, { delay: 90 });
        this.noise(0.06, 0.05, 900, 'bandpass', { mode: 'linear', q: 1.2, delay: 90 }); break;
      case 'matched':
        /* 在线匹配成功：上行三音 + 收尾哨音，与胜利风区分开 */
        [0, 110, 220].forEach((d, i) => this.tone([523, 659, 784][i], 0.16, 'triangle', 0.06, null, { delay: d }));
        this.whistle(1500, 0.18, 0.045, 330); break;
      default: break;
    }
  }
};
