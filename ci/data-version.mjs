/**
 * 数据内容版本（CI 缓存 key 的版本部分）
 *
 * 只回答「这份数据的内容变没变」，不读时间戳：
 * - 排除 manifest 的 `fetchedAt` / `status` / `error` / `lastModified`
 *   （`ok` 与 `skipped` 会在内容未变时翻转，`fetchedAt` 每轮都变）
 * - 用每频道的 `indexHash` / `version` / `records` / `phaseVersions` 作为内容指纹
 * - 图片按「数量 + 字节数」计入，图片变了版本也会变
 *
 * 版本与缓存 key 的约定见 `docs/CI.md`：`atlas-data-v1-<schema>-<version>`。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

/** 读 JSON（读不到返回 fallback） */
function readJson (file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}

/** 按 key 排序的对象（保证序列化稳定） */
function sortedObject (object) {
  const out = {}
  for (const key of Object.keys(object || {}).sort()) out[key] = object[key]
  return out
}

/**
 * 图片清单：数量 + 字节数（不区分格式，不读内容）
 * @param {string} dataDir
 * @returns {{count: number, bytes: number}}
 */
function imageInventory (dataDir) {
  const root = path.join(dataDir, 'images')
  let count = 0
  let bytes = 0
  const stack = [root]
  while (stack.length) {
    const dir = stack.pop()
    let entries
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      const abs = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        stack.push(abs)
      } else if (entry.isFile()) {
        try {
          bytes += fs.statSync(abs).size
          count += 1
        } catch {
          // 统计期间被删的文件忽略
        }
      }
    }
  }
  return { count, bytes }
}

/**
 * 频道摘要（给 CI 日志 / step summary 用，不参与版本）
 * @param {object} manifest
 * @returns {{total: number, records: number, byStatus: object}}
 */
export function summarizeManifest (manifest) {
  const byStatus = {}
  let total = 0
  let records = 0
  for (const entry of Object.values(manifest?.channels || {})) {
    total += 1
    records += Number(entry?.records) || 0
    const status = entry?.status || 'unknown'
    byStatus[status] = (byStatus[status] || 0) + 1
  }
  return { total, records, byStatus }
}

/**
 * 计算数据内容版本
 * @param {object} options
 * @param {string} options.dataDir - Hesperides 产物目录
 * @param {string} [options.engineCommit] - 引擎 commit（子模块 HEAD）
 * @returns {{version: string, schema: number, engine: string, images: {count: number, bytes: number}, summary: object}}
 */
export function computeVersion ({ dataDir, engineCommit = '' }) {
  const index = readJson(path.join(dataDir, 'index.json'), null)
  const manifest = readJson(path.join(dataDir, 'manifest.json'), { channels: {} })

  const channels = {}
  for (const id of Object.keys(manifest?.channels || {}).sort()) {
    const entry = manifest.channels[id] || {}
    channels[id] = {
      indexHash: entry.indexHash || '',
      version: entry.version || '',
      records: Number(entry.records) || 0,
      phaseVersions: sortedObject(entry.phaseVersions || {})
    }
  }

  const images = imageInventory(dataDir)
  const payload = {
    schema: Number(index?.schemaVersion) || 0,
    engine: String(engineCommit || '').slice(0, 40),
    channels,
    images
  }
  const version = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 12)

  return {
    version,
    schema: payload.schema,
    engine: payload.engine,
    images,
    summary: summarizeManifest(manifest)
  }
}

/** 命令行：打印版本或 JSON */
function main () {
  const args = process.argv.slice(2)
  let dataDir = ''
  let engineCommit = ''
  let json = false
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--data-dir') dataDir = args[++i]
    else if (args[i] === '--engine-commit') engineCommit = args[++i]
    else if (args[i] === '--json') json = true
  }
  if (!dataDir) {
    console.error('用法：node ci/data-version.mjs --data-dir <目录> [--engine-commit <sha>] [--json]')
    process.exit(2)
  }
  const result = computeVersion({ dataDir: path.resolve(dataDir), engineCommit })
  console.log(json ? JSON.stringify(result, null, 2) : result.version)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}
