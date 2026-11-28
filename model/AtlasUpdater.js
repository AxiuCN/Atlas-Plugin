/**
 * 图鉴数据更新：驱动 Hesperides 采集，管理抓取锁与版本检查
 *
 * **抓取范围（运行时口径）**：nanoka 的全部页 + 玉璃（alioth）的终局频道。
 * 不是为了省流量才这么定——插件的内容页（角色/武器/圣遗物/怪物/物品…）按 nanoka 字段写，
 * 玉璃只在终局提供更完整的期与条目；玉璃的非终局页与 nanoka 同名（`weapon`/`monster`/`item`），
 * 既用不上也是重活。
 *
 * 本模块只做「什么时候抓、抓哪些、失败怎么办、状态怎么读」；
 * 「怎么抓」全部在 Hesperides（`tool/Hesperides/Hesperides`），用其 CLI 执行。
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { syncSubmodules, submoduleCommit } from './Submodules.js'
import { getPluginConfig } from '../components/config.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const pluginRoot = path.resolve(__dirname, '..')

/** Hesperides 子模块根目录 */
export const BACKEND_DIR = path.join(pluginRoot, 'tool', 'Hesperides', 'Hesperides')
/** 产物目录（index.json / periods.json / records / imagerefs / images） */
const DATA_DIR = path.join(BACKEND_DIR, 'data')
/** CLI 入口 */
const CLI_PATH = path.join(BACKEND_DIR, 'src', 'cli.mjs')
/** 抓取锁（产物目录内，已 gitignore） */
const LOCK_FILE = path.join(DATA_DIR, '_scraping.lock')

/** 抓取冷却（两次抓取的最小间隔，防抖） */
const SCRAPE_COOLDOWN = 5 * 60 * 1000
/** 单次抓取超时 */
const SCRAPE_TIMEOUT_MS = 2 * 60 * 60 * 1000
/** 锁的过期时间（超时时间 + 余量） */
const LOCK_TTL_MS = SCRAPE_TIMEOUT_MS + 30 * 60 * 1000
/** 版本检查超时 */
const VERSION_CHECK_TIMEOUT_MS = 30 * 1000
/** 子进程输出上限（防止把整份日志读进内存） */
const OUTPUT_LIMIT = 8 * 1024 * 1024
/** nanoka 上游 manifest（版本与「本版本新增」都在这里） */
const NANOKA_MANIFEST_URL = 'https://static.nanoka.cc/manifest.json'
/** 三游戏 */
const GAMES = ['gi', 'hsr', 'zzz']

/** 停抓的频道（gi 深渊/危战：挑战页固定读玉璃，这两页没有消费路径） */
export const RUNTIME_SKIP_IDS = new Set(['nanoka:gi:tower', 'nanoka:gi:leyline'])

/**
 * 运行期口径的玉璃终局频道
 *
 * 只在引擎频道表不可用时兜底（那时拿不到 `ENDGAME_CHANNEL_IDS`）。权威来源仍是引擎，
 * 引擎新增终局频道时要同步这里 —— `submodule-independence` 套件会比对两套口径。
 */
export const RUNTIME_ALIOTH_ENDGAME_IDS = [
  'alioth:gi:abyss', 'alioth:gi:theater', 'alioth:gi:stygian',
  'alioth:hsr:chaos', 'alioth:hsr:fiction', 'alioth:hsr:as', 'alioth:hsr:arbitration'
]

/** 前瞻源频道：提供比玉璃多一期的内容（月亮网深渊/剧诗、强度研究院危战） */
export const PREVIEW_CHANNEL_IDS = ['lunaris:gi:tower', 'lunaris:gi:rolecombat', 'gensri:gi:stygian']

/**
 * 口径依赖的辅助页：不参与内容索引，只为补字段
 * - `alioth:gi:grow-curves`：剧诗「幕内血量」要用玉璃自己的成长曲线表（单文件，很小）
 * - `lunaris:gi:leyline`：危战期名兜底 —— 玉璃的 stygian 期没有名字，强度研究院只覆盖 6.7 以后，
 *   5.7~6.4 的期名只在月亮网的期表里（`model/HesperidesPreview.js` 的 `buildLeylineNames`）
 */
export const UTILITY_CHANNEL_IDS = ['alioth:gi:grow-curves', 'lunaris:gi:leyline']

/* ============================================================
 *  抓取范围
 * ============================================================ */

