/**
 * Issue 投稿机器人（GitHub Actions 内运行）
 *
 * 从正文取脚本来源（附件或 raw 直链）→ 拉取 → 静态校验 + 查重 → 通过则建分支，
 * 写入 plugins/<id>.js，开 PR 交维护者审查（标 待审核）。
 * registry.json 不在这里改：合并后由 build-registry 从 main 重建，避免并发丢条目。
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { isNewerVersion, parseHeader, validateSource } from "./header.mjs";

const token = process.env.GITHUB_TOKEN;
const repo = process.env.GITHUB_REPOSITORY;
const api = process.env.GITHUB_API_URL ?? "https://api.github.com";
const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf-8"));
const issue = event.issue;

if (!issue) process.exit(0);

const at = issue.user?.login ? `@${issue.user.login} ` : "";

/**
 * 调用 GitHub REST API
 * @param method - HTTP 方法
 * @param path - 相对 API 根的路径
 * @param payload - JSON 请求体
 * @returns 原始响应
 */
async function gh(method, path, payload) {
  return fetch(`${api}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
    body: payload ? JSON.stringify(payload) : undefined,
  });
}

/** 回贴评论 */
const comment = (body) => gh("POST", `/repos/${repo}/issues/${issue.number}/comments`, { body });

/**
 * 加标签，标签不存在时静默失败（仓库未预建标签不该阻断投稿流程）
 * @param target - issue 或 PR 编号
 * @param label - 标签名
 */
const addLabel = (target, label) =>
  gh("POST", `/repos/${repo}/issues/${target}/labels`, { labels: [label] });

/**
 * 删标签，缺失时静默失败
 * @param target - issue 或 PR 编号
 * @param label - 标签名
 */
const removeLabel = (target, label) =>
  gh("DELETE", `/repos/${repo}/issues/${target}/labels/${encodeURIComponent(label)}`);

/**
 * 置 issue 校验状态标签
 * @param passed - 是否通过
 */
async function setStatus(passed) {
  await addLabel(issue.number, passed ? "校验通过" : "校验未通过");
  await removeLabel(issue.number, passed ? "校验未通过" : "校验通过");
}

const urls = [...(issue.body ?? "").matchAll(/https?:\/\/[^\s)<>"']+/g)].map((hit) => hit[0]);
const sourceUrl = urls.find((url) =>
  /github\.com\/user-attachments\/|\/files\/\d+\/|\.js(\?|$)/i.test(url),
);

if (!sourceUrl) {
  await setStatus(false);
  await comment(
    `${at}⚠️ 未找到脚本。请把 \`.js\` 拖进文本框上传，或粘贴脚本 raw 直链，然后编辑本 issue 重新校验。`,
  );
  process.exit(0);
}

const isGitHub = /^https:\/\/([^/]+\.)?(github\.com|githubusercontent\.com)\//i.test(sourceUrl);
let source;
try {
  const res = await fetch(sourceUrl, isGitHub ? { headers: { Authorization: `Bearer ${token}` } } : {});
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  source = await res.text();
} catch (error) {
  await setStatus(false);
  await comment(`${at}❌ 拉取脚本失败：${error.message}`);
  process.exit(0);
}

const { id, header, errors } = validateSource(source);
if (errors.length) {
  await setStatus(false);
  await comment(
    `${at}❌ 校验未通过：\n${errors.map((error) => `- ${error}`).join("\n")}\n\n修正后编辑本 issue 重新校验。`,
  );
  process.exit(0);
}

const file = `plugins/${id}.js`;
const isUpdate = existsSync(file);
const oldVersion = isUpdate ? (parseHeader(readFileSync(file, "utf-8")).version ?? "0.0.0") : null;
const version = header.version ?? "0.0.0";

// 更新必须是严格递增的版本，杜绝同版本或降级盲覆盖（历史版本仍留在 git 提交记录里）
if (isUpdate && !isNewerVersion(version, oldVersion)) {
  await setStatus(false);
  await comment(
    `${at}❌ 更新被拒：新版本 v${version} 必须高于现版本 v${oldVersion}。请提高 @version 后编辑本 issue 重新校验。`,
  );
  process.exit(0);
}

writeFileSync(file, source);

const branch = `submit/${id}`;
execSync('git config user.name "github-actions[bot]"');
execSync('git config user.email "github-actions[bot]@users.noreply.github.com"');
execSync(`git checkout -B ${branch}`);
execSync(`git add ${file}`);
let changed = true;
try {
  execSync("git diff --cached --quiet HEAD");
  changed = false;
} catch {
  changed = true;
}
if (changed) {
  const type = isUpdate ? "chore" : "feat";
  const verb = isUpdate ? "update" : "add";
  execSync(`git commit -m "${type}(plugin): ${verb} ${id} v${version}"`);
  execSync(`git push -f origin ${branch}`);
}

const owner = repo.split("/")[0];
const open = await (
  await gh("GET", `/repos/${repo}/pulls?head=${owner}:${branch}&state=open`)
).json();
let pr;
if (Array.isArray(open) && open.length) {
  pr = open[0];
} else {
  pr = await (
    await gh("POST", `/repos/${repo}/pulls`, {
      title: `${isUpdate ? "update" : "add"} ${id} v${version}`,
      head: branch,
      base: "main",
      body: `Closes #${issue.number}`,
    })
  ).json();
}

if (pr?.number) await addLabel(pr.number, "待审核");
await setStatus(true);

const note = isUpdate ? `更新 v${oldVersion} → v${version}` : "新插件";
await comment(
  `${at}✅ 校验通过，${note}，已提交 PR 待维护者审查：${pr?.html_url ?? "PR 创建失败"}`,
);
console.log("done", id, pr?.html_url);
