# 回归套件（test/）

`test/run.mjs` 运行顶层的 `*.test.mjs`，**不需要启动 bot**，直接跑真实生产代码路径（搜索、索引、缓存、渲染、命令编排）。

## 怎么跑

```bash
node test/run.mjs                 # 全部
node test/run.mjs --filter=cache  # 只跑文件名含 cache 的
node test/run.mjs --list          # 只列清单
pnpm test                         # 等价于 node test/run.mjs
node test/variant-family.test.mjs # 单个（任意 cwd 都行）
```

## 公共 CI 的端到端场景

Atlas CI 按 `ci/profile.mjs` 加载 `test/e2e/*.e2e.mjs`，在独立框架副本中通过 OneBot 发送消息。下列场景可在外部 PR 缺少图鉴缓存时运行。

- `alias-*` 检查群聊和私聊的写权限、星铁和绝区零前缀、三游列表、预设别名保护与跨游戏同名隔离。`alias-isolation` 在安装副本的自定义别名目录独占创建合成文件，结束时只清理本次新建的文件。
- `help` 检查群聊回复的图片段及 Atlas 渲染模板。`version-content` 在安装副本临时写入两项星铁新增内容，核对条目、总数和成员与主人的回复，再移除快照验证仅主人收到更新提示，结束时还原原始文件。
- `query` 和 `status` 按图鉴缓存状态验证查询让行和状态回复。有缓存时还检查角色图与子视图。内部 CI 缺失必需缓存时仍按原规则报错。

## 前置与「跳过」

套件依赖本机数据，**缺前置时打印「⏭ 跳过：原因」并以 0 退出**（不算失败）：

| 前置 | 何时缺 | 怎么补 |
|------|--------|--------|
| 图鉴数据（Hesperides 三游戏角色页，`tool/Hesperides/Hesperides/data/index.json`） | 未初始化 | `#图鉴初始化` / `#图鉴更新` |
| 浏览器（Edge / Chromium） | 没装或非 Windows | 设 `ATLAS_TEST_BROWSER=<可执行文件路径>`，或跳过渲染类套件 |
| git 替身（`test/.test-tmp/fake-git/git.exe`） | 首次运行 | 套件会自动执行 `test/fixtures/fake-git/build.ps1` 编译；编不出则跳过 |

## 约定

1. **任意 cwd 可跑**：路径一律经 `test/_helper.mjs` 推导，不写裸相对字面量、不写盘符绝对路径。
2. **不改动源数据**：临时产物写 `test/.test-tmp/`（gitignore）；确需临时改 `config/config.yaml` 的套件必须按原字节还原。
3. **只走公开 API**：套件不 import 生产代码的私有函数；需要桩时只用 `_helper.mjs` 的框架全局桩（logger/redis/cfg/segment）。
4. **文件名 `<主题>.test.mjs`**：主题写被测行为（`variant-family`、`cache-reload`…），不用 `check-`/`stage` 这类历史前缀；数据口径类用 `data-<游戏><页面>`。
5. **断言风格**：`_helper.mjs` 的 `checker()` 计数 + 末尾 `finish()` 按失败数退出。

## 目录

```
test/
├── _helper.mjs            公共设施（路径 / 前置 / 计数 / 框架全局桩）
├── run.mjs                运行器（顺序跑 + 汇总）
├── fixtures/fake-git/     git 替身源码与编译脚本（产物在 .test-tmp/，不入库）
└── *.test.mjs             套件
```

一次性排查脚本（`gi-relic-*`、`zzz-*`、`monster-facts*`、`dump-*`）与生成脚本（`gen-*`）**不入库**，留在开发机的 `.dsh/explore/`。
