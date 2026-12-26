"use strict";
/* ================================================================
 * 上架版 UI 集成层（经典脚本，与主脚本共享全局：S / esc / L / pick /
 * lightBySlug / render / REGION_ZH / REGION_EN 等）。
 * 四个原生功能的界面都经 window.CM（js/cm-bridge.js，模块）读写本地
 * 数据；CM 未就绪时收藏退回会话级行为，其余功能区不渲染。
 * ================================================================ */
window.CMX = window.CMX || {
  ready: false, favs: [], seasonRows: [], summary: { empty: true },
  remindMsg: {}, widget: null, favCount: 0, checklistCount: 0
};

function cmCountdown(days) {
  if (days === null || days === undefined) return "";
  if (en()) {
    if (days <= 0) return "Due today";
    if (days === 1) return "1 day left";
    return days + " days left";
  }
  if (days <= 0) return "今天截止";
  if (days === 1) return "明天截止";
  return "还有 " + days + " 天";
}
function pbarHtml(done, total) {
  var pctv = total > 0 ? Math.round(done / total * 100) : 0;
  return '<div class="pbar"><span style="width:' + pctv + '%"></span></div>';
}
var cmToastTimer = null;
function cmToast(msg) {
  var t = $("cmtoast"); if (!t) return;
  t.textContent = msg;
  t.classList.add("show");
  if (cmToastTimer) clearTimeout(cmToastTimer);
  cmToastTimer = setTimeout(function () { t.classList.remove("show"); }, 2600);
}

/* ---------------- 收藏（覆盖主脚本同名函数：走本地持久化） ---------------- */
function toggleFav(region, level, slug) {
  if (window.CM && CM.ready) {
    if (CM.isFav(region, level, slug)) {
      if (CM.checklistExists(region, level, slug)) {
        if (!window.confirm(L("取消收藏将一并删除这所学校的申请清单，确定取消收藏？", "Removing this school will also delete its application checklist. Continue?"))) return;
      }
      CM.removeFavorite(region, level, slug);
      cmToast(L("已取消收藏", "Removed from Saved"));
    } else {
      var r = CM.addFavorite(region, level, slug);
      if (r && r.ok) {
        cmToast(r.hasEvents
          ? L("已收藏 — 详情页截止板块可开启截止提醒", "Saved — deadline reminders can be switched on in the detail page")
          : L("已收藏", "Saved"));
      }
    }
    render();
    return;
  }
  /* 桥未就绪时的兜底：会话级收藏（与展示版一致） */
  var k = favKey(region, level, slug), li = lightBySlug(region, level, slug);
  if (S.favs[k]) delete S.favs[k];
  else if (li) S.favs[k] = { region: region, level: level, slug: slug, cn: li.cn, en: li.en };
  render();
}

/* 桌面小组件曝光小字（清单第 17 条）：小组件原本只有「我的」页有说明，
 * 不点进去永远不知道。此共用一行小字挂到首页申请季卡与收藏页顶部；
 * 措辞沿用「我的」页已上线文案：含「需先收藏学校」前提与添加路径。 */
function widgetHintHtml() {
  return '<p class="small dim widget-hint" style="margin:10px 0 0;">' + L("这张倒计时也能放到手机桌面：需先收藏学校才有倒计时；长按主屏幕空白处 → 点「+」→ 搜索「留学罗盘」→ 添加「截止倒计时」小组件。", "This countdown can also live on your home screen: save a school first for a live countdown; long-press an empty area of the home screen → tap “+” → search “CompassMate” → add the Deadline Countdown widget.") + '</p>';
}

/* 机械数字窗（定稿 MechCountdown 逐字移植，2026-12-03 定稿纠正轮；
 * 掉落语义 2026-12-03 夜按底档再校）：每位数字一个 .neu-window 窗、
 * 窗内 0–9 长条按 transform 定位（时长按位数：个位 550ms/十位
 * 850ms/百位 1150ms）；挂载掉落（mech-drop-fall）只在挂载时播一
 * 遍、逐位延迟 0.09s——本版以顶层视图（页签或打开的视图）为挂载
 * 界：同一视图内首次出现该 rollKey 才掉，筛选/天数/提醒开关引起
 * 的重渲染不再掉（定稿同口径：变化只走长条滚动）；≤7 天朱红。
 * 整段以 role="img"＋aria-label 给出完整倒计时句（窗内长条数字
 * 不进无障碍朗读）。 */
var mechDropped = {};
var mechViewKey = null;
var mechRenderHooked = false;
function mechViewKeyNow() {
  if (typeof S === "undefined" || !S) return "";
  if (S.view) return "v:" + (S.view.type || "") + ":" + (S.view.region || "") + ":" + (S.view.slug || S.view.code || "");
  return "t:" + (S.tab || "");
}
/* 挂载界靠 render() 追踪：每次渲染前先对视图键——切到没有倒计时的
 * 页面（选校/测算）时也要把键推过去，否则离开再回来会被误判成
 * 「同视图未挂载过」。首次调用 mechCountdownHtml 时懒装。 */
function mechHookRender() {
  if (mechRenderHooked || typeof window.render !== "function") return;
  mechRenderHooked = true;
  var origRender = window.render;
  window.render = function () {
    var vk = mechViewKeyNow();
    if (vk !== mechViewKey) { mechViewKey = vk; mechDropped = {}; }
    return origRender.apply(this, arguments);
  };
}
function mechCountdownHtml(days, rollKey, opts) {
  var urgent = !opts || opts.urgent !== false;
  var str = String(days);
  var width = days >= 100 ? 3 : 2;
  while (str.length < width) str = "0" + str;
  mechHookRender();
  var vk = mechViewKeyNow();
  if (vk !== mechViewKey) { mechViewKey = vk; mechDropped = {}; }
  var drop = !mechDropped[rollKey];
  mechDropped[rollKey] = true;
  var wins = "";
  for (var i = 0; i < str.length; i++) {
    var d = +str[i];
    var place = str.length - 1 - i;
    var dur = place === 0 ? 550 : place === 1 ? 850 : 1150;
    wins += '<span class="neu-window' + (drop ? " mech-drop" : "") + '" style="display:inline-block;height:1.5em;width:0.92em;border-radius:6px;overflow:hidden;text-align:center;' + (drop ? "--mech-drop-delay:" + (i * 0.09) + "s;" : "") + '">' +
      '<span class="mech-reel" style="display:flex;flex-direction:column;transform:translateY(-' + (d * 1.5) + 'em);transition-duration:' + dur + 'ms;">' +
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return '<span class="tnum" style="display:block;height:1.5em;line-height:1.5em;">' + n + '</span>'; }).join("") +
      '</span></span>';
  }
  return '<span role="img" aria-label="' + esc(cmCountdown(days)) + '" class="' + (urgent && days <= 7 ? "mech-urgent" : "") + '" style="display:inline-flex;align-items:center;gap:4px;font-weight:700;font-size:30px;line-height:1;vertical-align:-0.28em;">' + wins + '</span>';
}
/* 日期行（定稿 centerDateText 逐值）：年月日；只有月份时到月。 */
var CM_EN_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function cmDateText(e) {
  if (!e) return "";
  if (e.date) {
    var p = e.date.split("-").map(Number);
    return en() ? CM_EN_MONTHS[p[1] - 1] + " " + p[2] + ", " + p[0] : p[0] + "年" + p[1] + "月" + p[2] + "日";
  }
  if (e.month) {
    var q = e.month.split("-").map(Number);
    return en() ? CM_EN_MONTHS[q[1] - 1] + " " + q[0] : q[0] + "年" + q[1] + "月";
  }
  return e.dateText || "";
}

/* ---------------- 首页「我的申请季」卡 ----------------
 * 呈现（设计移植第一批，2026-12-03 按正式版首页卡定版）：.neu-card 浮雕
 * 面＋圆角 24px＋半圆水印（圆盘右半融进卡右缘、opacity .36、进页淡入）；
 * 标题文楷 20px；截止块按正式版分行——小标签 → 校名文楷 18px 独占行 →
 * 标签·年月日行 → 倒计时行。【2026-12-03 定稿纠正轮】倒计时改定稿逐字
 * 机械数字窗（mechCountdownHtml）；「打开申请季中心」改定稿素浮雕键
 * （B1，原 .btn-gold 金边与定稿不符）。 */
