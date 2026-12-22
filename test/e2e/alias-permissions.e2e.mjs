import assert from 'node:assert/strict'
import { ask, member } from './_group.mjs'

export const meta = { name: '别名权限：群内设置、私聊删除均先检查身份' }

export default async function ({ peer }) {
  const set = await ask(peer, '#图鉴别名设置 图鉴测试未知条目 图鉴测试别称')
  assert.match(set.text, /暂无权限，只有主人才能操作/)
  await peer.sendPrivateMessage({ user: member, text: '#图鉴别名原神删除 图鉴测试别称' })
  const del = await peer.expectPrivateReply({ user: member })
  assert.match(del.text, /暂无权限，只有主人才能操作/)
}
