/**
 * 选校分享卡片 — 本地 canvas 渲染，版式按 Lan 已批准的样张 v2
 * （~/workspace/share-card-sample/make_card2.py）：
 *   竖版 1080×1440；深蓝 #0A2342 ＋ 金 #C9A227；顶部真照片（高 470，盖式裁切、
 *   焦点偏上 1/3）＋金线；校名中英＋地区行；学校数据行（标签金、值白）；
 *   「我的申请季」个性化区块；底部品牌行（留学罗盘 CompassMate＋口号）＋生成当日日期。
 *
 * Lan 2026-11-27 三条硬规则（已写入规格）：
 *   1. 个性化区块必须有：对照结论档位（只结论、不露分数）、距截止天数、清单进度、
 *      用户自填一句话；出现条件（2026-11-27 Lan 追加）：已收藏、已测算、写了目标
 *      一句话，三者任一满足区块即出现（只写一句话时至少带标题+这句话出现）；
 *      三者皆无 → 区块整体不出现，退回纯信息卡；
 *   2. 费用类数字一律不上卡：pickCardRows 强制过滤 fee 标记及学费/费用类标签，
 *      快照侧就算误传也会被拦下（详情页内学费照常显示，不受影响）；
 *   3. 卡面底部带生成当日日期（本机按生成日写入，与「距截止 X 天」口径一致）。
 *
 * 渲染全程离线：照片加载失败/超时/跨域污染时自动降级为纯色罗盘纹饰顶栏，不阻塞出卡。
 */
import { getPlugin } from './plugins.js';

export const CARD_W = 1080;
export const CARD_H = 1440;

export const COLORS = {
  navy: '#0A2342',
  navySoft: '#103460',
  gold: '#C9A227',
  goldLight: '#E2C06A',
  white: '#FFFFFF',
  mist: '#B2C4DB',
  green: '#7ED391',
  orange: '#F0A35E',
};

const FONT_STACK = `'PingFang SC','Hiragino Sans GB','Microsoft YaHei','Noto Sans CJK SC',sans-serif`;
const MARGIN = 64;
const PHOTO_H = 470;
const FOOTER_LINE_Y = 1312;
const BLOCK_BOTTOM = 1292;

/* 「写一句你的目标」字数上限（清单第 16 条，2026-11-27）：卡面一句话行
 * 34px、可用宽 = CARD_W − MARGIN×2 − 64（区块左右内距）= 888px。
 * 2026-11-27 以无头 Chromium + 本文件 measureCardText 实测（与卡面同一
 * FONT_STACK）：中文全角字 34px/字、中文引号包裹「 」共 83px，
 * 纯中文 23 字 = 865px 恰好排得下、24 字 = 899px 超宽；英文最宽字 W
 * 28 字、普通英文 52 字——约束在中文侧。取 N=20（实测上限 23 减 3 字
 * 平台字宽余量，iOS PingFang 与 Chromium 的 Noto Sans CJK 全角同为
 * 1em，余量覆盖混排差异），保证 20 字内中英混排都不截断。 */
export const NOTE_FONT_PX = 34;
export const NOTE_MAX_CHARS = 20;
export const NOTE_LINE_BUDGET = CARD_W - MARGIN * 2 - 64; /* 888 */

/* ---------------- 纯逻辑（可单测） ---------------- */

const FEE_LABEL_RE = /学费|总费用|费用|tuition|fee|cost/i;

/**
 * 从学校候选字段里挑卡面数据行：剔除费用类（硬规则 2）、剔除空值，按传入顺序取前 maxRows。
 * fact: { labelCn, labelEn, valueCn, valueEn, fee?: boolean }
 */
export function pickCardRows(facts, lang = 'cn', maxRows = 3) {
  return (facts ?? [])
    .filter((f) => f && !f.fee && !FEE_LABEL_RE.test(`${f.labelCn ?? ''} ${f.labelEn ?? ''}`))
    .filter((f) => String(lang === 'en' ? f.valueEn : f.valueCn ?? '').trim() !== '')
    .slice(0, maxRows)
    .map((f) => ({
      label: lang === 'en' ? f.labelEn : f.labelCn,
      value: lang === 'en' ? f.valueEn : f.valueCn,
    }));
}