/**
 * 读子模块的频道表（**必须懒加载**）
 *
 * 不能在模块顶层静态 import：子模块可能还没初始化（全新安装），静态 import 会让**整个插件加载失败**，
 * 而「同步子模块」的代码本身就在本文件里 —— 那样就死锁了，用户连 `#图鉴初始化` 都发不出去。
 * @returns {Promise<{channels: object[], endgameIds: string[]}>} 不可用时返回空表
 */
async function loadChannelTable () {
  try {
    const mod = await import('../tool/Hesperides/Hesperides/src/sources/registry.mjs')
    return {
      channels: Array.isArray(mod.ALL_CHANNELS) ? mod.ALL_CHANNELS : [],
      endgameIds: Array.isArray(mod.ENDGAME_CHANNEL_IDS) ? mod.ENDGAME_CHANNEL_IDS : []
    }
  } catch (err) {
    logger?.warn(`[Atlas] 子模块频道表未就绪（${err?.message || err}），改用产物里的频道清单`)
    return { channels: [], endgameIds: [] }
  }
}

/**
 * 按运行期口径过滤频道：nanoka 全部频道（gi 深渊/危战除外）+ 玉璃终局 + 前瞻源 + 口径辅助页
 *
 * - `nanoka:gi:tower` / `nanoka:gi:leyline` 停抓：gi 挑战页固定读玉璃（`CHALLENGE_PAGE_MAP`），
 *   这两页没有消费路径；月名与日期同源错位，留着只会让人误以为有超前数据。
 * - 保留 `nanoka:gi:rolecombat`：miao-plugin 的剧诗练度统计直接读它的 manifest 与记录。
 * - 前瞻源：月亮网（深渊/剧诗）、强度研究院（危战）提供「比玉璃多一期」的内容，见 `model/HesperidesPreview.js`。
 * - 口径辅助页：成长曲线（剧诗幕内血量）、月亮网危战期表（5.7~6.4 期名兜底）。
 * @param {object[]} channels
 * @param {string[]} endgameIds - 引擎声明的终局频道 id
 * @returns {object[]}
 */
export function pickRuntimeChannels (channels, endgameIds) {
  return (Array.isArray(channels) ? channels : []).filter((channel) => {
    if (!channel?.id || RUNTIME_SKIP_IDS.has(channel.id)) return false
    if (channel.source === 'nanoka') return true
    if (channel.source === 'alioth' && (endgameIds || []).includes(channel.id)) return true
    return PREVIEW_CHANNEL_IDS.includes(channel.id) || UTILITY_CHANNEL_IDS.includes(channel.id)
  })
}

/**
 * 频道表不可用时的兜底：拿产物 manifest 的频道清单，按**同一口径**过滤
 *
 * 不能原样返回 —— manifest 里既有 `--all` 抓过的玉璃非终局页与 TextMap（gi 一份就 130+ MB），
 * 也有本插件停抓的 nanoka gi 深渊/危战，整份交给 CLI 等于把两条口径一起绕过。
 * @param {{channels?: object}} manifest
 * @returns {object[]}
 */
export function channelsFromManifest (manifest) {
  const channels = Object.entries(manifest?.channels || {}).map(([id, entry]) => ({ id, ...entry }))
  return pickRuntimeChannels(channels, RUNTIME_ALIOTH_ENDGAME_IDS)
}

/**
 * 运行期频道（来源两级：引擎 registry 权威 → 产物 manifest 兜底，两条路径同一口径）
 * @returns {Promise<object[]>}
 */
async function runtimeChannels () {
  const { channels, endgameIds } = await loadChannelTable()
  if (channels.length) return pickRuntimeChannels(channels, endgameIds)
  return channelsFromManifest(readManifest())
}

/**
 * 运行时抓取的频道 id
 * @param {string[]} [games]
 * @returns {Promise<string[]>}
 */
export async function runtimeChannelIds (games = GAMES) {
  const channels = await runtimeChannels()
  return channels.filter((channel) => games.includes(channel.game)).map((channel) => channel.id)
}

/**
 * 版本差异频道 id（`nanoka/<game>/diff`）
 * @param {string[]} [games]
 * @returns {Promise<string[]>}
 */
export async function diffChannelIds (games = GAMES) {
  const channels = await runtimeChannels()
  return channels.filter((channel) => channel.page === 'diff' && games.includes(channel.game)).map((channel) => channel.id)
}

