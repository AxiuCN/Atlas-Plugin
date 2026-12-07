// CI 数据版本的判定口径：只认内容，不认时间戳与状态翻转
import fs from 'node:fs'
import path from 'node:path'
import { mod, ensureTmpDir, checker } from './_helper.mjs'

const { computeVersion } = await import(mod('ci/data-version.mjs'))
const { check, finish } = checker()

const root = path.join(ensureTmpDir(), 'ci-data-version')
fs.rmSync(root, { recursive: true, force: true })

/**
 * 写一份最小产物
 * @param {object} options
 */
function fixture ({ records = 3, fetchedAt = '2026-01-01T00:00:00.000Z', status = 'ok', phaseKeys = ['1', '2'], imageBytes = 'abc' } = {}) {
  fs.rmSync(root, { recursive: true, force: true })
  fs.mkdirSync(path.join(root, 'images', 'gi'), { recursive: true })
  fs.writeFileSync(path.join(root, 'images', 'gi', 'a.webp'), imageBytes)
  fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify({ schemaVersion: 2, generatedAt: 'x', games: {} }))
  fs.writeFileSync(path.join(root, 'manifest.json'), JSON.stringify({
    channels: {
      'nanoka:gi:character': {
        source: 'nanoka',
        game: 'gi',
        page: 'character',
        status,
        records,
        indexHash: 'hash-a',
        version: '1.0',
        phaseVersions: Object.fromEntries(phaseKeys.map(key => [key, 'v' + key])),
        fetchedAt,
        error: ''
      }
    }
  }))
}

const versionOf = () => computeVersion({ dataDir: root, engineCommit: 'e'.repeat(40) }).version

fixture()
const baseVersion = versionOf()

fixture({ fetchedAt: '2026-12-31T00:00:00.000Z', status: 'skipped' })
check('fetchedAt / status 翻转不影响版本', versionOf() === baseVersion, versionOf())

fixture({ phaseKeys: ['2', '1'] })
check('phaseVersions 键顺序不影响版本', versionOf() === baseVersion, versionOf())

fixture({ records: 4 })
check('记录数变化 → 版本变化', versionOf() !== baseVersion)

fixture({ imageBytes: 'abcd' })
check('图片字节变化 → 版本变化', versionOf() !== baseVersion)

fixture()
const otherEngine = computeVersion({ dataDir: root, engineCommit: 'f'.repeat(40) }).version
check('引擎 commit 变化 → 版本变化', otherEngine !== baseVersion)

fs.rmSync(path.join(root, 'index.json'))
const missing = computeVersion({ dataDir: root, engineCommit: 'e'.repeat(40) })
check('缺 index.json 不抛且 schema 记 0', missing.schema === 0 && /^[0-9a-f]{12}$/.test(missing.version))

finish()
