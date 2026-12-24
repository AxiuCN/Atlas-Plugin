// 外部 PR 不恢复图鉴缓存，命途映射和形态别名仍须独立验证。
import { mod, checker } from './_helper.mjs'

const { hsrLabel } = await import(mod('components/constants.js'))
const { familyName, variantOf, variantDisplayName, variantAliases } = await import(mod('components/protagonist.js'))
const { check, finish } = checker()

const family = familyName('hsr', '{NICKNAME}')
const { label } = variantOf('hsr', { baseType: 'Finality' })
const name = variantDisplayName(family, label)
check('星铁命途：Finality → 终末', hsrLabel('Finality') === '终末')
check('开拓者列表按命途派生终末形态', name === '开拓者·终末', name)
check('列表缺命途时从详情读取', variantOf('hsr', {}, { base_type: 'Finality' }).label === '终末')
check('终末形态派生简称「终末主」', variantAliases('hsr', family, label, name).includes('终末主'))

finish()
