// 页面标签：同一 pageKey 在不同游戏的叫法（绝区零的音擎页 keys 仍是 weapon）
import { mod, requireAtlasData, checker, installFrameworkStubs } from './_helper.mjs'

installFrameworkStubs()
requireAtlasData()

const { pageLabel } = await import(mod('components/constants.js'))
const { search, loadRecord } = await import(mod('model/AtlasService.js'))
const { buildDetailData } = await import(mod('components/queryUtils.js'))

const { check, finish } = checker()

console.log('=== ① 按游戏覆盖 ===')
check('绝区零音擎页显示「音擎」', pageLabel('weapon', 'zzz') === '音擎', pageLabel('weapon', 'zzz'))
check('原神武器页仍是「武器」', pageLabel('weapon', 'gi') === '武器', pageLabel('weapon', 'gi'))
check('星铁光锥不受影响', pageLabel('lightcone', 'hsr') === '光锥', pageLabel('lightcone', 'hsr'))
check('绝区零驱动盘保持「驱动盘」', pageLabel('equipment', 'zzz') === '驱动盘', pageLabel('equipment', 'zzz'))
check('未知 pageKey 回退自身', pageLabel('unknown_page', 'zzz') === 'unknown_page')

console.log('\n=== ② 真实数据：搜索与详情 ===')
{
  const hit = search('zzz', '硫磺石').results.find((item) => item.pageKey === 'weapon')
  if (hit) {
    check('搜索结果标题是「音擎」', hit.pageTitle === '音擎', hit.pageTitle)
    const data = buildDetailData('zzz', { ...hit, record: loadRecord(hit.filePath) })
    check('详情页标题是「音擎」', data.pageTitle === '音擎', data.pageTitle)
  } else {
    console.log('  ⏭ 未命中绝区零音擎，跳过真实数据断言')
  }
}

finish()
