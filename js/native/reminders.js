/**
 * 截止日期提醒 — 行为口径见 native-features-prep.md 第 1 节：
 *   - 校级总开关；打开后该校每个未过期截止事件各一条提醒，默认提前 7 天、当地 09:00；
 *   - 通知标题「距{校名}{轮次}截止还有 N 天」，正文带截止日期与入学季；
 *     点通知直达该校详情页（extra.schoolKey 供前端路由）；
 *   - 权限被拒 → 返回 permissionDenied，UI 把开关回弹并提示去系统设置；
 *   - 取消收藏 → 该校待发通知同步取消（日历事件不自动删，归用户管）；
 *   - 快照更新/时区变化/App 回前台 → rescheduleAll 重算（日期变了自动改注册）。
 *
 * 「加入日历」：Capacitor 核心无日历插件，这里生成 .ics 文件经系统分享/打开
 * 调起 iOS 的「添加到日历」面板（一校一次写入全部未过期事件，含提前 7 天 VALARM）。
 * 将来若换原生插件（如 @ebarooni/capacitor-calendar），只替换 addToCalendar 函数体。
 */
import { getPlugin } from './plugins.js';
import {
  schoolKey,
  getFavorites,
  isReminderEnabled,
  getReminderFired,
  setReminderFired,
  clearReminderFiredForSchool,
} from './storage.js';
import { eventsForSchool, transferEventsForSchool, effectiveDate, daysUntil, getDeadlineTable } from './deadlines.js';

export const REMIND_LEAD_DAYS = 7;
export const REMIND_HOUR = 9;

