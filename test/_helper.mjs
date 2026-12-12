/**
 * 套件公共设施：路径推导 / 前置检查 / 断言计数 / 框架全局桩
 *
 * 套件约定（见插件 CLAUDE.md「测试」一节）：
 * - **任意 cwd 可跑**：路径一律由本文件位置推导，不写裸相对字面量、不写盘符绝对路径
 * - **缺前置就跳过、不算失败**：图鉴数据未初始化 / 没有可用浏览器时，
 *   打印「跳过：原因」并 exit 0 —— 否则新克隆的仓库一跑全红
 * - **不改动源数据**：临时产物一律写 `test/.test-tmp/`（gitignore）；确需临时改配置的
 *   （如渲染缩放用例改 config.yaml）必须按原字节还原
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

// 旧版公共 CI 没有 CI_FORK_PR。仅允许外部 PR 在缺少图鉴缓存时按约定运行。
export function isForkPR () {
  if (process.env.CI_FORK_PR !== undefined) return process.env.CI_FORK_PR === 'true'
  if (process.env.GITHUB_EVENT_NAME !== 'pull_request' || !process.env.GITHUB_EVENT_PATH) return false
  const { pull_request: pr } = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))
  return Boolean(pr?.head.repo && pr.head.repo.full_name !== pr.base.repo.full_name)
}

/** 套件目录 */
export const testDir = path.dirname(fileURLToPath(import.meta.url))
/** 插件根目录 */
export const pluginRoot = path.resolve(testDir, '..')
/** bot 根目录（app/） */
export const appRoot = path.resolve(pluginRoot, '../..')
/** Hesperides 产物目录（唯一数据源） */
export const hesperidesDir = path.join(pluginRoot, 'tool/Hesperides/Hesperides/data')
/** 套件临时产物目录（gitignore） */
export const tmpDir = path.join(testDir, '.test-tmp')

// 切到 bot 根：框架渲染后端按 cwd 解析 `renderers/` 与 `temp/`（生产环境 cwd 就是 bot 根），
// 不切的话触及渲染链的套件（atlasQuery / apps.status 等）在插件根下会因找不到 renderers 而报错。
// 套件自身的路径全部由 import.meta.url 推导，不受影响。
process.chdir(appRoot)

/**
 * 生产代码的 file URL（套件 import 用，避免写死盘符）
 * @param {string} relPath - 相对插件根，如 'modules/atlasQuery.js'
 * @returns {string}
 */
export const mod = (relPath) => pathToFileURL(path.join(pluginRoot, relPath)).href

/** 确保临时目录存在并返回 */
export function ensureTmpDir () {
  fs.mkdirSync(tmpDir, { recursive: true })
  return tmpDir
}

/* ============================================================
 *  前置检查（缺则跳过）
 * ============================================================ */

/**
 * 合成路径 → Hesperides 记录文件绝对路径（套件里要 stat/改 mtime 时用）
 * @param {string} relativePath - `hes/<game>/<source>/<page>/<id>.json`
 * @returns {string}
 */
export function hesperidesRecordFile (relativePath) {
  const rel = String(relativePath || '').replace(/^hes\//, '')
  return path.join(hesperidesDir, 'records', rel)
}

/** 读 Hesperides `index.json`（读不到返回 null） */
function readHesperidesIndex () {
  try {
    return JSON.parse(fs.readFileSync(path.join(hesperidesDir, 'index.json'), 'utf8'))
  } catch {
    return null
  }
}

/** Hesperides 产物是否存在（不看内容是否够用） */
export function hasHesperidesProducts () {
  return readHesperidesIndex() !== null
}

/**
 * 图鉴数据是否已就绪
 *
 * 口径是**Hesperides 的三游戏角色页都已抓到**：套件里的角色 / 武器 / 圣遗物 / 怪物 / 挑战断言
 * 全部依赖核心页，只抓到终局频道（如刚迁移完时的 9 个频道）不算就绪——否则会以「缺数据」
 * 的名义报一堆假失败。
 */
export function hasAtlasData () {
  const index = readHesperidesIndex()
  if (!index?.games) return false
  return ['gi', 'hsr', 'zzz'].every((game) => 'character' in (index.games[game]?.sources?.nanoka?.pages || {}))
}

/**
 * puppeteer 缓存里的 Chrome for Testing（`npx puppeteer browsers install chrome` 的产物）
 * 目录形态：`<cache>/chrome/<platform>-<version>/chrome-<platform>/chrome(.exe)`
 * 版本目录按名字逆序，优先选新版本。系统浏览器（Edge）在少数版本上启动即退，故优先于系统路径。
 * @returns {string[]} 存在可执行文件的绝对路径（新版本在前）
 */
function chromeForTestingCandidates () {
  const exeName = process.platform === 'win32' ? 'chrome.exe' : 'chrome'
  const bases = [
    path.join(os.homedir(), '.cache', 'puppeteer', 'chrome'),
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'puppeteer', 'chrome') : ''
  ].filter(Boolean)
  const found = []
  for (const base of bases) {
    let versions = []
    try {
      versions = fs.readdirSync(base).sort().reverse()
    } catch {
      continue // 缓存目录不存在 → 跳过
    }
    for (const version of versions) {
      for (const sub of ['chrome-win64', 'chrome-win', 'chrome-linux64', 'chrome-linux', 'chrome-mac-x64']) {
        const exe = path.join(base, version, sub, exeName)
        try {
          if (fs.existsSync(exe)) found.push(exe)
        } catch {
          // 单个路径不可读 → 跳过
        }
      }
    }
  }
  return found
}