/* 倒计时行：≥2 天（英文含 1 天）走逐字数字窗；其余走粗体整句（定稿同规）。 */
function homeCountdownHtml(days) {
  if (days === null || days === undefined) return "";
  if (days <= 0 || (!en() && days === 1)) {
    return '<div style="margin-top:16px;font-size:16px;"><b class="' + (days <= 7 ? "mech-urgent" : "") + '">' + esc(cmCountdown(days)) + '</b></div>';
  }
  var cd = mechCountdownHtml(days, "home");
  var inner = en()
    ? cd + ' <span>' + (days === 1 ? "day left" : "days left") + '</span>'
    : '<span>还有</span> ' + cd + ' <span>天</span>';
  return '<div style="margin-top:16px;font-size:16px;display:flex;align-items:center;gap:8px;">' + inner + '</div>';
}
function seasonCardHtml() {
  if (!window.CMX || !CMX.ready) return "";
  var s = CMX.summary;
  var h = '<div class="neu-card season-card">';
  h += '<img class="season-halfmark halfmark-fade" src="assets/medallion-card.webp" alt="" aria-hidden="true" loading="lazy" decoding="async">';
  h += '<div style="position:relative;">';
  h += '<h2 class="font-brush" style="font-size:20px;letter-spacing:.04em;margin:0;">' + L("我的申请季", "My Application Season") + '</h2>';
  if (s.empty) {
    h += '<p class="small dim" style="margin:6px 0 0;line-height:1.65;">' + L("收藏你心仪的学校后，这里会显示最近的申请截止倒计时。", "Save schools you like and this card will show your nearest deadline countdown.") + '</p>' +
      '<button class="neu-key font-brush" data-act="nav" data-tab="schools" style="margin-top:12px;min-height:44px;border-radius:16px;padding:0 20px;letter-spacing:.05em;">' + L("去选校", "Browse schools") + '</button>';
  } else {
    if (s.nextEvent) {
      var nx = s.nextEvent;
      h += '<div style="margin-top:12px;font-size:12px;line-height:16px;letter-spacing:.08em;color:var(--dim);">' + L("最近的截止", "Nearest deadline") + '</div>' +
        '<div class="font-brush" style="margin-top:6px;font-size:18px;line-height:1.35;letter-spacing:.04em;">' + esc(en() ? nx.nameEn : nx.nameCn) + '</div>' +
        '<div style="margin-top:4px;font-size:16px;">' + esc(en() ? nx.labelEn : nx.labelCn) + ' · ' + esc(cmDateText(nx)) + '</div>' +
        homeCountdownHtml(s.daysToNext);
    } else {
      h += '<p class="small dim" style="margin:8px 0 0;">' + L("收藏的学校暂无未过期的结构化截止日期。", "None of your saved schools has an upcoming structured deadline on record.") + '</p>';
    }
    /* 申请清单总进度行与横条已删（2026-12-03 补齐 Lan 2026-11-29 定版：
       正式版当时已删、商店版漏改，本次同删）：卡面只留最近截止倒计时
       与「打开申请季中心」钮；每校自己的清单进度在申请季中心照旧，
       清单数据与 summary 计算（checklistTotal/Done）一律不动。
       【2026-12-03 定稿纠正轮 B1】钮改定稿素浮雕键（圆角 16、最小高
       44、左右 20px），原 .btn-gold 金边废止。 */
    h += '<div style="margin-top:24px;"><button class="neu-key font-brush" data-act="nav" data-tab="saved" style="min-height:44px;border-radius:16px;padding:0 20px;letter-spacing:.05em;">' + L("打开申请季中心", "Open Application Season Center") + '</button></div>';
  }
  /* H1（总对照纠正第四组，2026-12-03）：定稿 SeasonCalendarHint——
     有收藏时卡内按钮下是加入日历说明（定稿原文逐字）；空卡时无提示
     段。小组件说明只在「关于」页小组件块出现，不上首页卡（原第 17 条
     的 widgetHintHtml 挂卡做法按总对照单撤下）。 */
  if (!s.empty) {
    h += '<p class="small dim" style="margin:16px 0 0;font-size:12px;line-height:1.9;opacity:.8;">' + L("在学校详情页点『加入日历』，再点『在浏览器打开日历文件』、在打开的页面点『全部添加』，截止就进手机日历，提前 7 天提醒。", "On a school's detail page, tap “Add to calendar”, then open the calendar file in your browser and tap “Add All” — the deadlines land in your phone calendar, with a reminder 7 days ahead.") + '</p>';
  }
  return h + '</div></div>';
}

/* 开启态的具体提醒时间（清单第 18 条）：与 reminders.reminderFireDate
 * 同一口径（下一截止 −7 天、当地 09:00），不另算一套。临期开启时调度
 * 会改成立即提醒，文案相应说「今天内会提醒你」；算不出日期时回退到
 * 通用开启句。 */
function remindWhenText(nx) {
  var fire = null;
  try { if (window.CM && CM.debug && CM.debug.reminders) fire = CM.debug.reminders.reminderFireDate(nx); } catch (e) { fire = null; }
  if (!fire) return L("已开启 — 每个截止提前 7 天、上午 9:00 提醒你。", "On — you'll be reminded 7 days before each deadline, at 9:00 AM.");
  var now = new Date();
  var sameDay = fire.getFullYear() === now.getFullYear() && fire.getMonth() === now.getMonth() && fire.getDate() === now.getDate();
  if (en()) {
    return sameDay
      ? "On — the deadline is close; you'll be reminded today."
      : "On — your next reminder lands on " + fire.toLocaleDateString("en-US", { month: "long", day: "numeric" }) + " at 9:00 AM.";
  }
  return sameDay
    ? "已开启 — 截止就在眼前，今天内会提醒你。"
    : "已开启 — 下一次将在 " + (fire.getMonth() + 1) + " 月 " + fire.getDate() + " 日上午 9:00 提醒你。";
}

/* 入学季（entryTerm）英文对照：只在显示层映射，数据快照不动。英文界面按
 * 整串精确匹配查表，未命中（含本就是英文的写法）与中文界面一律原样
 * 返回；不做模式替换。与正式版 season.ts 的 entryTermText 同一张表。 */
