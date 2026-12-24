/** 图鉴常量定义 */

// 前缀 → 游戏映射
export const PREFIX_GAME = {
  '#': 'gi',
  '*': 'hsr',
  '%': 'zzz'
}

// 游戏 ID → 中文名
export const GAME_NAMES = {
  gi: '原神',
  hsr: '星铁',
  zzz: '绝区零'
}

// 游戏 ID → folder 名（对应 data/items/ 下的目录）
export const GAME_FOLDERS = {
  gi: '原神',
  hsr: '星铁',
  zzz: '绝区零'
}

// 快捷入口/子视图后缀集合（atlasShortcut 的正则与 atlasQuery 的子视图解析共用这一份）
// 三游戏子视图命名以原神为基准，此处额外收录各游戏独有叫法（星魂/影画/行迹/晋阶材料…），
// 玩家混着叫也能命中（如 #下的星魂 等同命座）——后缀不按游戏过滤
// 顺序约定：**同组内长后缀写在前**（读起来清楚，也方便人工核对）；功能上不依赖顺序——
//   - atlasQuery 的 SUB_VIEW_SUFFIXES 会自己按长度重排后逐个 endsWith，长后缀先命中；
//   - atlasShortcut 的 `^#(.+)(后缀)$` 有 `$` 锚点，短后缀不可能截胡同位置的长后缀
//     （`#胡桃天赋倍率` 会先被 `倍率` 命中入口，进 handleQuery 后仍按 `天赋倍率` 解析）。
export const SHORTCUT_SUFFIXES = [
  /* ===== 页面类型入口专属项（非子视图：剥离后缀并把搜索结果限定到对应页面类型） ===== */
  // 通用入口（入口抢占）
  '图鉴',
  // 圣遗物类（星铁 遗器，绝区零 驱动盘）
  '圣遗物', '遗器', '驱动盘',
  // 泛用套装后缀（按游戏映射到各自的套装页面类型，见 SET_PAGE_TYPE_BY_GAME）
  '套',
  // 专武（`<角色>专武` / `<角色>新专武` / 简写 `<角色>专` / `<角色>新专`：由别名表登记的专武归一成武器页）
  '专武', '专',

  /* ===== 子视图后缀项 ===== */
  // 技能类（星铁把天赋叫行迹，忆灵体系另有忆灵技/忆灵天赋）
  '天赋', '技能', '行迹', '忆灵技', '忆灵',
  // 倍率视图（技能/天赋倍率 — 全等级宽表，长后缀优先）
  '天赋倍率', '技能倍率', '倍率表', '倍率',
  // 命座类（星铁 星魂，绝区零 影画）
  '命座', '命之座', '星魂', '影画',
  // 素材类（原神 升级材料/养成素材，星铁 晋阶材料，绝区零 突破素材；怪物页的掉落同此视图）
  '升级素材', '养成素材', '突破素材', '晋阶素材',
  '升级材料', '养成材料', '突破材料', '晋阶材料',
  '养成', '素材', '材料', '升级', '掉落',
  // 资料页
  '资料', '描述', '故事', '语音',
  // 怪物页专有（变种个体的完整叫法与简称）
  '变种个体', '变种', '变体'
  // 兜底（未登记的后缀都归到 materials）
]

// 页面类型后缀 → pageKey（atlasQuery.parseSubView 使用）
// 这类后缀不改变子视图，只把搜索结果限定到对应页面类型（如 #绝缘之旗印圣遗物 → 圣遗物页）
export const PAGE_TYPE_SUFFIXES = {
  圣遗物: 'artifact',
  遗器: 'relicset',
  驱动盘: 'equipment'
}

// 泛用套装后缀 → 各游戏的套装页面类型
// 三游戏把「套装」叫成不同名字（原神 圣遗物 / 星铁 遗器套装 / 绝区零 驱动盘），
// 故「套」不能像圣遗物/遗器/驱动盘那样写死在 PAGE_TYPE_SUFFIXES，需按当前游戏取页面类型
// 行为与页面类型后缀一致：只剥离关键词并收敛结果，不改子视图
export const SET_SUFFIX = '套'

