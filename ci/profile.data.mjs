/**
 * 数据维护 workflow 的 profile
 *
 * 只装框架与插件（不装 companion、不跑 e2e），在 install 之后执行 ci/scrape.mjs。
 */
export default {
  schema: 1,
  plugin: { dir: '.' },
  identity: {
    selfId: '10000001',
    masterId: '10000002',
    groups: [{ id: '200000001', name: 'CI 测试群' }],
    friends: [{ id: '10000003', nickname: '测试用户' }]
  }
}
