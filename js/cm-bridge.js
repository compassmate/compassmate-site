"use strict";
/* ================================================================
 * 上架版桥接层（模块脚本）：把 src-native/ 的 9 个逻辑模块接上前端。
 * - window.CM：cm-ui.js 与主脚本调用的同步/异步门面；
 * - window.CMX：渲染层缓存（首页申请季卡 / 申请季中心 / 小组件预览）；
 * - 前端层级 'ug'/'grad' ↔ 存储层级 'undergrad'/'grad' 在此转换。
 * 宿主（Capacitor 壳）不在时各插件调用按模块既有语义降级，不抛错。
 * ================================================================ */
import * as storage from "./native/storage.js";
import * as deadlines from "./native/deadlines.js";
import * as season from "./native/app-season.js";
import * as reminders from "./native/reminders.js";
import * as checklist from "./native/checklist.js";
import * as shareCard from "./native/share-card.js";
import * as widgetBridge from "./native/widget-bridge.js";
import { getPlugin } from "./native/plugins.js";

var F2S = { ug: "undergrad", grad: "grad" };
var S2F = { undergrad: "ug", grad: "grad" };

var CMX = window.CMX || (window.CMX = {
  ready: false, favs: [], seasonRows: [], transferRows: [], summary: { empty: true },
  remindMsg: {}, widget: null, favCount: 0, checklistCount: 0,
  snapshotDate: null // 「我的」页数据更新块日期：快照 manifest 的 generatedAt（载荷自带时间戳）
});
CMX.remindMsg = CMX.remindMsg || {};

function lang() { return (window.S && S.lang === "en") ? "en" : "cn"; }
function keyOf(region, level, slug) { return region + ":" + level + ":" + slug; }
function sLevel(level) { return F2S[level] || level; }
function schoolKeyOf(level, slug) { return storage.schoolKey(slug, sLevel(level)); }

function lightOf(region, level, slug) {
  return (typeof window.lightBySlug === "function") ? window.lightBySlug(region, level, slug) : null;
}
function dateText(e) {
  if (!e) return "";
  if (e.date) return e.date.replace(/-/g, "/");
  if (e.month) return e.month.replace("-", "/");
  return "";
}
function slimEvent(e) {
  if (!e) return null;
  return {
    labelCn: e.labelCn, labelEn: e.labelEn,
    date: e.date || null, month: e.month || null, monthOnly: !!e.monthOnly,
    entryTerm: e.entryTerm || "", dateText: dateText(e),
    days: deadlines.daysUntil(e)
  };
}
function frontFav(f) {
  return {
    region: f.region, level: S2F[f.level] || f.level, slug: f.slug,
    nameCn: f.nameCn, nameEn: f.nameEn, country: f.country
  };
}
function favRecord(region, level, slug) {
  var lvl = sLevel(level);
  var favs = storage.getFavorites();
  for (var i = 0; i < favs.length; i++) {
    if (favs[i].slug === slug && favs[i].level === lvl) return favs[i];
  }
  var li = lightOf(region, level, slug);
  if (!li) return { slug: slug, level: lvl, region: region, nameCn: slug, nameEn: slug };
  return {
    slug: slug, level: lvl, region: region,
    country: li.country ? String(li.country).toUpperCase() : undefined,
    nameCn: li.cn, nameEn: li.en
  };
}

/* 模板附加标签：按学校类型命中 native-features-prep.md §2 的条件 */
function extrasFor(region, level, slug, li) {
  var extras = [];
  if (region === "us" && level === "ug" && li && li.cat === "艺术院校") extras.push("art");
  if (region === "uk" && level === "ug" && (slug === "uk-oxford" || slug === "uk-cambridge")) extras.push("oxbridge-med");
  if (region === "jp" && level === "grad" && slug === "jp-kyoto") extras.push("aao");
  return extras;
}
function metaFor(region, level, slug) {
  var li = lightOf(region, level, slug);
  return {
    slug: slug, level: sLevel(level), region: region,
    country: li && li.country ? String(li.country).toUpperCase() : undefined,
    extras: extrasFor(region, level, slug, li),
    lang: lang()
  };
}

