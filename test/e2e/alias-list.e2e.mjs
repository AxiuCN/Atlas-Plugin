/**
 * 别名列表（文本命令）：验证插件在真实框架里被加载、能收发私聊消息。
 * 不依赖图鉴数据，作为 e2e 链路的基线。
 */
export const meta = { name: '别名列表' }

export default async function ({ peer, log }) {
  await peer.sendPrivateMessage({ user: '10000003', text: '#图鉴别名原神列表' })
  const reply = await peer.expectPrivateReply({ user: '10000003', match: /原神/ })
  log.info('收到回复', reply.text)
  if (!reply.text.includes('原神')) {
    throw new Error(`回复缺少「原神」：${reply.text}`)
  }
}