/* ============================================================
 *  抓取锁
 * ============================================================ */

/** 进程是否还活着 */
function isProcessAlive (pid) {
  if (!Number.isFinite(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    return err.code === 'EPERM'
  }
}

/** 读锁文件 */
function readLock () {
  try {
    return JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8'))
  } catch {
    return null
  }
}

/**
 * 清理残留锁（pid 已死或超过 TTL）
 * @returns {boolean} 是否清理过
 */
function cleanupStaleLock () {
  const data = readLock()
  if (!data) {
    if (fs.existsSync(LOCK_FILE)) {
      try { fs.unlinkSync(LOCK_FILE) } catch { /* ignore */ }
      return true
    }
    return false
  }
  // time 兼容毫秒数与 ISO 字符串（套件与手工排查两种写法都可能出现）
  const written = typeof data.time === 'number' ? data.time : (Date.parse(data.time) || 0)
  const stale = !isProcessAlive(Number(data.pid)) || Date.now() - written > LOCK_TTL_MS
  if (!stale) return false
  try { fs.unlinkSync(LOCK_FILE) } catch { /* ignore */ }
  return true
}

/**
 * 原子创建抓取锁（`wx`，并发下只有一个能成功）
 * @returns {boolean}
 */
function acquireLock () {
  cleanupStaleLock()
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true })
    const fd = fs.openSync(LOCK_FILE, 'wx')
    fs.writeSync(fd, JSON.stringify({ pid: process.pid, time: Date.now() }))
    fs.closeSync(fd)
    return true
  } catch {
    return false
  }
}

/** 释放锁 */
function releaseLock () {
  try { fs.unlinkSync(LOCK_FILE) } catch { /* ignore */ }
}

/** 当前是否有抓取在跑 */
export function isScraping () {
  const data = readLock()
  if (!data) return false
  // time 兼容毫秒数与 ISO 字符串（与 cleanupStaleLock 同一口径；只认数字会让 ISO 锁恒判「没在跑」）
  const written = typeof data.time === 'number' ? data.time : (Date.parse(data.time) || 0)
  return isProcessAlive(Number(data.pid)) && Date.now() - written <= LOCK_TTL_MS
}

/* ============================================================
 *  子进程
 * ============================================================ */

/**
 * 运行 Hesperides CLI
 * @param {string[]} args
 * @param {object} [options]
 * @param {number} [options.timeoutMs]
 * @param {Function} [options.onLine] - 每行输出回调（用于日志/进度）
 * @returns {Promise<{ok: boolean, code: number|null, stdout: string, stderr: string, error?: string, timedOut?: boolean}>}
 */
function runCli (args, options = {}) {
  const { timeoutMs = SCRAPE_TIMEOUT_MS, onLine } = options
  return new Promise((resolve) => {
    if (!fs.existsSync(CLI_PATH)) {
      resolve({ ok: false, code: null, stdout: '', stderr: '', error: `Hesperides CLI 不存在：${CLI_PATH}` })
      return
    }
    const child = spawn(process.execPath, [CLI_PATH, ...args], {
      cwd: BACKEND_DIR,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })

    let stdout = ''
    let stderr = ''
    let timedOut = false
    let settled = false

    const append = (target, chunk) => {
      const text = chunk.toString()
      if (target === 'out') {
        if (stdout.length < OUTPUT_LIMIT) stdout += text
      } else if (stderr.length < OUTPUT_LIMIT) {
        stderr += text
      }
      if (!onLine) return
      for (const line of text.split(/\r?\n/)) {
        const trimmed = line.trim()
        if (trimmed) onLine(trimmed)
      }
    }

    child.stdout?.on('data', (chunk) => append('out', chunk))
    child.stderr?.on('data', (chunk) => append('err', chunk))

    const timer = setTimeout(() => {
      timedOut = true
      killTree(child.pid)
    }, timeoutMs)

    const finish = (code, error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ ok: code === 0 && !timedOut, code, stdout, stderr, error: error || (timedOut ? `超时（${Math.round(timeoutMs / 1000)}s）` : ''), timedOut })
    }

    child.on('error', (err) => finish(null, err.message))
    child.on('close', (code) => finish(code))
  })
}

/** 结束整个进程树（Windows 需要 taskkill，否则只杀父进程） */
function killTree (pid) {
  if (!pid) return
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
    } else {
      process.kill(-pid, 'SIGKILL')
    }
  } catch {
    try { process.kill(pid, 'SIGKILL') } catch { /* ignore */ }
  }
}

