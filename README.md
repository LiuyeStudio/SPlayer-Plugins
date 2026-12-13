# SPlayer-Plugins

LiuyeStudio 维护的 **SPlayer-Next-Mobile 插件市场索引**。

App 从 `registry` 分支拉取 `registry.json`，据此渲染插件市场卡片；点「安装 / 更新」时再按条目里的
`updateUrl` 单独下载脚本。索引与脚本分离，本仓库只做收录与分发入口，不执行任何第三方代码。

```
https://raw.githubusercontent.com/LiuyeStudio/SPlayer-Plugins/registry/registry.json
```

> [!IMPORTANT]
> 编写插件前请先阅读 **[插件开发文档](https://github.com/LiuyeStudio/SPlayer-Next-Mobile/blob/main/docs/plugins/index.md)**（`docs/plugins/index.md`）。
> 脚本头字段、可用 API、权限声明与编写规范均以该文档为准。

## 与上游的关系

本仓库参考 [SPlayer-Dev/plugins](https://github.com/SPlayer-Dev/plugins) 的目录结构、脚本头规则、
Issue 投稿机器人与 `registry` 分支发布方式，并做了以下调整：

| 项目       | 说明                                                                          |
| ---------- | ----------------------------------------------------------------------------- |
| 索引结构   | 沿用 `{ schema, count, plugins }`，条目字段对齐 App 的 `MarketPlugin` 类型     |
| 字段校验   | 必填 `@id`、`@name`、`@version`、`@author`、`@description`，长度上限与 App 端一致 |
| `@id` 规则 | 全小写，仅 `[a-z0-9._-]`，与文件名一致——App 安装时会小写规范化，大写会导致「已安装」状态对不上 |
| 初始内容   | `seed.json` 镜像收录上游 `registry` 分支现有条目（id 统一小写），版权与维护权归各脚本作者 |
| 索引合并   | `registry.json` = `plugins/*.js`（本仓库收录）+ `seed.json`（镜像收录），同 id 以本仓库脚本为准 |

App 侧同时保留上游索引与本站索引，并允许用户自行添加索引地址；两个索引同时启用时按
小写化后的 `MarketPlugin.id` 去重（与安装时的 id 规范化一致），靠前的索引优先。

## 目录结构

```
plugins/                       收录的插件脚本，文件名 <id>.js
seed.json                      镜像收录的外部插件索引（初始来自上游）
scripts/header.mjs             脚本头解析与静态校验规则
scripts/build-registry.mjs     聚合 scripts + seed 生成 registry.json
scripts/validate.mjs           全量校验（PR 与本地共用）
scripts/intake.mjs             Issue 投稿机器人：拉脚本、校验、开 PR
scripts/review-status.mjs      审核结果回写标签与 issue 通知
.github/workflows/             build-registry / check-submit / review-status / validate
```

`registry.json` 不进 `main`：`.gitignore` 忽略它，每次推到 `main` 后由 `build-registry` 从当前
`main` 全量重建并强推到 `registry` 分支，避免多人并发提交时丢条目。

## 索引字段

与 App 的 `MarketPlugin`（`shared/types/plugin.ts`）一一对应，不额外造字段：

| 字段          | 来源                                   | 说明                                     |
| ------------- | -------------------------------------- | ---------------------------------------- |
| `id`          | 文件名去掉 `.js`，须等于脚本头部 `@id` | 市场与已安装插件的唯一标识（全小写）     |
| `name`        | `@name`                                | 卡片标题                                 |
| `author`      | `@author`                              | 卡片作者                                 |
| `version`     | `@version`                             | 卡片版本，与本地版本比较得出「可更新」   |
| `description` | `@description`                         | 卡片描述                                 |
| `homepage`    | `@homepage`（可空）                    | 详情里的主页入口                         |
| `updateUrl`   | 本仓库 main 的 raw 地址，或 seed 中的外部地址 | 安装与一键更新拉取的脚本直链        |

App 端另有可选的 `kind`（音源 / 控制类）字段；索引不提供时由界面按名称与描述推断，故本仓库不输出。

## 提交流程

### 1. 准备插件

按 [插件开发文档](https://github.com/LiuyeStudio/SPlayer-Next-Mobile/blob/main/docs/plugins/index.md)
编写脚本，脚本头部必须声明：

```js
/**
 * @id 作者.插件名
 * @name 插件名
 * @version 1.0.0
 * @author 作者
 * @description 一句话说明
 * @homepage https://github.com/作者/仓库
 * @apiLevel 5
 * @grant network
 */
```

`@id` 全小写、全局唯一、上架后不可更改；用到受控接口时按 `@grant` 声明 `control` / `library` /
`api` / `ui` 权限（`network` 默认就有）。

### 2. 提 Issue

在本仓库新建 Issue，按用途选择「新建插件」或「更新插件」模板，填写 `@id`，把 `.js` 拖进文本框
或粘贴脚本 raw 直链。

机器人会自动拉取脚本并静态校验，把结果回贴到 Issue：

- **通过**：自动创建 Pull Request 转入审核
- **未通过**：回贴具体原因；按提示修正后编辑 Issue 即可自动复检（也可评论 `/recheck`）

### 3. 等待审核

维护者人工审核后合并，`build-registry` 自动重建 `registry.json` 并发布到 `registry` 分支，
App 端刷新市场即可看到；已安装旧版时会按 `@version` 提示一键更新。

更新插件只提高 `@version`，`@id` 保持不变；新版本必须严格高于现版本，否则机器人拒绝。

## 初始收录与版权

`seed.json` 的 8 个条目取自上游 [SPlayer-Dev/plugins](https://github.com/SPlayer-Dev/plugins) 的
`registry` 分支（抓取时 `count = 8`），`updateUrl` 仍指向上游 raw 地址：

- 本仓库**不代管**这些脚本，也不修改它们的代码
- 版权与维护权归各脚本作者，作者与主页保留在条目里
- 上游条目更新后，本仓库需手动同步 `seed.json`；也可以改用上游索引（App 内置该地址）而不依赖本仓库

后续在本仓库 `plugins/` 下收录的脚本，其版权归各自作者，作者提交即视为同意在本仓库分发。

## 许可

- 本仓库的脚本工具（`scripts/`、`.github/`）以 **AGPL-3.0** 发布，与 [SPlayer-Next-Mobile](https://github.com/LiuyeStudio/SPlayer-Next-Mobile) 一致
- `plugins/` 下各脚本的许可由作者在脚本内或独立文件声明；未声明时默认归作者所有，本仓库仅作分发
- `seed.json` 中的条目仅为索引元数据，不涉及脚本代码的再分发

## 免责声明

插件由第三方作者提供，本仓库只做静态校验与人工审核，无法保证其行为安全或可用。安装即表示你
自行承担风险：插件运行在 App 的插件沙箱中，但仍可能访问网络、修改播放状态或读写插件自己的数据
目录。请只安装你信任的插件，并在授予 `control` / `library` / `api` 权限前确认用途。