var CM_ENTRY_TERM_EN = {
  "2027 秋季入学": "Fall 2027 entry",
  "2027 春季入学": "Spring 2027 entry",
  "2027 入学": "2027 entry",
  "2027 入学（7 月开学）": "2027 entry (classes start in July)",
  "Spring 2028（2028 年 1 月入学）": "Spring 2028 (January 2028 entry)",
  "2027 年 5 月开学 (Class of 2028)": "Starts May 2027 (Class of 2028)",
  "2027 冬季入学": "Winter 2027 entry",
  "2028 冬/春季入学": "Winter/Spring 2028 entry",
  "2028 春季入学": "Spring 2028 entry",
  "2027 入学季（1/5/8 月三次入学）": "2027 entry (three intakes: January, May, August)",
  /* 以下 2026-12-26 补：其余六个地区 deadlines.json 里出现过的取值；年份未明一类没有收，原样显示 */
  "2 月入学": "February entry",
  "2025 年 9 月入学": "September 2025 entry",
  "2025 年入学": "2025 entry",
  "2025年10月入学": "October 2025 entry",
  "2025年4月入学": "April 2025 entry",
  "2025年春季学期": "Spring semester 2025",
  "2025年秋季学期": "Fall semester 2025",
  "2026 入学周期": "2026 entry cycle",
  "2026 夏季入学（Summer 2026）": "Summer 2026 entry",
  "2026 年入学": "2026 entry",
  "2026 年入学（Trimester 1, 2026）": "2026 entry (Trimester 1, 2026)",
  "2026 年入学（Trimester 3, 2026）": "2026 entry (Trimester 3, 2026)",
  "2026 秋季入学（Fall 2026）": "Fall 2026 entry",
  "2026/27 入学": "2026/27 entry",
  "2026/27 冬季学期": "Winter semester 2026/27",
  "2026–2027 学年申请季": "2026–2027 application cycle",
  "2026–2027 学年申请季（9 月入学）": "2026–2027 application cycle (September entry)",
  "2026–2027 学年（9 月入学）": "2026–2027 academic year (September entry)",
  "2026–27 周期": "2026–27 cycle",
  "2026年10月/2027年4月入学": "October 2026 / April 2027 entry",
  "2026年10月入学": "October 2026 entry",
  "2026年4月入学": "April 2026 entry",
  "2026年9月/2027年4月入学": "September 2026 / April 2027 entry",
  "2026年9月入学": "September 2026 entry",
  "2026年秋季入学": "Fall 2026 entry",
  "2027 冬季入学（Winter 2027）": "Winter 2027 entry",
  "2027 夏季入学（Summer 2027）": "Summer 2027 entry",
  "2027 夏季入学（Summer 2027，in-person）": "Summer 2027 entry (in-person)",
  "2027 年 1 月入学": "January 2027 entry",
  "2027 年 10 月入学": "October 2027 entry",
  "2027 年 2 月入学": "February 2027 entry",
  "2027 年 2 月入学（Semester 1）": "February 2027 entry (Semester 1)",
  "2027 年 2 月入学（Semester 1）／2027 年 7 月入学（Semester 2）": "February 2027 entry (Semester 1) / July 2027 entry (Semester 2)",
  "2027 年 2 月入学（Semester 1，2027-02-01 开学）": "February 2027 entry (Semester 1, classes start 1 February 2027)",
  "2027 年 2 月入学（Semester 1，2027-02-22 开学）": "February 2027 entry (Semester 1, classes start 22 February 2027)",
  "2027 年 2 月入学（Term 1）": "February 2027 entry (Term 1)",
  "2027 年 2 月入学／2027 年 7 月入学": "February 2027 entry / July 2027 entry",
  "2027 年 3 月入学（Trimester 1）": "March 2027 entry (Trimester 1)",
  "2027 年 5 月/9 月班": "May / September 2027 cohorts",
  "2027 年 5 月入学（May 2027）": "May 2027 entry",
  "2027 年 5/6 月入学（Term 2）": "May / June 2027 entry (Term 2)",
  "2027 年 6 月班（June 2027）": "June 2027 cohort",
  "2027 年 7 月入学（Semester 2）": "July 2027 entry (Semester 2)",
  "2027 年 8 月入学": "August 2027 entry",
  "2027 年 8 月入学（Semester 2）": "August 2027 entry (Semester 2)",
  "2027 年 9 月 intake": "September 2027 intake",
  "2027 年 9 月入学": "September 2027 entry",
  "2027 年 9 月入学（2026 年 10 月 1 日开放）": "September 2027 entry (opens 1 October 2026)",
  "2027 年 9 月入学（2027 年 9 月 6 日开学）": "September 2027 entry (classes start 6 September 2027)",
  "2027 年 9 月入学（September 2027）": "September 2027 entry",
  "2027 年 9 月入学（Term 3）": "September 2027 entry (Term 3)",
  "2027 年 9 月或 1 月入学": "September or January 2027 entry",
  "2027 年 9 月或 2028 年 1 月入学": "September 2027 or January 2028 entry",
  "2027 年入学": "2027 entry",
  "2027 年入学季": "2027 entry",
  "2027 年入学（2027 intake）": "2027 entry",
  "2027 年入学（2027–2028 学年）": "2027 entry (2027–2028 academic year)",
  "2027 年入学（27/28 entry，2027 年 9/10 月开学）": "2027 entry (27/28 entry; classes start September / October 2027)",
  "2027 年秋季入学": "Fall 2027 entry",
  "2027 年秋季学期入学": "Fall semester 2027 entry",
  "2027 春夏入学（Spring/Summer 2027，5月开学）": "Spring/Summer 2027 entry (classes start in May)",
  "2027 春季入学（Spring 2027）": "Spring 2027 entry",
  "2027 秋季/2028 冬季入学（Fall 2027 / Winter 2028）": "Fall 2027 / Winter 2028 entry",
  "2027 秋季入学（Fall 2027）": "Fall 2027 entry",
  "2027-28 入学": "2027-28 entry",
  "2027-28 学年入学": "2027-28 academic year entry",
  "2027-28 秋季入学": "Fall 2027-28 entry",
  "2027/28 入学": "2027/28 entry",
  "2027/28 冬季学期（9 月入学）": "Winter semester 2027/28 (September entry)",
  "2027/28 学年": "2027/28 academic year",
  "2027/28 学年入学": "2027/28 academic year entry",
  "2027–2028 学年": "2027–2028 academic year",
  "2027–2028 学年入学": "2027–2028 academic year entry",
  "2027–2028 学年（9 月入学）": "2027–2028 academic year (September entry)",
  "2027年10月入学": "October 2027 entry",
  "2027年10月预科入学": "October 2027 entry (preparatory course)",
  "2027年12月入学": "December 2027 entry",
  "2027年4月 / 9月入学": "April / September 2027 entry",
  "2027年4月/10月入学": "April / October 2027 entry",
  "2027年4月/9月入学": "April / September 2027 entry",
  "2027年4月入学": "April 2027 entry",
  "2027年4月及2026年9月入学": "April 2027 and September 2026 entry",
  "2027年4月或9月入学": "April or September 2027 entry",
  "2027年9月入学": "September 2027 entry",
  "2027年9月或2028年4月入学": "September 2027 or April 2028 entry",
  "2027年秋季入学": "Fall 2027 entry",
  "2028 冬季入学（Winter 2028）": "Winter 2028 entry",
  "2028 年入学": "2028 entry",
  "9 月入学": "September entry",
  "9 月入学（Typical Entry）": "September entry (Typical Entry)",
  "AY2027 入学": "AY2027 entry",
  "AY2027/28 入学": "AY2027/28 entry",
  "Early Semester 1 Nursing 2027 入学（2027-01-25 开学）": "Early Semester 1 Nursing 2027 entry (classes start 25 January 2027)",
  "July 2027 入学": "July 2027 entry",
  "Semester 1 2027 入学": "Semester 1 2027 entry",
  "Semester 1, 2026 入学": "Semester 1, 2026 entry",
  "Semester 1, 2027 入学": "Semester 1, 2027 entry",
  "Semester 2 2027 入学": "Semester 2 2027 entry",
  "Semester 2, 2026 入学": "Semester 2, 2026 entry",
  "Semester 3, 2026 入学": "Semester 3, 2026 entry",
  "Session 1 2027 入学（2027-03-08 开学）": "Session 1 2027 entry (classes start 8 March 2027)",
  "Session 1, 2027 入学": "Session 1, 2027 entry",
  "Session 2, 2026 入学": "Session 2, 2026 entry",
  "Session 2, 2027 入学": "Session 2, 2027 entry",
  "Session 3, 2027 入学": "Session 3, 2027 entry",
  "Study Period 1, 2027 入学": "Study Period 1, 2027 entry",
  "Study Period 2, 2027 入学": "Study Period 2, 2027 entry",
  "Summer 2027 入学": "Summer 2027 entry",
  "Summer Term 2027 入学": "Summer Term 2027 entry",
  "Term 1 2027 入学": "Term 1 2027 entry",
  "Term 3 2027 入学": "Term 3 2027 entry",
  "Term 4 2027 入学": "Term 4 2027 entry",
  "Term 5 2027 入学": "Term 5 2027 entry",
  "Trimester 1 2026 入学": "Trimester 1 2026 entry",
  "Trimester 1 2027 入学": "Trimester 1 2027 entry",
  "Trimester 1, 2027 入学": "Trimester 1, 2027 entry",
  "Trimester 2 2026 入学": "Trimester 2 2026 entry",
  "Trimester 2 2027 入学": "Trimester 2 2027 entry",
  "Trimester 2, 2027 入学": "Trimester 2, 2027 entry",
  "Trimester 3 2026 入学": "Trimester 3 2026 entry",
  "Trimester 3, 2027 入学": "Trimester 3, 2027 entry",
  "冬季入学": "Winter entry",
  "冬季入学（1 月）": "Winter entry (January)",
  "冬季入学（Winter）": "Winter entry",
  "冬季入学（Winter，次年 1 月）": "Winter entry (January of the following year)",
  "冬季学期": "Winter semester",
  "夏/秋入学": "Summer / Fall entry",
  "夏季入学": "Summer entry",
  "夏季入学（5 月）": "Summer entry (May)",
  "夏季入学（Summer）": "Summer entry",
  "夏季学期": "Summer semester",
  "年度入学": "Annual entry",
  "春季入学": "Spring entry",
  "春季入学（5 月）": "Spring entry (May)",
  "春季入学（Spring，7 月）": "Spring entry (July)",
  "春季入学（Spring，次年 5 月）": "Spring entry (May of the following year)",
  "春季学期": "Spring semester",
  "次年 1 月入学": "January entry (the following year)",
  "次年 5 月入学": "May entry (the following year)",
  "次年 9 月入学": "September entry (the following year)",
  "秋季入学": "Fall entry",
  "秋季入学（9 月）": "Fall entry (September)",
  "秋季入学（Autumn，2–3 月）": "Fall entry (Autumn, February–March)",
  "秋季入学（Fall）": "Fall entry",
  "秋季入学（Fall，9 月）": "Fall entry (September)",
  "秋季入学（Fall，唯一入学季）": "Fall entry (the only intake)",
  "秋季学期": "Fall semester",
  "第 1 学期入学（Semester 1）": "Semester 1 entry",
  "第 1 学期入学（Semester 1，2 月）": "Semester 1 entry (February)",
  "第 2 学期入学（Semester 2）": "Semester 2 entry",
  "第 2 学期入学（Semester 2，7 月）": "Semester 2 entry (July)",
  "第 2 学期入学（Semester 2，7–8 月）": "Semester 2 entry (July–August)"
};
function cmEntryTermEn(s) {
  return Object.prototype.hasOwnProperty.call(CM_ENTRY_TERM_EN, s) ? CM_ENTRY_TERM_EN[s] : s;
}
function cmEntryTerm(s) { return en() ? cmEntryTermEn(s) : s; }

/* ---------------- 详情页截止区：下一截止 + 提醒开关 + 加入日历 ----------------
 * 构建 2 第二组（可发现性）：提醒开关归位到截止日期信息旁边——有结构化
 * 截止板块的详情页把本函数输出嵌进该板块；没有的页由 seasonToolsHtml
 * 放在「申请季」板块顶部。开关下原有说明（提前 7 天、上午 9:00）保留。
 * 清单第 18 条：提醒区升级为金边浅金底醒目卡 + 铃铛图标（未开启轻晃、
 * 开启即停、减动效不晃）+ 开启态显示具体提醒时间；位置不变，全 App
 * 所有出现提醒的地方共用本函数、一处生效。 */
function remindRowsHtml(region, level, slug) {
  if (!window.CM || !CM.ready) return "";
  var key = region + ":" + level + ":" + slug;
  var nx = CM.nextEvent(region, level, slug);
  var h = "";
  if (nx) {
    h += '<div class="rowline"><div class="rl">' + L("下一截止", "Next deadline") + '</div><div class="rv">' +
      esc(en() ? nx.labelEn : nx.labelCn) + ' · ' + esc(nx.dateText) + ' · <b class="' + (nx.days != null && nx.days <= 7 ? "days-red" : "") + '">' + esc(cmCountdown(nx.days)) + '</b>' +
      (nx.entryTerm ? '<br><span class="small dim">' + esc(cmEntryTerm(nx.entryTerm)) + '</span>' : "") + '</div></div>';
    var on = CM.reminderOn(region, level, slug);
    var bellSvg = '<svg class="remind-bell' + (on ? "" : " wiggle") + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>';
    var subText = on ? remindWhenText(nx) : L("打开后，每个截止提前 7 天、上午 9:00 本地通知你，不用自己记日期。", "When on, a local notification reaches you 7 days before each deadline, at 9:00 AM — no need to remember dates yourself.");
    h += '<div class="remind-card"><div class="remind-row"><div><div class="remind-title">' + bellSvg + L("截止提醒", "Deadline reminders") + '</div>' +
      '<div class="small dim">' + subText + '</div></div>' +
      '<button class="switch' + (on ? " on" : "") + '" role="switch" aria-checked="' + on + '" data-act="remind" data-region="' + region + '" data-level="' + level + '" data-slug="' + esc(slug) + '" aria-label="' + L("截止提醒开关", "Deadline reminder toggle") + '"><span class="knob"></span></button></div></div>';
    h += '<div style="margin-top:8px;"><button class="btn-gold" data-act="caladd" data-region="' + region + '" data-level="' + level + '" data-slug="' + esc(slug) + '"><svg class="cal-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>' + L("加入日历", "Add to calendar") + '</button>' +
      '<div class="small dim" style="margin-top:6px;">' + L("点一下生成日历文件，打开后这所学校的截止日期就进你的手机日历。", "Creates a calendar file — open it and this school's deadlines land in your phone calendar.") + '</div></div>';
    var msg = CMX.remindMsg[key];
    if (msg) h += '<p class="small" style="margin:8px 0 0;color:var(--gold);">' + esc(msg) + '</p>';
  } else {
    h += '<p class="small dim" style="margin:12px 0 0;">' + L("这所学校暂无结构化截止日期，不生成提醒；具体日期以上方公布的截止说明为准。", "No structured deadline dates for this school, so no reminders are generated — follow the published deadline notes above.") + '</p>';
  }
  return h;
}

