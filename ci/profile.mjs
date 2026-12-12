/**
 * push / PR 的 CI profile
 *
 * - 与 miao-plugin 共存：克隆到框架 plugins/ 后统一安装（正式部署也是这套组合）
 * - 测试数据由维护 workflow 写入 Actions 缓存，模板按精确 key 恢复；内部 CI 缺缓存即失败，外部 fork 的 PR 允许缺公开数据
 * - 身份用合成号码，禁止真实 QQ 号
 */
export default {
  schema: 1,
  plugin: { dir: '.' },
  companions: [
    // miao 接手角色面板时通过 TRSS runtime 读取 genshin 的 NoteUser。
    { repo: 'https://github.com/TimeRainStarSky/Yunzai-genshin.git', ref: '0290a17cd42c52671e3130fe4a0a5aa38a64faa4', dir: 'genshin' },
    { repo: 'https://github.com/AxiuCN/miao-plugin.git', dir: 'miao-plugin' }
  ],
  identity: {
    selfId: '10000001',
    masterId: '10000002',
    groups: [
      {
        id: '200000001',
        name: 'CI 测试群',
        members: [
          { id: '10000002', nickname: '主人', role: 'owner' },
          { id: '10000003', nickname: '测试用户', role: 'member' }
        ]
      }
    ],
    friends: [{ id: '10000003', nickname: '测试用户' }]
  },
  e2e: {
    dirs: ['test/e2e'],
    timeouts: { scenario: 180000, expect: 60000 }
  }
}