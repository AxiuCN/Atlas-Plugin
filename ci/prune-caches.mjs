/**
 * 清理旧的数据缓存：只保留最近 `--keep` 个（默认 2）
 *
 * 缓存 key 里带内容版本，所以「保留最近 N 个」=「保留最近 N 次有 diff 的数据」。
 * 删除只影响后续恢复；已经恢复完的 job 不受影响。删除失败只告警（exit 0），
 * 不能因为清理失败把一次成功的抓取判失败。
 */
const api = process.env.GITHUB_API_URL || 'https://api.github.com'
const repo = process.env.GITHUB_REPOSITORY || ''
const token = process.env.GITHUB_TOKEN || ''

/** 读参数 */
function arg (name, fallback = '') {
  const index = process.argv.indexOf(name)
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback
}

const prefix = arg('--prefix')
const ref = arg('--ref', 'refs/heads/master')
const keep = Number(arg('--keep', '2')) || 2
const dryRun = process.argv.includes('--dry-run')

if (!prefix) {
  console.error('用法：node ci/prune-caches.mjs --prefix <key 前缀> [--ref refs/heads/master] [--keep 2] [--dry-run]')
  process.exit(2)
}
if (!token || !repo) {
  console.error('[data-cache] 缺少 GITHUB_TOKEN / GITHUB_REPOSITORY，跳过清理')
  process.exit(0)
}

const headers = {
  authorization: `Bearer ${token}`,
  accept: 'application/vnd.github+json',
  'x-github-api-version': '2022-11-28'
}

/** 拉全量缓存列表（分页） */
async function listCaches () {
  const all = []
  for (let page = 1; page <= 20; page++) {
    const url = `${api}/repos/${repo}/actions/caches?ref=${encodeURIComponent(ref)}&sort=created_at&direction=desc&per_page=100&page=${page}`
    const res = await fetch(url, { headers })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    const items = data.actions_caches || []
    all.push(...items)
    if (items.length < 100) break
  }
  return all
}

let caches
try {
  caches = await listCaches()
} catch (err) {
  console.error(`[data-cache] 列缓存失败（跳过清理）：${err?.message || err}`)
  process.exit(0)
}

const matched = caches
  .filter(item => String(item.key || '').startsWith(prefix))
  .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))

const stale = matched.slice(keep)
if (!stale.length) {
  console.log(`[data-cache] 前缀 ${prefix} 共 ${matched.length} 个，无需清理`)
  process.exit(0)
}

for (const item of stale) {
  if (dryRun) {
    console.log(`[data-cache] 将删除 ${item.key}`)
    continue
  }
  try {
    const res = await fetch(`${api}/repos/${repo}/actions/caches/${item.id}`, { method: 'DELETE', headers })
    if (!res.ok && res.status !== 404) throw new Error(`HTTP ${res.status}`)
    console.log(`[data-cache] 已删除 ${item.key}`)
  } catch (err) {
    console.error(`[data-cache] 删除失败 ${item.key}：${err?.message || err}`)
  }
}
