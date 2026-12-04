import { useEffect, type RefObject } from "react";
import { onGlassModeChange, prefersReducedTransparency } from "./marginMotion";

/**
 * 液态玻璃折射引擎（移植自 jiuyang5354/bilibili-margin liquid-glass.ts）。
 * 按元素实际尺寸与圆角，以 squircle 斜面 + 斯涅尔折射（n = 1.5）实时生成 SVG 位移贴图，
 * 通过 backdrop-filter: blur() url(#id) saturate() 实现边缘折射；
 * 在不支持 SVG backdrop-filter 的内核（Safari/Firefox）或 flat/低透明模式下自动平滑降级。
 */

const SVG_NS = "http://www.w3.org/2000/svg";
export const LIQUID_GLASS_HOST_ID = "ca-liquid-glass-filters";

let filterSeq = 0;

function createBendCurve(): (x: number) => number {
  const raw = (x: number) => {
    const t = Math.max(1e-4, Math.min(1, x));
    const slope = (1 - t) ** 3 / Math.max(1e-6, 1 - (1 - t) ** 4) ** 0.75;
    const ti = Math.atan(slope);
    const tt = Math.asin(Math.sin(ti) / 1.5);
    return Math.sin(ti - tt);
  };
  const max = raw(1e-4);
  return (x: number) => raw(x) / max;
}

const bend = createBendCurve();

/** 计算圆角矩形的斯涅尔折射位移图（R/G = 128 ± 法线 × 弯折量）。 */
export function buildDisplacementCanvas(
  width: number,
  height: number,
  radius: number,
  bezel: number,
): HTMLCanvasElement | null {
  if (typeof document === "undefined" || width <= 0 || height <= 0) return null;
  const w = Math.max(4, Math.min(720, Math.round(width)));
  const h = Math.max(4, Math.min(320, Math.round(height)));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const img = ctx.createImageData(w, h);
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(radius, w / 2, h / 2);
  const ix = w / 2 - r;
  const iy = h / 2 - r;

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const px = x + 0.5 - cx;
      const py = y + 0.5 - cy;
      const qx = Math.abs(px) - ix;
      const qy = Math.abs(py) - iy;
      let nx = 0;
      let ny = 0;
      let sdf: number;

      if (qx > 0 && qy > 0) {
        const len = Math.hypot(qx, qy) || 1;
        nx = (qx / len) * Math.sign(px);
        ny = (qy / len) * Math.sign(py);
        sdf = len - r;
      } else if (qx > qy) {
        nx = Math.sign(px);
        sdf = qx - r;
      } else {
        ny = Math.sign(py);
        sdf = qy - r;
      }

      const depth = -sdf;
      const k = depth <= 0 ? 0 : bend(depth / Math.max(1, bezel));
      const idx = (y * w + x) * 4;
      img.data[idx] = Math.round(128 - nx * k * 127);
      img.data[idx + 1] = Math.round(128 - ny * k * 127);
      img.data[idx + 2] = 128;
      img.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}

const mapCache = new Map<string, Promise<string | null>>();

function getDisplacementMapUrl(
  width: number,
  height: number,
  radius: number,
  bezel: number,
): Promise<string | null> {
  const key = `${Math.round(width)}x${Math.round(height)}r${Math.round(radius)}b${Math.round(bezel)}`;
  let pending = mapCache.get(key);
  if (!pending) {
    pending = new Promise((resolve) => {
      const canvas = buildDisplacementCanvas(width, height, radius, bezel);
      if (!canvas) {
        resolve(null);
        return;
      }
      if (typeof canvas.toBlob === "function") {
        canvas.toBlob((blob) => resolve(blob ? URL.createObjectURL(blob) : null));
      } else {
        try {
          resolve(canvas.toDataURL("image/png"));
        } catch {
          resolve(null);
        }
      }
    });
    mapCache.set(key, pending);
  }
  return pending;
}

function supportsSvgBackdropRefraction(): boolean {
  if (
    typeof window === "undefined" ||
    typeof CSS === "undefined" ||
    typeof CSS.supports !== "function"
  ) {
    return false;
  }
  if (!CSS.supports("backdrop-filter", "url(#x)")) return false;
  const ua = navigator.userAgent;
  return !/Firefox|^(?=.*Safari)(?!.*(?:Chrome|Chromium|Edg|OPR))/.test(ua);
}

function ensureFilterHost(): SVGSVGElement | null {
  if (typeof document === "undefined") return null;
  let host = document.getElementById(LIQUID_GLASS_HOST_ID) as SVGSVGElement | null;
  if (host) return host;
  host = document.createElementNS(SVG_NS, "svg");
  host.id = LIQUID_GLASS_HOST_ID;
  host.setAttribute("aria-hidden", "true");
  host.style.position = "fixed";
  host.style.width = "0";
  host.style.height = "0";
  host.style.pointerEvents = "none";
  host.style.overflow = "hidden";
  document.body.appendChild(host);
  return host;
}

