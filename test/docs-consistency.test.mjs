// 文档一致性：套件表、子视图表与 AGENTS 的「易变数字」不脱节
//
// 套件数、子视图数这类数字以前手写在 AGENTS.md / 文档里，每加一个套件要改四五处。
// 现在只保留「表」作为清单，数量以 --list 为准；本套件负责让表与代码自动对账。
import fs from 'node:fs'
import path from 'node:path'
import { mod, pluginRoot, checker, installFrameworkStubs } from './_helper.mjs'

installFrameworkStubs()

const { check, finish } = checker()
const read = (rel) => fs.readFileSync(path.join(pluginRoot, rel), 'utf8')

console.log('=== ① 套件表与实际文件 ===')
{
  const files = fs.readdirSync(path.join(pluginRoot, 'test'))
    .filter((file) => file.endsWith('.test.mjs')).sort()
  const listed = [...read('test/AGENTS.md').matchAll(/^\|\s*`([^`]+\.test\.mjs)`/gm)]
    .map((match) => match[1]).sort()
  const missing = files.filter((file) => !listed.includes(file))
  const extra = listed.filter((file) => !files.includes(file))
  check('test/AGENTS.md 套件表与实际套件一一对应',
    missing.length === 0 && extra.length === 0,
    `未登记：${missing.join(',') || '无'}｜表里多出：${extra.join(',') || '无'}`)
}

console.log('\n=== ② 子视图表与 constants ===')
{
  const { SUFFIX_TO_SUBVIEW } = await import(mod('components/constants.js'))
  const expected = [...new Set(Object.values(SUFFIX_TO_SUBVIEW))].sort()
  const rows = [...read('docs/功能与命令.md').matchAll(/^\|\s*[^|\n]+\|\s*(skills|rates|constellations|profile|stories|voices|materials|variants)\s*\|/gm)]
    .map((match) => match[1])
  const documented = [...new Set(rows)].sort()
  check('docs/功能与命令.md 子视图表与 SUFFIX_TO_SUBVIEW 一致',
    JSON.stringify(documented) === JSON.stringify(expected),
    `文档：${documented.join(',')}｜代码：${expected.join(',')}`)
}

console.log('\n=== ③ AGENTS / 文档不写易变数字 ===')
{
  check('AGENTS.md 不写套件数', !/\d+\s*套件/.test(read('AGENTS.md')))
  check('AGENTS.md 不写子视图数量', !/子视图（\d+\s*种）/.test(read('AGENTS.md')))
  check('test/AGENTS.md 不写模块数', !/\d+\s*个模块/.test(read('test/AGENTS.md')))
  check('docs/测试.md 不写套件数量', !/\d+\s*套件/.test(read('docs/测试.md')))
  check('CONTRIBUTING.md 不写套件数量', !/\d+\s*个套件/.test(read('CONTRIBUTING.md')))
}

finish()
