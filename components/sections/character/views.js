/**
 * 角色子视图处理
 * 默认视图 / 天赋视图 / 命座视图 / 资料视图 / 故事视图 / 养成视图
 */
import { getSkillNames, getConstellationNames, getOutfits } from './names.js'
import { splitTableColumns } from './skillParams.js'
import { aggregateMats, buildMatItems, sortMatItems } from '../materials.js'
import { imgUrl, formatFoodDesc, cleanMarkup } from '../util.js'
import { getHsrItemName } from '../../../model/itemIndex/hsr.js'
import { getZZZItemName, getZZZItemIcon } from '../../../model/itemIndex/zzz.js'

/** 默认视图：隐藏技能参数等级表（保留固定属性小格），素材与资料段落只在对应子视图展示 */
export function applyDefaultView (data) {
  // 隐藏技能参数等级表（单表 rows 与续表 tables 都清空）；有固定属性（冷却/能量/体力等）时保留小格展示
  const stripParams = (sk) =>
    sk.params?.fixed?.length
      ? { ...sk, params: { ...sk.params, rows: [], tables: [] } }
      : { ...sk, params: null }

  // 资料（stories）不在默认视图展示，只走子视图；#角色故事 / #角色资料 不受影响
  const sections = data.sections
    .filter(s => s.type !== 'materials' && s.type !== 'stories')
    .map(s => {
      if (s.type === 'skill-cards' && s.skills) {
        return { ...s, skills: s.skills.map(stripParams) }
      }
      if (s.type === 'skill-groups' && s.groups) {
        return {
          ...s,
          groups: s.groups.map(g => g.subgroups
            ? { ...g, subgroups: g.subgroups.map(sg => ({ ...sg, skills: (sg.skills || []).map(stripParams) })) }
            : g)
        }
      }
      return s
    })

  return { ...data, sections }
}

/** 天赋视图：仅技能（含忆灵技能组）+ 被动 + 相关效果/规则术语（完整参数）；inSkills 标记的段落一并纳入 */
export function applySkillsView (data) {
  const sections = data.sections.filter(s =>
    s.type === 'skill-cards' || s.type === 'skill-groups' || s.type === 'list' || s.inSkills
  )
  return { ...data, sections }
}

/**
 * 倍率视图：仅技能卡与忆灵技能组，参数表切换为全等级转置（paramsAll）
 * 用于 #xxx倍率 等命令，渲染宽表模板；
 * 全等级列过多时按每组等级列拆分出多张续表，宽度受限于容器
 * @param {object} data - 角色模板数据
 * @param {number} [perTable] - 每张续表包含的等级列数上限
 */
export function applyRatesView (data, perTable = 5) {
  const toRates = (sk) => {
    const params = sk.paramsAll && sk.paramsAll.rows?.length ? sk.paramsAll : sk.params
    if (!params || !params.rows?.length) return { ...sk, params }
    return { ...sk, params: { ...params, tables: splitTableColumns(params, perTable) } }
  }

  const sections = data.sections
    .filter(s => s.type === 'skill-cards' || s.type === 'skill-groups')
    .map(s => {
      if (s.type === 'skill-groups' && s.groups) {
        return {
          ...s,
          groups: s.groups.map(g => g.subgroups
            ? { ...g, subgroups: g.subgroups.map(sg => ({ ...sg, skills: (sg.skills || []).map(toRates) })) }
            : g)
        }
      }
      return { ...s, skills: (s.skills || []).map(toRates) }
    })
  return { ...data, sections }
}

/** 命座视图：仅命座 + 相关效果/规则术语 */
export function applyConstellationsView (data) {
  const sections = data.sections.filter(s =>
    s.type === 'constellation-grid' || s.isRefs
  )
  return { ...data, sections }
}