/** FNV-1a 稳定哈希 → 31 位正整数通知 ID（同校同事件重复调度得到同一 ID，天然防重复）。 */
export function notificationIdFor(key, event) {
  const s = `${key}|${event.labelCn}|${event.date ?? event.month ?? ''}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) % 2147483647;
}

/** 事件的「自然」触发时刻：截止日 −7 天的当地 09:00（不做临期补弹平移）。 */
export function naturalFireDate(event) {
  const d = effectiveDate(event);
  if (!d) return null;
  const fire = new Date(d);
  fire.setDate(fire.getDate() - REMIND_LEAD_DAYS);
  fire.setHours(REMIND_HOUR, 0, 0, 0);
  return fire;
}

/** 提醒触发时刻：截止日 −7 天的当地 09:00。若该时刻已过但截止未到（临期才开开关），
 *  改为 1 分钟后触发，标题天数按实际剩余天数算（正常路径下恰为 7，与规格文案一致）。 */
export function reminderFireDate(event, now = new Date()) {
  const d = effectiveDate(event);
  if (!d) return null;
  const fire = new Date(d);
  fire.setDate(fire.getDate() - REMIND_LEAD_DAYS);
  fire.setHours(REMIND_HOUR, 0, 0, 0);
  if (fire <= now) {
    const deadlineEnd = new Date(d);
    deadlineEnd.setHours(23, 59, 59, 999);
    if (now > deadlineEnd) return null;
    return new Date(now.getTime() + 60000);
  }
  return fire;
}

function formatDate(d, lang) {
  if (lang === 'en') {
    return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}

/* 英文通知里的入学季：对照表在 cm-ui.js（页面全局函数）；没有页面环境时原样返回 */
const termEn = (t) => (typeof globalThis.cmEntryTermEn === 'function' ? globalThis.cmEntryTermEn(t) : t);

/** 组装一条通知（纯函数，可单测）。 */
export function buildNotification(key, fav, event, lang = 'cn', now = new Date()) {
  const fire = reminderFireDate(event, now);
  if (!fire) return null;
  const daysAtFire = Math.max(0, daysUntil(event, fire) ?? 0);
  const deadline = effectiveDate(event);
  const name = lang === 'en' ? fav.nameEn : fav.nameCn;
  const label = lang === 'en' ? event.labelEn : event.labelCn;
  return {
    id: notificationIdFor(key, event),
    title:
      lang === 'en'
        ? `${name} ${label} deadline in ${daysAtFire} days`
        : `距${name}${label}截止还有 ${daysAtFire} 天`,
    body:
      lang === 'en'
        ? `Deadline: ${formatDate(deadline, 'en')}${event.entryTerm ? ` · ${termEn(event.entryTerm)}` : ''}`
        : `截止日期：${formatDate(deadline, 'cn')}${event.entryTerm ? ` · ${event.entryTerm}` : ''}`,
    schedule: { at: fire, allowWhileIdle: true },
    extra: { schoolKey: key, slug: fav.slug, level: fav.level },
  };
}

export async function ensureNotificationPermission() {
  const ln = await getPlugin('LocalNotifications');
  if (!ln) return { ok: false, pluginMissing: true };
  let perm = await ln.checkPermissions();
  if (perm.display === 'granted') return { ok: true };
  if (perm.display === 'prompt' || perm.display === 'prompt-with-rationale') {
    perm = await ln.requestPermissions();
  }
  return { ok: perm.display === 'granted', permissionDenied: perm.display !== 'granted' };
}

/** 取消某校全部待发通知（按 extra.schoolKey 匹配，不依赖本地记录，换设备数据也能对上）。 */
export async function cancelSchoolReminders(key) {
  const ln = await getPlugin('LocalNotifications');
  if (!ln) return 0;
  const pending = await ln.getPending();
  const mine = (pending.notifications ?? []).filter((n) => n.extra?.schoolKey === key);
  if (mine.length) {
    await ln.cancel({ notifications: mine.map((n) => ({ id: n.id })) });
  }
  return mine.length;
}

/** 用户明确关掉某校提醒（或取消收藏）时调用：连同「已安排」记录一并清，
 *  之后重新开启时临期事件可再补弹一次（与「今天内会提醒你」的界面口径一致）。 */
export function clearReminderFired(key) {
  clearReminderFiredForSchool(key);
}

/**
 * 为一所学校（重新）注册提醒：先清旧的，再按当前截止表注册。
 * 防重复弹：每个事件的提醒只安排一次——已安排过的事件记入 reminder-fired 表；
 * 自然触发时刻已过的事件若已在表中（说明到点已发出或已补弹过），重排时跳过，
 * 避免每次回前台都再弹一次。事件日期变了通知 ID 随之而变，仍会重新安排。
 * 返回 { scheduled, permissionDenied?, pluginMissing? }。
 */
export async function scheduleSchoolReminders(fav, lang = 'cn', events = getDeadlineTable()) {
  const key = schoolKey(fav.slug, fav.level);
  const perm = await ensureNotificationPermission();
  if (!perm.ok) return { scheduled: 0, ...perm };
  const ln = await getPlugin('LocalNotifications');
  await cancelSchoolReminders(key);
  const now = new Date();
  const fired = getReminderFired();
  let firedChanged = false;
  // 顺手清掉截止已过 2 天以上的旧记录（自然触发时刻 = 截止 −7 天，故阈值为 9 天前），保持表小。
  // 注意窗口内的事件自然触发时刻最多在 7 天前，阈值必须大于 7 天，否则会误删正在生效的记录。
  const pruneBefore = now.getTime() - 9 * 86400000;
  for (const id of Object.keys(fired)) {
    const t = Date.parse(fired[id]?.f ?? '');
    if (!Number.isNaN(t) && t < pruneBefore) {
      delete fired[id];
      firedChanged = true;
    }
  }
  const notifications = [];
  /* 2026-12-08 转学板块：本科收藏另把该校转学截止（kind:'transfer'）一并
     安排进同一开关；通知标题取 labelCn（以「转学」开头）与直录区分。
     直录事件仍只走 eventsForSchool（已排除转学行），两边不重复。 */
  const allEvents = fav.level === 'undergrad'
    ? [...eventsForSchool(fav.slug, fav.level, events), ...transferEventsForSchool(fav.slug, events)]
    : eventsForSchool(fav.slug, fav.level, events);
  for (const e of allEvents) {
    const notif = buildNotification(key, fav, e, lang, now);
    if (!notif) continue;
    const natural = naturalFireDate(e);
    const naturalISO = natural ? natural.toISOString() : '';
    if (natural && natural <= now && fired[notif.id]?.f === naturalISO) {
      continue; // 已安排并到点发出过（或已补弹过）：不再重复弹
    }
    if (fired[notif.id]?.f !== naturalISO || fired[notif.id]?.k !== key) {
      fired[notif.id] = { f: naturalISO, k: key };
      firedChanged = true;
    }
    notifications.push(notif);
  }
  if (firedChanged) setReminderFired(fired);
  if (notifications.length) {
    await ln.schedule({ notifications });
  }
  return { scheduled: notifications.length };
}

/** 快照更新 / App 回前台 / 时区变化后调用：所有已开提醒的收藏校重算。 */
export async function rescheduleAll(lang = 'cn', events = getDeadlineTable()) {
  let total = 0;
  for (const fav of getFavorites()) {
    const key = schoolKey(fav.slug, fav.level);
    if (!isReminderEnabled(key)) continue;
    const r = await scheduleSchoolReminders(fav, lang, events);
    total += r.scheduled ?? 0;
  }
  return total;
}

/** 注册回前台监听：回来时重排（顺带覆盖时区变化场景）。返回注销函数。 */
export async function onAppResumeReschedule(callback) {
  const app = await getPlugin('App');
  if (app?.addListener) {
    const handle = await app.addListener('resume', () => callback?.());
    return () => handle.remove();
  }
  const onVis = () => {
    if (document.visibilityState === 'visible') callback?.();
  };
  document.addEventListener('visibilitychange', onVis);
  return () => document.removeEventListener('visibilitychange', onVis);
}

/** 点通知直达详情页：前端在通知监听里取 extra，路由到 `#/school/<slug>?level=<level>`。 */
export async function onNotificationTap(navigate) {
  const ln = await getPlugin('LocalNotifications');
  if (!ln?.addListener) return () => {};
  const handle = await ln.addListener('localNotificationActionPerformed', (action) => {
    const extra = action.notification?.extra;
    if (extra?.slug) navigate(extra);
  });
  return () => handle.remove();
}

/* ---------------- 加入日历（ICS 意图） ---------------- */

function icsDate(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

function icsEscape(s) {
  return String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

/** 生成一所学校的 .ics 内容：每个未过期事件一个全天事件，带提前 7 天提醒。 */
export function buildICS(fav, events, now = new Date()) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CompassMate//Deadline//CN',
    'CALSCALE:GREGORIAN',
  ];
  for (const e of events) {
    const d = effectiveDate(e);
    if (!d) continue;
    const next = new Date(d);
    next.setDate(next.getDate() + 1);
    const uid = `${fav.slug}-${fav.level}-${e.labelCn}-${e.date ?? e.month}@compassmate.app`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${icsDate(now)}T000000Z`,
      `DTSTART;VALUE=DATE:${icsDate(d)}`,
      `DTEND;VALUE=DATE:${icsDate(next)}`,
      `SUMMARY:${icsEscape(`${fav.nameCn} ${e.labelCn}截止`)}`,
      `DESCRIPTION:${icsEscape([e.entryTerm, e.sourceNote].filter(Boolean).join(' · '))}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `TRIGGER:-P${REMIND_LEAD_DAYS}D`,
      `DESCRIPTION:${icsEscape(`${fav.nameCn} ${e.labelCn}截止提醒`)}`,
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

/**
 * 把该校截止事件写进系统日历（经 .ics 调起系统面板）。
 * 返回 { ok, via }；via='share-sheet' 原生分享面板 / 'download' 浏览器下载兜底。
 */
export async function addToCalendar(fav, events = getDeadlineTable()) {
  const upcoming = eventsForSchool(fav.slug, fav.level, events);
  if (!upcoming.length) return { ok: false, reason: 'no-events' };
  const ics = buildICS(fav, upcoming);
  const filename = `compassmate-${fav.slug}-${fav.level}.ics`;

  const fs = await getPlugin('Filesystem');
  const share = await getPlugin('Share');
  if (fs && share) {
    try {
      const written = await fs.writeFile({
        path: filename,
        data: btoa(unescape(encodeURIComponent(ics))),
        directory: 'CACHE',
      });
      await share.share({ title: '加入日历', files: [written.uri] });
      return { ok: true, via: 'share-sheet' };
    } catch {
      /* 用户取消分享等情况落到下面返回失败，不假报成功 */
      return { ok: false, reason: 'share-cancelled-or-failed' };
    }
  }
  // 浏览器预览兜底：下载 .ics
  const blob = new Blob([ics], { type: 'text/calendar' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return { ok: true, via: 'download' };
}
