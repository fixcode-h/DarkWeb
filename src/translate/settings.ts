/** 网页翻译的设置：单独的存储键，与暗色模式设置互不影响 */
export type EngineId = 'google' | 'microsoft' | 'deepl' | 'llm';
export type DisplayMode = 'bilingual' | 'replace';
export type BilingualStyle = 'plain' | 'dim' | 'underline' | 'highlight';

export interface LlmConfig {
  /** OpenAI 兼容接口地址，例如 https://api.openai.com/v1 */
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface TranslateSettings {
  engine: EngineId;
  /** 目标语言（BCP-47，见 lang.ts 的 LANGS） */
  target: string;
  mode: DisplayMode;
  style: BilingualStyle;
  /** 所选引擎失败时自动改用另一个免费引擎（Google <-> 微软） */
  fallback: boolean;
  /** 打开即自动翻译的站点（域名或 IP:端口，不含 www.） */
  autoSites: string[];
  /**
   * 同域名自动翻译：手动点翻译时把本站记进 autoSites（同一域名或 IP 下的其他页面打开即翻译），
   * 点“显示原文”时从里面去掉
   */
  sameSite: boolean;
  deeplKey: string;
  llm: LlmConfig;
  /** 页面侧边的翻译快捷按钮 */
  fab: FabSettings;
  /** 按住修饰键把鼠标停在段落上，翻译这一段 */
  hover: HoverSettings;
}

export type HoverKey = 'Control' | 'Alt' | 'Shift';
export interface HoverSettings {
  enabled: boolean;
  key: HoverKey;
}

export interface FabSettings {
  /** 全局显示 */
  enabled: boolean;
  /** 停靠在左边还是右边 */
  side: 'left' | 'right';
  /** 按钮中心在视口高度上的位置（0-1） */
  y: number;
  /** 不显示按钮的站点（站点键） */
  hiddenSites: string[];
}

export const TRANSLATE_KEY = 'translate';

/** 默认目标语言跟随浏览器界面语言：中文界面译成简体 / 繁体中文，其他语言译成该语言（不在语言表里就译成英文） */
function defaultTarget(): string {
  let ui = '';
  try {
    ui = chrome.i18n?.getUILanguage?.() || '';
  } catch {
    /* 非扩展环境（单元测试） */
  }
  if (!ui || /^zh(-(cn|sg|hans))?$/i.test(ui)) return 'zh-CN';
  if (/^zh/i.test(ui)) return 'zh-TW';
  const base = ui.split('-')[0].toLowerCase();
  return ['en', 'ja', 'ko', 'fr', 'de', 'es', 'ru', 'pt', 'it', 'ar', 'vi', 'th', 'id', 'tr'].includes(base) ? base : 'en';
}

export const DEFAULT_TRANSLATE: TranslateSettings = {
  engine: 'google',
  target: defaultTarget(),
  mode: 'bilingual',
  style: 'dim',
  fallback: true,
  autoSites: [],
  sameSite: true,
  deeplKey: '',
  llm: { baseUrl: 'https://api.openai.com/v1', apiKey: '', model: 'gpt-4o-mini' },
  fab: { enabled: true, side: 'right', y: 0.62, hiddenSites: [] },
  hover: { enabled: true, key: 'Control' },
};

export const ENGINE_NAMES: Record<EngineId, string> = {
  google: 'Google 翻译',
  microsoft: '微软翻译',
  deepl: 'DeepL',
  llm: 'AI 大模型',
};

const pick = <T extends string>(v: unknown, allowed: readonly T[], dflt: T): T =>
  allowed.includes(v as T) ? (v as T) : dflt;
const str = (v: unknown, dflt: string): string => (typeof v === 'string' ? v : dflt);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : []);

export function normalizeTranslate(raw: unknown): TranslateSettings {
  const r = (typeof raw === 'object' && raw ? raw : {}) as Partial<TranslateSettings>;
  const d = DEFAULT_TRANSLATE;
  const llm = (typeof r.llm === 'object' && r.llm ? r.llm : {}) as Partial<LlmConfig>;
  const fab = (typeof r.fab === 'object' && r.fab ? r.fab : {}) as Partial<FabSettings>;
  const hover = (typeof r.hover === 'object' && r.hover ? r.hover : {}) as Partial<HoverSettings>;
  return {
    engine: pick(r.engine, ['google', 'microsoft', 'deepl', 'llm'] as const, d.engine),
    target: str(r.target, d.target) || d.target,
    mode: pick(r.mode, ['bilingual', 'replace'] as const, d.mode),
    style: pick(r.style, ['plain', 'dim', 'underline', 'highlight'] as const, d.style),
    fallback: typeof r.fallback === 'boolean' ? r.fallback : d.fallback,
    autoSites: strings(r.autoSites),
    sameSite: typeof r.sameSite === 'boolean' ? r.sameSite : d.sameSite,
    deeplKey: str(r.deeplKey, ''),
    llm: {
      baseUrl: str(llm.baseUrl, d.llm.baseUrl).trim() || d.llm.baseUrl,
      apiKey: str(llm.apiKey, ''),
      model: str(llm.model, d.llm.model).trim() || d.llm.model,
    },
    fab: {
      enabled: typeof fab.enabled === 'boolean' ? fab.enabled : d.fab.enabled,
      // 按钮固定吸附在右边缘（以前可以拖到左边，旧设置一律当作右边）
      side: 'right',
      y: typeof fab.y === 'number' && isFinite(fab.y) ? Math.min(0.95, Math.max(0.05, fab.y)) : d.fab.y,
      hiddenSites: strings(fab.hiddenSites),
    },
    hover: {
      enabled: typeof hover.enabled === 'boolean' ? hover.enabled : d.hover.enabled,
      key: pick(hover.key, ['Control', 'Alt', 'Shift'] as const, d.hover.key),
    },
  };
}

export async function loadTranslate(): Promise<TranslateSettings> {
  const data = await chrome.storage.local.get(TRANSLATE_KEY);
  return normalizeTranslate(data[TRANSLATE_KEY]);
}

export async function saveTranslate(s: TranslateSettings): Promise<void> {
  await chrome.storage.local.set({ [TRANSLATE_KEY]: s });
}

/** 站点标识与“本站关闭”一致：域名[:端口] 或 IP[:端口]，去掉 www. 和默认端口 */
export { siteKeyOf } from '../shared/settings';

// ---- 消息 ----
export interface TranslateRequest {
  type: 'tr:translate';
  texts: string[];
  to: string;
  engine: EngineId;
}
export interface TranslatedItem {
  text: string;
  /** 引擎识别出的源语言（没有就为空） */
  src?: string;
}
export interface TranslateResponse {
  ok: boolean;
  items?: TranslatedItem[];
  /** 首选引擎失败、自动换用备用引擎时，首选引擎的错误信息 */
  note?: string;
  /** 实际使用的引擎（可能是自动切换后的） */
  engine?: EngineId;
  error?: string;
}
export interface PageStatus {
  active: boolean;
  total: number;
  done: number;
  engine: EngineId | null;
  error: string;
}
/** 翻译脚本在页面上广播的状态（document 上的 CustomEvent，detail 为 JSON 字符串） */
export const STATE_EVENT = 'drak-tr-state';
export interface PageState {
  active: boolean;
  /** 有请求正在进行 */
  busy: boolean;
}
export type PageCommand = { type: 'tr:start' } | { type: 'tr:stop' } | { type: 'tr:toggle' } | { type: 'tr:status' };
