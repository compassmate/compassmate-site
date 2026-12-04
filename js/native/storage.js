/**
 * 本地存储层 — 四件原生功能共用的数据地基。
 *
 * 口径（packaging-plan / privacy-policy 快照版）：无账号、无后端；
 * 收藏、清单、测算结论、提醒开关、一句话全部只存设备本地，卸载即删，不回传。
 * 存储介质（2026-12-01 迁移）：以 @capacitor/preferences（原生存储）为准——
 * 它不随网页域名（节点）变化，用户换节点打开 App 时收藏/清单还在；
 * localStorage 只作同源备份与迁移来源。上层 API 保持同步：数据常驻内存，
 * 启动时先用 localStorage 同步垫底，再由 initStorage() 异步与 Preferences
 * 对账（Preferences 有值以它为准；只有 localStorage 有的键一次性搬上去）。
 * 插件不可用（浏览器预览/测试）时自动退回纯 localStorage，与旧行为一致。
 * 键前缀 cm:，值 JSON，带 schema 版本号。上层一律通过这里的 API 读写。
 *
 * 数据结构：
 *   favorites:     Favorite[]                       收藏（本科/研究生分开收藏）
 *   checklists:    { [schoolKey]: Checklist }       申请清单
 *   assessments:   { [schoolKey]: Assessment }      门槛对照/录取测算结论
 *   notes:         { [schoolKey]: string }          分享卡上的一句话（用户自填）
 *   reminderPrefs: { [schoolKey]: { enabled } }     截止提醒开关（校级总开关）
 *   compare:       CompareEntry[]                   对比清单（名单行「对比」键加入的学校，
 *                                                   2026-12-03 定稿纠正轮随三键行补入；
 *                                                   对比页本体由对比功能轮补建）
 *   uiLang:        'zh' | 'en'                      界面语言的用户明确选择（没选过则无此键，
 *                                                   前端按系统语言解析，见 frontend 的 resolveInitialLang）
 *
 *   schoolKey = `${slug}|${level}`，level ∈ 'undergrad' | 'grad'
 *   Favorite   = { slug, level, region, country?, nameCn, nameEn, addedAt }
 *                region ∈ 'us'|'ca'|'uk'|'au'|'eu'|'jp'；country 为欧洲校的国家码（DE/NL/FR/IE/CH）
 *   Checklist  = { templateId, templateVersion, createdAt, updatedAt,
 *                  items: [{ id, text, done }] }
 *   Assessment = { verdict, labelCn, labelEn, updatedAt }
 *                verdict ∈ 'reach'|'match'|'safety'（美国冲刺/匹配/保底）
 *                        | 'met'|'edge'|'below'（其他地区：达到/边缘/低于官方门槛）
 */

const PREFIX = 'cm:';
const SCHEMA_VERSION = 1;

const KEYS = {
  favorites: 'favorites',
  checklists: 'checklists',
  assessments: 'assessments',
  notes: 'notes',
  reminderPrefs: 'reminder-prefs',
  reminderFired: 'reminder-fired',
  compare: 'compare',
  uiLang: 'ui-lang',
};

/* 内存镜像：所有同步读写的落点。启动先由 localStorage 垫底，
 * initStorage() 再与 Preferences（为准的存储）对账。 */
const memory = new Map();
const dirty = new Set(); // 对账完成前被写/清过的键：对账时以内存为准
let prefsPromise = null;
let hydrated = false;

function backend() {
  // 延迟取，便于测试注入替身、也避免模块加载期就依赖浏览器环境
  return globalThis.localStorage ?? null;
}

function lsReadRaw(key) {
  try {
    return backend()?.getItem(PREFIX + key) ?? null;
  } catch {
    return null;
  }
}

function prefs() {
  // 只认原生桥注入的插件对象（App 实际运行形态）。不走 ESM 兜底：其 web 代理
  // 对象带 then 陷阱，被 Promise 当作 thenable 时会抛未实现异常（Node 测试实测）。
  // 无桥（浏览器预览/测试）→ 返回 null，全程纯 localStorage。
  if (!prefsPromise) {
    prefsPromise = Promise.resolve(globalThis.Capacitor?.Plugins?.Preferences ?? null);
  }
  return prefsPromise;
}

function clone(value) {
  return value === undefined ? value : JSON.parse(JSON.stringify(value));
}