/* ---------------- 详情页「申请季」板块（分享卡 + 申请清单双钮） ----------------
 * opts.remindPlaced=true 表示提醒区已嵌进本页截止板块，这里不再重复；
 * 否则提醒区（remindRowsHtml）放在本板块顶部。 */
function seasonToolsHtml(region, level, slug, opts) {
  if (!window.CM || !CM.ready) return "";
  var prog = CM.progressOrNull(region, level, slug);
  var h = '<h2 class="sec-title">' + L("申请季", "Application Season") + '</h2><div class="card" style="padding:6px 16px 16px;">';
  if (!(opts && opts.remindPlaced)) h += remindRowsHtml(region, level, slug);
  h += '<p class="small dim" style="margin:12px 0 0;">' + L("把这所学校放进你的申请季：做一张能发给家人的学校卡片，或建一份逐项打勾的申请清单。", "Put this school into your application season: make a school card you can send to family, or build an application checklist you tick off item by item.") + '</p>';
  h += '<div class="btn-pair"><button class="btn-gold" data-act="sharecard" data-region="' + region + '" data-level="' + level + '" data-slug="' + esc(slug) + '">' + L("生成分享卡", "Share card") + '</button>' +
    '<button class="btn-gold" data-act="checklist" data-region="' + region + '" data-level="' + level + '" data-slug="' + esc(slug) + '">' +
    (prog ? L("申请清单 · ", "Checklist · ") + prog.done + "/" + prog.total : L("＋ 申请清单", "+ Checklist")) + '</button></div>';
  h += '<p class="small dim" style="margin:8px 0 0;">' + L("分享卡：学校照片与关键数字做成一张图片，可保存或分享。申请清单：按这所学校自动生成待办，点开后逐项勾选，进度同步到收藏页。", "Share card: the school's photo and key figures on one image — save or share it. Checklist: a to-do list generated for this school; open it, tick items off, and progress syncs to the Saved page.") + '</p>';
  return h + '</div>';
}

/* ---------------- 收藏页 = 申请季中心（覆盖主脚本同名函数） ----------------
 * 【2026-12-03 按定稿结构重排，Lan 拍板】页首按定稿 FavoritesPage 结构
 * 落地：大圆盘全景＋玻璃片承载（标题 27px 文楷在片内左对齐）、副标题
 * 定稿文案、地区键恒显 7 键、卡内已收藏浮雕丸/30px 数字窗/提醒两栏
 * 时机行、空态一行短句；说明段、中心页小组件提示行、页脚注按定稿
 * 删除。圆盘美术用本版既有圆盘资产近似（资产口径已登记）。此前纠正
 * 轮（C1–C7）的面板/卡片/筛选/进度结构保留：.season-scope 浅浮雕全
 * 出血页 → 玻璃片内一张 .neu-panel 衬底（圆角 28）装筛选网格与各校
 * .neu-card；筛选状态存模块变量、进出详情不重置（定稿同口径）。 */
var seasonRegionFilter = "all";
function centerCountdownHtml(r) {
  var days = r.days;
  if (days === null || days === undefined) return "";
  var on = CM.reminderOn(r.fav.region, r.fav.level, r.fav.slug);
  if (days >= 2 || (en() && days === 1)) {
    var cd = mechCountdownHtml(days, "c:" + r.fav.region + ":" + r.fav.slug, { urgent: on });
    var inner = en()
      ? cd + ' <span>' + (days === 1 ? "day left" : "days left") + '</span>'
      : '<span>还有</span> ' + cd + ' <span>天</span>';
    /* S8/S9（2026-12-03 按定稿重排）：30px 数字窗独占一行（字号在
       mechCountdownHtml 内 30px、窗高 45px，实测一致）；提醒关时整行
       只变灰（定稿 text-[dim]），不再叠 opacity 压暗。 */
    return '<div style="margin-top:12px;display:flex;align-items:center;gap:8px;' + (on ? '' : 'color:var(--dim);') + '">' + inner + '</div>';
  }
  return '<div style="margin-top:12px;font-size:16px;"><b class="' + (on && days <= 7 ? "mech-urgent" : "") + '" style="' + (on ? '' : 'color:var(--dim);') + '">' + esc(cmCountdown(days)) + '</b></div>';
}
function seasonCenterCardHtml(r) {
  var f = r.fav;
  var name = en() ? f.nameEn : f.nameCn, sub = zhSub(f.nameEn);
  var h = '<article class="neu-card season-card">';
  h += '<div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;"><button data-act="school" data-region="' + f.region + '" data-level="' + f.level + '" data-slug="' + esc(f.slug) + '" style="flex:1;min-width:0;text-align:left;background:none;border:none;padding:0;cursor:pointer;"><span class="font-brush" style="font-size:20px;line-height:1.35;letter-spacing:.02em;color:var(--text);">' + esc(name) + ' ›</span></button>' +
    /* S7（2026-12-03 按定稿重排）：已收藏丸改定稿 .neu-key 浮雕丸
       （全 App 的 .btn-fav 口径不动、只此一处按定稿换）。 */
    '<button type="button" class="neu-key font-brush" data-act="fav" data-region="' + f.region + '" data-level="' + f.level + '" data-slug="' + esc(f.slug) + '" aria-label="' + esc(L("取消收藏" + f.nameCn, "Remove " + f.nameEn + " from saved")) + '" style="flex:none;border-radius:999px;padding:8px 16px;font-size:14px;letter-spacing:.05em;">★ ' + L("已收藏", "Saved") + '</button></div>';
  h += '<div class="small" style="color:var(--dim);margin-top:4px;">' + esc(sub) + esc((en() ? REGION_EN[f.region] : REGION_ZH[f.region]) || f.region) + ' · ' + (f.level === "ug" ? L("本科", "Undergraduate") : L("研究生", "Graduate")) + '</div>';
  if (r.next) {
    var on = CM.reminderOn(f.region, f.level, f.slug);
    /* S9：截止行随提醒开关变灰联动（定稿 reminderOn ? 正文色 : dim）。 */
    h += '<div style="margin-top:10px;font-size:16px;' + (on ? '' : 'color:var(--dim);') + '">' + esc(en() ? r.next.labelEn : r.next.labelCn) + ' · ' + esc(cmDateText(r.next)) + '</div>';
    h += centerCountdownHtml(r);
    /* S10（2026-12-03 按定稿重排）：提醒行改定稿两栏——左栏标签＋
       其下时机行（次级灰字、只报下一次提醒时间，与定稿 remindWhenText
       同口径，本版文案本就同源）、右栏开关；原金字时机行与原生回执
       行（CMX.remindMsg）整段删除，不再重复报同一信息。 */
    h += '<div style="border-top:1px solid var(--border);margin-top:16px;padding-top:14px;display:flex;align-items:flex-start;justify-content:space-between;gap:12px;">' +
      '<div style="min-width:0;"><div style="font-size:14px;font-weight:500;">' + L("截止提醒", "Deadline reminder") + '</div>' +
      (on ? '<div data-role="remind-when" style="font-size:14px;line-height:1.65;color:var(--dim);margin-top:2px;">' + esc(remindWhenText(r.next)) + '</div>' : '') +
      '</div>' +
      '<button type="button" class="neu-switch-track" role="switch" aria-checked="' + on + '" aria-label="' + L("截止提醒开关", "Deadline reminder toggle") + '" data-act="remind" data-region="' + f.region + '" data-level="' + f.level + '" data-slug="' + esc(f.slug) + '" style="position:relative;width:56px;min-height:32px;border:none;border-radius:999px;cursor:pointer;flex:none;padding:0;">' +
      '<span class="neu-switch-knob" style="position:absolute;top:4px;left:4px;width:24px;height:24px;border-radius:999px;display:flex;align-items:center;justify-content:center;transform:translateX(' + (on ? 24 : 0) + 'px);">' +
      '<span class="neu-lamp' + (on ? ' neu-lamp-on' : '') + '" style="width:8px;height:8px;border-radius:999px;"></span></span></button></div>';
  } else {
    h += '<div class="small" style="color:var(--dim);margin-top:10px;">' + L("暂无未过期的结构化截止日期", "No upcoming structured deadline") + '</div>';
  }
  if (r.progress && r.progress.total > 0) {
    h += '<div style="margin-top:12px;"><div class="small" style="color:var(--dim);">' + L("申请清单 " + r.progress.done + "/" + r.progress.total, "Checklist " + r.progress.done + "/" + r.progress.total) + '</div><div class="neu-groove prog-groove"><div style="width:' + Math.round(r.progress.done / r.progress.total * 100) + '%;"></div></div></div>';
  } else {
    h += '<div class="small" style="color:var(--dim);margin-top:12px;">' + L("尚未生成申请清单", "No checklist yet") + '</div>';
  }
  h += '<button class="neu-key font-brush" data-act="checklist" data-region="' + f.region + '" data-level="' + f.level + '" data-slug="' + esc(f.slug) + '" style="min-height:44px;border-radius:12px;padding:0 20px;letter-spacing:.05em;margin-top:14px;">' + L("打开申请清单", "Open checklist") + '</button>';
  h += '</article>';
  return h;
}
/* ---------------- 申请季中心对比区（2026-12-03 对比功能轮） ----------------
 * 定稿 FavoritesPage 对比区逐值：独立 .neu-panel（圆角 28）＋标题
 * 「学校对比（已选 N/3）」＋已选学校筹码（.neu-chip 刷体＋✕ 移除钮）＋
 * 对比钮（.neu-key；<2 所禁用并显示「再选 1 所就能对比」）；0 所时只剩
 * 标题（定稿同口径，空状态说明文字已按 Lan 要求删除）。筹码与计数只
 * 算本科条目（定稿对比只有本科；storage 的 level 为存储口径
 * 'undergrad'）。移除走 CM.toggleCompare（与名单行对比键同一开关）。 */
