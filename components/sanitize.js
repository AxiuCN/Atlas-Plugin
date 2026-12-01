/**
 * 安全清洗（零依赖的叶子模块，model 与 components 都能引用，避免循环依赖）
 *
 * 背景（GitHub code scanning / js/incomplete-multi-character-sanitization）：
 * 单次 replace(/<[^>]*>/g, '') 遇到 <scr<script>ipt> 这类输入会残留下一个 <script，
 * 因此所有去标签都改为**反复直到稳定**，再把残留的 < / > 一并去掉（纯文本）或转义（HTML）。
 */

/**
 * 反复去标签直到稳定，并去掉残留的尖括号（纯文本场景）
 * @param {*} value
 * @returns {string}
 */
export function stripTags (value) {
  let text = String(value ?? '')
  let previous
  do {
    previous = text
    text = text.replace(/<[^>]*>/g, '')
  } while (text !== previous)
  return text.replace(/[<>]/g, '')
}

/**
 * 反复去标签直到稳定，再把文本整体做 HTML 转义（用于 `{{@}}` 富文本槽位）
 *
 * 与 `stripTags` 的差别：残留的 `<` 保留语义（转成 `&lt;`），而不是直接删掉，
 * 所以 `HP<50%` 仍显示为「HP<50%」。
 * @param {*} value
 * @returns {string}
 */
export function stripTagsToHtml (value) {
  let text = String(value ?? '')
  let previous
  do {
    previous = text
    text = text.replace(/<[^>]*>/g, '')
  } while (text !== previous)
  return escapeHtml(text)
}

/** HTML 转义（& < >） */
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;' }

/**
 * @param {*} text
 * @returns {string}
 */
export function escapeHtml (text) {
  return String(text ?? '').replace(/[&<>]/g, (char) => ESCAPES[char])
}

/** span 只保留受控属性：颜色只认 6 位十六进制，class 只认 kw / note */
function spanAttrs (raw) {
  const color = String(raw).match(/style\s*=\s*"color:\s*(#[0-9a-fA-F]{6})"/i)
  if (color) return ` style="color:${color[1].toUpperCase()}"`
  const klass = String(raw).match(/class\s*=\s*"(kw|note)"/i)
  if (klass) return ` class="${klass[1]}"`
  return ''
}

/**
 * 行内 HTML 安全化：只放行 span（颜色 / kw / note）与 wbr，其余标签反复剥除，文本一律转义
 *
 * cleanMarkup() 用它收尾，保证输出里除本函数重建的标签外没有任何 <
 * （上游属性里的 onclick 之类也不会被带出）。
 * @param {*} value
 * @returns {string}
 */
export function sanitizeInlineHtml (value) {
  let text = String(value ?? '')
  let previous
  do {
    previous = text
    text = text.replace(/<(?!\/?(?:span|wbr)\b)[^>]*>/gi, '')
  } while (text !== previous)

  const tagRe = /<(\/?)(span|wbr)\b([^>]*)>/gi
  let out = ''
  let last = 0
  let openSpans = 0
  let matched
  while ((matched = tagRe.exec(text))) {
    out += escapeHtml(text.slice(last, matched.index))
    const closing = matched[1] === '/'
    const name = matched[2].toLowerCase()
    if (name === 'wbr') out += '<wbr>'
    else if (closing) {
      // 没有放行的开标签是「被丢弃的 span」，闭合标签一并丢掉，避免输出孤立 </span>
      if (openSpans > 0) {
        out += '</span>'
        openSpans -= 1
      }
    } else {
      const attrs = spanAttrs(matched[3])
      if (attrs) {
        out += `<span${attrs}>`
        openSpans += 1
      }
    }
    last = tagRe.lastIndex
  }
  out += escapeHtml(text.slice(last))
  return out
}
