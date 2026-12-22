import assert from 'node:assert/strict'
import { group, member } from './_group.mjs'

export const meta = { name: '别名列表：不带前缀时三个分区各回复一次' }

export default async function ({ peer }) {
  await peer.sendGroupMessage({ group, user: member, text: '#图鉴别名列表' })
  const games = []
  for (let i = 0; i < 3; i++) {
    const { text } = await peer.expectGroupReply({ group })
    const hit = text.match(/(?:暂无|【)(原神|星铁|绝区零)自定义别名/)
    assert.ok(hit, text)
    games.push(hit[1])
  }
  assert.deepEqual(games.sort(), ['原神', '星铁', '绝区零'])
}