// 专武后缀（`<角色>专武` / `<角色>新专武`，简写 `<角色>专` / `<角色>新专`；与 AliasLoader 的
// SIGNATURE_SUFFIX 同值，且必须登记在上面的 SHORTCUT_SUFFIXES 里，才能由 atlasShortcut 抢先于 miao 接管）
export const SIGNATURE_SUFFIX = '专武'
// 专武简写后缀（`专` → 等价于 `专武`；解析前统一补成 SIGNATURE_SUFFIX）
export const SIGNATURE_SHORT_SUFFIX = '专'
export const SET_PAGE_TYPE_BY_GAME = {
  gi: 'artifact',
  hsr: 'relicset',
  zzz: 'equipment'
}

// 子视图后缀 → subView 规范名（atlasQuery.parseSubView 使用）
// 同一 subView 收录三游戏各自叫法：星铁「星魂」、绝区零「影画」等同命座，星铁「行迹」「忆灵技」等同天赋/技能，
// 素材类另收「晋阶材料」「突破素材」等——玩家混着叫都能落到同一子视图
// 新增后缀必须在此登记，否则会落到 materials 兜底
export const SUFFIX_TO_SUBVIEW = {
  // 技能类
  天赋: 'skills', 技能: 'skills', 行迹: 'skills', 忆灵技: 'skills', 忆灵: 'skills',
  // 倍率视图
  天赋倍率: 'rates', 技能倍率: 'rates', 倍率表: 'rates', 倍率: 'rates',
  // 命座类
  命座: 'constellations',命之座: 'constellations', 星魂: 'constellations', 影画: 'constellations',
  // 素材类
  养成: 'materials', 素材: 'materials', 材料: 'materials', 升级: 'materials', 掉落: 'materials',
  升级素材: 'materials', 养成素材: 'materials', 突破素材: 'materials', 晋阶素材: 'materials',
  升级材料: 'materials', 养成材料: 'materials', 突破材料: 'materials', 晋阶材料: 'materials',
  // 资料页 / 故事 / 语音（三者已拆分：语音暂不接管，见 atlasQuery 的 voices 分支）
  资料: 'profile', 描述: 'profile', 故事: 'stories', 语音: 'voices',
  // 怪物页专有：同名折叠后的战斗变种个体列表
  变种个体: 'variants', 变种: 'variants', 变体: 'variants'
}

// 页面 pageKey → 中文标签（三游戏通用回退）
export const PAGE_LABELS = {
  // 通用
  character: '角色',
  weapon: '武器',
  monster: '敌人',
  item: '物品',
  'achievement/achievement': '成就',
  // 原神特有
  artifact: '圣遗物',
  gcg: '七圣召唤',
  furniture: '摆设',
  suite: '摆设套装',
  tower: '深境螺旋',
  leyline: '地脉异常',
  rolecombat: '幻想真境剧诗',
  // 星铁特有
  lightcone: '光锥',
  relicset: '遗器套装',
  maze_boss: '末日幻影',
  maze: '混沌回忆',
  maze_peak: '异相仲裁',
  maze_extra: '虚构叙事',
  // 绝区零特有
  equipment: '驱动盘',
  bangboo: '邦布',
  shiyu: '式舆防卫战',
  boss: '危局强袭战',
  simul: '作战影像回顾'
}

// 同一 pageKey 在不同游戏可能叫法不同（如绝区零的音擎页 pageKey 仍是 weapon）
const PAGE_LABEL_OVERRIDES = {
  zzz: { weapon: '音擎' }
}

/**
 * 页面标签（按游戏覆盖后取通用值）
 * @param {string} pageKey
 * @param {string} [gameId]
 * @returns {string}
 */
export function pageLabel (pageKey, gameId) {
  return PAGE_LABEL_OVERRIDES[gameId]?.[pageKey] || PAGE_LABELS[pageKey] || pageKey
}