function seasonCompareHtml() {
  if (!window.CM || !CM.compareList) return "";
  var entries = (CM.compareList() || []).filter(function (e) { return e && e.level === "undergrad"; });
  var h = '<div class="neu-panel season-glass-panel" style="margin-top:24px;border-radius:28px;padding:20px;">';
  h += '<h2 class="font-brush" style="font-size:18px;letter-spacing:.04em;margin:0;">' + L("学校对比（已选 " + entries.length + "/3）", "Compare schools (" + entries.length + "/3 selected)") + '</h2>';
  if (entries.length) {
    h += '<div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:8px;">';
    entries.forEach(function (e) {
      var li = lightBySlug(e.region, "ug", e.slug);
      if (!li) return;
      h += '<span class="neu-chip font-brush" style="display:inline-flex;align-items:center;gap:4px;border-radius:999px;padding:4px 8px 4px 12px;font-size:14px;letter-spacing:.04em;">' + esc(en() ? li.en : li.cn) +
        '<button data-act="cmprem" data-region="' + e.region + '" data-level="ug" data-slug="' + esc(e.slug) + '" aria-label="' + esc(L("从对比中移除" + li.cn, "Remove " + li.en + " from compare")) + '" style="background:none;border:none;padding:0 4px;min-height:0;color:var(--dim);cursor:pointer;">✕</button></span>';
    });
    h += '</div>';
    var dis = entries.length < 2;
    h += '<button class="neu-key font-brush" data-act="cmpshow"' + (dis ? ' disabled' : '') + ' style="min-height:44px;border-radius:12px;padding:0 24px;letter-spacing:.05em;margin-top:12px;' + (dis ? 'opacity:.5;' : '') + '">' +
      (dis ? L("再选 1 所就能对比", "Pick 1 more to compare") : L("对比这 " + entries.length + " 所学校", "Compare these " + entries.length + " schools")) + '</button>';
  }
  return h + '</div>';
}
/* ---------------- 申请季中心「转学截止」组（2026-12-08 转学板块） ----------------
 * 转学截止（kind:'transfer'）与直录截止分开成组展示：只列已收藏学校的
 * 未过期转学截止，不进上方各校卡片的倒计时、不进汇总与桌面组件。
 * 提醒与该校的截止提醒共用同一个开关（reminders.js 一并安排，
 * 通知标题带「转学」字样）。无转学截止时整组不出现。 */
function transferSeasonHtml() {
  if (!window.CMX || !CMX.transferRows || !CMX.transferRows.length) return "";
  var h = '<section class="neu-panel season-glass-panel" style="margin-top:24px;border-radius:28px;padding:20px;">';
  h += '<h2 class="font-brush" style="font-size:18px;letter-spacing:.04em;margin:0;">' + L("转学截止", "Transfer deadlines") + '</h2>';
  h += '<p class="small" style="color:var(--dim);margin:8px 0 0;line-height:1.65;">' + L("已收藏学校的转学申请截止，与直录截止分开列出；提醒与该校的「截止提醒」开关共用，通知标题会注明「转学」。", "Transfer deadlines for your saved schools, listed separately from direct-admission deadlines. They share each school's reminder switch, and notifications are titled as transfer deadlines.") + '</p>';
  CMX.transferRows.forEach(function (r) {
    var name = en() ? r.fav.nameEn : r.fav.nameCn;
    h += '<div style="border-top:1px solid var(--border);margin-top:14px;padding-top:12px;">' +
      '<button data-act="school" data-region="' + r.fav.region + '" data-level="' + r.fav.level + '" data-slug="' + esc(r.fav.slug) + '" style="background:none;border:none;padding:0;cursor:pointer;text-align:left;"><span class="font-brush" style="font-size:16px;color:var(--text);">' + esc(name) + ' ›</span></button>' +
      '<div style="margin-top:4px;font-size:15px;">' + esc(en() ? r.ev.labelEn : r.ev.labelCn) + ' · ' + esc(r.ev.dateText) +
      (r.days != null ? ' · <b class="' + (r.days <= 7 ? "days-red" : "") + '">' + esc(cmCountdown(r.days)) + '</b>' : '') + '</div>' +
      (r.ev.entryTerm ? '<div class="small" style="color:var(--dim);margin-top:2px;">' + esc(cmEntryTerm(r.ev.entryTerm)) + '</div>' : '') +
      '</div>';
  });
  return h + '</section>';
}
function savedHtml() {
  var h = '<div class="season-scope"><div style="padding:0 16px;">';
  if (!window.CMX || !CMX.ready) {
    return h + '<div class="notice" style="margin-top:14px;">' + L("正在载入本机收藏…", "Loading your saved schools…") + '</div></div></div>';
  }
  /* 页首（S1/S2，2026-12-03 按定稿重排）：大圆盘（91vw/上限 355px、
   * 呼吸动画，美术用本版既有圆盘资产近似）＋玻璃片（86.75vw/上限
   * 472px、负边距 −0.481×显示框叠压、毛玻璃）承载标题与全部内容；
   * 标题 27px 文楷在片内左对齐＋浮雕字；副标题改定稿文案（S2）；
   * 副标题下说明段（S3）与中心页小组件提示行整段删除（定稿无此两
   * 处；小组件说明在「我的」页小组件块里已有）。圆盘图加载失败时
   * .season-head-nomed 降级：无圆盘、片回正常流不叠压（定稿同口径）。 */
  h += '<div class="season-head">' +
    '<div class="season-medallion-wrap" aria-hidden="true"><div class="season-medallion-disc"><img class="season-medallion-breathe" src="assets/medallion-masthead.webp" alt="" onerror="this.closest(\'.season-head\').classList.add(\'season-head-nomed\')"></div></div>' +
    '<div class="season-sheet season-glass-sheet">' +
    '<h1 class="font-brush season-title-relief" style="font-size:27px;line-height:1.25;letter-spacing:.05em;margin:0;">' + L("申请季中心", "Application Season Center") + '</h1>' +
    '<p style="margin:10px 0 0;font-size:14px;line-height:1.65;color:var(--dim);">' + L("收藏学校的截止倒计时与提醒", "Deadline countdowns and reminders for your saved schools") + '</p>';
  var rows = CMX.seasonRows;
  if (!rows.length) {
    /* S14：空态改定稿一行短句＋去选校钮（左对齐、面板 px-5 py-6）。 */
    h += '<div class="neu-panel" style="margin-top:20px;border-radius:28px;padding:24px 20px;">' +
      '<p style="margin:0;line-height:1.65;">' + L("还没有收藏的学校。在学校卡片或详情页点「收藏」就能加进来。", "No saved schools yet. Tap “Save” on a school card or detail page to add it.") + '</p>' +
      '<div style="margin-top:16px;"><button class="neu-key font-brush" data-act="nav" data-tab="schools" style="min-height:44px;border-radius:999px;padding:0 24px;letter-spacing:.05em;">' + L("去选校", "Browse schools") + '</button></div></div>';
  } else {
    /* S4：地区键恒显——定稿 9f841dc FavoritesPage 的 filterKeys
     * 是写死的数组（全部/美国/加拿大/英国/澳大利亚/欧洲/日本）
     * 并以 .map 无条件渲染，与收藏内容无关；本版照此（键序与英文短名
     * 按定稿，REGIONS 顺序与全名不同、不用它拼）。原「只显有收藏的
     * 地区＋筛选失效自动回全部」的逻辑随之删除。
     * 2026-12-08：港新板块上线，末尾加「港新」键（共 8 键）。 */
    var keys = [
      { key: "all", zh: "全部", en: "All" }, { key: "us", zh: "美国", en: "US" },
      { key: "ca", zh: "加拿大", en: "Canada" }, { key: "uk", zh: "英国", en: "UK" },
      { key: "au", zh: "澳大利亚", en: "Australia" }, { key: "eu", zh: "欧洲", en: "Europe" },
      { key: "jp", zh: "日本", en: "Japan" }, { key: "hksg", zh: "港新", en: "HK & SG" }
    ];
    h += '<section class="neu-panel season-panel season-glass-panel"><div class="season-filter" role="group" aria-label="' + L("按国家筛选收藏学校", "Filter saved schools by country") + '">' +
      keys.map(function (k) {
        var on = seasonRegionFilter === k.key;
        return '<button type="button" class="fkey neu-key font-brush' + (on ? ' neu-key-pressed' : '') + '" data-act="seasonfilter" data-val="' + k.key + '" aria-pressed="' + on + '">' + esc(en() ? k.en : k.zh) + (on ? '<span class="neu-lamp neu-lamp-on" style="position:absolute;top:7px;right:9px;width:7px;height:7px;border-radius:999px;"></span>' : '') + '</button>';
      }).join("") + '</div>';
    var shown = rows.filter(function (r) { return seasonRegionFilter === "all" || r.fav.region === seasonRegionFilter; });
    if (!shown.length) h += '<p class="small" style="color:var(--dim);margin:16px 0 4px;padding:0 8px;">' + L("这个国家还没有收藏的学校。", "No saved schools in this country yet.") + '</p>';
    shown.forEach(function (r) { h += seasonCenterCardHtml(r); });
    h += '</section>';
  }
  h += seasonCompareHtml();
  h += transferSeasonHtml();
  /* S15：页脚注删除（定稿无）。关片、关页首、关内边距、关作用域。 */
  h += '</div></div></div></div>';
  return h;
}