function read(key, fallback) {
  if (!memory.has(key)) {
    const raw = lsReadRaw(key);
    if (raw == null) return fallback;
    try {
      const parsed = JSON.parse(raw);
      if (parsed == null) return fallback;
      memory.set(key, parsed);
    } catch {
      return fallback;
    }
  }
  const v = memory.get(key);
  return v === undefined ? fallback : clone(v);
}

function write(key, value) {
  memory.set(key, clone(value));
  if (!hydrated) dirty.add(key);
  try {
    backend()?.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* 存储满/无痕模式：静默失败，上层状态以内存为准，不让 App 崩 */
  }
  // 写穿到 Preferences（为准的存储）；失败静默，localStorage 备份仍在。
  prefs()
    .then((p) => {
      if (!p?.set) return;
      return p.set({ key: PREFIX + key, value: JSON.stringify(value) });
    })
    .catch(() => {});
}

/**
 * 启动对账（cm-bridge init 里 await 一次）：把 Preferences 的数据载入内存。
 * - Preferences 有该键且启动窗口内未被写过 → 以 Preferences 为准；
 * - 只有 localStorage 有 → 一次性搬运到 Preferences（老用户换节点不丢数据的前提）；
 * - 启动窗口内已写/清过的键 → 以内存为准并回写/删除 Preferences。
 * 无插件时直接返回 false，全程纯 localStorage（旧行为）。
 */
export async function initStorage() {
  if (hydrated) return true;
  const p = await prefs();
  if (!p?.get) {
    hydrated = true;
    return false;
  }
  for (const key of Object.values(KEYS)) {
    try {
      if (dirty.has(key)) {
        if (memory.has(key)) {
          await p.set({ key: PREFIX + key, value: JSON.stringify(memory.get(key)) }).catch(() => {});
        } else {
          await p.remove({ key: PREFIX + key }).catch(() => {});
        }
        continue;
      }
      const { value } = await p.get({ key: PREFIX + key });
      if (value != null) {
        try {
          memory.set(key, JSON.parse(value));
        } catch {
          /* 坏值忽略，保留 localStorage 垫底 */
        }
      } else {
        const raw = lsReadRaw(key);
        if (raw != null) {
          if (!memory.has(key)) {
            try {
              memory.set(key, JSON.parse(raw));
            } catch {
              /* 垫底失败则跳过该键 */
              continue;
            }
          }
          await p.set({ key: PREFIX + key, value: raw }).catch(() => {});
        }
      }
    } catch {
      /* 单键对账失败不挡其他键与启动 */
    }
  }
  hydrated = true;
  return true;
}

export function schoolKey(slug, level) {
  return `${slug}|${level}`;
}

export function parseSchoolKey(key) {
  const [slug, level] = String(key).split('|');
  return { slug, level };
}

/* ---------------- 收藏 ---------------- */

export function getFavorites() {
  return read(KEYS.favorites, []);
}

export function isFavorite(slug, level) {
  return getFavorites().some((f) => f.slug === slug && f.level === level);
}

export function addFavorite(fav) {
  const list = getFavorites();
  if (list.some((f) => f.slug === fav.slug && f.level === fav.level)) return list;
  const next = [...list, { ...fav, addedAt: fav.addedAt ?? Date.now() }];
  write(KEYS.favorites, next);
  return next;
}

/** 取消收藏：只删收藏本身；清单与提醒的联动清除由调用方走 checklist/reminders 模块处理。 */
export function removeFavorite(slug, level) {
  const next = getFavorites().filter((f) => !(f.slug === slug && f.level === level));
  write(KEYS.favorites, next);
  return next;
}

/* ---------------- 对比清单（2026-12-03 定稿纠正轮） ----------------
 * CompareEntry = { slug, level, region }，level 与收藏同口径
 * （'undergrad' | 'grad'）。名单行三键行的「对比」键切换加入状态；
 * 对比页本体已由 2026-12-03 对比功能轮补建（frontend 的 compare 视图），
 * 本层只负责名单的本地持久化；地区锁与 3 所上限在桥层（cm-bridge）
 * 按定稿口径拦截，本层 toggle 口径不变。 */

export function getCompareList() {
  return read(KEYS.compare, []);
}

export function isInCompare(slug, level) {
  return getCompareList().some((c) => c.slug === slug && c.level === level);
}

