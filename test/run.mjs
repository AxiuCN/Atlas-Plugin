/**
 * 套件运行器：顺序跑 test/ 下全部 <主题>.test.mjs，聚合结果
 *
 * 用法（任意 cwd）：
 *   node test/run.mjs                # 跑全部
 *   node test/run.mjs --filter=cache # 只跑文件名含 cache 的
 *   node test/run.mjs --list         # 只列清单
 *   pnpm test                        # package.json 里的快捷方式
 *
 * 空集合、全部跳过、必测项未运行或断言失败时返回 1。
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { isForkPR } from './_helper.mjs'

process.env.TZ = 'Asia/Shanghai'

const testDir = path.dirname(fileURLToPath(import.meta.url))
/** bot 根目录（app/）：子进程 cwd 用它，框架渲染后端按 cwd 解析 renderers/ 与 temp/ */
const appRoot = path.resolve(testDir, '../..')
const args = process.argv.slice(2)
const filterArg = args.find(a => a.startsWith('--filter='))
const filter = filterArg ? filterArg.slice('--filter='.length) : ''
const listOnly = args.includes('--list')

const files = fs.readdirSync(testDir)
  .filter(f => f.endsWith('.test.mjs'))
  .filter(f => !filter || f.includes(filter))
  .sort()

if (!files.length) {
  console.log(filter ? `没有匹配 --filter=${filter} 的套件` : 'test/ 下没有 *.test.mjs')
  process.exit(1)
}

if (listOnly) {
  for (const f of files) console.log(f)
  process.exit(0)
}

/** 跑一个套件，返回 { file, code, output } */
function runOne (file) {
  return new Promise((resolve) => {
    // cwd 固定为 bot 根：框架渲染后端按 cwd 解析 renderers/ 与 temp/（与生产一致）
    const cp = spawn(process.execPath, [path.join(testDir, file)], { stdio: ['ignore', 'pipe', 'pipe'], cwd: appRoot })
    let output = ''
    cp.stdout.on('data', d => { output += d })
    cp.stderr.on('data', d => { output += d })
    cp.on('close', code => resolve({ file, code, output }))
  })
}

const results = []
for (const file of files) {
  process.stdout.write(`\n===== ${file} =====\n`)
  const r = await runOne(file)
  // 套件自身的输出直接透传（保留 ✅/❌ 明细，便于定位）
  process.stdout.write(r.output)
  const skipped = /⏭ 跳过/.test(r.output)
  const summary = (r.output.match(/结果：通过 (\d+) \/ 失败 (\d+)/) || [])
  results.push({ ...r, skipped, summary: summary[2] !== undefined ? `通过 ${summary[1]} / 失败 ${summary[2]}` : '' })
}

console.log('\n================ 汇总 ================')
let failed = 0
for (const r of results) {
  const state = r.code === 0 ? (r.skipped ? '跳过' : '通过') : '失败'
  if (r.code !== 0) failed++
  console.log(`${state.padEnd(4)} ${r.file.padEnd(30)} ${r.summary || (r.skipped ? '（缺前置）' : `exit=${r.code}`)}`)
}
console.log(`\n共 ${results.length} 个套件：通过 ${results.filter(r => r.code === 0 && !r.skipped).length}｜跳过 ${results.filter(r => r.skipped).length}｜失败 ${failed}`)
const skippedSuites = results.filter(r => r.skipped)
const forkPR = isForkPR()
const requiredMissing = process.env.CI === 'true' && skippedSuites.some(r =>
  !forkPR || !/⏭ 跳过：(图鉴数据未就绪|图鉴数据未初始化|Hesperides 产物缺失)/.test(r.output))
if (requiredMissing) console.error('CI 必需的图鉴数据、样本或浏览器未就绪。')
process.exit(failed || requiredMissing || skippedSuites.length === results.length ? 1 : 0)
