/**
 * 桌面倒计时小组件 — 数据供给层（JS 侧）。
 *
 * 链路：App 内收藏/截止表变化 → 本模块组装 payload → 经自研 Capacitor 插件
 * WidgetBridge（Swift 侧见 native/widget/WidgetBridgePlugin.swift）写入
 * App Group 共享 UserDefaults 并调 WidgetCenter 刷新时间线 → 组件读取展示。
 * 行为口径见 native-features-prep.md 第 4 节：小号=最近一个截止，中号=接下来三个；
 * 组件不读清单进度；无收藏/无未过期事件时显示引导空状态。
 *
 * 非原生环境（浏览器预览/测试）下插件不可用，payload 退回写 localStorage 同名键，
 * 方便调试核对内容，但组件当然读不到——返回值 via 字段会如实标明。
 */
import { registerPlugin } from '@capacitor/core';
import { getFavorites, schoolKey } from './storage.js';
import { upcomingEventsForFavorites, getDeadlineTable, daysUntil } from './deadlines.js';

export const APP_GROUP_ID = 'group.cn.compassmate.app';
export const WIDGET_DATA_KEY = 'widgetData';
/* 组件点击落点（2026-12-03 Lan 看样后定案 B 案）：点组件一律打开 App
 * 首页（申请季卡），不再直达该校。原暂行口径的
 * compassmate://school/<slug>?level=<level> 已退役。Swift 侧只是透传
 * payload 的 deepLink（空态本就写死 compassmate://home），改这一处
 * 模板即小/中号统一落点；App 侧由 cm-bridge 的 appUrlOpen 监听兜底
 * 路由（旧 payload 的 school 深链点开也落首页）。 */
export const WIDGET_TAP_URL = 'compassmate://home';

let WidgetBridge = null;
try {
  WidgetBridge = registerPlugin('WidgetBridge');
} catch {
  WidgetBridge = null;
}

/**
 * 组装组件 payload（纯函数，可单测）。
 * eventsWithNames: upcomingEventsForFavorites 的输出（已带 nameCn/nameEn/days）。
 */
export function buildWidgetPayload(eventsWithNames, now = new Date()) {
  const slim = (e) => ({
    slug: e.schoolSlug,
    level: e.level,
    nameCn: e.nameCn,
    nameEn: e.nameEn,
    labelCn: e.labelCn,
    labelEn: e.labelEn,
    date: e.date ?? null,
    month: e.monthOnly ? (e.month ?? null) : null,
    days: e.days ?? daysUntil(e, now),
    deepLink: WIDGET_TAP_URL,
  });
  const upcoming = (eventsWithNames ?? []).slice(0, 3).map(slim);
  return {
    version: 1,
    generatedAt: now.toISOString(),
    next: upcoming[0] ?? null,
    upcoming,
    emptyTextCn: '收藏学校，开启申请季倒计时',
    emptyTextEn: 'Save a school to start your countdown',
  };
}

/** 从 storage + 截止表现算 payload（收藏变化、快照更新、App 回前台时调用）。 */
export function currentWidgetPayload(events = getDeadlineTable(), now = new Date()) {
  const rows = upcomingEventsForFavorites(getFavorites(), events, now);
  return buildWidgetPayload(rows, now);
}

/**
 * 把 payload 推给组件。返回 { ok, via }：
 * via='app-group' 已写共享容器并请求刷新；via='localstorage' 非原生环境兜底。
 */
export async function pushWidgetData(payload) {
  const json = JSON.stringify(payload);
  if (WidgetBridge?.setWidgetData) {
    try {
      await WidgetBridge.setWidgetData({ json });
      if (WidgetBridge.reloadTimelines) await WidgetBridge.reloadTimelines();
      return { ok: true, via: 'app-group' };
    } catch {
      /* 落到兜底 */
    }
  }
  try {
    globalThis.localStorage?.setItem(`cm:${WIDGET_DATA_KEY}`, json);
  } catch {
    /* 忽略 */
  }
  return { ok: true, via: 'localstorage' };
}

/** 一步到位：现算 + 推送。收藏增删、清单无关；快照更新后也调这个。 */
export async function refreshWidget(events = getDeadlineTable()) {
  return pushWidgetData(currentWidgetPayload(events));
}

export { schoolKey };
