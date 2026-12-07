# CI 与数据缓存

> 本册说明 GitHub Actions 的两个 workflow、Hesperides 数据的缓存方式与维护流程。
> 数据本身不入库：缓存只存在于 Actions 缓存（按分支作用域、7 天未用自动过期），仓库里没有抓取产物。

## 1. 结构

```
push / PR（只读）
  .github/workflows/atlas-ci.yml
    ├─ resolve：读引擎 schema → 查默认分支上最新的数据缓存 key
    └─ ci：调用 AxiuCN/Yunzai-Plugin-CI 的 reusable workflow（六矩阵）
            submodules: true + 按 key 恢复数据

schedule / dispatch / push master（写）
  .github/workflows/atlas-data.yml
    ├─ select：run_number % 6 → 六种环境轮换
    └─ scrape：装框架与插件 → ci/scrape.mjs → 校验 → 存新缓存 → 删旧
```

公共侧只负责「按 key 恢复」；数据怎么产生、版本怎么算、旧缓存留几个，全部在本仓库。

## 2. 缓存 key

```
atlas-data-v1-<schema>-<version>
```

- `schema`：引擎 `src/schema/index.mjs` 的 `SCHEMA_VERSION`（产物契约版本）；
- `version`：数据内容版本，由 [`ci/data-version.mjs`](../ci/data-version.mjs) 计算：
  - 每个频道的 `indexHash` / `version` / `records` / `phaseVersions`；
  - 引擎 commit、图片数量与字节数；
  - **排除** `fetchedAt`、`status`（`ok`/`skipped` 会翻转）、`error`、`lastModified`——否则每天都会「有 diff」。

内容没变 → version 不变 → `actions/cache/save` 报 key 已存在 → 视为命中，不新增条目。
所以「保留最近 2 个 key」等价于「保留最近 2 次有 diff 的数据」。

schema 前缀保证：引擎产物契约变了，旧数据不会被误用（resolve 查不到就是无数据）。

## 3. 维护流程

`atlas-data.yml`：

1. **select**：`run_number % 6` 轮换 runner（ubuntu/windows/macos × Node 24/26），六次覆盖全部组合；
2. **checkout**：插件带子模块（钉住引擎 commit）；
3. **restore**：`restore-keys: atlas-data-v1-<schema>-` 取最新；命中即增量，未命中即全量；
   路径固定为 `plugin/tool/Hesperides/Hesperides/data`，与 save 逐字一致（含 `enableCrossOsArchive: true`）；
4. **Scrape and verify**：跑模板 runner 的 `data` 子命令（**不启动 Redis/bot，不跑测试**）：
   `data --script ci/scrape.mjs --data-path tool/Hesperides/Hesperides/data --timeout 140`
   - 用插件自己的 `runIncrementalScrape()`（与 `#图鉴更新` 同口径 `runtimeChannelIds()`）；
   - `--export` 重建索引；
   - `--verify` 只读体检；**任何一步失败都非 0 退出，缓存不保存**；
   - 脚本成功后 runner 把安装副本的数据**回写**到 checkout，save 与 restore 用同一个路径字符串；
   - 写 `$RUNNER_TEMP/atlas-data-version.json` 与 summary；
5. **save**：内容有变化（或本轮没恢复成功）时保存新 key（`actions/cache/save@v6`，同一路径 + `enableCrossOsArchive`）；
6. **prune**：只保留最近 2 个 `atlas-data-v1-<schema>-*`（默认分支），其余删除；
7. **summary / artifact**：版本、频道状态与条数、图片统计，日志与 JSON 一并上传。

超时：job 150 分钟；`--timeout 140` 兜底，让 runner 有时间写 `data-results.json` 并正常退出。

轮换到 macOS 时按 GitHub 的 10 倍分钟计费；预算敏感时可调整 `select` 的映射（例如只保留 Linux/Windows），但会牺牲那两种组合的抓取覆盖。

## 4. push CI

- 只读：`resolve` 列出默认分支上最新的同 schema key，交给模板恢复；
- 无缓存、fork PR、或接口不可用 → key 为空 → 不恢复，数据相关套件按既有约定跳过（exit 0），
  `env.json` 的 `data.key` 会记录本次有没有数据；
- 六格用**同一个精确 key**，不会出现半新半旧；
- 不等待维护任务、不触发抓取：测试对数据新鲜度不敏感（套件运行时取样）。

fork PR 不恢复数据，避免把抓取产物暴露给外部 PR 的 workflow run。

## 5. 失败语义

| 情况 | 行为 |
|---|---|
| 抓取失败 | job 失败，**不保存**，旧缓存继续可用 |
| `--verify` 不过 | 同上 |
| 保存冲突（同 key） | 视为幂等成功，继续清理 |
| 删除失败 | 只告警，不影响本轮 |
| 无缓存 | push CI 走无数据路径，套件跳过 |

## 6. 本地复现

```bash
# 算当前数据的版本
node ci/data-version.mjs --data-dir tool/Hesperides/Hesperides/data --json

# 只读预览将要删除的缓存（需要 GITHUB_TOKEN / GITHUB_REPOSITORY）
node ci/prune-caches.mjs --prefix atlas-data-v1-2- --dry-run

# 与维护 workflow 相同的抓取链路（在插件根执行，需先有可用 Node 与 pnpm）
node ci/scrape.mjs
```

## 7. 改这里之前

- 改 `data-version.mjs` 的字段会改变 key：先确认所有旧缓存都会自然失配（schema 前缀不变时，内容版本变化即可）；
- 改 `scrape.mjs` 的校验步骤时，**不允许在失败路径上保存缓存**；
- 轮换顺序与 `select` 的 case 分支一一对应，改顺序等于改覆盖节奏；
- 数据缓存不入库、不发布；不要把 `data/`、版本 JSON 或抓取日志提交进仓库。