/**
 * 选校分享卡片 — 本地 canvas 渲染，2026-11-30 同步正式版定版设计
 * （正式版 client/src/season.ts renderShareCard 的同规格移植，Lan
 * 2026-11-29 照她亲手做的样本定版）：
 *   竖版 1080×1440；整卡外圈白色画框（暖白 #F6F3F1、宽 41、内阴影
 *   ＋1px 内缘线）；照片在框内（底边 524 = 0.364H，下无金线）；卡身
 *   深炭灰纵向渐变（#3B3E43→#34373C→#2F3237）＋哑光颗粒；全部文字
 *   浅银白霞鹜文楷（校名银色渐变＋轻浮雕影）；数据行标签与数值同为
 *   银白；「我的申请季」为浅灰玻璃方板（#C2C3C8→#8A8B91 斜向渐变、
 *   深色字、亮边＋柔光）；页脚一条浅色细线＋品牌行，标语/日期右置。
 *   无照片时框内照片区为炭灰底＋银色罗盘环。
 *   2026-12-03 增补（Lan 裁定分享卡带二维码）：页脚右下加白底板
 *   二维码指向 App Store 正式链接，标语/日期右界内收让位，品牌行
 *   位置不变；码面矩阵为离线生成的静态数据（见 SHARE_QR_URL 处）。
 *
 * Lan 内容红线（不变）：
 *   1. 个性化区块：对照结论只给档位（不露分数）、距截止天数、清单
 *      进度、用户自填一句话（≤20 字）；已收藏/已测算/写了一句话三者
 *      任一满足区块即出现，三者皆无 → 纯信息卡；
 *   2. 费用类数字一律不上卡：pickCardRows 强制过滤 fee 标记及
 *      学费/费用类标签（详情页内学费照常显示，不受影响）；
 *   3. 卡面底部带生成当日日期。
 *
 * 几何护栏：玻璃方板底边 ≤ BLOCK_BOTTOM(1246)；纵向间距与正式版
 * 共用同一组常量（ROWS_TOP_GAP 66、ROW_PITCH 62、BLOCK_TITLE_REL
 * 59、BLOCK_LINE_PITCH 52、BLOCK_NOTE_GAP 62、BLOCK_NOTE_BOTTOM 45）。
 *
 * 渲染全程离线：照片加载失败/超时/跨域污染时自动降级，无照片仍可出卡。
 */
import { getPlugin } from './plugins.js';

export const CARD_W = 1080;
export const CARD_H = 1440;

/* 旧藏青金配色常量仅为兼容既有引用保留，新版面不再使用。 */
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

/* 卡面字体（定版）：全卡统一霞鹜文楷，与正式版同一字体栈。 */
const FONT_STACK = `'LXGW WenKai','Noto Serif SC','Songti SC','STKaiti','Kaiti SC',serif`;

/* 定版几何（照 Lan 样本实测）：白画框宽 41（≈卡宽 3.8%）、照片底
 * 524（0.364H）、正文左右界 91 / 990、页脚线 1266（0.879H）。 */
const FRAME = 41;
const IX = FRAME;
const IY = FRAME;
const IW = CARD_W - FRAME * 2;
const IH = CARD_H - FRAME * 2;
const TEXT_L = 91;
const TEXT_R = 990;
const TEXT_W = TEXT_R - TEXT_L;
const PHOTO_B = 524;
const FOOTER_LINE_Y = 1266;
/** 申请季框底护栏：不得越过页脚线，留 20px 余量。 */
const BLOCK_BOTTOM = FOOTER_LINE_Y - 20;

/* 纵向间距（2026-11-29 收紧版，与正式版同一组常量）：满数据（对照
 * 结论＋距截止/清单＋一句话）时框底 1243，不越护栏。 */
const ROWS_TOP_GAP = 66; /* 地点行基线 → 首行数据基线 */
const ROW_PITCH = 62; /* 数据行距 */
const BLOCK_TOP_GAP = 13; /* 末行数据基线 → 框顶 */
const BLOCK_TITLE_REL = 59; /* 框顶 → 框标题基线 */
const BLOCK_LINE_PITCH = 52; /* 框内数据行距 */
const BLOCK_NOTE_GAP = 62; /* 末行基线 → 一句话基线 */
const BLOCK_NOTE_BOTTOM = 45; /* 一句话基线 → 框底 */
const BLOCK_LINES_BOTTOM = 36; /* 无一句话时末行基线 → 框底 */
const BLOCK_TITLE_BOTTOM = 38; /* 仅标题时标题基线 → 框底 */

