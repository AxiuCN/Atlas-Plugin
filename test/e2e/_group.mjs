export const group = '200000001'
export const owner = '10000002'
export const member = '10000003'

// 取当前群的下一条回复，由场景检查内容，错误回复立即失败。
export async function ask (peer, text, user = member) {
  await peer.sendGroupMessage({ group, user, text })
  return peer.expectGroupReply({ group })
}
