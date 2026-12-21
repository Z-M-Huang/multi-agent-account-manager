// Modified by Z-M-Huang for the independent Diehao fork.
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

const FILTER_KEY = "maam_chat_filter_prefs_v1";
const ORDER_KEY = "maam.desktop.chatOrder";
const FORMAT = "sha256-v1";
const encoder = new TextEncoder();

export type ChatFilterPrefs = { order: string[]; hidden: string[] };

// These are stable local lookup keys, not encryption. Keep raw IDs in the UI.
export function preferenceId(id: string): string {
  return bytesToHex(sha256(encoder.encode(id)));
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
}

function digests(value: unknown): string[] {
  return strings(value).filter((id) => /^[0-9a-f]{64}$/.test(id));
}

function write(key: string, order: string[], hidden?: string[]): void {
  try {
    localStorage.setItem(key, JSON.stringify({ format: FORMAT, order, hidden }));
  } catch {
    // Keep the in-memory preferences even if storage is unavailable or full.
  }
}

export function saveFilterIds(next: ChatFilterPrefs): ChatFilterPrefs {
  const hash = (ids: string[]) => ids.filter((id) => id !== "all").map(preferenceId);
  const prefs = { order: hash(next.order), hidden: hash(next.hidden) };
  write(FILTER_KEY, prefs.order, prefs.hidden);
  return prefs;
}

export function loadFilterIds(): ChatFilterPrefs {
  try {
    const stored = JSON.parse(localStorage.getItem(FILTER_KEY) ?? "null");
    if (stored?.format === FORMAT) {
      return { order: digests(stored.order), hidden: digests(stored.hidden) };
    }
    if (stored && !("format" in stored) && (Array.isArray(stored.order) || Array.isArray(stored.hidden))) {
      return saveFilterIds({ order: strings(stored.order), hidden: strings(stored.hidden) });
    }
  } catch {
    // Invalid or unavailable preferences use the default layout.
  }
  return { order: [], hidden: [] };
}

export function loadChatOrder(): string[] {
  try {
    const stored = JSON.parse(localStorage.getItem(ORDER_KEY) ?? "null");
    if (stored?.format === FORMAT) return digests(stored.order);
    if (Array.isArray(stored)) {
      const migrated = strings(stored).map(preferenceId);
      write(ORDER_KEY, migrated);
      return migrated;
    }
  } catch {
    // Invalid or unavailable preferences use the default layout.
  }
  return [];
}

export function reorderChats(current: string[], pool: string[], visible: string[], reordered: string[]): string[] {
  const slots = new Set(visible.map(preferenceId));
  const next = reordered.map(preferenceId);
  if (slots.size !== visible.length || next.length !== visible.length ||
      new Set(next).size !== slots.size || next.some((id) => !slots.has(id))) return current;
  const order = new Set([...current, ...pool.map(preferenceId), ...slots]);
  let index = 0;
  const merged = Array.from(order, (id) => slots.has(id) ? next[index++] : id);
  write(ORDER_KEY, merged);
  return merged;
}