/* ============================================================
 *  抓取
 * ============================================================ */

/**
 * 是否在抓取后清理图片重复（默认开启）
 *
 * 默认开是因为「不清理也不影响功能」——用户不会为了省 150 MB 主动去跑 CLI 命令，
 * 所以必须让默认行为是对的。清理只删同资源的多余格式并修正引用，无重复时引擎内部短路。
 * @returns {boolean}
 */
function imagePruneEnabled () {
  try {
    const cfg = getPluginConfig()
    if (cfg?.imagePrune?.enabled === false) return false
  } catch {
    // 配置读取失败按开启处理（默认值）
  }
  return true
}

/**
 * 组装抓取参数
 * @param {object} options
 * @param {'full'|'incremental'} [options.mode]
 * @param {string[]} [options.games]
 * @param {number} [options.concurrency]
 * @param {boolean} [options.pruneImages] - 是否在抓完后清理同资源多格式重复（默认按配置）
 * @returns {string[]}
 */
async function scrapeArgs ({ mode = 'incremental', games = GAMES, concurrency = 4, pruneImages } = {}) {
  const shouldPrune = pruneImages === undefined ? imagePruneEnabled() : pruneImages !== false
  const channels = await runtimeChannelIds(games)
  const args = [
    '--channels', channels.join(','),
    '--mode', mode === 'full' ? 'full' : 'incremental',
    '--with-details',
    '--images',
    '--concurrency', String(concurrency)
  ]
  // 抓完顺带清理同资源多格式重复（复用本轮抓图的扫描结果，无重复时引擎内部短路）。
  // 只删多余格式并同步修正引用，不影响已抓数据；可用 config.yaml → imagePrune.enabled 关掉。
  if (shouldPrune) args.push('--prune-images', '--yes')
  return args
}

/**
 * 同步抓取（调用方自己处理锁）
 * @param {object} [options]
 * @returns {Promise<{ok: boolean, mode: string, code: number|null, error?: string, timedOut?: boolean}>}
 */
export async function runScrape (options = {}) {
  const { mode = 'full', timeoutMs = SCRAPE_TIMEOUT_MS, onLine } = options
  const result = await runCli(await scrapeArgs({ mode, games: options.games, concurrency: options.concurrency }), { timeoutMs, onLine })
  return { ok: result.ok, mode, code: result.code, error: result.error, timedOut: result.timedOut }
}

/**
 * 增量抓取（调用方自己处理锁）
 * @param {object} [options]
 * @returns {Promise<{ok: boolean, mode: string, code: number|null, error?: string, timedOut?: boolean}>}
 */
export async function runIncrementalScrape (options = {}) {
  return runScrape({ ...options, mode: 'incremental' })
}

/**
 * 后台抓取（带锁；已有抓取在跑时直接拒绝）
 * @param {object} [options]
 * @param {'full'|'incremental'} [options.mode]
 * @param {number} [options.timeoutMs]
 * @param {string[]} [options.games]
 * @param {Function} [options.onLine]
 * @returns {Promise<{ok: boolean, mode: string, error?: string, code?: number|null}>}
 */
export async function runScrapeAsync (options = {}) {
  const { mode = 'full', timeoutMs = SCRAPE_TIMEOUT_MS, games = GAMES, onLine } = options
  if (!acquireLock()) {
    // 锁被活进程占着不是失败：调用方据此回「已有任务在跑」，不要走失败通报
    const busy = isScraping()
    return { ok: false, mode, busy, error: busy ? '已有抓取任务在运行' : '无法创建抓取锁' }
  }
  try {
    const result = await runCli(await scrapeArgs({ mode, games }), { timeoutMs, onLine })
    return { ok: result.ok, mode, code: result.code, error: result.error, timedOut: result.timedOut }
  } finally {
    releaseLock()
  }
}

/**
 * 后台增量抓取
 * @param {object} [options]
 * @returns {Promise<{ok: boolean, mode: string, error?: string}>}
 */
export async function runIncrementalScrapeAsync (options = {}) {
  return runScrapeAsync({ ...options, mode: 'incremental' })
}

/**
 * 抓版本差异（`nanoka/<game>/diff`），失败只告警
 * @param {string[]} [games]
 * @returns {Promise<{ok: boolean, error?: string}>}
 */
