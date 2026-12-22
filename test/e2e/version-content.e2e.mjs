import assert from 'node:assert/strict'
import { ask, owner } from './_group.mjs'

export const meta = { name: '星铁新增内容：普通群友和主人获得同一份内容，缺数据时只提示主人更新' }

export default async function ({ peer }) {
  const memberReply = await ask(peer, '*版本新增内容')
  const ownerReply = await ask(peer, '#星铁新版本内容', owner)
  assert.doesNotMatch(memberReply.text, /#图鉴更新/)
  if (memberReply.text.includes('暂无版本新增内容')) {
    assert.match(memberReply.text, /\[图鉴\] 暂无版本新增内容/)
    assert.match(ownerReply.text, /\[图鉴\] 暂无版本新增内容，请执行 #图鉴更新/)
  } else {
    assert.match(memberReply.text, /星铁 版本新增内容.*：共 [1-9]\d* 项/)
    assert.equal(memberReply.text.trim(), ownerReply.text.trim())
  }
}
