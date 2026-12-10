/**
 * 模块加载不依赖子模块的回归
 *
 * 背景：`model/AtlasUpdater.js` 曾在顶层静态 import 子模块的 `registry.mjs`。
 * 全新安装（子模块还没 init）时，整个插件加载直接失败 —— 而「同步子模块」的代码就在那个文件里，
 * 用户连 `#图鉴初始化` 都发不出去（死锁）。这里锁住两条：
 *   ① 生产代码里**不得有**对 `tool/Hesperides` 的静态 import（只允许动态 `import()`）
 *   ② 读子模块的模块本身能在「子模块不可用」时不抛
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { mod, pluginRoot, checker, installFrameworkStubs } from './_helper.mjs'

installFrameworkStubs()

const { check, finish } = checker()

/** 生产代码目录（不含 test / resources / tool） */
const DIRS = ['', 'apps', 'components', 'model', 'modules']

console.log('=== ① 不得静态 import 子模块 ===')
const offenders = []
for (const dir of DIRS) {
  const full = path.join(pluginRoot, dir)
  if (!fs.existsSync(full)) continue
  for (const file of fs.readdirSync(full)) {
    if (!file.endsWith('.js')) continue
    const text = fs.readFileSync(path.join(full, file), 'utf8')
    // 静态 import / export from 才致命；动态 import('...') 在函数体内是允许的
    const staticImport = /^\s*(import|export)\s[^\n]*from\s*['"][^'"]*tool\/Hesperides/m.test(text)
    if (staticImport) offenders.push(`${dir ? dir + '/' : ''}${file}`)
  }
}
check('生产代码没有对子模块的静态 import', offenders.length === 0,
  offenders.length ? `违规：${offenders.join(', ')}` : '')
check('AtlasUpdater 用动态 import 读 registry',
  /await import\(\s*['"][^'"]*sources\/registry\.mjs['"]\s*\)/.test(
    fs.readFileSync(path.join(pluginRoot, 'model', 'AtlasUpdater.js'), 'utf8')))

console.log('\n=== ② 子模块不可用时也不抛 ===')
// 直接加载读子模块的模块：即便子模块缺失，import 本身也不该失败
for (const file of ['model/AtlasUpdater.js', 'model/startup.js', 'model/Submodules.js', 'model/LegacyCleanup.js']) {
  let ok = true
  let message = ''
  try {
    await import(mod(file) + '?probe=' + Date.now())
  } catch (err) {
    ok = false
    message = err.message
  }
  check(`${file} 可加载`, ok, message)
}

console.log('\n=== ③ 频道表可用时按运行时口径 ===')
const updater = await import(mod('model/AtlasUpdater.js'))
if (fs.existsSync(path.join(pluginRoot, 'tool/Hesperides/Hesperides/src/sources/registry.mjs'))) {
  const ids = await updater.runtimeChannelIds()
  check('运行时频道非空', ids.length > 0, `${ids.length} 个`)
  const ALIOTH_ENDGAME = ['alioth:gi:abyss', 'alioth:gi:theater', 'alioth:gi:stygian',
    'alioth:hsr:chaos', 'alioth:hsr:fiction', 'alioth:hsr:as', 'alioth:hsr:arbitration']
  check('只含 nanoka、玉璃终局、前瞻源与口径辅助页（不含玉璃非终局页）',
    ids.every((id) => id.startsWith('nanoka:') || ALIOTH_ENDGAME.includes(id) || updater.PREVIEW_CHANNEL_IDS.includes(id) || updater.UTILITY_CHANNEL_IDS.includes(id)))
  check('停抓 nanoka 的 gi 深渊/危战（挑战页固定读玉璃，无消费路径）',
    !ids.includes('nanoka:gi:tower') && !ids.includes('nanoka:gi:leyline'))
  check('保留 nanoka gi 剧诗（miao-plugin 消费）', ids.includes('nanoka:gi:rolecombat'))
  check('前瞻源三页都在范围内',
    updater.PREVIEW_CHANNEL_IDS.every((id) => ids.includes(id)), updater.PREVIEW_CHANNEL_IDS.join(', '))
  // 危战期名要靠月亮网期表兜底（玉璃期无名字、强度研究院只覆盖 6.7 以后）：不在抓取范围里就补不出来
  check('口径辅助页都在范围内（危战期名依赖月亮网期表）',
    updater.UTILITY_CHANNEL_IDS.includes('lunaris:gi:leyline') && ids.includes('lunaris:gi:leyline'),
    updater.UTILITY_CHANNEL_IDS.join(', '))
  check('玉璃七页终局全在范围内', ALIOTH_ENDGAME.every((id) => ids.includes(id)))
  const gi = await updater.runtimeChannelIds(['gi'])
  check('按游戏过滤生效', gi.length > 0 && gi.every((id) => id.includes(':gi:')), `${gi.length} 个 gi 频道`)
  const diff = await updater.diffChannelIds()
  check('diff 频道只取 page=diff', diff.every((id) => id.endsWith(':diff')), diff.join(', '))
} else {
  console.log('  ⏭ 子模块未初始化，跳过频道表断言')
}

console.log('\n=== ④ 频道表不可用时的兜底口径 ===')
{
  // 用合成清单覆盖各类「不该抓」的频道：停抓页、玉璃非终局页、TextMap、未登记源
  const dirty = [
    { id: 'nanoka:gi:character', source: 'nanoka' },
    { id: 'nanoka:gi:tower', source: 'nanoka' },
    { id: 'nanoka:gi:leyline', source: 'nanoka' },
    { id: 'alioth:gi:abyss', source: 'alioth' },
    { id: 'alioth:gi:weapon', source: 'alioth' },
    { id: 'alioth:textmap:gi', source: 'alioth' },
    { id: 'lunaris:gi:leyline', source: 'lunaris' },
    { id: 'gensri:gi:character', source: 'gensri' }
  ]
  const picked = updater.pickRuntimeChannels(dirty, updater.RUNTIME_ALIOTH_ENDGAME_IDS).map((channel) => channel.id)
  check('兜底口径保留 nanoka、玉璃终局与口径辅助页',
    picked.includes('nanoka:gi:character') && picked.includes('alioth:gi:abyss') && picked.includes('lunaris:gi:leyline'),
    picked.join(', '))
  check('兜底口径剔除停抓页、玉璃非终局页、TextMap 与未登记源',
    !picked.includes('nanoka:gi:tower') && !picked.includes('nanoka:gi:leyline') &&
    !picked.includes('alioth:gi:weapon') && !picked.includes('alioth:textmap:gi') &&
    !picked.includes('gensri:gi:character'), picked.join(', '))

  // 兜底常量与引擎声明必须一致：引擎新增终局页而这里没跟，断网兜底时就会漏抓
  const registryPath = path.join(pluginRoot, 'tool/Hesperides/Hesperides/src/sources/registry.mjs')
  if (fs.existsSync(registryPath)) {
    const registry = await import(pathToFileURL(registryPath).href)
    const aliothEndgame = (registry.ENDGAME_CHANNEL_IDS || []).filter((id) => id.startsWith('alioth:'))
    check('兜底终局白名单与引擎声明一致',
      JSON.stringify([...aliothEndgame].sort()) === JSON.stringify([...updater.RUNTIME_ALIOTH_ENDGAME_IDS].sort()),
      updater.RUNTIME_ALIOTH_ENDGAME_IDS.join(', '))

    // 引擎每日监控（validate-sources --scope runtime）必须与运行期口径一致：改一边就转红
    const monitorPath = path.join(pluginRoot, 'tool/Hesperides/Hesperides/tools/validate-sources.mjs')
    if (fs.existsSync(monitorPath)) {
      const monitor = await import(pathToFileURL(monitorPath).href)
      if (typeof monitor.pickRuntimeChannels === 'function') {
        const monitorIds = monitor.pickRuntimeChannels(registry.ALL_CHANNELS, registry.ENDGAME_CHANNEL_IDS)
          .map((channel) => channel.id).sort()
        const runtimeIds = [...(await updater.runtimeChannelIds())].sort()
        check('引擎监控 runtime 档与运行期口径一致',
          JSON.stringify(monitorIds) === JSON.stringify(runtimeIds),
          `监控 ${monitorIds.length} / 运行期 ${runtimeIds.length}`)
      }
    }
  } else {
    console.log('  ⏭ 子模块未初始化，跳过兜底常量对账')
  }

  // registry 缺失的分支没法在这里真正执行（要临时挪走子模块），只能钉住接线
  check('runtimeChannels 的兜底走 channelsFromManifest',
    /return channelsFromManifest\(readManifest\(\)\)/.test(fs.readFileSync(path.join(pluginRoot, 'model/AtlasUpdater.js'), 'utf8')))

  // 真实产物：整份 manifest 经兜底口径后不能把不该抓的频道带进来
  const manifestPath = path.join(pluginRoot, 'tool/Hesperides/Hesperides/data/manifest.json')
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    const fromManifest = updater.channelsFromManifest(manifest).map((channel) => channel.id)
    const forbidden = ['nanoka:gi:tower', 'nanoka:gi:leyline', 'alioth:gi:weapon',
      'alioth:textmap:gi', 'lunaris:gi:character', 'gensri:gi:character']
    const leaked = forbidden.filter((id) => fromManifest.includes(id))
    check('真实 manifest 经兜底口径后不含停抓 / 非终局 / TextMap 频道', leaked.length === 0, leaked.join(', '))
    check('真实 manifest 兜底结果非空且不超过全量',
      fromManifest.length > 0 && fromManifest.length <= Object.keys(manifest.channels || {}).length,
      `${fromManifest.length} / ${Object.keys(manifest.channels || {}).length}`)
  } else {
    console.log('  ⏭ 没有产物 manifest，跳过真实清单断言')
  }
}

finish()