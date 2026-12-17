// TRSS 遇到 accept 返回 true 就停止询问后续插件，即便 rule 稍后返回 false。
import fs from 'node:fs'
import path from 'node:path'
import { checker, installFrameworkStubs, mod } from './_helper.mjs'

installFrameworkStubs()
const { atlasShortcut } = await import(mod('apps/atlasShortcut.js'))
const { HESPERIDES_DIR } = await import(mod('model/Hesperides.js'))
const { reloadIndex } = await import(mod('model/AtlasService.js'))
const { check, finish } = checker()
const shortcut = new atlasShortcut()

// 仅替换两份产物的读取，让真实索引构建、补丁合并和查询入口照常运行。
const indexPath = path.join(HESPERIDES_DIR, 'index.json')
const periodsPath = path.join(HESPERIDES_DIR, 'periods.json')
const realRead = fs.readFileSync
const realStat = fs.statSync
let games = {}
let probes = 0
fs.statSync = (file, ...args) => {
  if (file !== indexPath) return realStat(file, ...args)
  probes++
  return { mtimeMs: 1, size: 100 }
}
fs.readFileSync = (file, ...args) => {
  if (file === indexPath) return JSON.stringify({ schemaVersion: 2, games })
  if (file === periodsPath) return JSON.stringify({ schemaVersion: 2, games: {} })
  return realRead(file, ...args)
}

try {
  for (const msg of ['#胡桃', '#图鉴初始化', '#图鉴更新', '#胡桃面板换护摩专武']) {
    check(`${msg} 不抢占`, await shortcut.accept({ msg }) === false)
  }
  check('斜杠转换消息不抢占', await shortcut.accept({
    msg: '#胡桃天赋', message: [{ type: 'text', text: '/胡桃天赋' }]
  }) === false)
  check('未命中快捷入口时不探测索引', probes === 0)

  const queries = [
    ['#胡桃天赋', 'gi'], ['#胡桃图鉴', 'gi'],
    ['*景元行迹', 'hsr'], ['#星铁景元行迹', 'hsr'],
    ['%安比影画', 'zzz'], ['#绝区零安比影画', 'zzz']
  ]
  for (const [msg] of queries) {
    const e = { msg }
    check(`无索引时 ${msg} 允许后续插件执行 accept`, await shortcut.accept(e) === false)
    const rule = shortcut.rule.find(r => new RegExp(r.reg).test(msg))
    check(`无索引时 ${msg} 的规则也放行`, await shortcut[rule.fnc](e) === false)
  }

  // 只装星铁时，原神稀有度补丁会在 map 中补出 gi 键，但没有可搜索的原神记录。
  for (const game of ['hsr', 'gi', 'zzz']) {
    games = { [game]: { sources: { nanoka: { pages: { character: { ids: ['1'] } } } } } }
    reloadIndex()
    for (const [msg, target] of queries) {
      check(`只有 ${game} 索引时 ${msg} ${game === target ? '抢占' : '放行'}`,
        await shortcut.accept({ msg }) === (game === target))
    }
  }
} finally {
  fs.readFileSync = realRead
  fs.statSync = realStat
}
finish()