/* ---------------- CMX 缓存重算 ---------------- */
function recompute() {
  var table = deadlines.getDeadlineTable();
  var favs = storage.getFavorites();
  /* 同步主脚本的会话收藏缓存（收藏钮状态、收藏数徽标都读它） */
  if (window.S && S.favs) {
    Object.keys(S.favs).forEach(function (k) { delete S.favs[k]; });
    favs.forEach(function (f) {
      S.favs[f.region + ":" + (S2F[f.level] || f.level) + ":" + f.slug] =
        { region: f.region, level: S2F[f.level] || f.level, slug: f.slug, cn: f.nameCn, en: f.nameEn };
    });
  }
  var sorted = season.sortFavoritesForSeason(favs, table);
  CMX.seasonRows = sorted.map(function (r) {
    var cl = storage.getChecklist(storage.schoolKey(r.favorite.slug, r.favorite.level));
    return {
      fav: frontFav(r.favorite),
      next: slimEvent(r.nextEvent),
      days: r.days,
      progress: season.checklistProgress(cl)
    };
  });
  /* 2026-12-08 转学板块：转学截止（kind:'transfer'）单独成组，与直录的
     seasonRows / summary / 组件口径完全分开（deadlines.js 独立查询）。 */
  CMX.transferRows = (typeof deadlines.upcomingTransferEventsForFavorites === "function")
    ? deadlines.upcomingTransferEventsForFavorites(favs, table).map(function (e) {
        var fav = favs.find(function (f) { return f.slug === e.schoolSlug && f.level === e.level; });
        return fav ? { fav: frontFav(fav), ev: slimEvent(e), days: e.days } : null;
      }).filter(Boolean)
    : [];
  var sum = season.seasonSummary(favs, storage.getAllChecklists(), table);
  if (sum.empty) {
    CMX.summary = { empty: true };
  } else {
    var nx = sum.nextEvent ? Object.assign(slimEvent(sum.nextEvent), { nameCn: sum.nextEvent.nameCn, nameEn: sum.nextEvent.nameEn }) : null;
    CMX.summary = {
      empty: false, nextEvent: nx, daysToNext: sum.daysToNext,
      checklistDone: sum.checklistDone, checklistTotal: sum.checklistTotal
    };
  }
  CMX.favs = favs.map(frontFav);
  CMX.favCount = favs.length;
  CMX.checklistCount = Object.keys(storage.getAllChecklists()).length;
  try { CMX.widget = widgetBridge.currentWidgetPayload(table); } catch (e) { CMX.widget = null; }
}

/* ---------------- 分享卡最近一次渲染（供分享按钮复用） ---------------- */
var lastCard = null;
function personalFor(region, level, slug) {
  var lvl = sLevel(level), key = storage.schoolKey(slug, lvl);
  var nx = deadlines.nextEventFor(slug, lvl);
  var cl = storage.getChecklist(key);
  var prog = season.checklistProgress(cl);
  return {
    isFavorite: storage.isFavorite(slug, lvl),
    assessment: storage.getAssessment(key),
    daysToDeadline: nx ? deadlines.daysUntil(nx) : null,
    checklist: prog && prog.total ? { done: prog.done, total: prog.total } : null,
    note: storage.getNote(key)
  };
}

