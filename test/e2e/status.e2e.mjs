/**
 * 图鉴状态：有数据时出图，无数据时只提示普通群友稍后再查。
 * 数据是否就绪由框架目录里的产物判断，避免把「没恢复缓存」误判成插件坏了。
 */
export const meta = { name: '图鉴状态' }

export default async function ({ peer, framework, log }) {
  let hasData = false
  try {
    hasData = framework
      .readFile('plugins/Atlas-Plugin/tool/Hesperides/Hesperides/data/index.json')
      .includes('"schemaVersion"')
  } catch {
    hasData = false
  }

  await peer.sendPrivateMessage({ user: '10000003', text: '#图鉴状态' })
  const reply = await peer.expectPrivateReply({
    user: '10000003',
    match: message =>
      message.segments?.some(segment => segment.type === 'image') || /图鉴/.test(message.text)
  })
  log.info('收到回复', reply.text || '(图片)')

  if (hasData) {
    const hasImage = reply.segments?.some(segment => segment.type === 'image')
    if (!hasImage && !reply.text.includes('图鉴状态')) {
      throw new Error(`有数据时状态命令没有有效回复：${reply.text}`)
    }
  } else if (!reply.text.includes('资料还没准备好') || reply.text.includes('#图鉴初始化')) {
    throw new Error(`无数据时应提示普通用户稍后再查：${reply.text}`)
  }
}
