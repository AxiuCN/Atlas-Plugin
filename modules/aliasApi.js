/**
 * aliasApi — 别名系统的**对外门面**（供其它插件/模块按相对路径 import）
 *
 * 设计约束（与 `model/AliasLoader.js` 的分工）：
 * - `AliasLoader` 负责「从哪读、怎么合并、怎么归一化」；本文件只做**契约收口**：固定返回形状、
 *   永不抛错、文档化只读与缓存规则。新增消费者只依赖本文件，内部实现换数据源（文件 / 未来的 miao API）时它们不用改。
 * - **只读**：不暴露写入与重建（写入仍走 `apps/alias.js` + `model/CustomAlias.js`）。
 * - **快照而非内部表**：`getAliasMap()` 返回按版本缓存的 `ReadonlyAliasMap`（Map 副本 + 冻结的条目数组与
 *   条目对象 + `set/delete/clear` 抛错）。消费方无法通过它污染 Atlas，也影响不到 `resolveAlias()` / 搜索的结果；
 *   快照随 `getAliasVersion()` 重建。确需长期持有派生数据时，用它自己的缓存 + `getAliasVersion()` 比对失效。
 * - **永不抛错**：非法入参返回空结构；读取失败只 `logger.warn`，不中断调用方。
 *
 * 消费方注意：别名表是**双向注册**的（标准名 ↔ 别名互为键），`resolveAlias()` 返回「对侧候选名」；
 * 需要**规范名**时用 `resolveCanonical()`（契约 v2 起条目记录方向、类型与来源）。
 * `resolveCanonical` 只读表，不做 Atlas 的搜索折叠（如 空/荧 → 旅行者），折叠只在
 * `buildKeywordVariants` 里发生。
 */
import {
  loadAliasMap,
  buildKeywordVariants,
  getAliasVersion as readAliasVersion,
  normalizeForMatch,
  normalizeAliasType,
  resolveCanonical as resolveCanonicalRaw
} from '../model/AliasLoader.js'

/** 门面契约版本：形状发生不兼容变化时 +1（与别名表版本 `getAliasVersion()` 无关） */
export const ALIAS_API_VERSION = 2

/** 游戏 ID → 中文名（与 AliasLoader / components/constants 的命名一致） */
const GAME_NAMES = { gi: '原神', hsr: '星铁', zzz: '绝区零' }

/**
 * 统一兜底：任何异常都不外抛，返回该函数的空结构
 * @param {Function} fn - 实际逻辑
 * @param {*} fallback - 异常时的返回值
 * @param {string} label - 日志用函数名
 */
function safe (fn, fallback, label) {
  try {
    return fn()
  } catch (err) {
    logger?.warn?.(`[Atlas] 别名 API ${label} 调用失败: ${err?.message || err}`)
    return fallback
  }
}

/**
 * 只读 Map 视图
 *
 * `Map.prototype.set/delete/clear` 无法用 `Object.freeze` 阻止（freeze 只冻结属性，不改方法行为），
 * 故用一层视图落实「只读」契约：读接口与 Map 一致（`size` / `get` / `has` / 迭代 / `forEach`，
 * 且可直接 `new Map(view)` 取可变副本），写接口一律抛 `TypeError`。
 * 底层 Map 放在私有字段里，且 `forEach` 不把底层 Map 当第三个参数传出去 —— 否则这两条都是绕过写保护的入口。
 */
class ReadonlyAliasMap {
  /** 底层 Map（私有字段：公开字段如 `_map` 可被外部直接 `clear()`） */
  #map

  /** @param {Map} map - 被保护的快照副本 */
  constructor (map) {
    this.#map = map
    Object.freeze(this)
  }

