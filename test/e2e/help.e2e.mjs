import assert from 'node:assert/strict'
import { ask } from './_group.mjs'

export const meta = { name: '普通群友查看图鉴帮助：由 Atlas 生成帮助图' }

export default async function ({ peer, framework }) {
  const start = framework.logs().length
  const reply = await ask(peer, '#图鉴帮助')
  assert.ok(reply.segments.some(s => s.type === 'image'), '帮助应返回图片，不能退回纯文本')
  assert.match(framework.logs().slice(start), /Atlas-Plugin\/atlas\/help/, '图片应来自图鉴帮助模板')
}