/* 一句话上限 20 字（清单第 16 条，输入侧约束）；渲染侧另有
 * truncateNoteForCard 按 NOTE_LINE_BUDGET 单行截断兜底。 */
export const NOTE_FONT_PX = 44;
export const NOTE_MAX_CHARS = 20;
export const NOTE_LINE_BUDGET = 812; /* 玻璃框内文字宽：框 89..991，内距 58/32 */

/* ---------------- 商店二维码（Lan 2026-12-03 裁定） ----------------
 * 指向 App Store 正式链接原文。矩阵为离线生成的 Version 4 / 纠错
 * 等级 M / 33×33 模块静态数据，渲染不依赖网络与第三方库；生成后
 * 已用独立解码器回读、与链接逐字一致（改链接必须重新生成矩阵并
 * 重新回读校验）。底板落在页脚线（1266）与画框内缘（1399）之间：
 * 118×118 白底板右对齐 TEXT_R、顶 1271；标语/日期右界内收至
 * QR_SAFE_R 让位，品牌行位置与字号不动。 */
export const SHARE_QR_URL = 'https://apps.apple.com/us/app/compassmate/id6839995797?uo=4';
export const QR_MODULES = 33;
const QR_ROWS = [
  '111111101111011010100110001111111',
  '100000101001111000110110101000001',
  '101110101100011110001111001011101',
  '101110100111001011110111001011101',
  '101110101100010110011110101011101',
  '100000100011011111001011101000001',
  '111111101010101010101010101111111',
  '000000000111010110000010000000000',
  '100111111000001001110000110010111',
  '111110001011111100110101100011110',
  '011010100110010100000101001011111',
  '110101001011010011010010110100110',
  '001010111010010110110011101100000',
  '110010000010101001001011000100100',
  '100101100011100111011110001010100',
  '110011010011110000000010110101101',
  '110110101000010110001010011111000',
  '111011011110101100011000001010101',
  '001001110101011100011011101101101',
  '011010010101001000000010111011100',
  '111000101000100101001010100101001',
  '110100011100101110011001100110100',
  '100110110000111111000101001010111',
  '101010001001110001000010010010111',
  '111011101001001010001000111110010',
  '000000001010101110001101100010110',
  '111111101100000100011111101010100',
  '100000101110011100000001100011110',
  '101110101111111010000001111110001',
  '101110101011011111110101110101111',
  '101110100101101100110101100110011',
  '100000100101011110011000001111111',
  '111111101110011011100000100111000',
];
const QR_PLATE = 118;
const QR_PLATE_X = TEXT_R - QR_PLATE;
const QR_PLATE_Y = 1271;
const QR_INSET = 7; /* 底板内距；模块区另含四边各 4 模块静区 */
export const QR_SAFE_R = QR_PLATE_X - 24; /* 标语/日期右界（让位后） */

/* ---------------- 纯逻辑（可单测） ---------------- */

const FEE_LABEL_RE = /学费|总费用|费用|tuition|fee|cost/i;

/**
 * 从学校候选字段里挑卡面数据行：剔除费用类（红线 2）、剔除空值，按传入顺序取前 maxRows。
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

/* 键值行布局：数值列起点 = 本组最长标签实测宽 + 固定间距，避免长标签
 * 下数值压住标签末尾。measure(text) 须按目标字体返回像素宽。 */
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
 * （新版面玻璃框内文字统一深色，colorKey 仅保留在数据里，不再决定颜色。）
 */
