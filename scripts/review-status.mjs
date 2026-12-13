/**
 * 维护者在 PR 提交 review 后：同步 PR 状态标签，并把结果回贴到关联 issue 通知投稿人
 *
 * PR 由机器人创建（作者不是投稿人），审核结果必须经 PR 正文的 Closes #N 回到原 issue，
 * 否则投稿人在 issue 上看不到驳回意见。
 */

import { readFileSync } from "node:fs";

const token = process.env.GITHUB_TOKEN;
const repo = process.env.GITHUB_REPOSITORY;
const api = process.env.GITHUB_API_URL ?? "https://api.github.com";
const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf-8"));
const pr = event.pull_request;
const review = event.review;
const number = pr.number;
const state = review.state;

/**
 * 调用 GitHub REST API
 * @param method - HTTP 方法
 * @param path - 相对 API 根的路径
 * @param payload - JSON 请求体
 * @returns 原始响应
 */
const gh = (method, path, payload) =>
  fetch(`${api}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
    body: payload ? JSON.stringify(payload) : undefined,
  });

const add = (target, label) =>
  gh("POST", `/repos/${repo}/issues/${target}/labels`, { labels: [label] });
const remove = (target, label) =>
  gh("DELETE", `/repos/${repo}/issues/${target}/labels/${encodeURIComponent(label)}`);

/**
 * 从 PR 正文的 Closes #N 取关联 issue 号
 * @returns issue 号，取不到时为 null
 */
const linkedIssue = () => {
  const matched = (pr.body ?? "").match(/#(\d+)/);
  return matched ? Number(matched[1]) : null;
};

/**
 * 回贴到关联 issue 并 @ 投稿人
 * @param body - 回复正文
 */
async function notifyIssue(body) {
  const issueNumber = linkedIssue();
  if (!issueNumber) return;
  const res = await gh("GET", `/repos/${repo}/issues/${issueNumber}`);
  const issue = res.ok ? await res.json() : null;
  const at = issue?.user?.login ? `@${issue.user.login} ` : "";
  await gh("POST", `/repos/${repo}/issues/${issueNumber}/comments`, { body: at + body });
}

if (state === "approved") {
  await add(number, "已通过");
  await remove(number, "待审核");
  await remove(number, "已拒绝");
  await notifyIssue("✅ 审核通过，合并后即收录到插件市场。");
} else if (state === "changes_requested") {
  await add(number, "已拒绝");
  await remove(number, "待审核");
  await remove(number, "已通过");
  const note = review.body?.trim() ? `\n\n> ${review.body.trim().replace(/\n/g, "\n> ")}` : "";
  await notifyIssue(
    `❌ 维护者请求修改：${note}\n\n请按意见修改脚本后，编辑本 issue 触发重新校验（或评论 \`/recheck\`）。`,
  );
}
