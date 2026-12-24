import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { ask, owner } from './_group.mjs'

export const meta = { name: '星铁新增内容：有数据时核对条目，缺数据时只提示主人更新' }

export default async function ({ peer, framework }) {
  const dir = path.join(framework.root, 'plugins/Atlas-Plugin/tool/Hesperides/Hesperides/data/upstream')
  const file = path.join(dir, 'nanoka.json')
  const original = fs.existsSync(file) ? fs.readFileSync(file) : null
  fs.mkdirSync(dir, { recursive: true })
  try {
    // 仅在安装副本内放入固定快照。使用合成 ID，避免真实索引中的角色名影响断言。
    const hsr = { latest: '9.9.9', new: { character: ['ci-hsr-a', 'ci-hsr-b'] } }
    fs.writeFileSync(file, JSON.stringify({ schemaVersion: 2, games: { hsr } }))
    const memberReply = await ask(peer, '*版本新增内容')
    const ownerReply = await ask(peer, '#星铁新版本内容', owner)
    assert.match(memberReply.text, /星铁 版本新增内容（数据版本 9\.9\.9）：共 2 项/)
    assert.match(memberReply.text, /角色（2）：ci-hsr-a、ci-hsr-b/)
    assert.doesNotMatch(memberReply.text, /#图鉴更新/)
    assert.equal(ownerReply.text.trim(), memberReply.text.trim())

    fs.unlinkSync(file)
    const empty = await ask(peer, '#星铁新增内容')
    const hint = await ask(peer, '#星铁版本新增内容', owner)
    assert.equal(empty.text.trim(), '[图鉴] 暂无版本新增内容')
    assert.equal(hint.text.trim(), '[图鉴] 暂无版本新增内容，请执行 #图鉴更新')
  } finally {
    if (original) fs.writeFileSync(file, original)
    else fs.rmSync(file, { force: true })
  }
}
