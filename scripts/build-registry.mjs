/**
 * 生成 registry.json（App 拉取的市场索引）
 *
 * 来源有两处：
 * - `plugins/*.js`：本仓库收录的脚本，头部字段即索引字段，`updateUrl` 指向本仓库 main 的 raw
 * - `seed.json`：镜像收录的外部插件（初始为上游 SPlayer-Dev/plugins 的条目），`updateUrl`
 *   指向脚本作者原始托管地址，本仓库只做索引、不代管代码
 *
 * App 端 `MarketPlugin` 只认 id / name / author / version / description / homepage / updateUrl，
 * 索引只输出这些字段，不额外造字段。同 id 时本仓库脚本优先。
 */

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseHeader } from "./header.mjs";

const DIR = "plugins";
const SEED = "seed.json";
/** 本仓库脚本的 raw 前缀，CI 里由 workflow 覆盖成实际仓库地址 */
const RAW = process.env.REPO_RAW ?? "https://raw.githubusercontent.com/LiuyeStudio/SPlayer-Plugins/main";

/**
 * 扫描 plugins/ 生成索引条目
 * @returns 本仓库脚本条目
 */
function collectLocal() {
  return readdirSync(DIR)
    .filter((file) => file.endsWith(".js"))
    .map((file) => {
      const id = file.slice(0, -3);
      const header = parseHeader(readFileSync(`${DIR}/${file}`, "utf-8"));
      return {
        id,
        name: header.name ?? id,
        author: header.author ?? "",
        version: header.version ?? "0.0.0",
        description: header.description ?? "",
        homepage: header.homepage ?? "",
        updateUrl: `${RAW}/${DIR}/${file}`,
      };
    });
}

/**
 * 读取镜像收录条目
 * @returns seed.json 中的条目，文件不存在时为空数组
 */
function collectSeed() {
  if (!existsSync(SEED)) return [];
  const parsed = JSON.parse(readFileSync(SEED, "utf-8"));
  return Array.isArray(parsed.plugins) ? parsed.plugins : [];
}

const byId = new Map();
for (const entry of [...collectLocal(), ...collectSeed()]) {
  if (!entry?.id || byId.has(entry.id)) continue;
  byId.set(entry.id, {
    id: entry.id,
    name: entry.name ?? entry.id,
    author: entry.author ?? "",
    version: entry.version ?? "0.0.0",
    description: entry.description ?? "",
    homepage: entry.homepage ?? "",
    updateUrl: entry.updateUrl ?? "",
  });
}

const plugins = [...byId.values()].sort((left, right) => left.id.localeCompare(right.id));

writeFileSync(
  "registry.json",
  `${JSON.stringify({ schema: 1, count: plugins.length, plugins }, null, 2)}\n`,
);
console.log(`已生成 registry.json：${plugins.length} 个插件`);
