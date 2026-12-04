/**
 * MARGIN 动效、玻璃材质与动态背景偏好控制（移植并适配自 jiuyang5354/bilibili-margin）。
 * - 统一协调系统 prefers-reduced-motion 与应用内精简动效开关
 * - 管理玻璃材质档位（liquid / frosted / flat），在低透明偏好下自动降级为 flat
 * - 管理动态背景模式（off / silk / mist / gateway）与强度（0.15 ~ 1.0）
 * - 监听 Tab 键盘导航态（html[data-kbd]），让胶囊控件只在键盘聚焦时显示外轮廓
 */

export type GlassMode = "liquid" | "frosted" | "flat";
export type AmbientBgMode = "off" | "silk" | "mist" | "gateway";

const GLASS_STORAGE_KEY = "course-ai-glass-mode";
const REDUCE_STORAGE_KEY = "course-ai-reduce-motion";
const BG_MODE_KEY = "course-ai-ambient-bg";
const BG_OPACITY_KEY = "course-ai-ambient-bg-opacity";

const MOTION_EVENT = "ca:motion-change";
const GLASS_EVENT = "ca:glass-change";
const BG_EVENT = "ca:bg-change";

const reducedMotionMedia =
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;

const reducedTransparencyMedia =
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-transparency: reduce)")
    : null;

export function prefersReducedMotion(): boolean {
  return reducedMotionMedia?.matches ?? false;
}

export function prefersReducedTransparency(): boolean {
  return reducedTransparencyMedia?.matches ?? false;
}

export function isMotionReduced(): boolean {
  if (typeof document === "undefined") return false;
  return (
    prefersReducedMotion() ||
    document.documentElement.classList.contains("ca-reduce-motion")
  );
}

export function readUserReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(REDUCE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setUserReducedMotion(reduced: boolean): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const prev = root.classList.contains("ca-reduce-motion");
  root.classList.toggle("ca-reduce-motion", reduced);
  try {
    window.localStorage.setItem(REDUCE_STORAGE_KEY, reduced ? "1" : "0");
  } catch {
    // ignore storage quota errors
  }
  if (prev !== reduced) {
    document.dispatchEvent(new CustomEvent(MOTION_EVENT));
  }
}

export function readGlassMode(): GlassMode {
  if (prefersReducedTransparency()) return "flat";
  if (typeof window === "undefined") return "liquid";
  try {
    const raw = window.localStorage.getItem(GLASS_STORAGE_KEY);
    if (raw === "liquid" || raw === "frosted" || raw === "flat") return raw;
  } catch {
    // ignore
  }
  return "liquid";
}

export function applyGlassMode(mode: GlassMode): void {
  if (typeof document === "undefined") return;
  const effective: GlassMode = prefersReducedTransparency() ? "flat" : mode;
  document.documentElement.dataset.glass = effective;
  try {
    window.localStorage.setItem(GLASS_STORAGE_KEY, mode);
  } catch {
    // ignore
  }
  document.dispatchEvent(new CustomEvent(GLASS_EVENT, { detail: effective }));
}

export function cycleGlassMode(): GlassMode {
  const order: GlassMode[] = ["liquid", "frosted", "flat"];
  const current = readGlassMode();
  const next = order[(order.indexOf(current) + 1) % order.length];
  applyGlassMode(next);
  return next;
}

export function readAmbientBg(): AmbientBgMode {
  if (typeof window === "undefined") return "off";
  try {
    const raw = window.localStorage.getItem(BG_MODE_KEY);
    if (raw === "off" || raw === "silk" || raw === "mist" || raw === "gateway") {
      return raw;
    }
  } catch {
    // ignore
  }
  return "off";
}

export function applyAmbientBg(mode: AmbientBgMode): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.ambientBg = mode;
  try {
    window.localStorage.setItem(BG_MODE_KEY, mode);
  } catch {
    // ignore
  }
  document.dispatchEvent(new CustomEvent(BG_EVENT, { detail: mode }));
}

export function readBgOpacity(): number {
  if (typeof window === "undefined") return 0.55;
  try {
    const raw = Number.parseFloat(window.localStorage.getItem(BG_OPACITY_KEY) ?? "");
    if (Number.isFinite(raw)) return Math.min(1, Math.max(0.15, raw));
  } catch {
    // ignore
  }
  return 0.55;
}

export function applyBgOpacity(opacity: number): void {
  if (typeof document === "undefined") return;
  const clamped = Math.min(1, Math.max(0.15, opacity));
  document.documentElement.style.setProperty("--margin-bg-o", String(clamped));
  try {
    window.localStorage.setItem(BG_OPACITY_KEY, String(clamped));
  } catch {
    // ignore
  }
  document.dispatchEvent(new CustomEvent(BG_EVENT));
}

export function onMotionChange(listener: () => void): () => void {
  if (typeof document === "undefined") return () => {};
  document.addEventListener(MOTION_EVENT, listener);
  reducedMotionMedia?.addEventListener("change", listener);
  return () => {
    document.removeEventListener(MOTION_EVENT, listener);
    reducedMotionMedia?.removeEventListener("change", listener);
  };
}

export function onGlassModeChange(listener: () => void): () => void {
  if (typeof document === "undefined") return () => {};
  document.addEventListener(GLASS_EVENT, listener);
  reducedTransparencyMedia?.addEventListener("change", listener);
  return () => {
    document.removeEventListener(GLASS_EVENT, listener);
    reducedTransparencyMedia?.removeEventListener("change", listener);
  };
}

export function onAmbientBgChange(listener: () => void): () => void {
  if (typeof document === "undefined") return () => {};
  document.addEventListener(BG_EVENT, listener);
  return () => {
    document.removeEventListener(BG_EVENT, listener);
  };
}

let initialized = false;

/** 应用启动时调用一次：同步玻璃档位、动态背景、减动效偏好与 Tab 键盘焦点态。 */
export function initMarginRuntime(): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return () => {};
  }
  if (initialized) return () => {};
  initialized = true;

  const root = document.documentElement;
  if (readUserReducedMotion()) {
    root.classList.add("ca-reduce-motion");
  }
  root.dataset.glass = readGlassMode();
  root.dataset.ambientBg = readAmbientBg();
  root.style.setProperty("--margin-bg-o", String(readBgOpacity()));

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Tab") {
      root.setAttribute("data-kbd", "");
    }
  };
  const onPointerDown = () => {
    root.removeAttribute("data-kbd");
  };
  const onTransparencyChange = () => {
    root.dataset.glass = readGlassMode();
    document.dispatchEvent(new CustomEvent(GLASS_EVENT));
  };

  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("pointerdown", onPointerDown, true);
  reducedTransparencyMedia?.addEventListener("change", onTransparencyChange);

  return () => {
    initialized = false;
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("pointerdown", onPointerDown, true);
    reducedTransparencyMedia?.removeEventListener("change", onTransparencyChange);
  };
}