/* 键值行布局（构建 2 修复）：数值列起点 = 本组最长标签实测宽 + 固定间距，
 * 不用固定偏移——旧版事实行固定 190、个性化区块固定 220，在「SAT 中间50%」
 * 「Grad students total」「My check result」等长标签下数值会压住标签末尾
 * （Lan 2026-11-27 真机实测）。measure(text) 须按目标字体返回像素宽；
 * labels 为空时回退 fallback（旧偏移）。 */
export const FACT_LABEL_GAP = 36;
export const BLOCK_LABEL_GAP = 32;
export function kvValueOffset(labels, measure, gap, fallback) {
  let w = 0;
  for (const t of labels ?? []) w = Math.max(w, measure(String(t ?? '')));
  return w > 0 ? Math.ceil(w) + gap : fallback;
}
/** 按卡面字体实测文本宽（布局计算与验证断言共用同一把尺）。 */
export function measureCardText(ctx, text, px, weight = 400) {
  ctx.font = font(px, weight);
  return ctx.measureText(String(text ?? '')).width;
}

const VERDICT_COLORS = {
  met: 'green',
  match: 'green',
  safety: 'green',
  edge: 'goldLight',
  reach: 'orange',
  below: 'orange',
};

/**
 * 组装个性化区块内容；不满足出现条件返回 null。
 * input: { isFavorite, assessment|null, daysToDeadline:number|null,
 *          checklist:{done,total}|null, note:string }
 * 返回 { title, lines: [{label, value, colorKey?, suffix?}], note }
 */
export function buildPersonalBlock(input, lang = 'cn') {
  const { isFavorite, assessment, daysToDeadline, checklist, note } = input ?? {};
  const trimmedNote = String(note ?? '').trim();
  /* 只写了目标一句话也要出区块（输入框承诺「会印在卡上」），不能被收藏/测算门槛拦掉 */
  if (!isFavorite && !assessment && !trimmedNote) return null;
  const en = lang === 'en';
  const lines = [];

  if (assessment) {
    lines.push({
      label: en ? 'My check result' : '我的对照结果',
      value: en ? assessment.labelEn : assessment.labelCn,
      colorKey: VERDICT_COLORS[assessment.verdict] ?? 'white',
    });
  }
  if (isFavorite && daysToDeadline !== null && daysToDeadline !== undefined) {
    const value =
      daysToDeadline <= 0
        ? en
          ? 'Due today'
          : '今天截止'
        : en
          ? `${daysToDeadline} days left`
          : `还有 ${daysToDeadline} 天`;
    const line = { label: en ? 'To deadline' : '距申请截止', value, colorKey: 'white' };
    if (checklist && checklist.total > 0) {
      line.suffix = en
        ? ` · Checklist ${checklist.done}/${checklist.total} done`
        : ` · 申请清单已完成 ${checklist.done}/${checklist.total}`;
    }
    lines.push(line);
  }
  return {
    title: en ? 'My Application Season' : '我的申请季',
    lines,
    note: trimmedNote ? (en ? `"${trimmedNote}"` : `「 ${trimmedNote} 」`) : '',
  };
}

/** 卡面日期：中文「2026 年 11 月 27 日」/ 英文「Nov 27, 2026」（与样张一致）。 */
export function formatCardDate(date = new Date(), lang = 'cn') {
  if (lang === 'en') {
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }
  return `${date.getFullYear()} 年 ${date.getMonth() + 1} 月 ${date.getDate()} 日`;
}

/* ---------------- canvas 绘制 ---------------- */

function font(px, weight = 400) {
  return `${weight} ${px}px ${FONT_STACK}`;
}