export async function runDiffScrape (games = GAMES) {
  const channels = await diffChannelIds(games)
  if (!channels.length) return { ok: true }
  if (isScraping()) return { ok: false, busy: true, error: '已有抓取任务在运行' }
  if (!acquireLock()) return { ok: false, busy: isScraping(), error: '无法创建抓取锁' }
  try {
    const result = await runCli(['--channels', channels.join(','), '--mode', 'incremental'], { timeoutMs: 5 * 60 * 1000 })
    if (!result.ok) logger?.warn(`[Atlas][Updater] 版本差异抓取失败：${result.error || result.code}`)
    return { ok: result.ok, error: result.error }
  } finally {
    releaseLock()
  }
}

/* ============================================================
 *  版本
 * ============================================================ */

/** 读本地 manifest 的频道片段 */
function readManifest () {
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'manifest.json'), 'utf8'))
  } catch {
    return { channels: {} }
  }
}

/**
 * 本地版本（每个游戏取 nanoka `character` 频道的版本）
 * @returns {{ready: boolean, versions: object}}
 */
export function readLocalVersions () {
  const manifest = readManifest()
  const versions = {}
  let ready = true
  for (const game of GAMES) {
    const entry = Object.values(manifest.channels || {}).find(
      (channel) => channel.source === 'nanoka' && channel.game === game && channel.page === 'character'
    )
    versions[game] = { latest: entry?.version || '', records: entry?.records || 0 }
    if (!entry?.version) ready = false
  }
  return { ready, versions }
}

/**
 * 远端版本（nanoka 根 manifest）
 * @param {string[]} [games]
 * @returns {Promise<{ok: boolean, versions?: object, reason?: string}>}
 */