/* ---------------- window.CM 门面 ---------------- */
var CM = {
  ready: false,

  /* 界面语言：前端切换时经此走存储层落盘（Preferences 为准）；init 水合后亦据此校正 */
  getUiLang: function () { return storage.getUiLang(); },
  setUiLang: function (l) { storage.setUiLang(l); },

  isFav: function (region, level, slug) { return storage.isFavorite(slug, sLevel(level)); },
  /* 对比清单（2026-12-03 定稿纠正轮，名单行三键行）：切换加入状态；
     对比页本体由对比功能轮补建。 */
  isCompare: function (region, level, slug) { return storage.isInCompare(slug, sLevel(level)); },
  /* 对比切换（2026-12-03 对比功能轮，按定稿 9f841dc 的 App.toggleCompare
     口径补齐）：已选则移除；未选时先查地区锁——本科对比名单非空且地区
     不同 = 跨地区混选，拦下并回 {ok:false, reason:"region"}（前端据此弹
     提示丸）；同地区满 3 所静默不加（{ok:false, reason:"full"}，定稿同
     口径）。地区锁与上限只作用于本科名单（定稿对比只有本科）；研究生
     条目不参与、照旧切换。存储层 toggleCompare 本身口径不动。 */
  toggleCompare: function (region, level, slug) {
    var lvl = sLevel(level);
    var list = storage.getCompareList();
    var has = list.some(function (c) { return c.slug === slug && c.level === lvl; });
    if (has) {
      storage.toggleCompare({ slug: slug, level: lvl, region: region });
      return { ok: true, added: false };
    }
    if (lvl === "undergrad") {
      var ug = list.filter(function (c) { return c.level === "undergrad"; });
      if (ug.length && ug[0].region && ug[0].region !== region) return { ok: false, reason: "region" };
      if (ug.length >= 3) return { ok: false, reason: "full" };
    }
    storage.toggleCompare({ slug: slug, level: lvl, region: region });
    return { ok: true, added: true };
  },
  compareList: function () { return storage.getCompareList(); },
  clearCompare: function () { return storage.clearCompareList(); },
  checklistExists: function (region, level, slug) {
    return !!storage.getChecklist(schoolKeyOf(level, slug));
  },
  addFavorite: function (region, level, slug) {
    var li = lightOf(region, level, slug);
    if (!li) return { ok: false };
    storage.addFavorite({
      slug: slug, level: sLevel(level), region: region,
      country: li.country ? String(li.country).toUpperCase() : undefined,
      nameCn: li.cn, nameEn: li.en
    });
    recompute();
    widgetBridge.refreshWidget().catch(function () {});
    return { ok: true, hasEvents: deadlines.eventsForSchool(slug, sLevel(level)).length > 0 };
  },
  removeFavorite: function (region, level, slug) {
    var lvl = sLevel(level), key = storage.schoolKey(slug, lvl);
    storage.removeFavorite(slug, lvl);
    checklist.removeChecklistForSchool(slug, lvl); /* 连带删清单（UI 已二次确认） */
    storage.setReminderEnabled(key, false);
    reminders.clearReminderFired(key);
    reminders.cancelSchoolReminders(key).catch(function () {});
    recompute();
    widgetBridge.refreshWidget().catch(function () {});
    return { ok: true };
  },

  nextEvent: function (region, level, slug) {
    return slimEvent(deadlines.nextEventFor(slug, sLevel(level)));
  },
  reminderOn: function (region, level, slug) {
    return storage.isReminderEnabled(schoolKeyOf(level, slug));
  },
  setReminder: async function (region, level, slug, on) {
    var lvl = sLevel(level), key = storage.schoolKey(slug, lvl);
    var uiKey = keyOf(region, level, slug);
    var fav = favRecord(region, level, slug);
    if (!on) {
      storage.setReminderEnabled(key, false);
      delete CMX.remindMsg[uiKey];
      reminders.clearReminderFired(key);
      await reminders.cancelSchoolReminders(key).catch(function () {});
      recompute();
      if (window.render) render();
      return { ok: true, scheduled: 0 };
    }
    storage.setReminderEnabled(key, true);
    var res = null, err = null;
    try { res = await reminders.scheduleSchoolReminders(fav, lang()); } catch (e) { err = e; }
    if (err || !res) {
      CMX.remindMsg[uiKey] = lang() === "en"
        ? "Reminder setting saved; system notifications are unavailable in this environment."
        : "提醒已开启并保存；当前环境无法注册系统通知。";
    } else if (res.permissionDenied) {
      storage.setReminderEnabled(key, false);
      CMX.remindMsg[uiKey] = lang() === "en"
        ? "Notification permission was denied — enable it in system Settings to receive reminders."
        : "通知权限被拒绝，请在系统「设置」里允许通知后再开启。";
    } else if (res.pluginMissing) {
      CMX.remindMsg[uiKey] = lang() === "en"
        ? "Reminder setting saved; it will take effect in the app shell."
        : "提醒已开启并保存，将在 App 内生效。";
    } else {
      CMX.remindMsg[uiKey] = lang() === "en"
        ? ("Scheduled " + res.scheduled + " reminder(s).")
        : ("已安排 " + res.scheduled + " 条提醒。");
    }
    recompute();
    if (window.render) render();
    return res || { ok: false };
  },
  addToCalendar: function (region, level, slug) {
    return reminders.addToCalendar(favRecord(region, level, slug));
  },

  ensureChecklist: function (region, level, slug) {
    return checklist.getOrCreateChecklist(metaFor(region, level, slug));
  },
  getChecklistView: function (region, level, slug) {
    var cl = checklist.getOrCreateChecklist(metaFor(region, level, slug));
    var li = lightOf(region, level, slug);
    var nx = deadlines.nextEventFor(slug, sLevel(level));
    return {
      nameCn: li ? li.cn : slug, nameEn: li ? li.en : slug,
      checklist: cl, progress: season.checklistProgress(cl),
      next: slimEvent(nx), days: nx ? deadlines.daysUntil(nx) : null
    };
  },
  progressOrNull: function (region, level, slug) {
    var cl = storage.getChecklist(schoolKeyOf(level, slug));
    if (!cl) return null;
    var p = season.checklistProgress(cl);
    return p && p.total ? p : null;
  },
  clToggle: function (region, level, slug, id) { checklist.toggleItem(schoolKeyOf(level, slug), id); recompute(); },
  clAdd: function (region, level, slug, text) { checklist.addItem(schoolKeyOf(level, slug), text); recompute(); },
  clRename: function (region, level, slug, id, text) { checklist.renameItem(schoolKeyOf(level, slug), id, text); recompute(); },
  clRemove: function (region, level, slug, id) { checklist.removeItem(schoolKeyOf(level, slug), id); recompute(); },
  clMove: function (region, level, slug, id, delta) {
    var key = schoolKeyOf(level, slug);
    var cl = storage.getChecklist(key);
    if (!cl) return;
    var idx = cl.items.findIndex(function (it) { return it.id === id; });
    if (idx < 0) return;
    var to = Math.max(0, Math.min(cl.items.length - 1, idx + delta));
    checklist.moveItem(key, id, to);
    recompute();
  },
  clItemText: function (region, level, slug, id) {
    var cl = storage.getChecklist(schoolKeyOf(level, slug));
    if (!cl) return "";
    var it = cl.items.find(function (x) { return x.id === id; });
    return it ? it.text : "";
  },

  saveAssessment: function (region, level, slug, verdict, labelCn, labelEn) {
    storage.setAssessment(schoolKeyOf(level, slug), { verdict: verdict, labelCn: labelCn, labelEn: labelEn });
    recompute();
  },
  getNote: function (region, level, slug) { return storage.getNote(schoolKeyOf(level, slug)); },
  setNote: function (region, level, slug, text) { storage.setNote(schoolKeyOf(level, slug), text); },

  renderCard: async function (region, level, slug, school) {
    var personal = personalFor(region, level, slug);
    var canvas = await shareCard.renderShareCard(school, personal, { lang: lang() });
    lastCard = { canvas: canvas, school: school, personal: personal };
    return canvas;
  },
  shareCurrentCard: function () {
    if (!lastCard) return Promise.resolve({ ok: false });
    return shareCard.shareCardImage(lastCard.canvas, lastCard.school, lastCard.personal, { lang: lang() });
  },

  clearAll: async function () {
    var favs = storage.getFavorites();
    for (var i = 0; i < favs.length; i++) {
      var key = storage.schoolKey(favs[i].slug, favs[i].level);
      if (storage.isReminderEnabled(key)) {
        await reminders.cancelSchoolReminders(key).catch(function () {});
      }
    }
    storage.clearAllLocalData();
    CMX.remindMsg = {};
    recompute();
    widgetBridge.refreshWidget().catch(function () {});
    return { ok: true };
  },

  /* 验证/调试出口：本地走查脚本用它断言逻辑层记录 */
  debug: {
    storage: storage, deadlines: deadlines, season: season,
    reminders: reminders, checklist: checklist, shareCard: shareCard,
    widgetBridge: widgetBridge, recompute: recompute, personalFor: personalFor
  }
};
window.CM = CM;

