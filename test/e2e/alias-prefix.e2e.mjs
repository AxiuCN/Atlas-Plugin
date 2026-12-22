import assert from 'node:assert/strict'
import { ask } from './_group.mjs'

export const meta = { name: '别名分区：星铁和绝区零符号前缀经框架改写后仍指向各自游戏' }

export default async function ({ peer }) {
  for (const [prefix, game] of [['*', '星铁'], ['%', '绝区零']]) {
    const reply = await ask(peer, prefix + '图鉴别名列表')
    assert.match(reply.text, new RegExp(`(?:暂无|【)${game}自定义别名`), prefix)
    assert.doesNotMatch(reply.text, /原神自定义别名/)
  }
}
