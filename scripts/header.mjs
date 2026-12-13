/**
 * 脚本头部解析与静态校验
 *
 * 与 App 端 loader（`src/platform/android/plugin-host/manifest.ts`）保持同一套规则：
 * 只读取源码开头的块注释里的 `@key value`，不执行任何第三方代码。
 * 字段长度上限与 App 的 `FIELD_LIMITS` 对齐，避免「市场收录了但装不上」。
 */

/** 各头部字段长度上限（与 App 端一致） */
export const LIMITS = {
  id: 64,
  grant: 128,
  name: 64,
  description: 512,
  author: 64,
  version: 36,
  apiLevel: 8,
  homepage: 1024,
  updateUrl: 1024,
  changelog: 1000,
};

/** 与 App 的 PLUGIN_GRANTS 一致 */
export const GRANTS = ["network", "control", "ui", "library", "api"];

/** @id 规范化后只允许小写字母、数字与 `._-`，与 App 的 normalizeId 一致 */
const ID_RE = /^[a-z0-9._-]{1,64}$/;

/** 语义化版本号，与 App 的 isNewerVersion 解析规则一致 */
const VERSION_RE = /^\d+(\.\d+){0,3}(-[0-9A-Za-z.]+)?$/;

/** 首个块注释（`/*` 或 `/**` 或 `/*!`），与 App 的 BLOCK_COMMENT_RE 一致 */
const BLOCK_COMMENT_RE = /^\s*\/\*[\s\S]*?\*\//;

/** `@key value` 行，兼容 `* @key value` 与各类空白 */
const HEADER_LINE_RE = /^\s*\*?\s*@(\w+)\s+(.+)$/;

/**
 * 解析脚本头部 JSDoc 字段
 * @param source - 脚本源码
 * @returns 字段键值表，超长值按上限截断
 */
export function parseHeader(source) {
  const out = {};
  const matched = BLOCK_COMMENT_RE.exec(source);
  const block = matched ? matched[0].slice(2, -2) : source.slice(0, 3000);
  for (const line of block.split(/\r?\n/)) {
    const hit = HEADER_LINE_RE.exec(line);
    if (!hit) continue;
    const key = hit[1] === "updateURL" ? "updateUrl" : hit[1];
    if (!(key in LIMITS)) continue;
    const limit = LIMITS[key];
    out[key] = hit[2].trim().slice(0, limit);
  }
  return out;
}

/**
 * 校验脚本源码本身（不涉及文件名）
 * @param source - 脚本源码
 * @returns id 解析出的 @id；header 全部字段；errors 错误数组（空数组即通过）
 */
export function validateSource(source) {
  const header = parseHeader(source);
  const errors = [];

  if (!header.id) errors.push("缺少 @id");
  else if (!ID_RE.test(header.id))
    errors.push(`@id 非法（只允许小写字母、数字与 ._-，且不超过 64 字符）：${header.id}`);

  if (!header.name) errors.push("缺少 @name");
  if (!header.version) errors.push("缺少 @version");
  else if (!VERSION_RE.test(header.version)) errors.push(`@version 非法：${header.version}`);
  if (!header.author) errors.push("缺少 @author");
  if (!header.description) errors.push("缺少 @description");
  if (header.apiLevel && !/^[1-9]\d*$/.test(header.apiLevel))
    errors.push(`@apiLevel 必须为正整数：${header.apiLevel}`);

  // 联网权限由宿主默认提供，其余权限按声明校验
  const declared = [
    "network",
    ...(header.grant ?? "")
      .split(/[,\s]+/)
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean),
  ];
  for (const grant of declared) {
    if (!GRANTS.includes(grant))
      errors.push(`未知权限 @grant：${grant}（仅支持 ${GRANTS.join(" / ")}）`);
  }

  // 用到受控接口却没声明对应权限，装上后必然被拒，提前在收录阶段拦下
  const requiredGrants = [
    [
      "control",
      /\bsplayer\.player\.(play|pause|next|prev|seek|setVolume|getPosition|getStatus|getNowPlaying|playTrack|addToQueue|stop|setPlayMode)\b/,
    ],
    ["library", /\bsplayer\.music\.searchLibrary\b/],
    ["api", /\bsplayer\.api\.call\b/],
    ["ui", /\bsplayer\.notify\b/],
  ];
  for (const [grant, pattern] of requiredGrants) {
    if (pattern.test(source) && !declared.includes(grant))
      errors.push(`脚本调用了 ${grant} 权限接口，需声明 @grant ${grant}`);
  }

  return { id: header.id, header, errors };
}

/**
 * 仓库内校验：源码校验之外，额外要求 @id 与文件名一致
 * @param id - 文件名去掉 `.js` 的部分
 * @param source - 脚本源码
 * @returns 校验结果
 */
export function validate(id, source) {
  const result = validateSource(source);
  if (result.id && result.id !== id)
    result.errors.push(`@id（${result.id}）与文件名（${id}）不一致`);
  return result;
}

/**
 * 索引条目校验：App 的 MarketPlugin 只认下列字段，缺一个市场卡片就不完整
 * @param entry - 种子或索引条目
 * @returns 错误数组（空数组即通过）
 */
export function validateEntry(entry) {
  const errors = [];
  if (!entry || typeof entry !== "object") return ["条目不是对象"];
  for (const key of ["id", "name", "version", "updateUrl"]) {
    if (typeof entry[key] !== "string" || entry[key].trim() === "")
      errors.push(`缺少 ${key}`);
  }
  if (typeof entry.id === "string" && !ID_RE.test(entry.id))
    errors.push(`id 非法：${entry.id}`);
  if (typeof entry.updateUrl === "string" && !/^https:\/\//.test(entry.updateUrl))
    errors.push(`updateUrl 必须为 https 直链：${entry.updateUrl}`);
  if (typeof entry.version === "string" && entry.version && !VERSION_RE.test(entry.version))
    errors.push(`version 非法：${entry.version}`);
  for (const key of ["description", "author", "homepage"]) {
    if (entry[key] !== undefined && typeof entry[key] !== "string")
      errors.push(`${key} 必须为字符串`);
  }
  return errors;
}

/**
 * remote 版本是否严格高于 current：逐段数字比较，缺省段按 0，非数字段按 0
 * @param remote - 新版本号
 * @param current - 现版本号
 * @returns 严格更高时为 true
 */
export function isNewerVersion(remote, current) {
  const parse = (value) =>
    String(value)
      .trim()
      .replace(/^v/i, "")
      .split(/[.+-]/)
      .map((segment) => Number(segment) || 0);
  const left = parse(remote);
  const right = parse(current);
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const a = left[index] ?? 0;
    const b = right[index] ?? 0;
    if (a !== b) return a > b;
  }
  return false;
}

/** 仅供人工注意的敏感用法（沙箱才是真边界，这里只提示不拦截） */
export const DANGER_PATTERNS = [
  /\beval\s*\(/,
  /\bnew\s+Function\s*\(/,
  /child_process/,
  /process\.(env|exit|binding|mainModule)/,
  /require\s*\(\s*['"]/,
];
