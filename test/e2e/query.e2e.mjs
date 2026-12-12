import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { isForkPR } from '../_helper.mjs'

export const meta = { name: '图鉴查询、子视图与让行' }

export default async function ({ peer, framework, log }) {
  const user = '10000003'
  const ask = text => peer.sendPrivateMessage({ user, text })
  let ready = false
  try {
    ready = framework.readFile('plugins/Atlas-Plugin/tool/Hesperides/Hesperides/data/index.json').includes('"schemaVersion"')
  } catch {
    // 外部 PR 不恢复图鉴缓存。
  }

  let withMiao = false
  if (ready) {
    // miao 的角色卡在 accept 阶段接管裸角色名。共存时使用明确的图鉴入口。
    let query = '#钟离'
    try {
      framework.readFile('plugins/miao-plugin/package.json')
      withMiao = true
      query = '#钟离图鉴'
    } catch {
      // 独立安装直接查角色名。
    }
    for (const text of [query, '#钟离天赋']) {
      const start = framework.logs().length
      await ask(text)
      await peer.expectPrivateReply({ user, match: m => m.segments.some(s => s.type === 'image') })
      assert.match(framework.logs().slice(start), /Atlas-Plugin\/atlas\/character/, text + ' 应由图鉴生成角色图')
    }
  } else {
    if (process.env.CI === 'true' && !isForkPR()) throw new Error('缺少图鉴数据')
    log.info('无数据，仅检查命令让行与未知词')
  }

  const start = framework.logs().length
  await ask('#胡桃圣遗物')
  await wait(2500)
  const output = framework.logs().slice(start)
  assert.match(output, /#胡桃圣遗物/)
  if (withMiao) assert.match(output, /#胡桃圣遗物.*喵喵/, '应交给喵喵处理')
  assert.doesNotMatch(output, /TypeError|ReferenceError|\[ERRO\]/, '让行后不得触发插件异常')
  assert.doesNotMatch(output, /图片生成.*Atlas-Plugin\//, '圣遗物面板应留给其他插件')

  const count = peer.messages.length
  await ask('#图鉴回归不存在的角色壹柒捌')
  await wait(2500)
  assert.match(framework.logs().slice(start), /#图鉴回归不存在的角色壹柒捌/)
  assert.equal(peer.messages.length, count, '无匹配词应静默')
}
