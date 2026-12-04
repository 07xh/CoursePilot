import { useEffect, useRef, useState } from "react";
import {
  isMotionReduced,
  onAmbientBgChange,
  onMotionChange,
  readAmbientBg,
  type AmbientBgMode,
} from "@/lib/marginMotion";

/**
 * MARGIN 动态环境背景（丝缎 Silk / 烟霞 Mist / 汇流 Gateway Flow + 点击涟漪冲击波）。
 * - 零外部着色器依赖，纯 Canvas 2D 低开销渲染
 * - 标签页隐藏（visibilitychange）或开启减动效时自动暂停，不空耗电量
 * - 跟随 CoursePilot 浅色暖纸 / 暗色黑板双主题自动切换调色板
 */

interface Ripple {
  x: number;
  y: number;
  r: number;
  alpha: number;
}

export function AmbientBackground({ theme }: { theme: "light" | "dark" }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState<AmbientBgMode>(() => readAmbientBg());

  useEffect(() => {
    return onAmbientBgChange(() => setMode(readAmbientBg()));
  }, []);

  useEffect(() => {
    if (mode === "off") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let raf = 0;
    let t = 0;
    const ripples: Ripple[] = [];

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize, { passive: true });

    const onPointerDown = (e: PointerEvent) => {
      if (mode !== "gateway" || isMotionReduced()) return;
      ripples.push({ x: e.clientX, y: e.clientY, r: 10, alpha: 0.45 });
      if (ripples.length > 4) ripples.shift();
    };
    window.addEventListener("pointerdown", onPointerDown, { passive: true });

    const drawSilk = (time: number) => {
      ctx.clearRect(0, 0, width, height);
      const colors =
        theme === "dark"
          ? ["rgba(10, 132, 255, 0.16)", "rgba(92, 207, 143, 0.11)", "rgba(183, 148, 246, 0.12)"]
          : ["rgba(0, 113, 227, 0.11)", "rgba(47, 158, 103, 0.08)", "rgba(214, 150, 80, 0.09)"];
      colors.forEach((col, i) => {
        const cx = width * (0.25 + 0.25 * i + Math.sin(time * 0.25 + i * 2.1) * 0.12);
        const cy = height * (0.35 + Math.cos(time * 0.2 + i * 1.7) * 0.18);
        const rad = Math.max(width, height) * (0.36 + 0.05 * i);
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
        grad.addColorStop(0, col);
        grad.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      });
    };

    const drawMist = (time: number) => {
      ctx.clearRect(0, 0, width, height);
      const c1 = theme === "dark" ? "rgba(64, 156, 255, 0.13)" : "rgba(0, 174, 236, 0.10)";
      const c2 = theme === "dark" ? "rgba(255, 214, 10, 0.07)" : "rgba(242, 185, 154, 0.16)";
      const x1 = width * (0.2 + Math.sin(time * 0.16) * 0.08);
      const y1 = height * (0.22 + Math.cos(time * 0.12) * 0.08);
      const g1 = ctx.createRadialGradient(x1, y1, 0, x1, y1, width * 0.55);
      g1.addColorStop(0, c1);
      g1.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, width, height);

      const x2 = width * (0.78 + Math.cos(time * 0.14) * 0.08);
      const y2 = height * (0.72 + Math.sin(time * 0.18) * 0.08);
      const g2 = ctx.createRadialGradient(x2, y2, 0, x2, y2, width * 0.52);
      g2.addColorStop(0, c2);
      g2.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, width, height);
    };

    const drawGateway = (time: number) => {
      ctx.clearRect(0, 0, width, height);
      const step = 44;
      const dotColor = theme === "dark" ? "rgba(237, 237, 238, 0.16)" : "rgba(23, 24, 26, 0.13)";
      const lineColor = theme === "dark" ? "rgba(64, 156, 255, 0.18)" : "rgba(0, 113, 227, 0.14)";
      ctx.fillStyle = dotColor;

      for (let gx = step / 2; gx < width; gx += step) {
        for (let gy = step / 2; gy < height; gy += step) {
          let ox = Math.sin(gx * 0.008 + time * 0.7) * 4;
          let oy = Math.cos(gy * 0.008 + time * 0.6) * 4;
          for (const rp of ripples) {
            const dx = gx - rp.x;
            const dy = gy - rp.y;
            const dist = Math.hypot(dx, dy);
            const band = Math.abs(dist - rp.r);
            if (band < 48 && dist > 1) {
              const push = (1 - band / 48) * 10 * rp.alpha;
              ox += (dx / dist) * push;
              oy += (dy / dist) * push;
            }
          }
          ctx.beginPath();
          ctx.arc(gx + ox, gy + oy, 1.35, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 1.2;
      for (let i = ripples.length - 1; i >= 0; i -= 1) {
        const rp = ripples[i];
        rp.r += 5.5;
        rp.alpha *= 0.96;
        if (rp.alpha < 0.02) {
          ripples.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = rp.alpha;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    };

    const renderFrame = () => {
      if (mode === "silk") drawSilk(t);
      else if (mode === "mist") drawMist(t);
      else drawGateway(t);
    };

    const loop = () => {
      if (document.hidden || isMotionReduced()) {
        raf = 0;
        renderFrame();
        return;
      }
      t += 0.016;
      renderFrame();
      raf = requestAnimationFrame(loop);
    };

    const startOrStatic = () => {
      if (raf) cancelAnimationFrame(raf);
      if (isMotionReduced() || document.hidden) {
        renderFrame();
      } else {
        raf = requestAnimationFrame(loop);
      }
    };

    startOrStatic();
    const stopMotion = onMotionChange(startOrStatic);
    document.addEventListener("visibilitychange", startOrStatic);

    return () => {
      if (raf) cancelAnimationFrame(raf);
      stopMotion();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("visibilitychange", startOrStatic);
    };
  }, [mode, theme]);

  if (mode === "off") return null;

  return (
    <div className="ca-ambient-bg" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}
