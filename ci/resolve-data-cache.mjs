/**
 * 解析 push CI 要用的数据缓存 key（只读）
 *
 * 缓存按分支作用域：只认默认分支上的 `atlas-data-v1-<schema>-*`，
 * 且 schema 必须与当前检出的引擎一致——schema 变了就当作没有数据，避免拿旧结构硬跑。
 *
 * 输出：命中时向 stdout 打印完整 key；未命中/接口不可用时什么都不打印（exit 0）。
 * push CI 据此决定恢复缓存还是走「无数据、数据套件跳过」。
 */
const api = process.env.GITHUB_API_URL || 'https://api.github.com'
const repo = process.env.GITHUB_REPOSITORY || ''
const token = process.env.GITHUB_TOKEN || ''

/** 读参数 */
function arg (name, fallback = '') {
  const index = process.argv.indexOf(name)
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback
}

const schema = arg('--schema')
const ref = arg('--ref', 'refs/heads/master')

if (!schema) {
  console.error('用法：node ci/resolve-data-cache.mjs --schema <n> [--ref refs/heads/master]')
  process.exit(2)
}
if (!token || !repo) {
  console.error('[data-cache] 缺少 GITHUB_TOKEN / GITHUB_REPOSITORY，按无数据处理')
  process.exit(0)
}

const prefix = `atlas-data-v1-${schema}-`

try {
  const url = `${api}/repos/${repo}/actions/caches?ref=${encodeURIComponent(ref)}&sort=created_at&direction=desc&per_page=100`
  const res = await fetch(url, {
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28'
    }
  })
  if (!res.ok) {
    console.error(`[data-cache] 列缓存失败：HTTP ${res.status}`)
    process.exit(0)
  }
  const data = await res.json()
  const hit = (data.actions_caches || []).find(item => String(item.key || '').startsWith(prefix))
  if (hit) console.log(hit.key)
} catch (err) {
  console.error(`[data-cache] 列缓存异常：${err?.message || err}`)
  process.exit(0)
}