// 页面优先级权重（用于搜索评分，数值越高排名越前）
export const PAGE_PRIORITY = Object.freeze({
  // 角色 — 最高优先级
  '角色': 240,
  '代理人': 240,
  // 武器 — 次高优先级
  '武器': 220,
  '光锥': 220,
  '音擎': 220,
  // 挑战类
  '深境螺旋': 200,
  '地脉异常': 200,
  '幻想真境剧诗': 200,
  '混沌回忆': 200,
  '末日幻影': 200,
  '虚构叙事': 200,
  '异相仲裁': 200,
  '式舆防卫战': 200,
  '危局强袭战': 200,
  // 套装/圣遗物
  '圣遗物': 210,
  '遗器套装': 210,
  '驱动盘': 210,
  // 其他
  '邦布': 120,
  '敌人': 110,
  '物品详情': 30,
  '物品': 20,
  '摆设': 10
  // 七圣召唤/摆设套装/作战影像回顾/成就 等不列 → 默认 0
})

// 特殊页面触发词（不受常规搜索覆盖，触发特殊逻辑）
export const SPECIAL_TRIGGERS = {
  gi: {
    '成就': { pageKey: 'achievement/achievement', type: 'page_list' },
    '深境螺旋': { pageKey: 'tower', type: 'page_detail' },
    '深渊': { pageKey: 'tower', type: 'page_detail' },
    '幻想真境剧诗': { pageKey: 'rolecombat', type: 'page_detail' },
    '剧诗': { pageKey: 'rolecombat', type: 'page_detail' },
    // 危战：页是玉璃的 stygian（地脉异常是 nanoka 的 leyline，两者不同页，标题按玩法给）
    '幽境危战': { pageKey: 'leyline', type: 'page_detail', title: '幽境危战' },
    '危战': { pageKey: 'leyline', type: 'page_detail', title: '幽境危战' },
    '幽境': { pageKey: 'leyline', type: 'page_detail', title: '幽境危战' }
  },
  hsr: {
    '成就': { pageKey: 'achievement/achievement', type: 'page_list' },
    '混沌回忆': { pageKey: 'maze', type: 'page_detail' },
    '混沌': { pageKey: 'maze', type: 'page_detail' },
    '末日幻影': { pageKey: 'maze_boss', type: 'page_detail' },
    '末日': { pageKey: 'maze_boss', type: 'page_detail' },
    '幻影': { pageKey: 'maze_boss', type: 'page_detail' },
    '虚构叙事': { pageKey: 'maze_extra', type: 'page_detail' },
    '虚构': { pageKey: 'maze_extra', type: 'page_detail' },
    '异相仲裁': { pageKey: 'maze_peak', type: 'page_detail' },
    '异相': { pageKey: 'maze_peak', type: 'page_detail' },
    '仲裁': { pageKey: 'maze_peak', type: 'page_detail' }
  },
  zzz: {
    '成就': { pageKey: 'achievement/achievement', type: 'page_list' },
    '式舆防卫战': { pageKey: 'shiyu', type: 'page_detail' },
    '式舆': { pageKey: 'shiyu', type: 'page_detail' },
    '防卫战': { pageKey: 'shiyu', type: 'page_detail' },
    '危局强袭战': { pageKey: 'boss', type: 'page_detail' },
    '危局强袭': { pageKey: 'boss', type: 'page_detail' },
    '危局': { pageKey: 'boss', type: 'page_detail' },
    '强袭': { pageKey: 'boss', type: 'page_detail' }
  }
}

// 挑战类 pageKey 集合（对应挑战详情模板 challenge.html）
export const CHALLENGE_PAGE_KEYS = new Set([
  // 原神
  'tower',              // 深境螺旋
  'leyline',            // 地脉异常
  'rolecombat',         // 幻想真境剧诗
  // 星铁
  'maze',               // 混沌回忆
  'maze_boss',          // 末日幻影
  'maze_extra',         // 虚构叙事
  'maze_peak',          // 异相仲裁
  // 绝区零
  'shiyu',              // 式舆防卫战
  'boss'                // 危局强袭战
])

/**
 * 版本时间轴：锚点版本 + 该版本开启时间 + 版本周期（天）
 *
 * 用途：把「期开启日」换算成版本号（`#7.1a深渊` 之类查询的落地依据）。
 * **锚点是一次性历史常量**，不随版本滚动更新——只有官方改了版本周期才需要动一个数。
 * 版本序列按 `+0.1` 递推、`minor` 超过 `minorMaxByMajor[major]` 后进位（如 hsr 3.8→4.0），
 * 该表只需覆盖锚点前后数十个版本，超出范围视为未知版本（查询侧提示不支持）。
 */
