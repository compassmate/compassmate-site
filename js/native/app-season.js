/**
 * 申请季共用计算 — 收藏页（申请季中心）、首页「我的申请季」卡、桌面组件供给共用一份，
 * 保证三个地方看到的顺序、天数、进度永远一致（全 App 一致性口径）。
 */
import { nextEventFor, upcomingEventsForFavorites, daysUntil } from './deadlines.js';
import { schoolKey } from './storage.js';

/** 倒计时文案：0=今天截止，1=明天截止，其余=还有 X 天；null（无日期）返回空串。 */
export function countdownText(days, lang = 'cn') {
  if (days === null || days === undefined) return '';
  if (lang === 'en') {
    if (days <= 0) return 'Due today';
    if (days === 1) return '1 day left';
    return `${days} days left`;
  }
  if (days <= 0) return '今天截止';
  if (days === 1) return '明天截止';
  return `还有 ${days} 天`;
}

/**
 * 收藏页排序：按各校下一个截止升序（最急置顶）；无结构化日期的排后面、按收藏时间。
 * 返回 [{ favorite, nextEvent, days }]。
 */
export function sortFavoritesForSeason(favorites, events, now = new Date()) {
  const rows = favorites.map((favorite) => {
    const nextEvent = nextEventFor(favorite.slug, favorite.level, events, now);
    return { favorite, nextEvent, days: nextEvent ? daysUntil(nextEvent, now) : null };
  });
  rows.sort((a, b) => {
    if (a.days !== null && b.days !== null) {
      if (a.days !== b.days) return a.days - b.days;
      return `${a.favorite.nameCn}`.localeCompare(`${b.favorite.nameCn}`);
    }
    if (a.days !== null) return -1;
    if (b.days !== null) return 1;
    return (a.favorite.addedAt ?? 0) - (b.favorite.addedAt ?? 0);
  });
  return rows;
}

/**
 * 首页「我的申请季」卡数据：最近一个截止 + 全部清单总进度。
 * checklists: storage.getAllChecklists() 的返回（{ [schoolKey]: Checklist }）。
 * 无收藏时返回 { empty: true }，首页显示引导卡。
 */
export function seasonSummary(favorites, checklists, events, now = new Date()) {
  if (!favorites.length) return { empty: true };
  const upcoming = upcomingEventsForFavorites(favorites, events, now);
  const next = upcoming[0] ?? null;

  let done = 0;
  let total = 0;
  for (const fav of favorites) {
    const cl = checklists[schoolKey(fav.slug, fav.level)];
    if (!cl) continue;
    total += cl.items.length;
    done += cl.items.filter((i) => i.done).length;
  }
  return {
    empty: false,
    nextEvent: next,
    daysToNext: next ? daysUntil(next, now) : null,
    checklistDone: done,
    checklistTotal: total,
  };
}

/** 单个清单的进度；条目为 0 时 ratio=null（UI 显示「清单为空」，不显示 100%）。 */
export function checklistProgress(checklist) {
  if (!checklist || !checklist.items?.length) return { done: 0, total: 0, ratio: null };
  const done = checklist.items.filter((i) => i.done).length;
  return { done, total: checklist.items.length, ratio: done / checklist.items.length };
}
