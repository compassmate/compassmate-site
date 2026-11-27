/**
 * 申请清单默认模板 — 地区 × 层级共 12 套，条目与顺序按 native-features-prep.md
 * 第 2 节 v1 草案（Lan 待过目增删的两处已按草案保留：美本未含财力/签证提前项、
 * 日研未含奖学金默认项；她拍板后改本文件即可，只影响新生成的清单）。
 *
 * 条目形态：
 *   '纯文本'                                  → 无条件生成
 *   { t, country: 'DE' }                      → 仅该国学校生成（欧洲按国家套项）
 *   { t, notCountry: 'DE' }                   → 非该国学校生成（同位替代文本）
 *   { t, tag: 'art' }                         → 条件项，生成时 extras 含该 tag 才纳入
 *     tag 约定：art 作品集类 / aid 资助类 / sample 写作样本 / research 研究型 /
 *              supplement 补充测评 / admission-test 入学考试 / oxbridge-med 牛剑医学提前批 /
 *              foundation 预科路径 / work-exp 工作经验 / test 标化(GRE/GMAT) /
 *              jlpt 日语路线 / onsite-exam 赴日校内考 / aao AAO 事前审查 / coc 在留资格
 *   { t, first: true }                        → 生成后排到最前（如德国 APS，周期最长先办）
 *
 * 模板版本：TEMPLATE_VERSION 升级只影响新清单，已生成清单永不被模板覆盖（规格定）。
 */

export const TEMPLATE_VERSION = 1;