export const CHALLENGE_VERSION_TIMELINE = Object.freeze({
  gi: {
    anchorVersion: '5.7',
    anchorStart: '2025-06-25 10:00',
    cycleDays: 42,
    minorMaxByMajor: { 1: 6, 2: 8, 3: 8, 4: 8, 5: 8, 6: 7, 7: 8 }
  },
  hsr: {
    anchorVersion: '4.0',
    anchorStart: '2026-02-13 06:00',
    cycleDays: 42,
    minorMaxByMajor: { 1: 6, 2: 7, 3: 8, 4: 8, 5: 8 }
  },
  zzz: {
    anchorVersion: '3.0',
    anchorStart: '2026-06-17 06:00',
    cycleDays: 42,
    minorMaxByMajor: { 1: 7, 2: 7, 3: 8, 4: 8 }
  }
})

// 模板名常量
export const TEMPLATE = {
  DETAIL: 'detail',
  CHALLENGE: 'challenge',
  LIST: 'list',
  ACHIEVEMENT: 'achievement',
  ACHIEVEMENT_CATEGORY: 'achievement-category'
}

/* ===== 属性/命途中文映射 =====
 * 索引层（形态族变体命名）与 sections 层（角色 hero 展示）共用，
 * 放在常量层以避开 model → components/sections 的循环依赖
 */

/** 原神元素英文 → 中文 */
export const ELEMENT_CN = {
  Cryo: '冰', Pyro: '火', Hydro: '水', Electro: '雷',
  Anemo: '风', Geo: '岩', Dendro: '草'
}

/** 星铁属性英文 → 中文 */
export const HSR_DAMAGE_CN = {
  Physical: '物理', Fire: '火', Ice: '冰', Lightning: '雷', Thunder: '雷',
  Wind: '风', Quantum: '量子', Imaginary: '虚数'
}

/** 星铁命途 → 中文（含数据源职业码与官方命途名） */
export const HSR_PATH_CN = {
  Destruction: '毁灭', TheHunt: '巡猎', Erudition: '智识', Harmony: '同谐',
  Nihility: '虚无', Preservation: '存护', Abundance: '丰饶', Elation: '欢愉',
  Remembrance: '记忆', Finality: '终末',
  // 数据源 base_type 职业码
  Rogue: '巡猎', Warrior: '毁灭', Mage: '智识', Knight: '存护',
  Priest: '丰饶', Warlock: '虚无', Shaman: '同谐', Memory: '记忆'
}

/** 星铁满级等级（角色/光锥 80 级；满级属性 = 基础值 + (80-1) × 成长值） */
export const HSR_MAX_LEVEL = 80

/* ===== 怪物图鉴口径（三游戏共用，见「四·5 敌人/怪物」） ===== */

/** 原神怪物 codex（12 类内部码）→ 中文 */
export const GI_MONSTER_CODEX_LABEL = {
  ELEMENTAL: '元素生命',
  HILICHURL: '丘丘部族',
  ABYSS: '深渊',
  FATUI: '愚人众',
  AUTOMATRON: '自律机关',
  HUMAN: '其他人类势力',
  BEAST: '异种魔兽',
  ANIMAL: '走兽',
  AVIARY: '禽鸟',
  FISH: '游鱼',
  CRITTER: '其他',
  BOSS: '值得铭记的强敌'
}

/** 星铁怪物阵营 camp → 中文 */
export const HSR_MONSTER_CAMP_LABEL = {
  1: '雅利洛-VI',
  2: '仙舟「罗浮」',
  3: '裂界造物',
  4: '模拟宇宙',
  5: '星核猎手',
  6: '反物质军团',
  7: '银河',
  8: '虫群',
  9: '星际和平公司',
  10: '惊梦剧团',
  11: '忆域迷因',
  12: '泰坦眷属',
  13: '晨昏奇兽',
  14: '黑潮造物',
  15: '渊下海妖',
  17: '幻造种',
  18: '金血忆灵'
}