/** 资料视图：基础信息 + 特殊食物 + 服装 + 技能名 + 命座名 */
export function applyProfileView (data, gameId, detail) {
  const sections = []
  const charaInfo = detail.chara_info
  const images = data._images || []

  // 技能名称（无描述，含图标）
  const skillNames = getSkillNames(detail, gameId, images)
  if (skillNames.length > 0) {
    sections.push({
      title: gameId === 'gi' ? '技能与战斗机制' : gameId === 'hsr' ? '技能' : '技能',
      type: 'profile-summary',
      items: skillNames
    })
  }

  // 命之座/星魂/影画名称（无描述，含图标）
  const conNames = getConstellationNames(detail, gameId, images)
  if (conNames.length > 0) {
    sections.push({
      title: gameId === 'gi' ? '命之座' : gameId === 'hsr' ? '星魂' : '影画',
      type: 'profile-summary',
      items: conNames
    })
  }

  // ZZZ：影画剧情（detail.talent.*.desc2）并入资料视图
  if (gameId === 'zzz') sections.push(...zzzTalentStories(detail))

  // 特殊食物（仅 GI）
  if (charaInfo?.special_food) {
    const sf = charaInfo.special_food
    const sfIcon = imgUrl(images, 'detail.chara_info.special_food.icon')
    sections.push({
      title: '特殊食物',
      type: 'profile-summary',
      items: [{ name: sf.name, desc: formatFoodDesc(sf), icon: sfIcon }]
    })
  }

  // 服装（GI: costume[], ZZZ: skin{}）
  const outfits = getOutfits(charaInfo, detail, gameId)
  if (outfits.length > 0) {
    sections.push({
      title: '服装',
      type: 'profile-summary',
      items: outfits
    })
  }

  // ZZZ 没有角色故事：伙伴档案并入资料视图（简介 / 信赖等级 / 他人印象）
  if (gameId === 'zzz') sections.push(...zzzPartnerSections(detail))

  return { ...data, sections }
}

/**
 * ZZZ 影画里的性别占位：`{F#…}{M#…}` / `{M#…}{F#…}` → 「女／男」两版并出
 *
 * 只有 4 处（如「小师妹／小师弟」「哲／铃」），其余 `{X#…}` 标记直接剥掉。
 * @param {string} text
 * @returns {string}
 */
