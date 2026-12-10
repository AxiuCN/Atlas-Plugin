// 图片补丁回归：补丁文件是否真的是 webp；整条记录全是占位图时能否按 record.meta.gameId 命中补丁
import fs from 'node:fs'
import path from 'node:path'
import { mod, pluginRoot, requireAtlasData, installFrameworkStubs, checker } from './_helper.mjs'

installFrameworkStubs()
requireAtlasData()

const { imgUrl } = await import(mod('components/sections/util.js'))
const { adaptToLegacyRecord } = await import(mod('model/HesperidesRepository.js'))
const { buildRelicData } = await import(mod('components/sections/relic/index.js'))
const { check, finish } = checker()

const galleryDir = path.join(pluginRoot, 'resources/patch/gallery/gi')
const patchNames = [
  'UI_RelicIcon_15004_1',
  'UI_RelicIcon_15004_2',
  'UI_RelicIcon_15004_3',
  'UI_RelicIcon_15004_5'
]

for (const name of patchNames) {
  const file = path.join(galleryDir, `${name}.webp`)
  const head = fs.existsSync(file) ? fs.readFileSync(file).subarray(0, 12).toString('latin1') : ''
  check(`图片补丁存在且是 webp：${name}`, head.startsWith('RIFF') && head.includes('WEBP'), head)
}

const placeholderImages = [{
  fieldPath: 'detail.parts.equip_ring.icon',
  originalValue: 'UI_RelicIcon_15004_1',
  localPath: 'images/_placeholder/unknown.svg',
  status: 'missing',
  placeholder: true
}]
check('全占位记录按 gameId 兜底命中图片补丁',
  imgUrl(placeholderImages, 'detail.parts.equip_ring.icon', 'gi')
    .includes('resources/patch/gallery/gi/UI_RelicIcon_15004_1.webp'))

const recordFile = path.join(pluginRoot, 'tool/Hesperides/Hesperides/data/records/gi/nanoka/artifact/15004.json')
if (fs.existsSync(recordFile)) {
  const raw = JSON.parse(fs.readFileSync(recordFile, 'utf8'))
  const record = adaptToLegacyRecord('hes/gi/nanoka/artifact/15004.json', raw)
  const data = buildRelicData('gi', record)
  const parts = (data.sections || []).find(section => section.title === '部件')
  const icons = (parts?.items || []).map(item => item.icon || '')
  const patched = icons.filter(icon => icon.includes('resources/patch/gallery/gi/UI_RelicIcon_15004_'))
  check('15004 的四个部件使用补丁图', patched.length === 4, patched.map(x => path.basename(x)).join(','))
} else {
  console.log('  ⏭ 跳过 15004 记录断言：当前数据里没有该记录')
}

finish()