export function buildPersonalBlock(input, lang = 'cn') {
  const { isFavorite, assessment, daysToDeadline, checklist, note } = input ?? {};
  const trimmedNote = String(note ?? '').trim();
  /* 只写了目标一句话也要出区块（输入框承诺「会印在卡上」） */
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

/** 卡面日期：中文「2026 年 11 月 30 日」/ 英文「Nov 30, 2026」。 */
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

/* 一句话行的渲染截断保护：存量超长一句话按 NOTE_LINE_BUDGET 单行
 * 截断并加省略号，绝不溢出区块、不压其它行。 */
export function truncateNoteForCard(ctx, wrappedNote) {
  ctx.font = font(NOTE_FONT_PX);
  const lines = wrapText(ctx, String(wrappedNote ?? ''), NOTE_LINE_BUDGET, 1);
  return lines[0] ?? '';
}

/** 在 maxWidth 内逐级缩字号，返回实际使用的 px。 */
function fitFontPx(ctx, text, maxWidth, startPx, minPx, weight = 400) {
  let px = startPx;
  ctx.font = font(px, weight);
  while (px > minPx && ctx.measureText(String(text ?? '')).width > maxWidth) {
    px -= 2;
    ctx.font = font(px, weight);
  }
  return px;
}

export const META_FONT_MAX = 27;
export const META_FONT_MIN = 21;

/**
 * 地点行（meta）适配，保证能装进 maxWidth、绝不溢出卡面（与正式版同逻辑）：
 * 1. 字号 27→21 逐步缩，能装下原样返回；2. 仍超宽则去掉城市字段里的
 * 校区枚举括注再配；3. 万一仍超宽，单行截断加省略号兜底。
 */
export function fitMetaLine(ctx, meta, maxWidth) {
  const full = String(meta ?? '');
  const px = fitFontPx(ctx, full, maxWidth, META_FONT_MAX, META_FONT_MIN);
  if (measureCardText(ctx, full, px) <= maxWidth) return { text: full, px };
  const trimmed = full
    .replace(/\s*[（(][^（）()]*[）)]/g, '')
    .replace(/\s*·\s*·\s*/g, ' · ')
    .trim();
  if (trimmed && trimmed !== full) {
    const tpx = fitFontPx(ctx, trimmed, maxWidth, META_FONT_MAX, META_FONT_MIN);
    if (measureCardText(ctx, trimmed, tpx) <= maxWidth) return { text: trimmed, px: tpx };
    ctx.font = font(META_FONT_MIN);
    return { text: wrapText(ctx, trimmed, maxWidth, 1)[0] ?? '', px: META_FONT_MIN };
  }
  ctx.font = font(px);
  return { text: wrapText(ctx, full, maxWidth, 1)[0] ?? '', px };
}

/**
 * 绘制前把文楷等到加载完成（子集包按字分片，需按卡面实际文字触发
 * 对应分片）。最多等 3 秒；失败/超时一律继续出卡——字体栈自带
 * Noto Serif SC → 宋体/楷体兜底，绝不因字体卡住生成。
 */
async function ensureCardFonts(sampleText) {
  try {
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
    if (!fonts?.load) return;
    const text = sampleText || '留学罗盘';
    const loads = [93, 47, 33, 28].map((px) => fonts.load(`400 ${px}px "LXGW WenKai"`, text));
    await Promise.race([Promise.all(loads), new Promise((res) => setTimeout(res, 3000))]);
  } catch {
    /* 加载失败：走字体栈兜底出卡 */
  }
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

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 无照片时的框内照片区：炭灰渐变 + 银色罗盘环纹饰（降级仍可出卡）。 */
function drawFallbackHeader(ctx) {
  const ph = PHOTO_B - IY;
  const grad = ctx.createLinearGradient(0, IY, 0, PHOTO_B);
  grad.addColorStop(0, '#3B3E43');
  grad.addColorStop(1, '#2F3237');
  ctx.fillStyle = grad;
  ctx.fillRect(IX, IY, IW, ph);
  ctx.strokeStyle = 'rgba(230,231,234,0.75)';
  ctx.lineWidth = 3;
  const cx = IX + IW / 2;
  const cy = IY + ph / 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 110, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 84, 0, Math.PI * 2);
  ctx.globalAlpha = 0.55;
  ctx.stroke();
  ctx.globalAlpha = 1;
  // 四角星针
  ctx.fillStyle = 'rgba(230,231,234,0.8)';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 76);
  ctx.lineTo(cx + 15, cy);
  ctx.lineTo(cx, cy + 76);
  ctx.lineTo(cx - 15, cy);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - 76, cy);
  ctx.lineTo(cx, cy - 15);
  ctx.lineTo(cx + 76, cy);
  ctx.lineTo(cx, cy + 15);
  ctx.closePath();
  ctx.globalAlpha = 0.65;
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** 照片盖式裁切进框内照片区（取景同定版：垂直偏移 0.58）。 */
function drawPhotoCover(ctx, img) {
  const ph = PHOTO_B - IY;
  const scale = Math.max(IW / img.width, ph / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.save();
  ctx.beginPath();
  ctx.rect(IX, IY, IW, ph);
  ctx.clip();
  ctx.drawImage(img, IX + (IW - dw) / 2, IY + (ph - dh) * 0.58, dw, dh);
  ctx.restore();
}

/** 银白浮雕字：先垫一笔暗影字，再覆纵向银白渐变。 */
function embossText(ctx, txt, x, baseline, px, c0, c1) {
  ctx.font = font(px);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = '#2A2C30';
  ctx.fillText(txt, x, baseline);
  ctx.restore();
  const g = ctx.createLinearGradient(0, baseline - px, 0, baseline + 4);
  g.addColorStop(0, c0);
  g.addColorStop(1, c1);
  ctx.fillStyle = g;
  ctx.font = font(px);
  ctx.fillText(txt, x, baseline);
}

/**
 * 卡身哑光颗粒（只铺照片以下）：粗层 180px 瓦片随机灰 alpha 0.04
 * overlay；细层逐像素中灰 ±18、alpha 0.08 overlay。均值不漂移，
 * 卡身采样仍落在 #34373C 一系的波动范围内。
 */
function drawBodyNoise(ctx) {
  const bodyH = IY + IH - PHOTO_B;
  const nz = document.createElement('canvas');
  nz.width = 180;
  nz.height = 180;
  const nctx = nz.getContext('2d');
  if (!nctx) return;
  const id = nctx.createImageData(180, 180);
  for (let i = 0; i < id.data.length; i += 4) {
    const v = (Math.random() * 255) | 0;
    id.data[i] = v;
    id.data[i + 1] = v;
    id.data[i + 2] = v;
    id.data[i + 3] = 255;
  }
  nctx.putImageData(id, 0, 0);
  const pat = ctx.createPattern(nz, 'repeat');
  if (pat) {
    ctx.save();
    ctx.globalAlpha = 0.04;
    ctx.globalCompositeOperation = 'overlay';
    ctx.fillStyle = pat;
    ctx.fillRect(IX, PHOTO_B, IW, bodyH);
    ctx.restore();
  }
  const fine = document.createElement('canvas');
  fine.width = IW;
  fine.height = bodyH;
  const fctx = fine.getContext('2d');
  if (!fctx) return;
  const fid = fctx.createImageData(IW, bodyH);
  for (let i = 0; i < fid.data.length; i += 4) {
    const v = 128 + ((Math.random() * 36) | 0) - 18;
    fid.data[i] = v;
    fid.data[i + 1] = v;
    fid.data[i + 2] = v;
    fid.data[i + 3] = 255;
  }
  fctx.putImageData(fid, 0, 0);
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.globalCompositeOperation = 'overlay';
  ctx.drawImage(fine, IX, PHOTO_B);
  ctx.restore();
}

/** 申请季玻璃方板：对角浅灰渐变 + 左上柔光 + 上下亮边 + 柔影。 */
function drawGlassBox(ctx, x, y, w, h, r) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 10;
  const boxg = ctx.createLinearGradient(x, y, x + w, y + h);
  boxg.addColorStop(0, '#C2C3C8');
  boxg.addColorStop(0.35, '#ABACB1');
  boxg.addColorStop(1, '#8A8B91');
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = boxg;
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  const glow = ctx.createRadialGradient(x + 180, y + 30, 20, x + 180, y + 30, 560);
  glow.addColorStop(0, 'rgba(255,255,255,0.20)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, w, h);
  const bev = ctx.createLinearGradient(0, y, 0, y + 26);
  bev.addColorStop(0, 'rgba(255,255,255,0.75)');
  bev.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = bev;
  ctx.fillRect(x, y, w, 26);
  const bev2 = ctx.createLinearGradient(0, y + h - 22, 0, y + h);
  bev2.addColorStop(0, 'rgba(255,255,255,0)');
  bev2.addColorStop(1, 'rgba(255,255,255,0.5)');
  ctx.fillStyle = bev2;
  ctx.fillRect(x, y + h - 22, w, 22);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, x + 0.75, y + 0.75, w - 1.5, h - 1.5, r - 1);
  ctx.stroke();
  ctx.restore();
}