export function toggleCompare(entry) {
  const list = getCompareList();
  const has = list.some((c) => c.slug === entry.slug && c.level === entry.level);
  const next = has
    ? list.filter((c) => !(c.slug === entry.slug && c.level === entry.level))
    : [...list, { slug: entry.slug, level: entry.level, region: entry.region, addedAt: Date.now() }];
  write(KEYS.compare, next);
  return next;
}

/** 清空对比清单（2026-12-03 对比功能轮）：对比页「清空对比」钮用——
 * 定稿 CompareView onClear 口径（清空并关页），关页由前端层处理。 */
export function clearCompareList() {
  write(KEYS.compare, []);
  return [];
}

/* ---------------- 申请清单 ---------------- */

export function getChecklist(key) {
  return read(KEYS.checklists, {})[key] ?? null;
}

export function saveChecklist(key, checklist) {
  const all = read(KEYS.checklists, {});
  all[key] = { ...checklist, updatedAt: Date.now() };
  write(KEYS.checklists, all);
  return all[key];
}

export function deleteChecklist(key) {
  const all = read(KEYS.checklists, {});
  delete all[key];
  write(KEYS.checklists, all);
}

export function getAllChecklists() {
  return read(KEYS.checklists, {});
}

/* ---------------- 测算/对照结论 ---------------- */

export function getAssessment(key) {
  return read(KEYS.assessments, {})[key] ?? null;
}

export function setAssessment(key, assessment) {
  const all = read(KEYS.assessments, {});
  all[key] = { ...assessment, updatedAt: Date.now() };
  write(KEYS.assessments, all);
  return all[key];
}

/* ---------------- 分享卡一句话 ---------------- */

export function getNote(key) {
  return read(KEYS.notes, {})[key] ?? '';
}

export function setNote(key, text) {
  const all = read(KEYS.notes, {});
  const trimmed = String(text ?? '').trim();
  if (trimmed) all[key] = trimmed;
  else delete all[key];
  write(KEYS.notes, all);
}

/* ---------------- 提醒开关 ---------------- */

export function isReminderEnabled(key) {
  return read(KEYS.reminderPrefs, {})[key]?.enabled === true;
}

export function setReminderEnabled(key, enabled) {
  const all = read(KEYS.reminderPrefs, {});
  all[key] = { enabled: Boolean(enabled) };
  write(KEYS.reminderPrefs, all);
}

/* ---------------- 提醒已安排记录（防重复弹） ---------------- */

/**
 * 已安排过提醒的事件：{ [notificationId]: { f: 自然触发时刻 ISO, k: schoolKey } }。
 * 回前台/快照更新重排时据此跳过已安排过的事件，避免临期事件每次回前台都补弹一次。
 */
export function getReminderFired() {
  return read(KEYS.reminderFired, {});
}

export function setReminderFired(map) {
  write(KEYS.reminderFired, map);
}

export function clearReminderFiredForSchool(key) {
  const all = read(KEYS.reminderFired, {});
  let changed = false;
  for (const id of Object.keys(all)) {
    if (all[id]?.k === key) {
      delete all[id];
      changed = true;
    }
  }
  if (changed) write(KEYS.reminderFired, all);
}

/* ---------------- 界面语言 ---------------- */

/** 用户明确选过的界面语言；没选过返回 null（前端此时按系统语言解析）。 */
export function getUiLang() {
  const v = read(KEYS.uiLang, null);
  return v === 'zh' || v === 'en' ? v : null;
}

export function setUiLang(lang) {
  if (lang !== 'zh' && lang !== 'en') return;
  write(KEYS.uiLang, lang);
}

/* ---------------- 杂项 ---------------- */

export function storageSchemaVersion() {
  return SCHEMA_VERSION;
}

/** 清空全部本地数据（「我的」页的重置入口用；隐私口径：数据只在本机，删了即净）。 */
export function clearAllLocalData() {
  for (const key of Object.values(KEYS)) {
    memory.delete(key);
    if (!hydrated) dirty.add(key); // 对账时按内存为准删 Preferences，防复活
    try {
      backend()?.removeItem(PREFIX + key);
    } catch {
      /* 忽略 */
    }
    prefs()
      .then((p) => {
        if (!p?.remove) return;
        return p.remove({ key: PREFIX + key });
      })
      .catch(() => {});
  }
}