/** 星铁怪物无阵营时的归类（数据源 378/628 条 camp 为空，游戏内并入「其他」） */
export const HSR_MONSTER_CAMP_OTHER = '其他'

/** 星铁怪物面板基准等级（终局常见档位；数值 = 基础值 × HardLevelGroup(1, 95) 的比率） */
export const HSR_MONSTER_LEVEL = 95

/** 绝区零怪物面板基准等级（数值 = 基础值 × 该变体 curves.<属性>(70)/100） */
export const ZZZ_MONSTER_LEVEL = 70

/**
 * 原神怪物面板基准等级：世界等级 9 的怪物等级（大世界 93~103，取满级口径 103）
 * 面板 = `child.base.<stat>` × 该变体 `child.prop[].grow_curve` 指定的曲线(等级)；
 * 大世界无环境系数——深渊的 `LevelEntity_Monster_HpUp_*` 是另一套倍率且随版本增长，不参与计算
 */
export const GI_MONSTER_LEVEL = 103

/** 原神怪物成长曲线表（相对 resources/，官方 MonsterCurveExcelConfigData 精简版，200 级） */
export const GI_MONSTER_CURVE_FILE = 'data/gi-monster-curve.json'

/* ===== 绝区零评级（S/A/B/C，而非星级） =====
 * 数据内部的稀有度只有数值（list.rank / list.rarity / detail.rarity），meta.rarity（"三星"）
 * 只是抓取时由该数值派生的目录名（见后端 src/scrape.mjs 的 rarityFolderName）。
 * 各页面的档位上限不同，故按「每页各自满档为 S」顺移：max=5 → S/A/B/C/D，max=4 → S/A/B/C。
 * 佐证（数据内部命名）：物品 max=5 = 进阶(2)/特化(3)/高阶(4)/传奇(5) 武备与 1~4 级回复药；
 * 音擎 max=4 的三档与 icon 名的 Weapon_S_ / Weapon_A_ / Weapon_B_ 前缀一一对应（46/34/16 件）。
 */
export const ZZZ_RANK_MAX = Object.freeze({
  character: 4,
  weapon: 4,
  bangboo: 4,
  monster: 4,
  'hollow/resonium': 4,
  item: 5,
  item_all: 5
})

/** 无档位定义的页面按最常见的四档处理（与角色/音擎一致） */
const ZZZ_RANK_MAX_DEFAULT = 4

/** 评级字母序列：满档起顺移 */
const ZZZ_RANK_LETTERS = 'SABCD'

/** 中文数字 → 数字（稀有度标签形如「四星」） */
const ZZZ_RANK_CN = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5 }

/* ===== 原神 / 星铁星级（记录里是**枚举字符串或数字**，不是中文） =====
 * 换 Hesperides 后记录来自游戏原始数据：
 *   - 原神角色 `rank: "QUALITY_ORANGE"`（旅行者是 `QUALITY_ORANGE_SP`）
 *   - 星铁角色 `rank: "CombatPowerAvatarRarityType5"`、光锥 `"CombatPowerLightconeRarity5"`
 *   - 原神武器 / 圣遗物 / 摆设 / 物品是数字（圣遗物为数组，取最大档）
 * 旧后端的 `meta.rarity` 是「五星」这类中文目录名，换成新引擎后中文全靠这里补。
 */
const RARITY_QUALITY = { GREY: 1, WHITE: 1, GREEN: 2, BLUE: 3, PURPLE: 4, ORANGE: 5 }

/** 星级数字（1~5）→ 中文（1 起有效，越界返回空串） */
const RARITY_CN = ['', '一星', '二星', '三星', '四星', '五星']

/**
 * 稀有度归一成 1~5 的数字（认不出返回 0，不猜）
 * @param {number|string|number[]} value - `5` / `"四星"` / `"QUALITY_ORANGE"` / `"CombatPowerLightconeRarity4"` / `[4,5]`
 * @returns {number} 0 表示没有星级（物品 rank 0、套装无 rank 等）
 */