/* ---------------- 清单页 ---------------- */
function openChecklist(region, level, slug) {
  if (window.CM && CM.ready) CM.ensureChecklist(region, level, slug);
  S.clFrom = S.view ? { view: S.view } : { tab: S.tab || "saved" };
  S.view = { type: "checklist", region: region, level: level, slug: slug };
  cmScrollTop();
  render();
}
function checklistHtml(region, level, slug) {
  /* 【2026-12-03 定稿纠正轮 C7】整页进 .season-scope 浅浮雕作用域（定稿
     清单页在 .season-light 内）：头部卡＝.neu-card 面、条目卡＝.neu-panel
     面（.cl-items）、勾选＝圆形凹槽钮（选中黑碟白勾）、小键＝浮雕方键、
     添加行＝凹槽输入＋素浮雕键（原金边废止）；头部进度条维持平面口径
     （定稿 SeasonProgressBar 非凹槽变体）。结构与口径不变。 */
  var backTop = '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding-top:16px;"><button class="btn-back" data-act="clback">← ' + L("返回", "Back") + '</button>' + favBtnHtml(region, level, slug) + '</div>';
  /* 页底返回（2026-12-03 Lan 定：全 App 底部返回只留视口下方正中悬浮
     一种形态）：原页尾流式左钮改走 index.html 的 backBarHtml 共用悬浮栏；
     清单是全屏页（无底部导航），栏由 body.cl-full 口径钉屏幕底。 */
  var backBottom = backBarHtml('<button class="btn-back" data-act="clback">← ' + L("返回", "Back") + '</button>');
  if (!window.CM || !CM.ready) {
    return '<div class="season-scope"><div style="padding:0 16px;">' + backTop + '<div class="notice" style="margin-top:16px;">' + L("清单功能正在载入…", "Checklist is loading…") + '</div>' + backBottom + '</div></div>';
  }
  var v = CM.getChecklistView(region, level, slug);
  if (!v) {
    return '<div class="season-scope"><div style="padding:0 16px;">' + backTop + '<div class="notice" style="margin-top:16px;">' + L("没有找到这所学校。", "School not found.") + '</div>' + backBottom + '</div></div>';
  }
  var attrs = ' data-region="' + region + '" data-level="' + level + '" data-slug="' + esc(slug) + '"';
  var h = '<div class="season-scope"><div style="padding:0 16px;">' + backTop;
  h += '<h1 class="font-brush" style="font-size:24px;margin:16px 0 2px;">' + esc(en() ? v.nameEn : v.nameCn) + '</h1>' +
    '<p style="margin:0;color:var(--dim);">' + esc(zhSub(v.nameEn)) + L("申请清单", "Application checklist") + ' · ' + (level === "ug" ? L("本科", "Undergraduate") : L("研究生", "Graduate")) + '</p>';
  h += '<div class="card" style="padding:14px 16px;margin-top:14px;">';
  if (v.next) {
    h += '<div>' + esc(en() ? v.next.labelEn : v.next.labelCn) + ' · ' + esc(v.next.dateText) + ' · <b class="' + (v.days != null && v.days <= 7 ? "days-red" : "") + '">' + esc(cmCountdown(v.days)) + '</b></div>';
  } else {
    h += '<div class="small dim">' + L("暂无未过期的结构化截止日期", "No upcoming structured deadline") + '</div>';
  }
  var p = v.progress;
  h += '<div style="margin-top:10px;"><div class="small dim" style="margin-bottom:6px;">' +
    (p.total ? L("进度 " + p.done + "/" + p.total, "Progress " + p.done + "/" + p.total) : L("清单为空", "Checklist is empty")) + '</div>' +
    (p.total ? pbarHtml(p.done, p.total) : "") + '</div>';
  if (p.total && p.done === p.total) h += '<p style="margin:10px 0 0;color:var(--green);font-weight:700;">' + L("全部完成，祝申请顺利！", "All done — good luck with your application!") + '</p>';
  h += '</div>';
  h += '<div class="card cl-items" style="padding:6px 16px;margin-top:14px;">';
  if (!v.checklist.items.length) {
    h += '<p class="small dim" style="padding:10px 0;margin:0;">' + L("清单是空的，在下面添加你的第一项。", "The checklist is empty — add your first item below.") + '</p>';
  }
  v.checklist.items.forEach(function (it, idx) {
    var nIt = v.checklist.items.length;
    h += '<div class="cl-row"><button class="cl-check' + (it.done ? " on" : "") + '" data-act="cl-toggle"' + attrs + ' data-id="' + esc(it.id) + '" aria-label="' + L("勾选完成", "Mark done") + '">✓</button>' +
      '<span class="cl-text' + (it.done ? " done" : "") + '">' + esc(it.text) + '</span>' +
      '<button class="cl-mini" data-act="cl-up"' + attrs + ' data-id="' + esc(it.id) + '" aria-label="' + L("上移", "Move up") + '"' + (idx === 0 ? ' disabled style="opacity:.35;"' : '') + '>↑</button>' +
      '<button class="cl-mini" data-act="cl-down"' + attrs + ' data-id="' + esc(it.id) + '" aria-label="' + L("下移", "Move down") + '"' + (idx === nIt - 1 ? ' disabled style="opacity:.35;"' : '') + '>↓</button>' +
      '<button class="cl-mini" data-act="cl-edit"' + attrs + ' data-id="' + esc(it.id) + '">' + L("改", "Edit") + '</button>' +
      '<button class="cl-mini" data-act="cl-del"' + attrs + ' data-id="' + esc(it.id) + '">' + L("删", "Del") + '</button></div>';
  });
  h += '</div>';
  h += '<div class="cl-add"><input id="cl-new" type="text" enterkeyhint="done" placeholder="' + L("添加一项…", "Add an item…") + '"><button class="neu-key font-brush" data-act="cl-add"' + attrs + ' style="min-height:44px;border-radius:12px;padding:0 20px;">' + L("添加", "Add") + '</button></div>';
  h += '<p class="small dim" style="margin-top:10px;">' + L("清单按学校类型自动生成默认项，你可以自由勾选、增删、改名和排序；改动只保存在这台设备上。", "Default items are generated from the school type; check, add, rename and reorder freely — changes stay on this device.") + '</p>';
  return h + backBottom + '</div></div>';
}