export async function checkRemoteVersions (games = GAMES) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), VERSION_CHECK_TIMEOUT_MS)
  try {
    const res = await fetch(NANOKA_MANIFEST_URL, { signal: controller.signal })
    if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` }
    const data = await res.json()
    const versions = {}
    for (const game of games) {
      versions[game] = { latest: data?.[game]?.latest || '', live: data?.[game]?.live || '' }
    }
    return { ok: true, versions }
  } catch (err) {
    return { ok: false, reason: err?.name === 'AbortError' ? '请求超时' : String(err?.message || err) }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * 比较本地与远端版本
 * @param {object} local - readLocalVersions().versions
 * @param {object} remote - checkRemoteVersions().versions
 * @returns {{changed: boolean, changes: Array<{game: string, local: object, remote: object}>}}
 */
export function compareAtlasVersions (local = {}, remote = {}) {
  const changes = []
  for (const game of Object.keys(remote)) {
    const localVer = local?.[game]?.latest || ''
    const remoteVer = remote?.[game]?.latest || ''
    if (!remoteVer) continue
    if (localVer !== remoteVer) changes.push({ game, local: local[game] || {}, remote: remote[game] })
  }
  return { changed: changes.length > 0, changes }
}

/* ============================================================
 *  状态
 * ============================================================ */

/**
 * 读产物里的索引
 * @returns {object|null}
 */
function readIndex () {
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'index.json'), 'utf8'))
  } catch {
    return null
  }
}

/** 状态页数据库的固定顺序（索引里还可能出现过别的源，按字母排在后面） */
const STATUS_SOURCE_ORDER = ['nanoka', 'alioth', 'lunaris', 'gensri']

/**
 * 数据状态（供 `#图鉴状态` 与更新通知使用）
 *
 * - `images`：按引用状态统计，`missing` = 总数 − 已下载 − 占位图（既没文件也不是占位图，即抓取失败/未抓）；
 * - `databases`：按源汇总页数、条目数、最近抓取时间与异常频道数（源 id 与引擎通道表一致）；
 * - `engine`：产物自身的元信息（schema 版本、索引生成时间）+ 当前是否正在抓取。
 * @returns {{games: object, images: {total: number, downloaded: number, placeholder: number, missing: number},
 *   pages: number, databases: object[], engine: object, initialized: boolean, fetchedAt: string}}
 */
export function getDataStatus () {
  const index = readIndex()
  const games = {}
  const databases = new Map()
  let pages = 0
  for (const game of GAMES) {
    const sourcesOfGame = index?.games?.[game]?.sources || {}
    const pagesOfGame = sourcesOfGame.nanoka?.pages || {}
    let recordCount = 0
    for (const value of Object.values(pagesOfGame)) {
      recordCount += value?.records || 0
      pages += 1
    }
    for (const [source, group] of Object.entries(sourcesOfGame)) {
      const stat = databases.get(source) || { id: source, pages: 0, records: 0, fetchedAt: '', failed: 0 }
      for (const value of Object.values(group?.pages || {})) {
        stat.pages += 1
        stat.records += value?.records || 0
      }
      databases.set(source, stat)
    }
    // 抓取状态挂在频道上（键为 `<source>:<game>:<page>`），汇进对应源。
    // 只有 `failed` 算异常：`skipped`（304 / 内容未变）与 `absent`（上游 404）、`unverified`（暂不抓）
    // 都是正常状态，增量更新后大部分频道本来就是 skipped，算进来会天天报警
    for (const channel of Object.values(index?.games?.[game]?.channels || {})) {
      const stat = databases.get(channel?.source)
      if (!stat) continue
      if (channel?.status === 'failed') stat.failed += 1
      if (channel?.fetchedAt && channel.fetchedAt > stat.fetchedAt) stat.fetchedAt = channel.fetchedAt
    }
    games[game] = {
      name: { gi: '原神', hsr: '星铁', zzz: '绝区零' }[game],
      version: Object.values(index?.games?.[game]?.channels || {}).find((channel) => channel.page === 'character')?.version || '',
      recordCount
    }
  }

  // 图片小计：读一页一份的引用文件（几十个文件，按需统计）
  let total = 0
  let downloaded = 0
  let placeholder = 0
  try {
    for (const game of fs.readdirSync(path.join(DATA_DIR, 'imagerefs'))) {
      const gameDir = path.join(DATA_DIR, 'imagerefs', game)
      for (const source of fs.readdirSync(gameDir)) {
        const sourceDir = path.join(gameDir, source)
        for (const file of fs.readdirSync(sourceDir)) {
          if (!file.endsWith('.json')) continue
          const data = JSON.parse(fs.readFileSync(path.join(sourceDir, file), 'utf8'))
          for (const list of Object.values(data.records || {})) {
            for (const ref of list) {
              total += 1
              // 占位图是「上游没这张图」时落盘的替代图；有本地文件（含 fallback 借图）都算已下载
              if (ref.placeholder || ref.status === 'placeholder') placeholder += 1
              else if (ref.localPath) downloaded += 1
            }
          }
        }
      }
    }
  } catch {
    // 还没有图片产物
  }
  // 状态页需要：是否已初始化 + 最近一次抓取时间（取各频道 fetchedAt 的最大值）
  let fetchedAt = ''
  for (const game of Object.values(index?.games || {})) {
    for (const channel of Object.values(game?.channels || {})) {
      if (channel.fetchedAt && channel.fetchedAt > fetchedAt) fetchedAt = channel.fetchedAt
    }
  }
  const ordered = [...databases.values()].sort((a, b) => {
    const left = STATUS_SOURCE_ORDER.indexOf(a.id)
    const right = STATUS_SOURCE_ORDER.indexOf(b.id)
    return (left < 0 ? STATUS_SOURCE_ORDER.length : left) - (right < 0 ? STATUS_SOURCE_ORDER.length : right) ||
      String(a.id).localeCompare(String(b.id))
  })
  return {
    games,
    images: { total, downloaded, placeholder, missing: Math.max(0, total - downloaded - placeholder) },
    pages,
    databases: ordered,
    engine: {
      schemaVersion: Number(index?.schemaVersion) || 0,
      generatedAt: index?.generatedAt || '',
      scraping: isScraping()
    },
    initialized: isInitialized(),
    fetchedAt
  }
}

/**
 * 产物是否已初始化（`index.json` 存在）
 * @returns {boolean}
 */
export function isInitialized () {
  return fs.existsSync(path.join(DATA_DIR, 'index.json'))
}

/**
 * 还缺哪些游戏的核心数据（该游戏 nanoka 角色页一条记录都没有）
 *
 * 「有数据可用」与「整份数据完整」是两码事：抓完之后用它区分「缺几条」和「缺一整个游戏」。
 * @param {object|null} [index] - 索引对象；缺省读产物（回归可直接注入合成索引）
 * @returns {string[]} 缺数据的 gameId 列表
 */
export function missingGames (index = readIndex()) {
  return GAMES.filter((game) => !((index?.games?.[game]?.sources?.nanoka?.pages?.character?.records || 0) > 0))
}

/**
 * 数据是否完整（三游戏都有 nanoka 角色页）
 * @returns {boolean}
 */
export function isDataIntact () {
  return missingGames().length === 0
}

/* ============================================================
 *  更新编排
 * ============================================================ */

/** 简单休眠 */
function sleep (ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * 检查并更新：版本比对 → 增量抓取（失败可重试 / 降级全量）
 * @param {object} [options]
 * @param {string[]} [options.games]
 * @param {number} [options.retries]
 * @param {number} [options.retryDelayMs]
 * @param {boolean} [options.fallbackToFull]
 * @param {number} [options.timeoutMs]
 * @param {Function} [options.onLine]
 * @returns {Promise<{ok: boolean, skipped?: boolean, mode?: string, error?: string, reason?: string, check?: object}>}
 */
export async function checkAndUpdate (options = {}) {
  const {
    games = GAMES,
    retries = 1,
    retryDelayMs = 30000,
    fallbackToFull = true,
    timeoutMs = SCRAPE_TIMEOUT_MS,
    onLine
  } = options

  // 已有任务在跑：立即返回，不重试也不降级——重试只会白等，降级全量更会去抢同一把锁
  if (isScraping()) return { ok: false, busy: true, error: '已有抓取任务在运行' }

  const local = readLocalVersions()
  const remote = await checkRemoteVersions(games)
  if (!remote.ok) return { ok: false, reason: remote.reason }
  const diff = compareAtlasVersions(local.versions, remote.versions)
  if (!diff.changed) return { ok: true, skipped: true, check: { diff } }

  let result = await runScrapeAsync({ mode: 'incremental', games, timeoutMs, onLine })
  // 锁被占用 / 锁建不出来都不是「这次抓失败」：重试只会白等，降级全量还会去抢同一把锁
  const lockBlocked = (ret) => Boolean(ret?.busy) || /抓取锁/.test(String(ret?.error || ''))
  for (let attempt = 0; !result.ok && !lockBlocked(result) && attempt < retries; attempt++) {
    logger?.warn(`[Atlas][Updater] 增量抓取失败（${result.error || result.code}），${Math.round(retryDelayMs / 1000)}s 后重试`)
    await sleep(retryDelayMs)
    result = await runScrapeAsync({ mode: 'incremental', games, timeoutMs, onLine })
  }
  let mode = result.mode
  if (!result.ok && !lockBlocked(result) && fallbackToFull) {
    logger?.warn('[Atlas][Updater] 增量失败，降级全量')
    result = await runScrapeAsync({ mode: 'full', games, timeoutMs, onLine })
    mode = result.ok ? 'full_fallback' : result.mode
  }

  return { ok: result.ok, busy: result.busy, mode, error: result.error, check: { diff } }
}

/**
 * 补抓「本地缺数据」的游戏（全量）
 * @param {string[]} [games]
 * @returns {Promise<{ok: boolean, missing: string[], error?: string}>}
 */
export async function repairMissingGames (games = GAMES) {
  const index = readIndex()
  const missing = games.filter((game) => (index?.games?.[game]?.sources?.nanoka?.pages?.character?.records || 0) === 0)
  if (!missing.length) return { ok: true, missing }
  const result = await runScrapeAsync({ mode: 'full', games: missing })
  return { ok: result.ok, missing, busy: result.busy, error: result.error }
}

/* ============================================================
 *  子模块
 * ============================================================ */

/**
 * 初始化子模块（`git submodule update --init`）
 *
 * 与同步是同一条 git 命令（`--init` 幂等），实现都在 `model/Submodules.js`；
 * 这里只保留 `#图鉴初始化` 侧的历史入口名。
 * @returns {Promise<{ok: boolean, skipped?: boolean, error?: string}>}
 */
export async function initSubmodule () {
  return syncSubmodule()
}

/**
 * 同步子模块（拉取最新提交；提交没变或没登记时回 skipped）
 *
 * 「有没有登记在 .gitmodules」由 `Submodules.syncSubmodules()` 自己校验，这里不重复判断。
 * @returns {Promise<{ok: boolean, skipped?: boolean, updated?: string[], error?: string}>}
 */
export async function syncSubmodule () {
  return syncSubmodules()
}

/** 供外部排查：子模块当前 HEAD */
export async function currentSubmoduleCommit () {
  return submoduleCommit('tool/Hesperides/Hesperides')
}

