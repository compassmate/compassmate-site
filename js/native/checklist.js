/**
 * 申请清单 — 生成、编辑、进度。行为口径见 native-features-prep.md 第 2 节：
 * 首次进入时按「地区 × 层级」模板生成；用户改过的清单不被模板覆盖；
 * 本科/研究生是两份独立清单（以 schoolKey 区分）；条目可增删改与排序；
 * 状态全部走 storage 本地保存，杀进程重开不丢。
 */
import {
  schoolKey,
  getChecklist,
  saveChecklist,
  deleteChecklist,
} from './storage.js';
import { generateTemplateItems, templateIdFor, TEMPLATE_VERSION } from './checklist-templates.js';

let idCounter = 0;
function newItemId() {
  idCounter += 1;
  return `it-${Date.now().toString(36)}-${idCounter}`;
}

function makeItem(text) {
  return { id: newItemId(), text, done: false };
}

/**
 * 取该校清单；不存在则按模板生成并保存。
 * meta: { slug, level, region, country?, extras?, lang? }（extras 为要纳入的条件项 tag；
 * lang 为界面语言，'en' 时新生成的清单用英文模板；已生成清单不回溯改语言）
 */
export function getOrCreateChecklist(meta) {
  const key = schoolKey(meta.slug, meta.level);
  const existing = getChecklist(key);
  if (existing) return existing;
  const texts = generateTemplateItems(meta.region, meta.level, {
    country: meta.country,
    extras: meta.extras ?? [],
    lang: meta.lang,
  });
  const checklist = {
    templateId: templateIdFor(meta.region, meta.level),
    templateVersion: TEMPLATE_VERSION,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    items: texts.map(makeItem),
  };
  return saveChecklist(key, checklist);
}

export function toggleItem(key, itemId) {
  const cl = getChecklist(key);
  if (!cl) return null;
  cl.items = cl.items.map((i) => (i.id === itemId ? { ...i, done: !i.done } : i));
  return saveChecklist(key, cl);
}

export function addItem(key, text) {
  const cl = getChecklist(key);
  const trimmed = String(text ?? '').trim();
  if (!cl || !trimmed) return cl;
  cl.items = [...cl.items, makeItem(trimmed)];
  return saveChecklist(key, cl);
}

export function renameItem(key, itemId, text) {
  const cl = getChecklist(key);
  const trimmed = String(text ?? '').trim();
  if (!cl || !trimmed) return cl;
  cl.items = cl.items.map((i) => (i.id === itemId ? { ...i, text: trimmed } : i));
  return saveChecklist(key, cl);
}

export function removeItem(key, itemId) {
  const cl = getChecklist(key);
  if (!cl) return null;
  cl.items = cl.items.filter((i) => i.id !== itemId);
  return saveChecklist(key, cl);
}

/** 长按排序：把 itemId 移到 toIndex（越界自动夹紧）。 */
export function moveItem(key, itemId, toIndex) {
  const cl = getChecklist(key);
  if (!cl) return null;
  const from = cl.items.findIndex((i) => i.id === itemId);
  if (from < 0) return cl;
  const items = [...cl.items];
  const [moved] = items.splice(from, 1);
  const target = Math.max(0, Math.min(items.length, toIndex));
  items.splice(target, 0, moved);
  cl.items = items;
  return saveChecklist(key, cl);
}

/** 取消收藏时的联动清除（UI 层先二次确认，再调本函数 + reminders.cancelSchoolReminders）。 */
export function removeChecklistForSchool(slug, level) {
  deleteChecklist(schoolKey(slug, level));
}

export { checklistProgress } from './app-season.js';