/* ---------------- 分享卡：数据组装 + 弹窗 ---------------- */
function cmCardFacts(region, level, slug) {
  var li = lightBySlug(region, level, slug);
  if (!li) return null;
  var facts = [];
  function add(cn, enT, vcn, ven) {
    if (vcn !== null && vcn !== undefined && String(vcn).trim() !== "") {
      facts.push({ labelCn: cn, labelEn: enT, valueCn: String(vcn), valueEn: String(ven !== null && ven !== undefined ? ven : vcn) });
    }
  }
  if (region === "us" && level === "ug") {
    add("录取率", "Admission rate", li.ar != null ? pct(li.ar) : null);
    add("SAT 中间50%", "SAT middle 50%", li.sLo ? li.sLo + "–" + li.sHi : null);
    add("ACT 中间50%", "ACT middle 50%", (li.a25 && li.a75) ? li.a25 + "–" + li.a75 : null);
    add("毕业率", "Graduation rate", li.gr != null ? pct(li.gr) : null);
    add("本科生规模", "Undergrad size", li.size != null ? fmtN(li.size) : null);
  } else if (level === "grad") {
    add("热门详解", "Featured programs", li.fp != null ? li.fp + " 个" : null, li.fp != null ? String(li.fp) : null);
    add("全部项目", "All programs", li.ap != null ? li.ap + " 个" : null, li.ap != null ? String(li.ap) : null);
    if (li.intl != null) add("国际研究生", "Intl grad students", fmtN(li.intl));
    if (li.tot != null) add("研究生总数", "Grad students total", fmtN(li.tot));
  } else if (region === "ca") {
    add("分组", "Group", li.tier === "famous" ? "知名大学" : "其他大学", li.tier === "famous" ? "Leading universities" : "Other universities");
    if (li.lang === "fr") add("授课语言", "Teaching language", "法语授课为主", "Mainly French-taught");
    if (li.prov) add("所在省", "Province", li.prov, caProvEn(li.prov));
  } else if (region === "uk") {
    add("分组", "Group", li.tier === "g5" ? "G5 顶尖名校" : (li.tier === "other" ? "其他大学" : "罗素集团"), li.tier === "g5" ? "G5" : (li.tier === "other" ? "Other universities" : "Russell Group"));
    if (li.reg) add("地区", "Region", ukRegLabel(li.reg));
  } else if (region === "au") {
    add("分组", "Group", li.tier === "go8" ? "八大名校" : "其他大学", li.tier === "go8" ? "Group of Eight" : "Other universities");
    if (li.st) add("所在州", "State", auStateLabel(li.st));
  } else if (region === "eu") {
    add("国家", "Country", euCountryLabel(li.country));
    var es = (DATA.eu && DATA.eu.schools && DATA.eu.schools[slug]) || null;
    if (es) add("授课语言", "Teaching language", pickDetail(es.teach_lang_cn, es.teach_lang_en));
  } else if (region === "jp") {
    add("分组", "Group", jpGroupLabel(li.grp));
    add("地区", "Region", jpRegionLabel(li.area));
  }
  var lvlCn = level === "ug" ? "本科" : "研究生", lvlEn = level === "ug" ? "Undergraduate" : "Graduate";
  var placeCn, placeEn;
  if (region === "eu") {
    placeCn = euCountryInfo(li.country).zh; placeEn = euCountryInfo(li.country).en;
  } else {
    placeCn = REGION_ZH[region]; placeEn = REGION_EN[region];
  }
  var cityCn = li.city || "", cityEn = window.cityEn(li.city);
  if (region === "us" && li.st) { cityCn = li.city + ", " + li.st; cityEn = cityCn; }
  return {
    slug: slug, nameCn: li.cn, nameEn: li.en,
    metaCn: placeCn + " · " + cityCn + " · " + lvlCn,
    metaEn: placeEn + " · " + cityEn + " · " + lvlEn,
    photoUrl: li.photoUrl || li.photo || null,
    facts: facts
  };
}
function openShareCard(region, level, slug) {
  var modal = $("cardmodal");
  if (!modal || !window.CM || !CM.ready) { cmToast(L("分享卡功能正在载入…", "Share card is loading…")); return; }
  var school = cmCardFacts(region, level, slug);
  if (!school) { cmToast(L("暂时无法生成分享卡", "Share card unavailable for this school")); return; }
  modal.innerHTML = '<div class="cardmodal-box">' +
    '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;"><b>' + L("选校分享卡", "Share card") + '</b><button class="cl-mini" data-act="card-close">' + L("关闭", "Close") + '</button></div>' +
    '<div id="cardcanvas-wrap"><div class="loading">' + L("正在生成…", "Generating…") + '</div></div>' +
    '<div class="cl-add"><input id="card-note" type="text" maxlength="' + ((window.CM && CM.debug && CM.debug.shareCard && CM.debug.shareCard.NOTE_MAX_CHARS) || 20) + '" placeholder="' + L("写一句你的目标（可选，会印在卡上）", "One line about your goal (optional, printed on the card)") + '" value="' + esc(CM.getNote(region, level, slug)) + '"></div>' +
    '<p class="small dim" style="margin:6px 0 0;">' + L("最多 " + ((window.CM && CM.debug && CM.debug.shareCard && CM.debug.shareCard.NOTE_MAX_CHARS) || 20) + " 个字，会原样印在卡片上；卡上一行排不下更多，写长了会被截断。改了文字不用先点「更新卡片」，点「分享 / 保存图片」时会按输入框里现在的文字重新生成。", "Up to " + ((window.CM && CM.debug && CM.debug.shareCard && CM.debug.shareCard.NOTE_MAX_CHARS) || 20) + " characters — printed on the card exactly as written; the card fits one line, so longer text gets cut off. No need to tap Update first — Share / Save regenerates the card with the text currently in the box.") + '</p>' +
    '<div class="btn-pair"><button class="btn-gold" data-act="card-refresh" data-region="' + region + '" data-level="' + level + '" data-slug="' + esc(slug) + '">' + L("更新卡片", "Update card") + '</button>' +
    '<button class="btn-gold" data-act="card-share" data-region="' + region + '" data-level="' + level + '" data-slug="' + esc(slug) + '">' + L("分享 / 保存图片", "Share / Save image") + '</button></div>' +
    '<p class="small dim" style="margin:10px 0 0;">' + L("卡片在本机生成：带你的对照结论、截止倒计时与清单进度；不含任何费用数字。", "Generated on this device with your check result, deadline countdown and checklist progress — never any fee figures.") + '</p></div>';
  modal.style.display = "";
  CM.renderCard(region, level, slug, school).then(function (canvas) {
    var w = $("cardcanvas-wrap");
    if (w && canvas) { w.innerHTML = ""; w.appendChild(canvas); }
  }).catch(function () {
    var w = $("cardcanvas-wrap");
    if (w) w.innerHTML = '<div class="notice">' + L("生成失败，请重试。", "Generation failed — please retry.") + '</div>';
  });
}
function closeShareCard() {
  var modal = $("cardmodal");
  if (modal) { modal.style.display = "none"; modal.innerHTML = ""; }
}
/* 分享/保存前先把输入框里当前的一句话落盘并重渲染，导出的图永远是
 * 最新文字——用户改完字直接点分享即可，不必先点「更新卡片」。
 * 重渲染同时刷新弹窗预览，预览与导出图保持一致。 */
function shareLatestCard(region, level, slug) {
  var finish = function () {
    CM.shareCurrentCard().then(function (r) {
      if (r && r.ok) { cmToast(r.via === "download" ? L("卡片图片已保存到下载", "Card image downloaded") : L("已调起分享面板", "Share sheet opened")); closeShareCard(); }
      else cmToast(L("分享失败，请重试", "Sharing failed — please retry"));
    });
  };
  var school = (region && slug) ? cmCardFacts(region, level, slug) : null;
  if (!school) { finish(); return; }
  var noteInp = $("card-note");
  if (noteInp) CM.setNote(region, level, slug, noteInp.value);
  CM.renderCard(region, level, slug, school).then(function (canvas) {
    var w = $("cardcanvas-wrap");
    if (w && canvas) { w.innerHTML = ""; w.appendChild(canvas); }
    finish();
  }).catch(function () {
    cmToast(L("分享失败，请重试", "Sharing failed — please retry"));
  });
}

/* ---------------- 「我的」页功能指南卡（构建 2 第二组：新功能自解释） ---------------- */
function guideRowHtml(title, text) {
  return '<div class="rowline"><div class="rl">' + esc(title) + '</div><div class="rv">' + esc(text) + '</div></div>';
}
function featureGuideHtml() {
  return '<div class="card me-panel"><h2>' + L("功能指南", "Guide") + '</h2><div>' +
    guideRowHtml(L("截止提醒", "Deadline reminders"),
      L("在学校详情页的截止日期旁边打开开关，截止前 7 天上午 9:00 会收到本地通知，不怕错过申请截止。", "Switch it on next to the deadlines on a school's detail page — a local notification arrives 7 days before each deadline, at 9:00 AM.")) +
    guideRowHtml(L("申请清单", "Application checklist"),
      L("在学校详情页点「＋ 申请清单」，按这所学校生成的待办逐项打勾；进度会同步显示在收藏页。", "Tap “+ Checklist” on a school's detail page and tick off the to-dos generated for that school; progress shows on the Saved page too.")) +
    guideRowHtml(L("选校分享卡", "Share card"),
      L("在学校详情页点「生成分享卡」，学校照片与关键数字会做成一张图片，可保存下来或发给家人。", "Tap “Share card” on a school's detail page — its photo and key figures become one image you can save or send to family.")) +
    guideRowHtml(L("桌面小组件", "Home-screen widget"),
      L("把最近的申请截止倒计时放到手机主屏幕。需先收藏学校才有倒计时，没收藏时只显示提示文字。添加方法：长按主屏幕空白处 → 点「添加小组件」→ 选「留学罗盘 / CompassMate」。", "Puts your nearest deadline countdown on the home screen. Save a school first — without one it only shows a hint. To add: long-press an empty area of the home screen → tap “Add Widget” → choose “CompassMate”.")) +
    '</div></div>';
}

/* ---------------- 「我的」页（覆盖主脚本同名函数） ---------------- */
/* 小组件预览的倒计时（定稿 9f841dc WidgetCountdown 逐值）：中文 ≤1 天、
   英文 ≤0 天及无天数时走整句（cmCountdown 与定稿 countdownText 同文）；
   其余天数逐位进 .neu-window 静态数字窗，≤7 天整段朱红（.mech-urgent）。 */
function widgetCountdownHtml(days, large) {
  if (days === null || days === undefined || (!en() && days <= 1) || (en() && days <= 0)) {
    return esc(cmCountdown(days));
  }
  var digits = String(days).split("").map(function (d) {
    return '<span class="neu-window wp-digit tnum">' + d + '</span>';
  }).join("");
  return '<span class="wp-count' + (days <= 7 ? " mech-urgent" : "") + '" style="font-size:' + (large ? 24 : 15) + 'px;gap:' + (large ? 6 : 4) + 'px;">' +
    (en() ? "" : '<span>还有</span>') + digits +
    '<span>' + (en() ? (days === 1 ? "day left" : "days left") : "天") + '</span></span>';
}
function widgetPreviewHtml() {
  var w = CMX.widget;
  var h = "";
  if (!w || (!w.next && !(w.upcoming && w.upcoming.length))) {
    h += '<div class="wp-card"><div class="wp-name" style="font-size:16px;margin-top:0;">' + L("留学罗盘 · 截止倒计时", "CompassMate · Deadline countdown") + '</div>' +
      '<div style="margin-top:6px;font-size:14px;color:var(--dim);">' + esc(en() ? w && w.emptyTextEn || "Save a school to start your countdown" : w && w.emptyTextCn || "收藏学校，开启申请季倒计时") + '</div></div>';
    return h;
  }
  var nx = w.next;
  h += '<div style="display:flex;gap:12px;flex-wrap:wrap;">';
  h += '<div class="wp-card" style="flex:1 1 150px;"><div class="wp-label"><span class="wp-dot"></span>' + L("最近的截止", "Nearest deadline") + '</div>' +
    '<div class="wp-name">' + esc(en() ? nx.nameEn : nx.nameCn) + '</div>' +
    '<div style="margin-top:6px;">' + widgetCountdownHtml(nx.days, true) + '</div>' +
    '<div style="margin-top:8px;font-size:14px;color:var(--dim);">' + esc(en() ? nx.labelEn : nx.labelCn) + ' · ' + esc(nx.date || nx.month || "") + '</div></div>';
  h += '<div class="wp-card" style="flex:2 1 220px;"><div class="wp-label"><span class="wp-dot"></span>' + L("接下来三个截止", "Next three deadlines") + '</div>';
  (w.upcoming || []).forEach(function (e) {
    h += '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:8px;"><span class="wp-name-sm" style="flex:1;min-width:0;">' + esc(en() ? e.nameEn : e.nameCn) + ' · ' + esc(en() ? e.labelEn : e.labelCn) + '</span>' + widgetCountdownHtml(e.days, false) + '</div>';
  });
  h += '</div></div>';
  return h;
}
/* ---------------- 「我的」页（2026-12-03 按定稿结构重排，Lan 拍板） ----------------
 * 定稿 9f841dc MePage 五块结构逐值：h1「关于」→ ①关于我们（标题在
 * 面板内＋罗盘球水印＋Lan 原文四段、末句加粗）→ ②功能指南 → ③桌面
 * 小组件 → ④数据更新 → ⑤反馈；原页首（图标/口号）、页内语言块、
 * 本地数据块、页脚注按定稿整块删除。功能指南行文案保留本版（讲原生
 * 开关/本地通知，与本版实际功能一致；定稿文案讲正式版日历流程、
 * 不适用本版——已报备）。数据更新日期取快照 manifest 的 generatedAt
 * （CMX.snapshotDate，载荷自带时间戳），取不到则不写日期、不编造。 */
