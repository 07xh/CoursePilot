import { useEffect, useState } from "react";

/**
 * B 站学习增强偏好（复刻 jiuyang5354/bilibili-margin 的弹幕空降、选集目录、字幕优先与预览交互）。
 * 全部持久化在本地 localStorage，不修改后端 schema，零破坏性接入。
 */

export interface BilibiliMarginPrefs {
  /** 识别弹幕中的时间戳（如 03:20、空降 1:05:10），点击跳转并支持撤销。 */
  danmakuJump: boolean;
  /** 导入 B 站视频时优先使用原生 CC / AI 字幕，跳过本地 Whisper 耗时转写。 */
  preferBilibiliCc: boolean;
  /** 多 P 课程采用 MARGIN 编号目录卡片网格。 */
  numberedEpisodeGrid: boolean;
  /** 悬停课程/视频封面时启用平滑缩放与进度预览条。 */
  hoverCoverPreview: boolean;
}

const STORAGE_KEY = "course-ai-bilibili-margin-prefs";
const CHANGE_EVENT = "ca:bilibili-margin-prefs";

export const DEFAULT_BILIBILI_MARGIN_PREFS: BilibiliMarginPrefs = {
  danmakuJump: true,
  preferBilibiliCc: true,
  numberedEpisodeGrid: true,
  hoverCoverPreview: true,
};

export function readBilibiliMarginPrefs(): BilibiliMarginPrefs {
  if (typeof window === "undefined") return { ...DEFAULT_BILIBILI_MARGIN_PREFS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BILIBILI_MARGIN_PREFS };
    const parsed = JSON.parse(raw) as Partial<BilibiliMarginPrefs>;
    return {
      danmakuJump: parsed.danmakuJump ?? DEFAULT_BILIBILI_MARGIN_PREFS.danmakuJump,
      preferBilibiliCc:
        parsed.preferBilibiliCc ?? DEFAULT_BILIBILI_MARGIN_PREFS.preferBilibiliCc,
      numberedEpisodeGrid:
        parsed.numberedEpisodeGrid ?? DEFAULT_BILIBILI_MARGIN_PREFS.numberedEpisodeGrid,
      hoverCoverPreview:
        parsed.hoverCoverPreview ?? DEFAULT_BILIBILI_MARGIN_PREFS.hoverCoverPreview,
    };
  } catch {
    return { ...DEFAULT_BILIBILI_MARGIN_PREFS };
  }
}

export function updateBilibiliMarginPrefs(
  patch: Partial<BilibiliMarginPrefs>,
): BilibiliMarginPrefs {
  const next = { ...readBilibiliMarginPrefs(), ...patch };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  if (typeof document !== "undefined") {
    document.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: next }));
  }
  return next;
}

export function useBilibiliMarginPrefs(): [
  BilibiliMarginPrefs,
  (patch: Partial<BilibiliMarginPrefs>) => void,
] {
  const [prefs, setPrefs] = useState<BilibiliMarginPrefs>(() => readBilibiliMarginPrefs());

  useEffect(() => {
    const onChange = () => setPrefs(readBilibiliMarginPrefs());
    document.addEventListener(CHANGE_EVENT, onChange);
    return () => document.removeEventListener(CHANGE_EVENT, onChange);
  }, []);

  return [prefs, (patch) => setPrefs(updateBilibiliMarginPrefs(patch))];
}

/**
 * 纯本地解析弹幕文本中的空降时间戳（参考 bilibili-margin danmaku-time.ts）。
 * 支持 `03:20`、`1:05:10`、`空降 02:15`、`指路 12：30`（含全角冒号），
 * 严格校验分/秒 < 60，避免误识别普通数字。
 */
export function extractDanmakuTimestampSec(text: string): {
  seconds: number;
  label: string;
} | null {
  const match = text.match(/(?:^|[^\d])(?:(\d{1,2})[:：])?([0-5]?\d)[:：]([0-5]\d)(?!\d)/);
  if (!match) return null;
  const h = match[1] ? Number.parseInt(match[1], 10) : 0;
  const m = Number.parseInt(match[2], 10);
  const s = Number.parseInt(match[3], 10);
  if (h > 12 || m >= 60 || s >= 60) return null;
  const total = h * 3600 + m * 60 + s;
  if (total <= 0) return null;
  const label =
    h > 0
      ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
      : `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return { seconds: total, label };
}