const T = {
  'us-undergrad': [
    '确认申请轮次（ED/EA/RD）与各自截止日',
    'SAT/ACT 送分',
    '语言成绩送分（TOEFL/IELTS/多邻国）',
    '高中成绩单与在读/毕业证明',
    '推荐信 2 封＋辅导员推荐信',
    '主文书定稿',
    '各校补充文书定稿',
    '活动列表整理',
    { t: '作品集提交', tag: 'art' },
    { t: 'CSS Profile 与财力证明', tag: 'aid' },
    '面试准备（如有）',
    '提交后确认材料齐全（查申请门户）',
  ],
  'us-grad': [
    '确认项目截止与轮次',
    '成绩单（及 WES 等认证，如项目要求）',
    'GRE/GMAT 送分（如项目要求）',
    '语言成绩送分',
    '推荐信 3 封',
    '个人陈述（SOP）定稿',
    '简历定稿',
    { t: '写作样本 / 作品集（如项目要求）', tag: 'sample' },
    '申请费支付',
    '提交后确认推荐信全部到齐',
  ],
  'ca-undergrad': [
    '省级申请系统账号注册（OUAC 等）',
    '成绩单提交',
    '语言成绩送分',
    '各校补充申请/文书（如有）',
    { t: '视频面试或补充测评（商学院/工程等）', tag: 'supplement' },
    '收到录取后缴押金',
    '学签材料准备',
  ],
  'ca-grad': [
    '确认项目截止（区分国际生截止）',
    '成绩单',
    '语言成绩送分',
    '推荐信',
    '个人陈述定稿',
    '简历定稿',
    { t: '联系导师并获回复（研究型）', tag: 'research' },
    '资金证明准备',
  ],
  'uk-undergrad': [
    'UCAS 注册并填齐五项志愿',
    '个人陈述（PS）定稿',
    '推荐信落实',
    '预估分确认',
    '语言成绩：确认可后补及最晚提交日',
    { t: '入学考试注册（ESAT/TMUA/LNAT 等，按专业）', tag: 'admission-test' },
    { t: '10 月 15 日提前截止确认', tag: 'oxbridge-med' },
    '面试准备（如获邀）',
  ],
  'uk-grad': [
    '确认项目轮次/滚动截止',
    '成绩单与学位证明（及翻译件）',
    '个人陈述定稿',
    '推荐信',
    '语言成绩送分',
    { t: 'GMAT/GRE（如商学院要求）', tag: 'test' },
    { t: '研究计划定稿（研究型）', tag: 'research' },
  ],
  'au-undergrad': [
    '确认入学季（2 月/7 月）与递交通道（州中心/直申）',
    '成绩单（或高考成绩）准备',
    '语言成绩送分',
    { t: '确认预科衔接课程与开学日', tag: 'foundation' },
    '录取后缴学费押金',
    '学签（500 类）材料准备',
  ],
  'au-grad': [
    '确认入学季与项目开学日',
    '成绩单与学位证明',
    '语言成绩送分',
    { t: '工作经验证明（如 MBA 等要求）', tag: 'work-exp' },
    '录取后缴押金',
    '学签材料准备',
  ],
  'eu-undergrad': [
    { t: 'APS 审核证书办理（周期长，第一项办）', country: 'DE', first: true },
    '学历材料公证/认证',
    '语言成绩（英语或授课语言）',
    '动机信定稿',
    { t: '递交通道确认（uni-assist 等，按学校要求）', country: 'DE' },
    { t: '递交通道确认（Studielink 注册）', country: 'NL' },
    { t: '递交通道确认（Études en France 程序）', country: 'FR' },
    { t: '递交通道确认（各校申请门户）', notCountry: 'DE' },
    { t: '冻结账户办理', country: 'DE' },
    '签证/居留材料准备',
  ],
  'eu-grad': [
    { t: 'APS 审核证书办理', country: 'DE', first: true },
    { t: '成绩单、学位证明与课程描述（德国匹配度审核用）', country: 'DE' },
    { t: '成绩单与学位证明', notCountry: 'DE' },
    '语言成绩送分',
    '动机信定稿',
    '推荐信（如项目要求）',
    { t: 'GRE/GMAT（如个别项目要求）', tag: 'test' },
    '递交通道确认（按国家/学校）',
    '签证/居留材料准备',
  ],
  'jp-undergrad': [
    '确认路线（日语路线外国学生入試 / 英语项目 AO）',
    'EJU 报名并安排赴考（大陆无考点：香港或台北，提前订行程）',
    { t: 'JLPT 成绩准备（日语路线）', tag: 'jlpt' },
    '英语成绩送分（TOEFL/IELTS，如路线要求）',
    '出愿书类备齐（成绩证明、志望理由书等）',
    { t: '校内考/面试：赴日行程安排', tag: 'onsite-exam' },
    '入学金与初年度学费准备',
  ],
  'jp-grad': [
    '确认路径（先读研究生〔非学位〕还是直接修士选拔）',
    '研究计划书定稿',
    '联系导师（事前相談）并获内诺',
    { t: 'AAO 事前审查提交（京都等）', tag: 'aao' },
    '语言成绩准备（英语/日语，按项目）',
    '出愿书类备齐',
    { t: '在留资格与签证材料', tag: 'coc' },
  ],
};

export function templateIdFor(region, level) {
  return `${region}-${level}`;
}

export function hasTemplate(region, level) {
  return Boolean(T[templateIdFor(region, level)]);
}

/**
 * 按模板生成条目文本数组。
 * opts: { country?: 'DE'|'NL'|'FR'|'IE'|'CH', extras?: string[]（要纳入的 tag 列表） }
 */
export function generateTemplateItems(region, level, opts = {}) {
  const raw = T[templateIdFor(region, level)] ?? [];
  const extras = new Set(opts.extras ?? []);
  const picked = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      picked.push({ text: item, first: false });
      continue;
    }
    if (item.country && opts.country !== item.country) continue;
    if (item.notCountry && opts.country === item.notCountry) continue;
    if (item.tag && !extras.has(item.tag)) continue;
    picked.push({ text: item.t, first: Boolean(item.first) });
  }
  // first 项（如德国 APS）提到最前，其余保持模板顺序
  const firsts = picked.filter((p) => p.first);
  const rest = picked.filter((p) => !p.first);
  return [...firsts, ...rest].map((p) => p.text);
}