/** 逐字测宽换行（中英混排安全），最多 maxLines 行，超出末行加省略号。 */
function wrapText(ctx, text, maxWidth, maxLines) {
  const chars = [...String(text ?? '')];
  const lines = [];
  let cur = '';
  for (const ch of chars) {
    if (ctx.measureText(cur + ch).width > maxWidth && cur) {
      lines.push(cur);
      cur = ch;
      if (lines.length === maxLines) break;
    } else {
      cur += ch;
    }
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  if (lines.length === maxLines) {
    const joined = lines.join('');
    if (joined.length < chars.length) {
      let last = lines[maxLines - 1];
      while (last && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
      lines[maxLines - 1] = `${last}…`;
    }
  }
  return lines;
}

/** 在 maxWidth 内逐级缩字号，返回实际使用的 px。 */
/* 一句话行的渲染截断保护（清单第 16 条）：存量超长一句话（旧版 40 字
 * 上限时期写入、或其它入口写入）渲染时按 NOTE_LINE_BUDGET 单行截断并
 * 加省略号，绝不溢出区块、不压其它行。输入侧上限是 NOTE_MAX_CHARS，
 * 本函数是第二道保险。 */
export function truncateNoteForCard(ctx, wrappedNote) {
  ctx.font = font(NOTE_FONT_PX);
  const lines = wrapText(ctx, String(wrappedNote ?? ''), NOTE_LINE_BUDGET, 1);
  return lines[0] ?? '';
}
function fitFontPx(ctx, text, maxWidth, startPx, minPx, weight = 400) {
  let px = startPx;
  ctx.font = font(px, weight);
  while (px > minPx && ctx.measureText(String(text ?? '')).width > maxWidth) {
    px -= 2;
    ctx.font = font(px, weight);
  }
  return px;
}

function loadPhoto(url, timeoutMs = 2500) {
  return new Promise((resolve) => {
    if (!url || typeof Image === 'undefined') return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), timeoutMs);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

/** 无照片时的顶栏：深蓝渐变 + 金色罗盘环纹饰（离线/照片失败降级，仍可出卡）。 */
function drawFallbackHeader(ctx) {
  const grad = ctx.createLinearGradient(0, 0, 0, PHOTO_H);
  grad.addColorStop(0, '#123A6B');
  grad.addColorStop(1, COLORS.navy);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CARD_W, PHOTO_H);
  ctx.strokeStyle = COLORS.gold;
  ctx.lineWidth = 3;
  const cx = CARD_W / 2;
  const cy = PHOTO_H / 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 120, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 92, 0, Math.PI * 2);
  ctx.globalAlpha = 0.55;
  ctx.stroke();
  ctx.globalAlpha = 1;
  // 四角星针
  ctx.fillStyle = COLORS.goldLight;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 84);
  ctx.lineTo(cx + 16, cy);
  ctx.lineTo(cx, cy + 84);
  ctx.lineTo(cx - 16, cy);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - 84, cy);
  ctx.lineTo(cx, cy - 16);
  ctx.lineTo(cx + 84, cy);
  ctx.lineTo(cx, cy + 16);
  ctx.closePath();
  ctx.globalAlpha = 0.7;
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawPhotoCover(ctx, img) {
  const scale = Math.max(CARD_W / img.width, PHOTO_H / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  const dx = (CARD_W - dw) / 2;
  const dy = -((dh - PHOTO_H) / 3); // 焦点偏上 1/3，与样张脚本一致
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, CARD_W, PHOTO_H);
  ctx.clip();
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * 渲染分享卡到 canvas。
 * school: { nameCn, nameEn, metaCn, metaEn, photoUrl, facts: [...] }
 *   meta 为地区行，如「日本 · 旧帝大 · 国立大学」
 * personal: buildPersonalBlock 的入参对象（原始数据），本函数内部组装；
 *           传 null 则出纯信息卡。
 * opts: { lang, now, canvas?, withPhoto? }
 */
export async function renderShareCard(school, personal, opts = {}) {
  const lang = opts.lang ?? 'cn';
  const now = opts.now ?? new Date();
  const canvas = opts.canvas ?? document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  const en = lang === 'en';
  const maxTextW = CARD_W - MARGIN * 2;

  // 底色
  ctx.fillStyle = COLORS.navy;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // 顶部照片
  const img = opts.withPhoto === false ? null : await loadPhoto(school.photoUrl);
  if (img) drawPhotoCover(ctx, img);
  else drawFallbackHeader(ctx);
  ctx.fillStyle = COLORS.gold;
  ctx.fillRect(0, PHOTO_H, CARD_W, 6);

  ctx.textBaseline = 'top';
  let y = 516;

  // 校名（中文大字，英文界面以英文名作大字）
  const primaryName = en ? school.nameEn : school.nameCn;
  const secondaryName = en ? school.nameCn : school.nameEn;
  const namePx = fitFontPx(ctx, primaryName, maxTextW, 84, 54, 700);
  ctx.font = font(namePx, 700);
  ctx.fillStyle = COLORS.white;
  const nameLines = wrapText(ctx, primaryName, maxTextW, 2);
  for (const line of nameLines) {
    ctx.fillText(line, MARGIN, y);
    y += namePx * 1.22;
  }
  y += 6;

  // 英文名（金）
  if (secondaryName) {
    const enPx = fitFontPx(ctx, secondaryName, maxTextW, 38, 26);
    ctx.font = font(enPx);
    ctx.fillStyle = COLORS.goldLight;
    const lines = wrapText(ctx, secondaryName, maxTextW, 2);
    for (const line of lines) {
      ctx.fillText(line, MARGIN, y);
      y += enPx * 1.28;
    }
    y += 8;
  }

  // 地区行
  const meta = en ? school.metaEn : school.metaCn;
  if (meta) {
    const metaPx = fitFontPx(ctx, meta, maxTextW, 32, 24);
    ctx.font = font(metaPx);
    ctx.fillStyle = COLORS.mist;
    ctx.fillText(meta, MARGIN, y);
    y += metaPx * 1.3;
  }

  // 个性化区块（先组装以确定高度，锚定在页脚上方）
  const block = personal ? buildPersonalBlock(personal, lang) : null;
  let blockTop = null;
  let blockH = 0;
  if (block) {
    blockH = 24 + 44 + block.lines.length * 58 + (block.note ? 56 : 0) + 16;
    blockTop = BLOCK_BOTTOM - blockH;
  }

  // 学校数据行（有个性化区块时最多 3 行，否则 4 行；另受可用高度约束）
  const rowsStart = y + 30;
  const rowsLimitY = block ? blockTop - 16 : BLOCK_BOTTOM;
  const maxBySpace = Math.max(0, Math.floor((rowsLimitY - rowsStart) / 76));
  const maxRows = Math.min(block ? 3 : 4, maxBySpace);
  const rows = pickCardRows(school.facts, lang, maxRows);
  const factValueX = MARGIN + kvValueOffset(
    rows.map((r) => r.label),
    (t) => measureCardText(ctx, t, 32, 700),
    FACT_LABEL_GAP, 190);
  let ry = rowsStart;
  for (const row of rows) {
    ctx.font = font(32, 700);
    ctx.fillStyle = COLORS.goldLight;
    ctx.fillText(row.label, MARGIN, ry);
    const valPx = fitFontPx(ctx, row.value, CARD_W - MARGIN - factValueX, 37, 27);
    ctx.font = font(valPx);
    ctx.fillStyle = COLORS.white;
    ctx.fillText(row.value, factValueX, ry - 3);
    ry += 76;
  }

  // 个性化区块
  if (block) {
    roundRect(ctx, MARGIN, blockTop, maxTextW, blockH, 18);
    ctx.fillStyle = COLORS.navySoft;
    ctx.fill();
    ctx.strokeStyle = COLORS.gold;
    ctx.lineWidth = 2;
    ctx.stroke();

    let by = blockTop + 24;
    ctx.font = font(32, 700);
    ctx.fillStyle = COLORS.goldLight;
    ctx.fillText(block.title, MARGIN + 32, by);
    by += 58;
    const blockLabelX = MARGIN + 32;
    const blockValueX = blockLabelX + kvValueOffset(
      block.lines.map((l) => l.label),
      (t) => measureCardText(ctx, t, 32),
      BLOCK_LABEL_GAP, 220);
    const blockRight = MARGIN + maxTextW - 32;
    for (const line of block.lines) {
      ctx.font = font(32);
      ctx.fillStyle = COLORS.mist;
      ctx.fillText(line.label, blockLabelX, by + 4);
      /* 值与 suffix 同行：按实测宽缩字号，保证整行不出区块右界 */
      let valPx = 38;
      let vw = measureCardText(ctx, line.value, valPx, 700);
      const suffixW = line.suffix ? measureCardText(ctx, line.suffix, 32) + 18 : 0;
      while (valPx > 27 && blockValueX + vw + suffixW > blockRight) {
        valPx -= 2;
        vw = measureCardText(ctx, line.value, valPx, 700);
      }
      ctx.font = font(valPx, 700);
      ctx.fillStyle = COLORS[line.colorKey] ?? COLORS.white;
      ctx.fillText(line.value, blockValueX, by);
      if (line.suffix) {
        ctx.font = font(32);
        ctx.fillStyle = COLORS.mist;
        ctx.fillText(line.suffix, blockValueX + vw + 18, by + 4);
      }
      by += 58;
    }
    if (block.note) {
      ctx.font = font(NOTE_FONT_PX);
      ctx.fillStyle = COLORS.white;
      ctx.fillText(truncateNoteForCard(ctx, block.note), MARGIN + 32, by + 2);
    }
  }

  // 页脚品牌行
  ctx.strokeStyle = COLORS.gold;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(MARGIN, FOOTER_LINE_Y);
  ctx.lineTo(CARD_W - MARGIN, FOOTER_LINE_Y);
  ctx.stroke();

  ctx.font = font(42, 700);
  ctx.fillStyle = COLORS.white;
  const brandCn = '留学罗盘';
  ctx.fillText(brandCn, MARGIN, 1336);
  const brandCnW = ctx.measureText(brandCn).width;
  ctx.font = font(34);
  ctx.fillStyle = COLORS.goldLight;
  ctx.fillText('CompassMate', MARGIN + brandCnW + 18, 1344);

  const slogan = en ? 'Follow your compass, find your campus.' : '世界那么大，选校不迷路';
  ctx.font = font(30);
  ctx.fillStyle = COLORS.mist;
  const sloganW = ctx.measureText(slogan).width;
  ctx.fillText(slogan, CARD_W - MARGIN - sloganW, 1338);

  const dateStr = formatCardDate(now, lang);
  ctx.font = font(26);
  const dateW = ctx.measureText(dateStr).width;
  ctx.fillText(dateStr, CARD_W - MARGIN - dateW, 1390);

  return canvas;
}

/**
 * 把卡片图经系统分享面板发出去（微信/朋友圈/存图由用户选）。
 * 浏览器预览兜底为下载 PNG。照片跨域污染导致导出失败时，自动无照片重绘再导出。
 */
export async function shareCardImage(canvas, school, personal, opts = {}) {
  const filename = `compassmate-card-${school.slug ?? 'school'}.png`;
  let dataUrl;
  try {
    dataUrl = canvas.toDataURL('image/png');
  } catch {
    const clean = await renderShareCard(school, personal, { ...opts, withPhoto: false });
    dataUrl = clean.toDataURL('image/png');
  }
  const base64 = dataUrl.split(',')[1];

  const fs = await getPlugin('Filesystem');
  const share = await getPlugin('Share');
  if (fs && share) {
    const written = await fs.writeFile({ path: filename, data: base64, directory: 'CACHE' });
    await share.share({ title: '留学罗盘选校卡', files: [written.uri] });
    return { ok: true, via: 'share-sheet' };
  }
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  a.click();
  return { ok: true, via: 'download' };
}