function normalizeGenderText (text) {
  return String(text || '')
    .replace(/\{F#([^}]*)\}\{M#([^}]*)\}/g, '$1／$2')
    .replace(/\{M#([^}]*)\}\{F#([^}]*)\}/g, '$2／$1')
    .replace(/\{[A-Z]+#([^}]*)\}/g, '$1')
}

/**
 * ZZZ 影画的剧情文本（`detail.talent.*.desc2`）→ 资料页段落
 *
 * 影画页面本身只出机制（`desc`）；剧情放资料页，避免默认角色页与影画子视图变长。
 * @param {object} detail
 * @returns {object[]}
 */
function zzzTalentStories (detail) {
  const talent = detail?.talent
  if (!talent || typeof talent !== 'object') return []
  const items = Object.entries(talent)
    .filter(([key]) => /^\d+$/.test(key))
    .sort(([a], [b]) => Number(a) - Number(b))
    .filter(([, entry]) => entry?.desc2 && String(entry.desc2).trim())
    .map(([key, entry]) => ({
      title: entry.name ? `影画 ${key} · ${entry.name}` : `影画 ${key}`,
      content: cleanMarkup(normalizeGenderText(entry.desc2))
    }))
  if (items.length === 0) return []
  return [{ title: '影画剧情', type: 'stories', items }]
}

/**
 * ZZZ 的 partner_info → 资料段落（简介 / 信赖等级 / 他人印象）
 *
 * ZZZ 没有「角色故事」；这些是它在角色页上最接近资料的内容，资料视图与故事视图共用。
 * @param {object} detail
 * @returns {object[]}
 */
function zzzPartnerSections (detail) {
  const pi = detail?.partner_info
  if (!pi) return []
  const sections = []

  if (pi.profile_desc) {
    sections.push({
      title: '简介',
      type: 'stories',
      items: [{ title: '简介', content: cleanMarkup(pi.profile_desc) }]
    })
  }

  const trust = Object.entries(pi.trust_lv || {})
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .filter(([, text]) => text && String(text).trim())
  if (trust.length > 0) {
    sections.push({
      title: '信赖等级',
      type: 'stories',
      items: trust.map(([level, text]) => ({ title: `信赖等级 ${level}`, content: cleanMarkup(text) }))
    })
  }

  const impressions = (Array.isArray(pi.impressions) ? pi.impressions : []).filter(Boolean)
  if (impressions.length > 0) {
    sections.push({
      title: '他人印象',
      type: 'stories',
      items: impressions.map((text, index) => ({ title: `印象 ${index + 1}`, content: cleanMarkup(text) }))
    })
  }

  return sections
}

/**
 * 语音视图：仅原神（nanoka 的 quotes 有真实内容）
 *
 * 星铁是占位「…」、绝区零无语音字段，由 handleQuery 直接放行，不会走到这里。
 * @param {object} data
 * @param {string} gameId
 * @param {object} detail
 * @returns {object}
 */
export function applyVoicesView (data, gameId, detail) {
  const quotes = detail.chara_info?.quotes
  const items = quotes && typeof quotes === 'object'
    ? Object.values(quotes)
      .filter(quote => quote && quote.title && quote.text)
      .map(quote => ({
        title: quote.title + (quote.unlocked?.length ? `（${quote.unlocked.join('；')}）` : ''),
        content: cleanMarkup(quote.text)
      }))
    : []

  return {
    ...data,
    sections: items.length > 0
      ? [{ title: '语音', type: 'stories', items }]
      : [{ title: '提示', type: 'stories', items: [{ title: '暂无数据', content: '该角色暂无语音数据' }] }]
  }
}

/**
 * 故事视图：GI 角色故事；ZZZ 资料（简介 / 信赖 / 印象）
 *
 * 故事与语音已拆成两个子视图（合图过长）；HSR 角色没有故事数据，由 handleQuery 直接放行。
 * @param {object} data
 * @param {string} gameId
 * @param {object} detail
 * @returns {object}
 */
export function applyStoriesView (data, gameId, detail) {
  let sections = []

  if (gameId === 'gi') {
    const stories = detail.chara_info?.stories
    if (stories && typeof stories === 'object') {
      const items = Object.values(stories)
        .filter(story => story && story.title && story.text)
        .map(story => ({ title: story.title, content: cleanMarkup(story.text) }))
      if (items.length > 0) sections.push({ title: '故事', type: 'stories', items })
    }
  }

  if (gameId === 'zzz') sections = zzzPartnerSections(detail)

  if (sections.length === 0) {
    sections.push({
      title: '提示',
      type: 'stories',
      items: [{ title: '暂无数据', content: '该角色暂无故事数据' }]
    })
  }

  return { ...data, sections }
}

/**
 * 养成/素材视图：按游戏聚合养成材料（仅本子视图展示素材）
 * GI: detail.materials.ascensions / talents；HSR: stats[].cost（突破）+ skill_trees 各节点 material_list（行迹）；
 * ZZZ: detail.level[].materials（id=10 为丁尼）
 * @param {object} data - 角色模板数据
 * @param {string} gameId - 'gi' | 'hsr' | 'zzz'
 * @param {object} detail - record.content.detail
 */
export function applyMaterialsView (data, gameId, detail) {
  const sections = []
  const materials = detail.materials
  const images = data._images || []

  if (gameId === 'gi' && materials) {
    // 聚合突破材料（旅行者等数据仅有摩拉时也展示）
    const ascAgg = aggregateMats(materials.ascensions || [])
    if (ascAgg.mats.length > 0 || ascAgg.cost > 0) {
      sections.push({
        title: '突破材料（总计）',
        type: 'materials',
        items: buildMatItems(ascAgg, images, 'gi')
      })
    }

    // 聚合天赋材料（三个技能全部等级）
    if (materials.talents && Array.isArray(materials.talents)) {
      const allTalentLevels = materials.talents.flat().filter(Boolean)
      const talentAgg = aggregateMats(allTalentLevels)
      if (talentAgg.mats.length > 0) {
        sections.push({
          title: '天赋材料（总计）',
          type: 'materials',
          items: buildMatItems(talentAgg, images, 'gi')
        })
      }
    }
  } else if (gameId === 'hsr') {
    // 晋阶材料：detail.stats[0~6].cost（item_id=2 为信用点）
    const ascLevels = Object.values(detail.stats || {}).map(s => _hsrCostToLevel(s?.cost))
    sections.push(..._hsrMatSections(ascLevels, '晋阶材料（总计）', images))

    // 行迹材料：detail.skill_trees 各等级节点的 material_list
    // 口径 = 整棵行迹树「全解锁 + 全满级」：技能升级（point_type 2，普攻 6 级、战技/终结技/天赋各 10 级）
    // 连同附加能力（point_type 3，恒 3 个）与属性加成（point_type 1，恒 10 个）的一次性解锁材料一并计入。
    // nanoka 页面的「行迹材料」只统计技能升级部分（符玄：信用点 2197500 / 命运足迹 6），
    // 因其不含 point_type 1/3 的解锁消耗（信用点 802500 / 命运足迹 2），故本插件数值更大（3000000 / 8）。
    const traceLevels = []
    for (const tree of Object.values(detail.skill_trees || {})) {
      for (const node of Object.values(tree || {})) {
        if (!Array.isArray(node?.material_list) || node.material_list.length === 0) continue
        traceLevels.push(_hsrCostToLevel(node.material_list))
      }
    }
    sections.push(..._hsrMatSections(traceLevels, '行迹材料（总计）', images))
  } else if (gameId === 'zzz') {
    // 突破素材：detail.level[*].materials（{ "10": 24000, "100213": 4 }，id=10 为丁尼）
    const levelGroups = Object.values(detail.level || {}).map(lv => lv?.materials)
    // 技能素材：detail.skill.{basic,dodge,special,chain,assist}.material（各技能独立升 1~12 级）
    const skillGroups = []
    for (const sk of Object.values(detail.skill || {})) {
      for (const lv of Object.values(sk?.material || {})) skillGroups.push(lv)
    }
    // 被动素材：detail.passive.materials（核心被动 1~6 级）
    const passiveGroups = Object.values(detail.passive?.materials || {})

    sections.push(..._zzzMatSections(levelGroups, '突破素材（总计）'))
    sections.push(..._zzzMatSections([...levelGroups, ...skillGroups, ...passiveGroups], '总育成素材（总计）'))
  }

  if (sections.length === 0) {
    sections.push({
      title: '提示',
      type: 'stories',
      items: [{ title: '暂无数据', content: '该角色暂无养成材料数据' }]
    })
  }

  return { ...data, sections }
}

/**
 * HSR cost/material_list → aggregateMats 入参（item_id=2 为信用点，其余按物品索引取名称与图标）
 * @param {Array} list - [{ item_id, item_num, rarity }]
 * @returns {{cost: number, mats: Array}}
 */
function _hsrCostToLevel (list) {
  const arr = Array.isArray(list) ? list : []
  const credit = arr.find(c => c.item_id === 2)
  const mats = arr
    .filter(c => c.item_id !== 2)
    .map(c => ({
      id: c.item_id,
      count: c.item_num,
      name: getHsrItemName(c.item_id) || String(c.item_id),
      rank: _hsrRarityRank(c.rarity)
    }))
  return { cost: credit?.item_num || 0, mats }
}

/**
 * HSR 聚合结果 → materials 栏（信用点与材料图标、排序复用 buildMatItems）
 * @param {Array} levels - [{ cost, mats }]
 * @param {string} title
 * @param {Array} images - record.meta.images
 * @returns {Array} sections
 */
function _hsrMatSections (levels, title, images) {
  const valid = levels.filter(l => l.mats.length > 0 || l.cost > 0)
  if (valid.length === 0) return []
  const agg = aggregateMats(valid)
  const items = buildMatItems(agg, images, 'hsr')
  return items.length > 0 ? [{ title, type: 'materials', items }] : []
}

/** HSR rarity 字符串 → 排序 rank（NotNormal < Rare < VeryRare < SuperRare） */
function _hsrRarityRank (rarity) {
  if (rarity === 'NotNormal') return 1
  if (rarity === 'Rare') return 2
  if (rarity === 'VeryRare') return 3
  if (rarity === 'SuperRare') return 4
  return 0
}

/**
 * ZZZ 材料组 → materials 栏
 * @param {Array} groups - [{ "10": 24000, "100213": 4 }, …]，id=10 为丁尼
 * @param {string} title
 * @returns {Array} sections
 */
function _zzzMatSections (groups, title) {
  const levels = groups
    .filter(g => g && typeof g === 'object')
    .map(g => {
      const mats = Object.entries(g)
        .filter(([id]) => id !== '10')
        .map(([id, count]) => ({
          id,
          count: Number(count) || 0,
          name: getZZZItemName(id) || String(id),
          rank: 0
        }))
      return { cost: Number(g['10']) || 0, mats }
    })
    .filter(l => l.mats.length > 0 || l.cost > 0)
  if (levels.length === 0) return []

  const agg = aggregateMats(levels)
  const items = []
  if (agg.cost > 0) {
    items.push({ name: '丁尼', count: agg.cost, icon: getZZZItemIcon('10'), id: 10, rank: 0 })
  }
  for (const m of agg.mats) {
    items.push({ name: m.name, count: m.count, icon: getZZZItemIcon(m.id), id: m.id, rank: m.rank })
  }
  sortMatItems(items, 'zzz')
  return items.length > 0 ? [{ title, type: 'materials', items }] : []
}