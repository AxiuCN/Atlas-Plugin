import assert from 'node:assert/strict'
import { ask, owner } from './_group.mjs'

export const meta = { name: '主人删除别名：区分预设别名和不存在的别名' }

export default async function ({ peer, framework }) {
  const preset = 'plugins/Atlas-Plugin/resources/alias/gi/character.yaml'
  const before = framework.readFile(preset)
  // 枪主是插件随包提供的旅行者预设，无需恢复抓取缓存。
  const blocked = await ask(peer, '#图鉴别名原神删除 枪主', owner)
  assert.match(blocked.text, /别名「枪主」为预设别名，不支持删除/)
  assert.equal(framework.readFile(preset), before)
  const unknown = await ask(peer, '#图鉴别名原神删除 图鉴测试不存在别名', owner)
  assert.match(unknown.text, /自定义别名中不存在「图鉴测试不存在别名」/)
}