/** 找一个可用浏览器（框架渲染后端通过 chromiumPath 指定）：返回路径或空串 */
export function findBrowser () {
  const candidates = [
    process.env.ATLAS_TEST_BROWSER,
    ...chromeForTestingCandidates(),
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/chromium',
    '/usr/bin/google-chrome'
  ].filter(Boolean)
  return candidates.find(p => {
    try {
      return fs.existsSync(p)
    } catch {
      return false
    }
  }) || ''
}

/** 打印「跳过」并正常退出（不算失败） */
export function skip (reason) {
  console.log(`⏭ 跳过：${reason}`)
  process.exit(0)
}

/**
 * 确保 git 替身已编译，返回其所在目录；编译不出来返回空串
 *
 * 替身源码在 test/fixtures/fake-git/（FakeGit.cs + build.ps1），产物落在 .test-tmp/ 不入库；
 * Windows 上 spawn/execSync 只认可执行文件，所以必须是 .exe（不能是 .cmd/.ps1）。
 * 非 Windows 或没有 .NET 编译器时返回空串，调用方按「跳过」处理。
 * @returns {string}
 */
export function ensureFakeGit () {
  const dir = path.join(tmpDir, 'fake-git')
  const exe = path.join(dir, 'git.exe')
  if (fs.existsSync(exe)) return dir
  if (process.platform !== 'win32') return ''

  const script = path.join(testDir, 'fixtures/fake-git/build.ps1')
  if (!fs.existsSync(script)) return ''
  const shells = ['pwsh', 'powershell']
  for (const shell of shells) {
    try {
      const ret = spawnSync(shell, ['-NoProfile', '-File', script], { encoding: 'utf8' })
      if (fs.existsSync(exe)) return dir
      if (ret.error) continue
      console.log(`  （${shell} 编译 git 替身未成功：${String(ret.stderr || ret.stdout || '').trim().slice(0, 200)}）`)
    } catch { /* 换下一个 shell */ }
  }
  return ''
}

/** 前置：图鉴数据 */
export function requireAtlasData () {
  if (!hasAtlasData()) skip('图鉴数据未就绪（Hesperides 三游戏角色页未抓到，先执行 #图鉴初始化 / #图鉴更新）')
}

/** 前置：Hesperides 产物（只要求产物存在，不要求全量页已抓） */
export function requireHesperidesProducts () {
  if (!hasHesperidesProducts()) skip('Hesperides 产物缺失（先执行 #图鉴初始化 / #图鉴更新）')
}

/* ============================================================
 *  断言计数
 * ============================================================ */

/**
 * 建一个断言计数器
 * @returns {{check: Function, counts: Function, finish: Function}}
 */
export function checker () {
  let pass = 0
  let fail = 0
  return {
    check (name, ok, extra = '') {
      ok ? pass++ : fail++
      console.log(`  ${ok ? '✅' : '❌'} ${name}${extra ? `  ${extra}` : ''}`)
    },
    counts: () => ({ pass, fail }),
    /** 打印汇总并按失败数退出 */
    finish () {
      console.log(`\n结果：通过 ${pass} / 失败 ${fail}`)
      process.exit(fail === 0 ? 0 : 1)
    }
  }
}

/* ============================================================
 *  框架全局桩（logger / redis / cfg / segment）
 * ============================================================ */

/** 套件期间收集到的日志（logger.info/warn/error 的参数） */
export const logs = []

/**
 * 安装框架全局桩
 *
 * 生产代码依赖 bot 注入的全局（logger、redis、cfg、segment）与 logger 的着色方法；
 * 套件里补上这些桩即可在不启动 bot 的情况下跑真实代码路径。
 * @param {object} [opts]
 * @param {boolean} [opts.collect] - 是否把日志收进 logs（默认 true，不打印）
 * @param {boolean} [opts.echoError] - 是否把 logger.error 打到 stderr（便于看渲染等失败原因）
 */
export function installFrameworkStubs (opts = {}) {
  const { collect = true, echoError = false } = opts
  const record = (level) => (...args) => {
    if (collect) logs.push(args)
    if (echoError && level === 'error') console.error('[error]', ...args.map(a => (a && a.stack) || String(a)))
  }
  const paint = () => (v) => String(v ?? '')
  globalThis.logger = {
    info: record('info'),
    warn: record('warn'),
    error: record('error'),
    mark: record('mark'),
    debug: record('debug'),
    green: paint(), red: paint(), cyan: paint(), yellow: paint(), blue: paint(),
    gray: paint(), magenta: paint(), white: paint(), bold: paint()
  }
  globalThis.redis = { get: async () => null, set: async () => {}, del: async () => {} }
  globalThis.cfg = { bot: {}, renderer: {} }
  globalThis.segment = { image: (x) => x }
}