export interface LiquidGlassOptions {
  blur?: number;
  strength?: number;
  saturation?: string;
  enabled?: boolean;
}

/** 将液态玻璃滤镜挂载到目标元素；返回清理函数。 */
export function attachLiquidGlass(
  el: HTMLElement,
  options: LiquidGlassOptions = {},
): () => void {
  const host = ensureFilterHost();
  if (!host) return () => {};

  const { blur = 8, strength = 18, saturation = "150%", enabled = true } = options;
  if (!enabled) return () => {};

  let disposed = false;
  let mapUrl = "";
  let appliedKey = "";
  let revision = 0;
  let timer = 0;
  let width = 0;
  let height = 0;

  const filterId = `ca-lg-${++filterSeq}`;
  const filter = document.createElementNS(SVG_NS, "filter");
  filter.id = filterId;
  filter.setAttribute("x", "0");
  filter.setAttribute("y", "0");
  filter.setAttribute("width", "1");
  filter.setAttribute("height", "1");
  filter.setAttribute("filterUnits", "objectBoundingBox");
  filter.setAttribute("color-interpolation-filters", "sRGB");

  const feImage = document.createElementNS(SVG_NS, "feImage");
  feImage.setAttribute("result", "map");
  feImage.setAttribute("x", "0");
  feImage.setAttribute("y", "0");
  feImage.setAttribute("preserveAspectRatio", "none");

  const feDisp = document.createElementNS(SVG_NS, "feDisplacementMap");
  feDisp.setAttribute("in", "SourceGraphic");
  feDisp.setAttribute("in2", "map");
  feDisp.setAttribute("xChannelSelector", "R");
  feDisp.setAttribute("yChannelSelector", "G");
  feDisp.setAttribute("scale", String(strength));

  filter.append(feImage, feDisp);
  host.append(filter);

  const canRefract = supportsSvgBackdropRefraction();
  const prevBackdrop = el.style.backdropFilter;

  const paint = () => {
    if (disposed) return;
    const mode = document.documentElement.dataset.glass ?? "liquid";
    if (prefersReducedTransparency() || mode === "flat") {
      el.style.backdropFilter = "none";
      return;
    }
    if (mode === "liquid" && canRefract && mapUrl) {
      el.style.backdropFilter = `blur(${blur}px) url(#${filterId}) saturate(${saturation})`;
      return;
    }
    el.style.backdropFilter = `blur(${Math.max(blur, 16)}px) saturate(135%)`;
  };

  const rebuild = (req: number) => {
    if (disposed || width < 8 || height < 8) return;
    const limit = Math.min(width, height) / 2;
    const cssRadius = Number.parseFloat(getComputedStyle(el).borderTopLeftRadius);
    const radius = Number.isFinite(cssRadius) ? Math.max(0, Math.min(cssRadius, limit)) : limit;
    const key = `${Math.round(width)}x${Math.round(height)}r${Math.round(radius)}`;
    if (key === appliedKey) return;

    const bezel = Math.min(limit, 22);
    void getDisplacementMapUrl(width, height, radius, bezel).then((url) => {
      if (!url || disposed || req !== revision) return;
      appliedKey = key;
      mapUrl = url;
      feImage.setAttribute("href", url);
      feDisp.setAttribute("scale", String(Math.min(strength, Math.round(limit * 0.85))));
      paint();
    });
  };

  const ro =
    typeof ResizeObserver !== "undefined"
      ? new ResizeObserver((entries) => {
          const entry = entries[0];
          if (!entry) return;
          const box = entry.borderBoxSize?.[0];
          width = box ? box.inlineSize : entry.contentRect.width;
          height = box ? box.blockSize : entry.contentRect.height;
          if (!canRefract || document.documentElement.dataset.glass !== "liquid") {
            paint();
            return;
          }
          revision += 1;
          const req = revision;
          window.clearTimeout(timer);
          timer = window.setTimeout(() => rebuild(req), 80);
        })
      : null;

  ro?.observe(el);
  paint();

  const stopGlassWatch = onGlassModeChange(() => {
    paint();
    if (document.documentElement.dataset.glass === "liquid" && canRefract && !mapUrl) {
      revision += 1;
      rebuild(revision);
    }
  });

  return () => {
    disposed = true;
    window.clearTimeout(timer);
    ro?.disconnect();
    stopGlassWatch();
    filter.remove();
    el.style.backdropFilter = prevBackdrop;
  };
}

/** React Hook：为容器 ref 挂载 MARGIN 液态玻璃折射效果。 */
export function useLiquidGlass(
  ref: RefObject<HTMLElement | null>,
  options: LiquidGlassOptions = {},
): void {
  const { blur = 8, strength = 18, saturation = "150%", enabled = true } = options;
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    return attachLiquidGlass(el, { blur, strength, saturation, enabled });
  }, [ref, blur, strength, saturation, enabled]);
}