function meHtml() {
  var h = '<div class="me-scope"><div class="wrap">' +
    '<h1 class="me-h1">' + L("关于", "About") + '</h1>';
  /* 1. 关于我们：Lan 原文（英文为批准译稿），末句加粗；球水印在文字下层。 */
  h += '<div class="card me-panel me-panel-clip"><img class="about-ball" src="assets/medallion-card.webp" alt="" aria-hidden="true">' +
    '<h2>' + L("关于我们", "About us") + '</h2><div class="me-about">' +
    '<p>' + L("留学罗盘将全球七大留学地区数百所大学的招生信息、专业设置、申请条件、就读成本及历年录取数据整合于同一平台，提供院校筛选、专业检索、横向比较和录取机会评估，帮助用户建立自己的选校方案。", "CompassMate brings together admissions information, programs, entry requirements, costs, and historical admissions data for hundreds of universities across seven study destinations — all on one platform, offering school filtering, program search, side-by-side comparison, and admission-chance assessment to help you build your own application plan.") + '</p>' +
    '<p>' + L("我们重视数据的真实性、时效性和可追溯性，以大学官方资料及教育统计数据为基础，区分已知与未知、事实与测算，不以主观判断代替客观信息。", "We value data that is accurate, current, and traceable. Everything is based on official university sources and education statistics. We distinguish what is known from what is not, and facts from estimates, and never let subjective judgment take the place of objective information.") + '</p>' +
    '<p>' + L("留学罗盘的定位是一款独立的教育信息工具，而非留学中介。<br>致力于让原本分散、复杂且难以获取的教育信息变得清晰、透明、易于使用。", "CompassMate is an independent education information tool, not a study-abroad agency. We are committed to making information that was once scattered, complex, and hard to obtain clear, transparent, and easy to use.") + '</p>' +
    '<p style="font-weight:700;">' + L("让选校回归理性，让选择权属于学生自己。", "Bringing reason back to school choice — and putting the decision back in students' own hands.") + '</p>' +
    '</div></div>';
  /* 2. 功能指南（标题在面板内，featureGuideHtml 组装） */
  h += featureGuideHtml();
  /* 3. 桌面小组件：说明＋按当前收藏生成的预览（本版文案与预览件沿用） */
  h += '<div class="card me-panel"><h2>' + L("桌面小组件", "Home-screen widget") + '</h2>' +
    '<p class="me-text" style="margin:8px 0 0;">' + L("把「截止倒计时」小组件放到主屏幕，随时看最近的申请截止：长按主屏幕空白处 → 点左上角「+」→ 搜索「留学罗盘」→ 选择小号（最近一个截止）或中号（接下来三个）添加。需先收藏学校才有倒计时，没收藏时组件只显示提示文字。下面是按你当前收藏生成的预览。", "Put the Deadline Countdown widget on your home screen: long-press an empty area → tap “+” → search “CompassMate” → add the small (nearest deadline) or medium (next three) size. Save a school first for a live countdown — without one the widget only shows a hint. Preview below uses your current saved schools.") + '</p>' +
    '<div style="margin-top:12px;">' + widgetPreviewHtml() + '</div></div>';
  /* 4. 数据更新：日期取载荷 manifest 的 generatedAt（定稿动态日期口径） */
  var sd = (window.CMX && CMX.snapshotDate) || null, sdCn = "", sdEn = "";
  if (sd) {
    var sp = String(sd).split("-").map(Number);
    if (sp.length === 3 && sp[0] && sp[1] >= 1 && sp[1] <= 12) {
      sdCn = sp[0] + "年" + sp[1] + "月" + sp[2] + "日";
      sdEn = CM_EN_MONTHS[sp[1] - 1] + " " + sp[2] + ", " + sp[0];
    }
  }
  h += '<div class="card me-panel"><h2>' + L("数据更新", "Data updates") + '</h2>' +
    '<p class="me-text" style="margin:8px 0 0;">' + (sdCn
      ? L("学校数据会持续更新（最近一次更新：" + sdCn + "）。申请前请再以各校官网当年公布为准。", "School data keeps being updated (last updated: " + sdEn + "). Before applying, please double-check the current year's figures on each school's official website.")
      : L("学校数据会持续更新。申请前请再以各校官网当年公布为准。", "School data keeps being updated. Before applying, please double-check the current year's figures on each school's official website.")) + '</p></div>';
  /* 5. 反馈：纯邮箱一行 */
  h += '<div class="card me-panel"><h2>' + L("反馈", "Feedback") + '</h2>' +
    '<p class="me-text" style="margin:8px 0 0;">' + L("有意见或发现数据问题，可发邮件到 support@compassmate.cn。", "Have feedback or spotted a data problem? Email us at support@compassmate.cn.") + '</p></div>';
  h += '</div></div>';
  return h;
}

/* ---------------- 上架版新增交互（独立委托，不改主分发器） ---------------- */
document.addEventListener("click", function (e) {
  var el = e.target.closest ? e.target.closest("[data-act]") : null;
  if (!el) return;
  var act = el.getAttribute("data-act");
  var region = el.getAttribute("data-region"), level = el.getAttribute("data-level"), slug = el.getAttribute("data-slug");
  if (act === "remind") {
    if (!window.CM || !CM.ready) return;
    var on = el.getAttribute("aria-checked") !== "true";
    CM.setReminder(region, level, slug, on);
  } else if (act === "cmprem") {
    /* 申请季中心对比区筹码移除（2026-12-03 对比功能轮）：与名单行对比
       键同一开关（CM.toggleCompare 切换语义），移除后重渲染本页。 */
    if (window.CM && CM.toggleCompare) CM.toggleCompare(region, level, slug);
    render();
  } else if (act === "cmpshow") {
    if (typeof openCompare === "function") openCompare();
  } else if (act === "seasonfilter") {
    seasonRegionFilter = el.getAttribute("data-val") || "all";
    render();
  } else if (act === "caladd") {
    if (!window.CM || !CM.ready) return;
    CM.addToCalendar(region, level, slug).then(function (r) {
      if (r && r.ok) cmToast(r.via === "download" ? L("日历文件已生成，打开即可导入日历", "Calendar file generated — open it to import") : L("已调起日历面板", "Calendar sheet opened"));
      else cmToast(L("这所学校暂无可加入日历的截止日期", "No deadlines to add for this school"));
    });
  } else if (act === "sharecard") {
    openShareCard(region, level, slug);
  } else if (act === "checklist") {
    openChecklist(region, level, slug);
  } else if (act === "clback") {
    if (S.clFrom && S.clFrom.view) { S.view = S.clFrom.view; }
    else { S.view = null; S.tab = (S.clFrom && S.clFrom.tab) || "saved"; }
    S.clFrom = null;
    cmScrollTop();
    render();
  } else if (act === "cl-toggle" || act === "cl-up" || act === "cl-down" || act === "cl-del" || act === "cl-edit") {
    if (!window.CM || !CM.ready) return;
    var id = el.getAttribute("data-id");
    if (act === "cl-toggle") CM.clToggle(region, level, slug, id);
    else if (act === "cl-up") CM.clMove(region, level, slug, id, -1);
    else if (act === "cl-down") CM.clMove(region, level, slug, id, 1);
    else if (act === "cl-del") {
      if (window.confirm(L("删除这一项？", "Delete this item?"))) CM.clRemove(region, level, slug, id); else return;
    } else if (act === "cl-edit") {
      var cur = CM.clItemText(region, level, slug, id);
      var nt = window.prompt(L("修改条目", "Edit item"), cur || "");
      if (nt !== null && nt.trim()) CM.clRename(region, level, slug, id, nt.trim()); else return;
    }
    render();
  } else if (act === "cl-add") {
    if (!window.CM || !CM.ready) return;
    var inp = $("cl-new");
    if (inp && inp.value.trim()) { CM.clAdd(region, level, slug, inp.value.trim()); render(); }
    else cmToast(L("先在输入框里写一项内容，再点「添加」", "Type an item in the box first, then tap Add"));
  } else if (act === "card-close") {
    closeShareCard();
  } else if (act === "card-refresh") {
    var noteInp = $("card-note");
    if (noteInp && window.CM && CM.ready) CM.setNote(region, level, slug, noteInp.value);
    openShareCard(region, level, slug);
    cmToast(L("卡片已更新", "Card updated"));
  } else if (act === "card-share") {
    if (!window.CM || !CM.ready) return;
    shareLatestCard(region, level, slug);
  } else if (act === "clearlocal") {
    if (!window.CM || !CM.ready) return;
    if (window.confirm(L("清空这台设备上的全部收藏、清单与提醒设置？此操作不可恢复。", "Clear all saved schools, checklists and reminder settings on this device? This cannot be undone."))) {
      CM.clearAll().then(function () { cmToast(L("本地数据已清空", "On-device data cleared")); render(); });
    }
  }
});
document.addEventListener("keydown", function (e) {
  if (e.key !== "Enter") return;
  var t = e.target;
  if (t && t.id === "cl-new") {
    var v = S.view;
    if (v && v.type === "checklist" && t.value.trim() && window.CM && CM.ready) {
      CM.clAdd(v.region, v.level, v.slug, t.value.trim());
      render();
    }
  }
});
