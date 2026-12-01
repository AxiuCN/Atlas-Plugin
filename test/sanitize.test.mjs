// 安全清洗回归：对应 GitHub code scanning 的两类告警
//   - js/incomplete-multi-character-sanitization：单次去标签会残留 <script
//   - js/prototype-pollution-utility：补丁合并可写 __proto__
import { mod, checker, installFrameworkStubs } from './_helper.mjs'

installFrameworkStubs()

const { stripTags } = await import(mod('components/sanitize.js'))
const { cleanMarkup } = await import(mod('components/sections/util.js'))
const { mergePatch } = await import(mod('components/patch.js'))

const { check, finish } = checker()

console.log('=== ① stripTags 反复去标签 ===')
{
  check('嵌套 script 片段不残留尖括号', !/[<>]/.test(stripTags('<<script>script>alert(1)')))
  check('<scr<script>ipt> 不残留尖括号', !/[<>]/.test(stripTags('<scr<script>ipt>alert(1)</script>')))
  check('普通文本不受影响', stripTags('胡桃<unbreak>4.4</unbreak>') === '胡桃4.4')
}

console.log('\n=== ② cleanMarkup 只放行受控标签 ===')
{
  const color = cleanMarkup('<color=#ff0000>红</color>')
  check('官方颜色转 span', color === '<span style="color:#FF0000">红</span>', color)
  const attr = cleanMarkup('<span style="color:#00ff00" onclick="alert(1)">绿</span>')
  check('属性注入被丢弃', !/onclick/i.test(attr) && attr.includes('color:#00FF00'), attr)
  check('未知 class 被丢弃', cleanMarkup('<span class="evil">x</span>') === 'x')
  check('u/i 转 kw/note', cleanMarkup('<u>词条</u><i>注记</i>') === '<span class="kw">词条</span><span class="note">注记</span>')
  check('wbr 保留', cleanMarkup('a<wbr>b') === 'a<wbr>b')
  const script = cleanMarkup('<scr<script>ipt>alert(1)</script>')
  check('脚本片段不外泄', !/script/i.test(script) && !/[<>]/.test(script), script)
  check('普通标签剥除但保留文本', cleanMarkup('<unbreak>4.4</unbreak>异相仲裁') === '4.4异相仲裁')
}

console.log('\n=== ③ 补丁合并防原型污染 ===')
{
  const target = {}
  mergePatch(target, JSON.parse('{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"ok":1}'))
  check('原型未被污染', ({}).polluted === undefined && target.polluted === undefined)
  check('正常键仍可合并', target.ok === 1)
  check('嵌套合并仍生效', JSON.stringify(mergePatch({ a: { b: 1 } }, { a: { c: 2 } })) === '{"a":{"b":1,"c":2}}')
}

finish()
