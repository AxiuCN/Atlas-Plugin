/**
 * CI 数据抓取入口（维护 workflow 的 `data --script` 脚本）
 *
 * 在已安装插件目录里执行，走插件自己的运行期口径（`runtimeChannelIds()`），
 * 与 `#图鉴更新` 同一条链路，避免在 CI 里另写一套频道清单。
 *
 * 顺序：增量抓取 → `--export` 重建索引 → `--verify` 只读体检 → 算内容版本。
 * 任何一步失败都以非 0 退出：维护 workflow 据此**拒绝保存缓存**（旧缓存保持可用）。
 *
 * 产物：
 *   $RUNNER_TEMP/atlas-data-version.json  版本 / 数据目录 / 频道摘要
 *   $RUNNER_TEMP/atlas-data-summary.md    step summary
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { runIncrementalScrape, BACKEND_DIR } from '../model/AtlasUpdater.js'
import { computeVersion } from './data-version.mjs'

// 插件模块用全局 logger（`logger?.warn` 是可选链，但未声明的标识符仍会抛 ReferenceError）
globalThis.logger = {
  info: (...args) => console.log(...args),
  warn: (...args) => console.warn(...args),
  error: (...args) => console.error(...args)
}

const dataDir = path.join(BACKEND_DIR, 'data')
// data 模式下 runner 会把安装副本的数据回写到这个位置（checkout 侧，缓存保存用）
const sourceDataDir = process.env.CI_PLUGIN_SOURCE
  ? path.join(process.env.CI_PLUGIN_SOURCE, 'tool', 'Hesperides', 'Hesperides', 'data')
  : null
const engineCommit = process.env.CI_ENGINE_COMMIT || ''
const restoreKey = process.env.CI_RESTORE_KEY || ''
const outDir = process.env.RUNNER_TEMP || os.tmpdir()

/** 跑引擎 CLI 子命令（stdout/stderr 直接继承） */
function runCli (args) {
  const result = spawnSync(process.execPath, [path.join(BACKEND_DIR, 'src', 'cli.mjs'), ...args], {
    cwd: BACKEND_DIR,
    stdio: 'inherit'
  })
  return result.status === 0
}

/** 写 JSON（目录已存在） */
function writeJson (name, value) {
  fs.writeFileSync(path.join(outDir, name), JSON.stringify(value, null, 2))
}

/** Markdown 摘要 */
function summaryMarkdown (meta) {
  const status = Object.entries(meta.summary.byStatus)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key} ${value}`)
    .join(' / ')
  return [
    '### Atlas 数据缓存',
    '',
    `- 版本：\`${meta.version}\`（schema ${meta.schema}）`,
    `- 引擎：\`${meta.engine ? meta.engine.slice(0, 7) : '未知'}\``,
    `- 恢复：${meta.restored || '无（全量抓取）'}`,
    `- 频道：${meta.summary.total}（${status || '无'}）`,
    `- 记录：${meta.summary.records}`,
    `- 图片：${meta.images.count} 个 / ${(meta.images.bytes / 1024 / 1024).toFixed(1)} MB`,
    ''
  ].join('\n')
}

// 抓取前的版本：有缓存时用来判断「内容有没有变」，没有就记 null
let before = null
if (fs.existsSync(path.join(dataDir, 'index.json'))) {
  before = computeVersion({ dataDir, engineCommit })
  console.log(`[scrape] 恢复数据版本：${before.version}${restoreKey ? `（${restoreKey}）` : ''}`)
} else {
  console.log('[scrape] 没有可复用的数据，按全量抓取')
}

const result = await runIncrementalScrape({
  mode: 'incremental',
  concurrency: 4,
  onLine: line => console.log(`[hesperides] ${line}`)
})
if (!result.ok) {
  console.error(`[scrape] 抓取失败：${result.error || `exit ${result.code}`}`)
  process.exit(1)
}

if (!runCli(['--export'])) {
  console.error('[scrape] --export 失败，拒绝保存缓存')
  process.exit(1)
}
if (!runCli(['--verify'])) {
  console.error('[scrape] --verify 未通过，拒绝保存缓存')
  process.exit(1)
}

// 抓取锁不应进缓存（维护任务本身是单实例，残留锁只会让下轮误判）
fs.rmSync(path.join(dataDir, '_scraping.lock'), { force: true })

const after = computeVersion({ dataDir, engineCommit })
const meta = {
  schema: after.schema,
  engine: after.engine,
  version: after.version,
  previousVersion: before?.version || null,
  restored: restoreKey || null,
  changed: before ? before.version !== after.version : true,
  dataDir,
  sourceDataDir,
  summary: after.summary,
  images: after.images
}
writeJson('atlas-data-version.json', meta)
fs.writeFileSync(path.join(outDir, 'atlas-data-summary.md'), summaryMarkdown(meta))

console.log(`[scrape] 数据版本：${after.version}（${meta.changed ? '有变化' : '无变化'}）`)