export function rarityNumber (value) {
  if (value == null || value === '') return 0
  if (Array.isArray(value)) {
    const nums = value.map(Number).filter((n) => Number.isFinite(n) && n > 0)
    return nums.length ? Math.min(5, Math.round(Math.max(...nums))) : 0
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? Math.min(5, Math.round(value)) : 0
  }
  const text = String(value).trim()
  if (!text) return 0
  const cn = text.match(/^([一二三四五])星$/)
  if (cn) return ZZZ_RANK_CN[cn[1]]
  if (/^\d+$/.test(text)) return Math.min(5, Number(text))
  const quality = text.match(/QUALITY_(GREY|WHITE|GREEN|BLUE|PURPLE|ORANGE)/i)
  if (quality) return RARITY_QUALITY[quality[1].toUpperCase()] || 0
  const typed = text.match(/(?:Avatar|Lightcone)Rarity(?:Type)?(\d+)$/i)
  if (typed) return Math.min(5, Number(typed[1]))
  return 0
}

/**
 * 稀有度 → 展示文本（原神 / 星铁用星级中文；绝区零走 zzzRank 的 S/A/B/C，别调这个）
 * @param {number|string|number[]} value
 * @returns {string} 如 `五星`；无星级返回空串
 */
export function rarityLabel (value) {
  return RARITY_CN[rarityNumber(value)] || ''
}

/**
 * 绝区零稀有度归一：数值 / 「N星」标签 → S/A/B/C(/D)
 * 非评级标签（如索引层的「未分类」）返回空串，避免把占位标签当评级显示
 * @param {number|string} value - 4 / "四星"
 * @param {string} [pageKey] - 页面标识（决定档位上限），如 'item' / 'character'
 * @returns {string} 'S' | 'A' | 'B' | 'C' | 'D' | ''
 */
export function zzzRank (value, pageKey) {
  if (value == null || value === '') return ''
  const s = String(value).trim()
  const m = s.match(/^([一二三四五]|\d)星$/)
  const num = m ? (ZZZ_RANK_CN[m[1]] ?? Number(m[1])) : Number(s)
  if (!Number.isFinite(num) || num < 1) return ''
  const max = ZZZ_RANK_MAX[pageKey] ?? ZZZ_RANK_MAX_DEFAULT
  const offset = Math.min(Math.max(max - num, 0), ZZZ_RANK_LETTERS.length - 1)
  return ZZZ_RANK_LETTERS[offset]
}

/**
 * 从条目记录读取绝区零评级：优先记录内部字段，meta.rarity 仅作兜底（它是派生的目录名）
 * @param {object} record - 完整条目 JSON（含 meta / content.list / content.detail）
 * @param {string} [pageKey] - 页面标识，缺省取 record.meta.pageId
 * @returns {string}
 */
export function zzzRankOf (record, pageKey) {
  const list = record?.content?.list || {}
  const detail = record?.content?.detail || {}
  const raw = list.rank ?? list.rarity ?? detail.rarity ?? record?.meta?.rarity
  return zzzRank(raw, pageKey || record?.meta?.pageId)
}

/**
 * 绝区零评级的展示文本（`S` → `S级`）
 *
 * 索引层仍存字母（搜索/排序内部口径不变），只在展示时补「级」。
 * @param {number|string} value - 数值 / 「N星」/ 已是 `S``A``B``C``D`
 * @param {string} [pageKey]
 * @returns {string} 如 `S级`；认不出返回空串
 */
export function zzzRankLabel (value, pageKey) {
  const text = String(value ?? '').trim()
  const rank = /^[SABCD]$/.test(text) ? text : zzzRank(value, pageKey)
  return rank ? `${rank}级` : ''
}

/**
 * 从条目记录读取绝区零评级并转展示文本
 * @param {object} record
 * @param {string} [pageKey]
 * @returns {string}
 */
export function zzzRankLabelOf (record, pageKey) {
  return zzzRankLabel(zzzRankOf(record, pageKey))
}

/** 原神元素英文 → 中文（未知值原样返回） */
export function elementLabel (value) {
  return ELEMENT_CN[value] || value
}

/** 星铁属性/命途英文 → 中文（未知值原样返回） */
export function hsrLabel (value) {
  if (!value) return ''
  return HSR_DAMAGE_CN[value] || HSR_PATH_CN[value] || value
}

// 搜索结果上限
export const MAX_RESULTS = 30
