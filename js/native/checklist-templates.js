/**
 * 申请清单默认模板 — 地区 × 层级共 12 套，条目与顺序按 native-features-prep.md
 * 第 2 节 v1 草案（Lan 待过目增删的两处已按草案保留：美本未含财力/签证提前项、
 * 日研未含奖学金默认项；她拍板后改本文件即可，只影响新生成的清单）。
 *
 * 双语（2026-12-03 Lan 指示）：T_EN 与 T 逐条一一对应（同顺序、同条件字段），
 * 生成时按界面语言取表；两表的取舍口径完全一致（美本无财力/签证默认项、
 * 日研无奖学金项，英文版同样不含）。改条目必须两表同改，smoke 有结构同构断言。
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
  'hksg-undergrad': [
    { t: '确认内地招生通道（中大经统招提前批，港大、科大等为独立招生）', country: 'HK' },
    { t: '确认申请窗口与轮次（各校系统开放与关闭日期不同）', country: 'SG' },
    '成绩单（或高考成绩）准备',
    '语言成绩送分（IELTS/TOEFL 等）',
    '面试准备（如获邀）',
    { t: '确认是否接受 MOE 学费补助及 3 年服务义务', country: 'SG' },
    '收到录取后缴留位费/押金',
    '学生签证/入境许可材料准备',
  ],
  'hksg-grad': [
    '确认项目截止（各项目自定，无全校统一日期）',
    '成绩单与学位证明',
    '语言成绩送分',
    '推荐信',
    '个人陈述定稿',
    '简历定稿',
    { t: '联系导师并获回复（研究型）', tag: 'research' },
    '录取后缴留位费/押金',
    '学生签证/入境许可材料准备',
  ],
};

/** 英文表：与 T 逐条一一对应（同顺序、同 country/notCountry/tag/first 条件）。 */
const T_EN = {
  'us-undergrad': [
    'Confirm application rounds (ED/EA/RD) and each deadline',
    'Send SAT/ACT scores',
    'Send language scores (TOEFL/IELTS/Duolingo)',
    'High school transcript and enrollment/graduation certificate',
    'Two recommendation letters + counselor recommendation',
    'Finalize main essay',
    "Finalize each school's supplemental essays",
    'Organize activities list',
    { t: 'Submit portfolio', tag: 'art' },
    { t: 'CSS Profile and proof of funds', tag: 'aid' },
    'Interview preparation (if offered)',
    'After submitting, verify all materials are complete (check the application portal)',
  ],
  'us-grad': [
    'Confirm program deadlines and rounds',
    'Transcripts (and credential evaluation such as WES, if required)',
    'Send GRE/GMAT scores (if required)',
    'Send language scores',
    'Three recommendation letters',
    'Finalize statement of purpose (SOP)',
    'Finalize résumé/CV',
    { t: 'Writing sample / portfolio (if required)', tag: 'sample' },
    'Pay application fees',
    'After submitting, confirm all recommendation letters have arrived',
  ],
  'ca-undergrad': [
    'Register on the provincial application system (OUAC, etc.)',
    'Submit transcripts',
    'Send language scores',
    'Supplementary applications/essays for each school (if any)',
    { t: 'Video interview or supplementary assessment (business/engineering, etc.)', tag: 'supplement' },
    'Pay the deposit after receiving an offer',
    'Prepare study permit documents',
  ],
  'ca-grad': [
    'Confirm program deadlines (note the separate international-student deadline)',
    'Transcripts',
    'Send language scores',
    'Recommendation letters',
    'Finalize statement of purpose',
    'Finalize résumé/CV',
    { t: 'Contact potential supervisors and get a reply (research-based programs)', tag: 'research' },
    'Prepare proof of funds',
  ],
  'uk-undergrad': [
    'Register on UCAS and complete all five choices',
    'Finalize personal statement (PS)',
    'Arrange the reference',
    'Confirm predicted grades',
    'Language scores: confirm whether they can follow later and the final submission date',
    { t: 'Register for admissions tests (ESAT/TMUA/LNAT, etc., by subject)', tag: 'admission-test' },
    { t: 'Confirm the October 15 early deadline', tag: 'oxbridge-med' },
    'Interview preparation (if invited)',
  ],
  'uk-grad': [
    'Confirm program rounds / rolling deadlines',
    'Transcripts and degree certificate (with translations)',
    'Finalize personal statement',
    'Recommendation letters',
    'Send language scores',
    { t: 'GMAT/GRE (if required by the business school)', tag: 'test' },
    { t: 'Finalize research proposal (research-based programs)', tag: 'research' },
  ],
  'au-undergrad': [
    'Confirm intake (February/July) and application channel (state centre/direct)',
    'Prepare transcripts (or Gaokao results)',
    'Send language scores',
    { t: 'Confirm the foundation pathway course and its start date', tag: 'foundation' },
    'Pay the tuition deposit after receiving an offer',
    'Prepare student visa (subclass 500) documents',
  ],
  'au-grad': [
    'Confirm intake and program start date',
    'Transcripts and degree certificate',
    'Send language scores',
    { t: 'Proof of work experience (if required, e.g. MBA)', tag: 'work-exp' },
    'Pay the deposit after receiving an offer',
    'Prepare student visa documents',
  ],
  'eu-undergrad': [
    { t: 'Apply for the APS certificate (takes the longest — do it first)', country: 'DE', first: true },
    'Notarize/certify academic documents',
    'Language scores (English or the language of instruction)',
    'Finalize motivation letter',
    { t: 'Confirm application channel (uni-assist, etc., as the university requires)', country: 'DE' },
    { t: 'Confirm application channel (register on Studielink)', country: 'NL' },
    { t: 'Confirm application channel (Études en France procedure)', country: 'FR' },
    { t: "Confirm application channel (each university's application portal)", notCountry: 'DE' },
    { t: 'Open a blocked account', country: 'DE' },
    'Prepare visa/residence permit documents',
  ],
  'eu-grad': [
    { t: 'Apply for the APS certificate', country: 'DE', first: true },
    { t: "Transcripts, degree certificate and course descriptions (for Germany's course-matching review)", country: 'DE' },
    { t: 'Transcripts and degree certificate', notCountry: 'DE' },
    'Send language scores',
    'Finalize motivation letter',
    'Recommendation letters (if required)',
    { t: 'GRE/GMAT (if required by individual programs)', tag: 'test' },
    'Confirm application channel (by country/university)',
    'Prepare visa/residence permit documents',
  ],
  'jp-undergrad': [
    'Confirm your route (Japanese-track international admissions / English-program AO)',
    'Register for the EJU and plan the trip (no test centre in mainland China: Hong Kong or Taipei — book travel early)',
    { t: 'Prepare JLPT scores (Japanese track)', tag: 'jlpt' },
    'Send English scores (TOEFL/IELTS, if your route requires them)',
    'Prepare all application documents (transcripts, statement of purpose, etc.)',
    { t: 'On-campus exam/interview: plan the trip to Japan', tag: 'onsite-exam' },
    'Prepare the admission fee and first-year tuition',
  ],
  'jp-grad': [
    "Confirm your path (start as a non-degree research student, or apply directly to the master's selection)",
    'Finalize research plan',
    'Contact your prospective supervisor (prior consultation) and obtain informal acceptance',
    { t: 'Submit the AAO preliminary screening (Kyoto, etc.)', tag: 'aao' },
    'Prepare language scores (English/Japanese, by program)',
    'Prepare all application documents',
    { t: 'Certificate of Eligibility and visa documents', tag: 'coc' },
  ],
  'hksg-undergrad': [
    { t: 'Confirm the Mainland admission channel (CUHK via the national early batch; HKU, HKUST and others recruit independently)', country: 'HK' },
    { t: 'Confirm the application window and rounds (opening and closing dates differ by university)', country: 'SG' },
    'Prepare transcripts (or Gaokao results)',
    'Send language scores (IELTS/TOEFL, etc.)',
    'Prepare for the interview (if invited)',
    { t: 'Decide whether to accept the MOE Tuition Grant and its 3-year service obligation', country: 'SG' },
    'Pay the acceptance fee/deposit after receiving an offer',
    'Prepare student visa / entry permit documents',
  ],
  'hksg-grad': [
    'Confirm the programme deadline (set by each programme; no university-wide date)',
    'Transcripts and degree certificate',
    'Send language scores',
    'Recommendation letters',
    'Finalize the personal statement',
    'Finalize the CV',
    { t: 'Contact your prospective supervisor and obtain a reply (research degrees)', tag: 'research' },
    'Pay the acceptance fee/deposit after receiving an offer',
    'Prepare student visa / entry permit documents',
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
 * opts: { country?: 'DE'|'NL'|'FR'|'IE'|'CH', extras?: string[]（要纳入的 tag 列表）,
 *         lang?: 'en' 时取英文表，其余取中文表 }
 */
export function generateTemplateItems(region, level, opts = {}) {
  const table = opts.lang === 'en' ? T_EN : T;
  const raw = table[templateIdFor(region, level)] ?? [];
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