/** 页脚商店二维码：白底板 + 深色模块，模块边按整数像素对齐防糊。 */
function drawShareQr(ctx) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  roundRect(ctx, QR_PLATE_X, QR_PLATE_Y, QR_PLATE, QR_PLATE, 14);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();
  const cells = QR_MODULES + 8; /* 含四边静区各 4 模块 */
  const cell = (QR_PLATE - QR_INSET * 2) / cells;
  const ox = QR_PLATE_X + QR_INSET;
  const oy = QR_PLATE_Y + QR_INSET;
  ctx.fillStyle = '#101114';
  for (let r = 0; r < QR_MODULES; r++) {
    const row = QR_ROWS[r];
    for (let c = 0; c < QR_MODULES; c++) {
      if (row[c] !== '1') continue;
      const x0 = Math.round(ox + (c + 4) * cell);
      const x1 = Math.round(ox + (c + 5) * cell);
      const y0 = Math.round(oy + (r + 4) * cell);
      const y1 = Math.round(oy + (r + 5) * cell);
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    }
  }
}

/**
 * 渲染分享卡到 canvas。
 * school: { nameCn, nameEn, metaCn, metaEn, photoUrl, facts: [...] }
 *   meta 为地区行，如「美国 · Stanford, CA · 本科」
 * personal: buildPersonalBlock 的入参对象（原始数据），本函数内部组装；
 *           传 null 则出纯信息卡。
 * opts: { lang, now, canvas?, withPhoto? }
 */
