/**
 * 仓库内全量校验（PR 与本地运行共用）
 *
 * 校验 `plugins/*.js` 的头部必填、@id 与文件名一致、id 不重复；
 * 校验 `seed.json` 的条目字段与 updateUrl；敏感用法只作 warning 提示。
 * 任一错误即退出码 1。
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { DANGER_PATTERNS, validate, validateEntry } from "./header.mjs";

const DIR = "plugins";
const SEED = "seed.json";
let failed = false;
const seen = new Set();

const files = existsSync(DIR) ? readdirSync(DIR).filter((name) => name.endsWith(".js")) : [];

for (const file of files) {
  const id = file.slice(0, -3);
  if (seen.has(id)) {
    console.error(`${file}: 重复 id ${id}`);
    failed = true;
  }
  seen.add(id);

  const source = readFileSync(`${DIR}/${file}`, "utf-8");
  for (const error of validate(id, source).errors) {
    console.error(`${file}: ${error}`);
    failed = true;
  }
  for (const pattern of DANGER_PATTERNS) {
    if (pattern.test(source)) console.log(`::warning file=${DIR}/${file}::疑似敏感用法 ${pattern}`);
  }
}

if (existsSync(SEED)) {
  const parsed = JSON.parse(readFileSync(SEED, "utf-8"));
  const entries = Array.isArray(parsed.plugins) ? parsed.plugins : [];
  const seedIds = new Set();
  if (!Array.isArray(parsed.plugins)) {
    console.error(`${SEED}: 缺少 plugins 数组`);
    failed = true;
  }
  for (const entry of entries) {
    const name = `${SEED}: ${entry?.id ?? "<无 id>"}`;
    for (const error of validateEntry(entry)) {
      console.error(`${name}: ${error}`);
      failed = true;
    }
    if (seedIds.has(entry?.id)) {
      console.error(`${name}: 重复 id`);
      failed = true;
    }
    seedIds.add(entry?.id);
    if (seen.has(entry?.id)) console.warn(`${name}: 与 plugins/ 下同名脚本共存，索引以本仓库脚本为准`);
  }
}

console.log(`校验 ${seen.size} 个脚本，${failed ? "未通过" : "全部通过"}`);
process.exit(failed ? 1 : 0);
