// 角色故事 / 语音子视图回归
//
// 故事与语音此前共用一个子视图，一次吐 8 段故事 + 77 条语音（实测 1350×27951 / 5.1 MB），必坏。
// 现在拆成两个：故事只出故事，语音不接管（return false），星铁角色故事也不接管。
import { mod, requireAtlasData, checker, installFrameworkStubs } from './_helper.mjs'

installFrameworkStubs()
requireAtlasData()

const { search, loadRecord } = await import(mod('model/AtlasService.js'))
const { buildDetailData } = await import(mod('components/queryUtils.js'))
const { handleQuery } = await import(mod('modules/atlasQuery.js'))

const { check, finish } = checker()

/** 角色条目 → 某子视图的段落标题 */
function titles (gameId, keyword, subView) {
  const entry = search(gameId, keyword).results.find(r => r.pageKey === 'character')
  if (!entry) return []
  const data = buildDetailData(gameId, { ...entry, record: loadRecord(entry.filePath), subView })
  return data.sections.map(s => s.title)
}

/** 走一遍 handleQuery（只关心是否接管；不接管的不会渲染） */
async function query (gameId, keyword) {
  const texts = []
  let image = false
  const e = { msg: `#${keyword}`, reply: async (m) => { typeof m === 'string' ? texts.push(m) : image = true } }
  const ret = await handleQuery(e, gameId, keyword)
  return { ret, text: texts[0] || '', image }
}

console.log('=== ① 语音：原神接管，星铁 / 绝区零放行 ===')
{
  const gi = await query('gi', '胡桃语音')
  check('原神 胡桃语音 出图', gi.ret === true && gi.image, gi.text || String(gi.ret))
  const list = titles('gi', '胡桃', 'voices')
  check('原神语音视图只有语音段', list.length === 1 && list[0] === '语音', list.join(', '))
  for (const [game, keyword] of [['hsr', '流萤语音'], ['zzz', '艾莲语音']]) {
    const result = await query(game, keyword)
    check(`${game} ${keyword} 放行`, result.ret === false && !result.image, result.text || String(result.ret))
  }
}

console.log('\n=== ② 星铁角色故事不接管 ===')
{
  const result = await query('hsr', '流萤故事')
  check('hsr 流萤故事 放行', result.ret === false && !result.image, result.text || String(result.ret))
}

console.log('\n=== ③ 原神故事只出故事 ===')
{
  const list = titles('gi', '胡桃', 'stories')
  check('GI 故事视图有「故事」段', list.includes('故事'), list.join(', '))
  check('GI 故事视图只有故事段（不含语音）', list.length === 1 && !list.includes('语音'), list.join(', '))
}

console.log('\n=== ④ 绝区零故事/资料带伙伴档案 ===')
{
  const story = titles('zzz', '艾莲', 'stories')
  check('ZZZ 故事视图含简介', story.includes('简介'), story.join(', '))
  check('ZZZ 故事视图含信赖等级与他人印象', story.includes('信赖等级') && story.includes('他人印象'), story.join(', '))
  const profile = titles('zzz', '艾莲', 'profile')
  check('ZZZ 资料视图含基础信息与伙伴档案',
    profile.includes('简介') && profile.includes('信赖等级') && profile.includes('技能'), profile.join(', '))
  check('ZZZ 资料视图含影画剧情', profile.includes('影画剧情'), profile.join(', '))
}

console.log('\n=== ⑥ 绝区零影画剧情 ===')
{
  const entry = search('zzz', '艾莲').results.find(r => r.pageKey === 'character')
  const data = buildDetailData('zzz', { ...entry, record: loadRecord(entry.filePath), subView: 'profile' })
  const plot = data.sections.find(s => s.title === '影画剧情')
  check('影画剧情有条目', (plot?.items?.length || 0) > 0, String(plot?.items?.length || 0))
  const text = (plot?.items || []).map(item => item.content).join(' ')
  check('影画剧情没有未清洗标记', !/\{F#|\{M#|\{[A-Z]+#/.test(text))
  check('影画剧情不进影画子视图', !titles('zzz', '艾莲', 'constellations').includes('影画剧情'))
  check('影画剧情不进默认视图', !titles('zzz', '艾莲', null).includes('影画剧情'))

  const fu = search('zzz', '橘福福').results.find(r => r.pageKey === 'character')
  if (fu) {
    const d = buildDetailData('zzz', { ...fu, record: loadRecord(fu.filePath), subView: 'profile' })
    const t = (d.sections.find(s => s.title === '影画剧情')?.items || []).map(item => item.content).join(' ')
    check('性别占位归一成「女／男」', t.includes('小师妹／小师弟'), (t.match(/[^。！？]{0,12}／[^。！？]{0,8}/) || [''])[0])
  } else {
    console.log('  ⏭ 未命中橘福福，跳过性别占位断言')
  }
}

console.log('\n=== ⑤ 其它游戏的资料视图不混入伙伴档案 ===')
{
  const gi = titles('gi', '胡桃', 'profile')
  check('GI 资料视图不含简介/信赖', !gi.includes('简介') && !gi.includes('信赖等级'), gi.join(', '))
  const hsr = titles('hsr', '流萤', 'profile')
  check('HSR 资料视图不含故事段', !hsr.includes('故事'), hsr.join(', '))
}

finish()
