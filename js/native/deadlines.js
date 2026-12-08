/**
 * 结构化截止日期表 — 提醒 / 收藏页排序 / 桌面组件 / 分享卡倒计时的数据源。
 *
 * 字段结构按 native-features-prep.md 第 0 节（数据线正在另行制作正式表）：
 *   { schoolSlug, level: 'undergrad'|'grad', programScope: 'school'|<programId>,
 *     labelCn, labelEn, date: 'yyyy-mm-dd'|null, monthOnly: boolean,
 *     entryTerm, sourceNote }
 *
 * 年份滚动规则（规格定）：日期按申请季存具体年月日；已过期且下一季未录入的事件
 * 自动失效，不顺延臆测下一年。只有月份的事件：提醒按该月 1 日倒推，
 * 月份整月过完才失效。
 *
 * 正式表（deadlines-table-v1.md 转换，1,079 行）随快照分发为
 * <node>/snapshot/deadlines.json（本工程内位于 www/snapshot/deadlines.json），
 * 由 loadDeadlineTable() 拉取注入。未加载成功时表为空——绝不用示例日期冒充
 * 真实招生日期生成提醒。本文件末尾的 SAMPLE_DEADLINES 仅作单元测试夹具。
 *
 * 2026-12-08 转学板块（加州试点）：表中另有 kind:'transfer' 的转学截止行
 * （labelCn 以「转学」开头）。直录口径的全部查询（eventsForSchool /
 * nextEventFor / upcomingEventsForFavorites）一律排除转学行，保证详情页
 * 下一截止、申请季排序/汇总、桌面组件、分享卡倒计时口径不变；转学行只经
 * transferEventsForSchool / upcomingTransferEventsForFavorites 查询，
 * 在申请季中心单独成组展示，提醒由 reminders.js 按同一开关一并安排
 * （通知标题取 labelCn，自带「转学」字样以便区分）。
 */

let table = null;

/** 注入截止表（快照前端加载完 JSON 后调用；测试也用这个入口）。 */
export function setDeadlineTable(events) {
  table = Array.isArray(events) ? events : [];
}

export function getDeadlineTable() {
  return table ?? [];
}

/**
 * 拉正式截止表 <baseUrl>/snapshot/deadlines.json 并注入；成功返回 true。
 * baseUrl 省略时用同源绝对路径（壳本地 www 与节点根路径同构，快照前端就跑在节点根上）。
 * 失败保留现有表并返回 false（不抛错，不阻塞其他功能；表为空时提醒/组件自然不出现）。
 */
export async function loadDeadlineTable(baseUrl = '', fetchImpl = globalThis.fetch) {
  const url = `${baseUrl}/snapshot/deadlines.json`;
  /* §36：页面环境优先走 CMPayload 取数（明文/加密信封双形态，密钥经原生桥，
     见 frontend/js/cm-crypto.js）；无 CMPayload（Node 测试等）落回直拉。 */
  const payload = globalThis.CMPayload;
  if (payload && typeof payload.fetchJson === 'function') {
    try {
      const data = await payload.fetchJson(url);
      if (Array.isArray(data)) {
        setDeadlineTable(data);
        return true;
      }
    } catch {
      /* 解密/网络失败：落回直拉再试一次 */
    }
  }
  if (typeof fetchImpl !== 'function') return false;
  try {
    const res = await fetchImpl(url, { cache: 'no-cache' });
    if (!res.ok) return false;
    const data = await res.json();
    if (Array.isArray(data)) {
      setDeadlineTable(data);
      return true;
    }
  } catch {
    /* 网络失败走示例表 */
  }
  return false;
}

/* ---------------- 日期工具（全部按设备本地自然日） ---------------- */