  get size () { return this.#map.size }
  get (key) { return this.#map.get(key) }
  has (key) { return this.#map.has(key) }
  keys () { return this.#map.keys() }
  values () { return this.#map.values() }
  entries () { return this.#map.entries() }
  /** 第三参传视图自身：Map 原生 forEach 会把底层 Map 传给回调，等于开了一个写入口 */
  /** 第三参传视图自身：Map 原生 forEach 会把底层 Map 传给回调，等于开了一个写入口 */
  forEach (fn, thisArg) {
    this.#map.forEach((value, key) => fn.call(thisArg, value, key, this))
  }
  [Symbol.iterator] () { return this.#map.entries() }
  get [Symbol.toStringTag] () { return 'ReadonlyMap' }

  /** 拒绝写入：快照在同一版本内被共享，改动会影响同进程其它消费者 */
  set () { throw new TypeError('[Atlas] 别名表是只读快照，不可 set；需要可变副本请 new Map(getAliasMap())') }
  delete () { throw new TypeError('[Atlas] 别名表是只读快照，不可 delete；需要可变副本请 new Map(getAliasMap())') }
  clear () { throw new TypeError('[Atlas] 别名表是只读快照，不可 clear；需要可变副本请 new Map(getAliasMap())') }
}

/**
 * 只读快照缓存：内部是 Map 副本 + 冻结的条目数组/条目对象，对外包一层 `ReadonlyAliasMap`
 * 按别名表版本缓存（同版本内反复调用返回同一实例），`reloadAliasMap()` 后自动重建
 * @type {{ version: number, full: ReadonlyAliasMap|null, byGame: Map<string, ReadonlyAliasMap> }}
 */
const SNAPSHOT = { version: -1, full: null, byGame: new Map() }

/**
 * 复制一张表、冻结条目，并包成只读视图
 * @param {Map} sourceMap - Atlas 内部表或其过滤视图
 * @returns {ReadonlyAliasMap}
 */
function freezeSnapshot (sourceMap) {
  const copy = new Map()
  for (const [key, list] of sourceMap) {
    copy.set(key, Object.freeze(list.map(item =>
      Object.freeze({
        value: item.value,
        game: item.game,
        source: item.source,
        canonical: item.canonical,
        type: item.type
      }))))
  }
  return new ReadonlyAliasMap(copy)
}

/**
 * 取当前版本的只读快照
 * @param {string} [gameId] - 已校验的游戏 ID；缺省返回全量
 * @returns {ReadonlyAliasMap}
 */
function snapshotOf (gameId) {
  const version = readAliasVersion()
  if (SNAPSHOT.version !== version || !SNAPSHOT.full) {
    SNAPSHOT.version = version
    SNAPSHOT.full = freezeSnapshot(loadAliasMap())
    SNAPSHOT.byGame = new Map()
  }
  if (!gameId) return SNAPSHOT.full
  let one = SNAPSHOT.byGame.get(gameId)
  if (!one) {
    one = freezeSnapshot(loadAliasMap(gameId))
    SNAPSHOT.byGame.set(gameId, one)
  }
  return one
}

/**
 * 取别名表（只读快照，按版本缓存）
 *
 * 返回 `ReadonlyAliasMap`：读接口与 Map 一致，`set` / `delete` / `clear` 抛 `TypeError`；
 * 条目数组与条目对象已冻结。它也是**副本**，所以任何绕过手段都影响不到 Atlas 自身，
 * 需要可变副本时用 `new Map(getAliasMap(gameId))`。
 * @param {string} [gameId] - gi/hsr/zzz；缺省或未知值返回全量
 * @returns {ReadonlyAliasMap} 键为归一化名；异常时返回空只读视图
 */
export function getAliasMap (gameId) {
  return safe(() => snapshotOf(GAME_NAMES[gameId] ? gameId : undefined), new ReadonlyAliasMap(new Map()), 'getAliasMap')
}

/**
 * 解析一个名字在别名表里的对侧候选
 *
 * 表是双向的：`风套` 的候选是 `翠绿之影`，`翠绿之影` 的候选是 `风套` 等。**不表示方向**，
 * 消费者需自行判断哪个是标准名（见文件头说明）。
 * @param {string} name - 用户输入的名字（内部按 `normalizeForMatch` 归一后再查）
 * @param {string} [gameId] - gi/hsr/zzz；缺省不按游戏过滤
 * @param {{type?: string}} [options] - type 只返回该类型的条目（character / weapon / artifact，兼容 char）
 * @returns {{ key: string, candidates: string[], primary: string|null }}
 *          key = 归一化后的查表键；candidates = 去重后的对侧名称；primary = 第一条（无命中为 null）
 */
export function resolveAlias (name, gameId, options = {}) {
  return safe(() => {
    const key = normalizeForMatch(name)
    if (!key) return { key: '', candidates: [], primary: null }
    const wantType = normalizeAliasType(options?.type)
    const list = (loadAliasMap(GAME_NAMES[gameId] ? gameId : undefined).get(key) || [])
      .filter(item => !wantType || item.type === wantType)
    const candidates = [...new Set(list.map(item => item.value).filter(Boolean))]
    return { key, candidates, primary: candidates[0] || null }
  }, { key: '', candidates: [], primary: null }, 'resolveAlias')
}

/**
 * 解析名字的规范名（方向明确）
 *
 * 与 `resolveAlias` 的区别：`resolveAlias` 给「对侧候选」，本函数给「它属于哪个标准名」。
 * 只读共享别名表，不做 Atlas 的旅行者搜索折叠；`type` 不匹配时 canonical 为 null。
 * @param {string} name - 用户输入
 * @param {string} [gameId] - gi/hsr/zzz
 * @param {{type?: string}} [options] - character / weapon / artifact（兼容 char）
 * @returns {{ key: string, canonical: string|null, type: string|null, origin: string|null, source: number|null }}
 */
export function resolveCanonical (name, gameId, options = {}) {
  return safe(
    () => resolveCanonicalRaw(name, GAME_NAMES[gameId] ? gameId : undefined, options),
    { key: '', canonical: null, type: null, origin: null, source: null },
    'resolveCanonical'
  )
}

/**
 * 把关键词展开成检索变体（原词 + 别名，按游戏过滤、去重）
 * @param {string} keyword - 已去掉 `#` / `*` / `%` 前缀的关键词
 * @param {string} [gameId] - gi/hsr/zzz；缺省不按游戏过滤
 * @returns {{ raw: string, key: string, alias: boolean }[]} 异常时返回只含原词的单元素数组
 */
export function expandKeyword (keyword, gameId) {
  return safe(() => {
    const text = String(keyword || '')
    const variants = buildKeywordVariants(
      text,
      loadAliasMap(GAME_NAMES[gameId] ? gameId : undefined),
      GAME_NAMES[gameId] || ''
    )
    return variants.length ? variants : [{ raw: text, key: normalizeForMatch(text), alias: false }]
  }, [{ raw: String(keyword || ''), key: '', alias: false }], 'expandKeyword')
}

/**
 * 别名表版本号（消费者据此让派生缓存失效）
 * @returns {number} 首次调用会触发构建；每次 `reloadAliasMap()` 后 +1
 */
export function getAliasVersion () {
  return safe(() => readAliasVersion(), 0, 'getAliasVersion')
}

/**
 * 别名表状态摘要（排障 / 接入自检用）
 * @returns {{ version: number, keys: number, entries: number, games: {gi: number, hsr: number, zzz: number} }}
 *          异常时各字段为 0
 */
export function getAliasStatus () {
  return safe(() => {
    const map = loadAliasMap()
    const games = { gi: 0, hsr: 0, zzz: 0 }
    let entries = 0
    for (const list of map.values()) {
      for (const item of list) {
        entries++
        const gameId = Object.keys(GAME_NAMES).find(id => GAME_NAMES[id] === item.game)
        if (gameId) games[gameId]++
      }
    }
    return { version: readAliasVersion(), keys: map.size, entries, games }
  }, { version: 0, keys: 0, entries: 0, games: { gi: 0, hsr: 0, zzz: 0 } }, 'getAliasStatus')
}