export async function renderShareCard(school, personal, opts = {}) {
  const lang = opts.lang ?? 'cn';
  const en = lang === 'en';
  const now = opts.now ?? new Date();
  const canvas = opts.canvas ?? document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');

  const primaryName = en ? school.nameEn : school.nameCn;
  const secondaryName = en ? '' : school.nameEn; // 英文卡只出英文校名
  const meta = en ? school.metaEn : school.metaCn;
  const block = personal ? buildPersonalBlock(personal, lang) : null;

  /* 文楷先等到再画（失败走字体栈兜底，见 ensureCardFonts）。 */
  await ensureCardFonts(
    [
      primaryName,
      secondaryName,
      meta,
      block?.title ?? '',
      block?.note ?? '',
      ...(block?.lines.flatMap((l) => [l.label, l.value, l.suffix ?? '']) ?? []),
      ...(school.facts ?? []).flatMap((f) => [f.labelCn, f.labelEn, f.valueCn, f.valueEn]),
      '留学罗盘世界那么大选校不迷路',
    ].join(''),
  );

  /* ---- 白画框底 ---- */
  ctx.fillStyle = '#F6F3F1';
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  const fg = ctx.createLinearGradient(0, 0, 0, CARD_H);
  fg.addColorStop(0, 'rgba(255,255,255,0.25)');
  fg.addColorStop(1, 'rgba(120,115,110,0.10)');
  ctx.fillStyle = fg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  ctx.save();
  ctx.beginPath();
  ctx.rect(IX, IY, IW, IH);
  ctx.clip();

  /* ---- 卡身 + 照片 ---- */
  const bg = ctx.createLinearGradient(0, PHOTO_B, 0, IY + IH);
  bg.addColorStop(0, '#3B3E43');
  bg.addColorStop(0.5, '#34373C');
  bg.addColorStop(1, '#2F3237');
  ctx.fillStyle = bg;
  ctx.fillRect(IX, IY, IW, IH);

  const img = opts.withPhoto === false ? null : await loadPhoto(school.photoUrl);
  if (img) drawPhotoCover(ctx, img);
  else drawFallbackHeader(ctx);
  drawBodyNoise(ctx);

  ctx.textBaseline = 'alphabetic';

  /* ---- 校名（银白浮雕渐变） ---- */
  const namePx = fitFontPx(ctx, primaryName, TEXT_W, 93, 54);
  ctx.font = font(namePx);
  const nameLines = wrapText(ctx, primaryName, TEXT_W, 2);
  let baseline = PHOTO_B + namePx + 30;
  for (const line of nameLines) {
    embossText(ctx, line, TEXT_L, baseline, namePx, '#F1F2F3', '#BBBCC0');
    baseline += namePx * 1.22;
  }
  baseline -= namePx * 1.22;

  /* ---- 英文名 ---- */
  if (secondaryName) {
    const enPx = fitFontPx(ctx, secondaryName, TEXT_W, 33, 24);
    ctx.font = font(enPx);
    const lines = wrapText(ctx, secondaryName, TEXT_W, 2);
    for (const line of lines) {
      baseline += enPx + 34;
      embossText(ctx, line, TEXT_L, baseline, enPx, '#EDEEF0', '#B4B5B9');
    }
  }

  /* ---- 地点行 ---- */
  if (meta) {
    const fittedMeta = fitMetaLine(ctx, meta, TEXT_W);
    baseline += fittedMeta.px + 29;
    ctx.font = font(fittedMeta.px);
    ctx.fillStyle = '#B2B3B7';
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 2;
    ctx.shadowOffsetY = 2;
    ctx.fillText(fittedMeta.text, TEXT_L, baseline);
    ctx.restore();
  }
  const headerBaseline = baseline;

  /* ---- 申请季框高度（先算，好给数据行让位） ---- */
  let blockH = 0;
  let noteBaselineRel = 0;
  if (block) {
    const titleRel = BLOCK_TITLE_REL;
    const lastLineRel = block.lines.length ? titleRel + BLOCK_LINE_PITCH * block.lines.length : titleRel;
    noteBaselineRel = block.note ? lastLineRel + BLOCK_NOTE_GAP : 0;
    blockH = block.note
      ? noteBaselineRel + BLOCK_NOTE_BOTTOM
      : block.lines.length
        ? lastLineRel + BLOCK_LINES_BOTTOM
        : titleRel + BLOCK_TITLE_BOTTOM;
  }

  /* ---- 数据行（标签与数值同为银白，无金色） ---- */
  const rowsStart = headerBaseline + ROWS_TOP_GAP;
  let maxRows = block ? 3 : 4;
  if (block) {
    /* 末行基线 +BLOCK_TOP_GAP = 框顶，框底不得越 BLOCK_BOTTOM：据此反推可放行数 */
    const lastBaselineLimit = BLOCK_BOTTOM - blockH - BLOCK_TOP_GAP;
    const bySpace = Math.floor((lastBaselineLimit - rowsStart) / ROW_PITCH) + 1;
    maxRows = Math.max(0, Math.min(maxRows, bySpace));
  }
  const rows = pickCardRows(school.facts, lang, maxRows);
  const factValueX =
    TEXT_L +
    kvValueOffset(
      rows.map((r) => r.label),
      (t) => measureCardText(ctx, t, 33),
      FACT_LABEL_GAP,
      190,
    );
  let lastBaseline = headerBaseline;
  let ry = rowsStart;
  for (const row of rows) {
    ctx.font = font(33);
    ctx.fillStyle = '#D5D6D9';
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 2;
    ctx.shadowOffsetY = 2;
    ctx.fillText(row.label, TEXT_L, ry);
    ctx.restore();
    const valPx = fitFontPx(ctx, row.value, TEXT_R - factValueX, 33, 26);
    embossText(ctx, row.value, factValueX, ry, valPx, '#F0F1F2', '#C6C7CB');
    lastBaseline = ry;
    ry += ROW_PITCH;
  }

  /* ---- 申请季玻璃框 ---- */
  if (block) {
    const BX = 89;
    const BW = 902;
    let blockTop = (rows.length ? lastBaseline : headerBaseline + 27) + BLOCK_TOP_GAP;
    if (blockTop + blockH > BLOCK_BOTTOM) blockTop = BLOCK_BOTTOM - blockH;
    drawGlassBox(ctx, BX, blockTop, BW, blockH, 20);

    const textX = BX + 58;
    ctx.fillStyle = '#1B1B1E';
    ctx.font = font(33);
    ctx.fillText(block.title, textX, blockTop + BLOCK_TITLE_REL);
    const blockValueX =
      textX +
      kvValueOffset(
        block.lines.map((l) => l.label),
        (t) => measureCardText(ctx, t, 32),
        BLOCK_LABEL_GAP,
        220,
      );
    const blockRight = BX + BW - 32;
    let by = blockTop + BLOCK_TITLE_REL;
    for (const line of block.lines) {
      by += BLOCK_LINE_PITCH;
      ctx.font = font(32);
      ctx.fillStyle = '#4A4B50';
      ctx.fillText(line.label, textX, by);
      /* 值与 suffix 同行：按实测宽缩字号，保证整行不出区块右界 */
      let valPx = 36;
      let vw = measureCardText(ctx, line.value, valPx);
      const suffixW = line.suffix ? measureCardText(ctx, line.suffix, 32) + 18 : 0;
      while (valPx > 26 && blockValueX + vw + suffixW > blockRight) {
        valPx -= 2;
        vw = measureCardText(ctx, line.value, valPx);
      }
      ctx.font = font(valPx);
      ctx.fillStyle = '#26262A';
      ctx.fillText(line.value, blockValueX, by);
      if (line.suffix) {
        ctx.font = font(32);
        ctx.fillStyle = '#4A4B50';
        ctx.fillText(line.suffix, blockValueX + vw + 18, by);
      }
    }
    if (block.note) {
      ctx.font = font(NOTE_FONT_PX);
      ctx.fillStyle = '#1B1B1E';
      ctx.fillText(truncateNoteForCard(ctx, block.note), textX, blockTop + noteBaselineRel);
    }
  }

  /* ---- 页脚 ---- */
  ctx.strokeStyle = 'rgba(235,235,238,0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(93, FOOTER_LINE_Y);
  ctx.lineTo(TEXT_R, FOOTER_LINE_Y);
  ctx.stroke();

  if (en) {
    embossText(ctx, 'CompassMate', 93, 1326, 38, '#EFF0F1', '#C2C3C7');
  } else {
    embossText(ctx, '留学罗盘', 93, 1326, 38, '#EFF0F1', '#C2C3C7');
    const brandW = measureCardText(ctx, '留学罗盘', 38);
    ctx.font = font(31);
    ctx.fillStyle = '#C4C5C9';
    ctx.fillText('CompassMate', 93 + brandW + 16, 1326);
  }

  /* 标语/日期右界内收至 QR_SAFE_R 给二维码让位：中文标语 28px 原样，
   * 英文标语较长时逐级缩字号（下限 20），不压品牌行、不压码面。 */
  const slogan = en ? 'Follow your compass, find your campus.' : '世界那么大，选校不迷路';
  const sloganPx = fitFontPx(ctx, slogan, QR_SAFE_R - 470, 28, 20);
  ctx.font = font(sloganPx);
  ctx.fillStyle = '#B2B3B7';
  ctx.textAlign = 'right';
  ctx.fillText(slogan, QR_SAFE_R, 1312);
  const dateStr = formatCardDate(now, lang);
  ctx.font = font(25);
  ctx.fillStyle = '#A5A6AA';
  ctx.fillText(dateStr, QR_SAFE_R, 1358);
  ctx.textAlign = 'left';

  drawShareQr(ctx);

  ctx.restore();

  /* ---- 画框内阴影 + 内缘线 ---- */
  ctx.save();
  ctx.beginPath();
  ctx.rect(IX, IY, IW, IH);
  ctx.clip();
  const IS = 16;
  const s1 = ctx.createLinearGradient(0, IY, 0, IY + IS);
  s1.addColorStop(0, 'rgba(40,38,36,0.42)');
  s1.addColorStop(1, 'rgba(40,38,36,0)');
  ctx.fillStyle = s1;
  ctx.fillRect(IX, IY, IW, IS);
  const s2 = ctx.createLinearGradient(IX, 0, IX + IS, 0);
  s2.addColorStop(0, 'rgba(40,38,36,0.30)');
  s2.addColorStop(1, 'rgba(40,38,36,0)');
  ctx.fillStyle = s2;
  ctx.fillRect(IX, IY, IS, IH);
  const s3 = ctx.createLinearGradient(0, IY + IH, 0, IY + IH - IS);
  s3.addColorStop(0, 'rgba(40,38,36,0.30)');
  s3.addColorStop(1, 'rgba(40,38,36,0)');
  ctx.fillStyle = s3;
  ctx.fillRect(IX, IY + IH - IS, IW, IS);
  const s4 = ctx.createLinearGradient(IX + IW, 0, IX + IW - IS, 0);
  s4.addColorStop(0, 'rgba(40,38,36,0.30)');
  s4.addColorStop(1, 'rgba(40,38,36,0)');
  ctx.fillStyle = s4;
  ctx.fillRect(IX + IW - IS, IY, IS, IH);
  ctx.restore();
  ctx.strokeStyle = 'rgba(60,58,56,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(IX + 0.5, IY + 0.5, IW - 1, IH - 1);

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
    await share.share({ title: opts.lang === 'en' ? 'CompassMate share card' : '留学罗盘选校卡', files: [written.uri] });
    return { ok: true, via: 'share-sheet' };
  }
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  a.click();
  return { ok: true, via: 'download' };
}