export function startOfDay(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

/** 'yyyy-mm-dd' → 本地 Date（不用 new Date(str)，避免 UTC 解析差一天）。 */
export function parseISODate(str) {
  if (!str) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** 事件的生效日期：有具体日用该日；只有月份用该月 1 日（提醒倒推基准）。 */
export function effectiveDate(event) {
  if (event.date) return parseISODate(event.date);
  if (event.monthOnly && event.month) {
    const m = /^(\d{4})-(\d{2})$/.exec(event.month);
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, 1);
  }
  return null;
}

/** 事件是否还没过期：具体日看当天 23:59 前；月份级看整月过完。 */
export function isUpcoming(event, now = new Date()) {
  const today = startOfDay(now);
  if (event.date) {
    const d = parseISODate(event.date);
    return d !== null && d >= today;
  }
  if (event.monthOnly && event.month) {
    const m = /^(\d{4})-(\d{2})$/.exec(event.month);
    if (!m) return false;
    const endOfMonth = new Date(Number(m[1]), Number(m[2]), 0); // 该月最后一天
    return endOfMonth >= today;
  }
  return false;
}

/** 剩余自然日（截止日 − 今天）；无日期返回 null。 */
export function daysUntil(event, now = new Date()) {
  const d = effectiveDate(event);
  if (!d) return null;
  const ms = startOfDay(d) - startOfDay(now);
  return Math.round(ms / 86400000);
}

/* ---------------- 查询 ---------------- */

export function eventsForSchool(slug, level, events = getDeadlineTable(), now = new Date()) {
  return events
    .filter((e) => e.schoolSlug === slug && e.level === level && e.kind !== 'transfer' && isUpcoming(e, now))
    .sort(compareEvents);
}

/** 同校同层级的下一个截止事件；没有返回 null（该校在提醒/组件里不出现，不凑数）。 */
export function nextEventFor(slug, level, events = getDeadlineTable(), now = new Date()) {
  return eventsForSchool(slug, level, events, now)[0] ?? null;
}

/**
 * 一批收藏的全部未过期事件（组件中号/收藏页用）。
 * favorites: storage 的 Favorite[]；返回带学校名的事件行，按时间升序、同日定序稳定。
 */
export function upcomingEventsForFavorites(favorites, events = getDeadlineTable(), now = new Date()) {
  const favByKey = new Map(favorites.map((f) => [`${f.slug}|${f.level}`, f]));
  return events
    .filter((e) => e.kind !== 'transfer' && favByKey.has(`${e.schoolSlug}|${e.level}`) && isUpcoming(e, now))
    .map((e) => {
      const fav = favByKey.get(`${e.schoolSlug}|${e.level}`);
      return {
        ...e,
        nameCn: fav.nameCn,
        nameEn: fav.nameEn,
        days: daysUntil(e, now),
      };
    })
    .sort(compareEvents);
}

/* ---------------- 转学截止（kind:'transfer'，独立口径） ---------------- */

/** 一所大学的未过期转学截止（转学行只有本科层级，按 slug 查）。 */
export function transferEventsForSchool(slug, events = getDeadlineTable(), now = new Date()) {
  return events
    .filter((e) => e.schoolSlug === slug && e.kind === 'transfer' && isUpcoming(e, now))
    .sort(compareEvents);
}

/** 一批收藏的全部未过期转学截止（申请季中心「转学截止」组用），形状同 upcomingEventsForFavorites。 */
export function upcomingTransferEventsForFavorites(favorites, events = getDeadlineTable(), now = new Date()) {
  const favByKey = new Map(favorites.map((f) => [`${f.slug}|${f.level}`, f]));
  return events
    .filter((e) => e.kind === 'transfer' && favByKey.has(`${e.schoolSlug}|${e.level}`) && isUpcoming(e, now))
    .map((e) => {
      const fav = favByKey.get(`${e.schoolSlug}|${e.level}`);
      return {
        ...e,
        nameCn: fav.nameCn,
        nameEn: fav.nameEn,
        days: daysUntil(e, now),
      };
    })
    .sort(compareEvents);
}

/** 稳定排序：生效日期 → 校名（中英）→ 轮次名，保证收藏页与组件顺序一致。 */
export function compareEvents(a, b) {
  const da = effectiveDate(a)?.getTime() ?? Infinity;
  const db = effectiveDate(b)?.getTime() ?? Infinity;
  if (da !== db) return da - db;
  const na = `${a.nameCn ?? ''}${a.nameEn ?? ''}${a.schoolSlug ?? ''}`;
  const nb = `${b.nameCn ?? ''}${b.nameEn ?? ''}${b.schoolSlug ?? ''}`;
  if (na !== nb) return na < nb ? -1 : 1;
  return String(a.labelCn ?? '').localeCompare(String(b.labelCn ?? ''));
}

/* ---------------- 示例数据（仅单元测试夹具，非真实招生日期，运行时不作兜底） ---------------- */

export const SAMPLE_DEADLINES = [
  {
    schoolSlug: 'harvard', level: 'undergrad', programScope: 'school',
    labelCn: 'REA 早申请', labelEn: 'Restrictive Early Action',
    date: '2026-11-01', monthOnly: false, entryTerm: '2027 秋季入学', sourceNote: '示例数据',
  },
  {
    schoolSlug: 'harvard', level: 'undergrad', programScope: 'school',
    labelCn: 'RD 常规申请', labelEn: 'Regular Decision',
    date: '2027-01-01', monthOnly: false, entryTerm: '2027 秋季入学', sourceNote: '示例数据',
  },
  {
    schoolSlug: 'uk-oxford', level: 'undergrad', programScope: 'school',
    labelCn: 'UCAS 截止（牛剑）', labelEn: 'UCAS deadline (Oxbridge)',
    date: '2026-10-15', monthOnly: false, entryTerm: '2027 入学', sourceNote: '示例数据',
  },
  {
    schoolSlug: 'uk-cambridge', level: 'undergrad', programScope: 'school',
    labelCn: 'UCAS 平等考虑截止', labelEn: 'UCAS equal consideration',
    date: '2027-01-13', monthOnly: false, entryTerm: '2027 入学', sourceNote: '示例数据',
  },
  {
    schoolSlug: 'jp-tokyo', level: 'undergrad', programScope: 'school',
    labelCn: 'PEAK 申请截止', labelEn: 'PEAK application deadline',
    date: '2026-12-18', monthOnly: false, entryTerm: '2027 年 9 月入学', sourceNote: '示例数据',
  },
  {
    schoolSlug: 'jp-waseda', level: 'undergrad', programScope: 'school',
    labelCn: '英语项目出愿', labelEn: 'English-program application',
    date: null, monthOnly: true, month: '2027-01', entryTerm: '2027 年 9 月入学', sourceNote: '示例数据（月份级）',
  },
];