/* ---------------- 初始化 ---------------- */
async function init() {
  /* 「我的」页数据更新块的日期：拉快照 manifest 的 generatedAt（载荷自带
   * 时间戳），取到后若正停在「我的」页则重绘；取不到就不显示日期、不
   * 编造（2026-12-03 按定稿重排，不再写死日期）。 */
  try {
    fetch("snapshot/manifest.json").then(function (r) { return r.json(); }).then(function (m) {
      if (m && m.generatedAt) {
        CMX.snapshotDate = m.generatedAt;
        if (window.S && S.tab === "me" && typeof window.render === "function") window.render();
      }
    }).catch(function () {});
  } catch (e) { /* manifest 缺失：日期留空 */ }
  try { await storage.initStorage(); } catch (e) { /* 存储对账失败不挡启动：localStorage 垫底仍可用 */ }
  /* 语言校正：Preferences 权威的已保存选择与首屏同步解析不一致时按已保存选择
   * 校正（典型场合：换节点后 localStorage 垫底为空、首屏按系统语言渲染，而用户
   * 早先明确选过另一种语言）。无已保存选择则不动——首屏的系统语言解析即最终结果。 */
  try {
    var savedLang = storage.getUiLang();
    if (savedLang && window.S && S.lang !== savedLang) S.lang = savedLang;
  } catch (e) { /* 校正失败不挡启动：首屏语言仍可用 */ }
  try { await deadlines.loadDeadlineTable(""); } catch (e) { /* 表缺失时各功能区自然为空 */ }
  recompute();
  CM.ready = true;
  CMX.ready = true;
  if (window.render) render();
  reminders.rescheduleAll(lang()).catch(function () {});
  widgetBridge.refreshWidget().catch(function () {});
  reminders.onAppResumeReschedule(function () {
    reminders.rescheduleAll(lang()).catch(function () {});
    widgetBridge.refreshWidget().catch(function () {});
    recompute();
    if (window.render) render();
  }).catch(function () {});
  /* 组件/深链唤起（2026-12-03 Lan 定案 B 案）：compassmate:// 一律落
   * 首页——壳经 App 插件 appUrlOpen 把 URL 递进来时，切回首页 tab 并
   * 重绘（与底部导航「首页」的动作口径一致）。新 payload 的 deepLink
   * 已是 compassmate://home；用户手机里旧 payload 的 school 深链点开
   * 也在这里统一落首页，不再直达该校。冷启动时 S 本就从首页起步，
   * 无需另处理。此前前端没有 appUrlOpen 监听，组件点开只唤起 App、
   * 不做任何页内导航（登记的「暂按深链直达该校」与 1.0 实际行为并不
   * 一致，本监听补齐后 B 案才真正生效）。 */
  try {
    var appPlugin = await getPlugin("App");
    if (appPlugin && appPlugin.addListener) {
      await appPlugin.addListener("appUrlOpen", function (ev) {
        var url = ev && ev.url ? String(ev.url) : "";
        if (url.indexOf("compassmate://") !== 0) return;
        if (window.S) {
          S.view = null; S.calcFrom = null;
          S.compareReturn = false; S.compareFrom = null;
          S.transferReturn = false; S.restoreScroll = null;
          S.tab = "home";
        }
        cmScrollTop();
        if (window.render) render();
      });
    }
  } catch (e) { /* 深链监听注册失败不挡启动 */ }
  reminders.onNotificationTap(function (extra) {
    if (!extra || !extra.slug || !extra.level) return;
    var favs = storage.getFavorites();
    for (var i = 0; i < favs.length; i++) {
      if (favs[i].slug === extra.slug && favs[i].level === extra.level) {
        if (typeof window.openSchool === "function") {
          openSchool(favs[i].region, S2F[favs[i].level] || favs[i].level, favs[i].slug);
        }
        return;
      }
    }
  }).catch(function () {});
  document.dispatchEvent(new CustomEvent("cmready"));
}
init();
