import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { ask, owner } from './_group.mjs'

export const meta = { name: '同名别名隔离：只移除指定游戏的一项，保留同条目其他别名' }

export default async function ({ peer, framework }) {
  // setAlias 需要抓取索引。只给测试框架的安装副本种入自定义配置，随后全走群命令。
  const created = []
  try {
    for (const game of ['gi', 'hsr']) {
      const dir = path.join(framework.root, 'plugins/Atlas-Plugin/config/alias', game)
      fs.mkdirSync(dir, { recursive: true })
      const file = path.join(dir, 'atlas-e2e.yaml')
      fs.writeFileSync(file, '测试条目: 同名图鉴别称，保留图鉴别称\n', { flag: 'wx' })
      created.push(file)
    }
    // 用主人复查，避免与相邻场景普通成员的同文查询触发框架去重。
    const removed = await ask(peer, '#图鉴别名原神删除 同名图鉴别称', owner)
    assert.match(removed.text, /已删除「同名图鉴别称」/)
    const after = await ask(peer, '#图鉴别名原神列表', owner)
    assert.match(after.text, /测试条目: 保留图鉴别称/)
    assert.doesNotMatch(after.text, /同名图鉴别称/)
    const other = await ask(peer, '#星铁图鉴别名列表', owner)
    assert.match(other.text, /测试条目: 同名图鉴别称，保留图鉴别称/)
  } finally {
    for (const file of created) fs.rmSync(file, { force: true })
  }
}
