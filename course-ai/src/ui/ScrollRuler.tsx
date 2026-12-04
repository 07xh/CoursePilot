import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { isMotionReduced } from "@/lib/marginMotion";

/**
 * 右缘弹簧刻度尺滚动进度（移植自 jiuyang5354/bilibili-margin scroll-ruler.ts）。
 * 51 根刻度、每 5 根一根主刻度，指示条由弹簧物理驱动（stiffness 200 / damping 20，120Hz 子步积分）。
 * 支持滚轮唤醒、悬停显示百分比、点击刻度跳转与按住拖拽连续定位。
 */

const TICK_COUNT = 51;
const MAJOR_STEP = 5;
const TICK_GAP = 5;
const TRACK_HEIGHT = (TICK_COUNT - 1) * TICK_GAP;

export function ScrollRuler({
  scrollRef,
  hidden = false,
}: {
  /** 要追踪的滚动容器 ref（如课程库 .ca-scroll 或工作台文稿区）。 */
  scrollRef: RefObject<HTMLElement | null>;
  hidden?: boolean;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const indRef = useRef<HTMLDivElement>(null);
  const pctRef = useRef<HTMLSpanElement>(null);
  const tickRefs = useRef<(HTMLElement | null)[]>([]);
  const [visible, setVisible] = useState(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const container = scrollRef.current;
    const root = rootRef.current;
    const track = trackRef.current;
    const ind = indRef.current;
    const pct = pctRef.current;
    if (!container || !root || !track || !ind || !pct || hidden) return;

    let y = 0;
    let v = 0;
    let target = 0;
    let raf = 0;
    let last = 0;
    let idleTimer = 0;
    let litAt = -99;
    let maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);

    const measure = () => {
      maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
    };

    const progress = () =>
      maxScroll > 0 ? Math.min(1, Math.max(0, container.scrollTop / maxScroll)) : 0;

    const paintIndicator = (pos: number) => {
      ind.style.transform = `translateY(${pos}px)`;
      pct.style.transform = `translateY(${pos}px)`;
      const near = Math.round(pos / TICK_GAP);
      if (near !== litAt) {
        const lo = Math.max(0, Math.min(near, litAt) - 1);
        const hi = Math.min(TICK_COUNT - 1, Math.max(near, litAt) + 1);
        for (let i = lo; i <= hi; i += 1) {
          tickRefs.current[i]?.classList.toggle("lit", Math.abs(i - near) <= 1);
        }
        litAt = near;
      }
    };

    const tick = (now: number) => {
      let dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      while (dt > 0) {
        const step = Math.min(dt, 1 / 120);
        dt -= step;
        const accel = -200 * (y - target) - 20 * v;
        v += accel * step;
        y += v * step;
      }
      paintIndicator(y);
      if (Math.abs(y - target) < 0.05 && Math.abs(v) < 0.05) {
        raf = 0;
        return;
      }
      raf = requestAnimationFrame(tick);
    };

    const update = () => {
      const p = progress();
      target = p * TRACK_HEIGHT;
      const label = `${Math.round(p * 100)}%`;
      if (pct.textContent !== label) pct.textContent = label;
      if (isMotionReduced()) {
        y = target;
        v = 0;
        paintIndicator(y);
        return;
      }
      if (!raf) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };

    const scheduleHide = () => {
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        if (!root.matches(":hover")) setVisible(false);
      }, 1400);
    };

    const show = () => {
      setVisible(true);
      scheduleHide();
    };

    let pendingFrame = 0;
    const onScroll = () => {
      if (pendingFrame) return;
      pendingFrame = requestAnimationFrame(() => {
        pendingFrame = 0;
        measure();
        if (maxScroll < 160 || container.scrollTop < 32) {
          setVisible(false);
          update();
          return;
        }
        update();
        show();
      });
    };

    const ro =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(container);
    container.addEventListener("scroll", onScroll, { passive: true });

    let dragRect: DOMRect | null = null;
    let moved = false;

    const ratioAt = (clientY: number, rect: DOMRect) =>
      Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      measure();
      if (maxScroll <= 0) return;
      dragRect = track.getBoundingClientRect();
      moved = false;
      track.setPointerCapture(e.pointerId);
      setDragging(true);
      e.preventDefault();
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!dragRect) return;
      moved = true;
      container.scrollTo({
        top: ratioAt(e.clientY, dragRect) * maxScroll,
        behavior: "instant" as ScrollBehavior,
      });
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!dragRect) return;
      const rect = dragRect;
      dragRect = null;
      setDragging(false);
      if (!moved) {
        container.scrollTo({
          top: ratioAt(e.clientY, rect) * maxScroll,
          behavior: isMotionReduced() ? "auto" : "smooth",
        });
      }
      show();
    };

    const onPointerCancel = () => {
      dragRect = null;
      setDragging(false);
    };

    const onEnter = () => {
      window.clearTimeout(idleTimer);
      if (maxScroll >= 160) setVisible(true);
    };

    const onLeave = () => {
      scheduleHide();
    };

    track.addEventListener("pointerdown", onPointerDown);
    track.addEventListener("pointermove", onPointerMove);
    track.addEventListener("pointerup", onPointerUp);
    track.addEventListener("pointercancel", onPointerCancel);
    root.addEventListener("pointerenter", onEnter);
    root.addEventListener("pointerleave", onLeave);

    update();

    return () => {
      window.clearTimeout(idleTimer);
      if (raf) cancelAnimationFrame(raf);
      if (pendingFrame) cancelAnimationFrame(pendingFrame);
      ro?.disconnect();
      container.removeEventListener("scroll", onScroll);
      track.removeEventListener("pointerdown", onPointerDown);
      track.removeEventListener("pointermove", onPointerMove);
      track.removeEventListener("pointerup", onPointerUp);
      track.removeEventListener("pointercancel", onPointerCancel);
      root.removeEventListener("pointerenter", onEnter);
      root.removeEventListener("pointerleave", onLeave);
    };
  }, [scrollRef, hidden]);

  if (hidden) return null;

  return (
    <div
      ref={rootRef}
      className="ca-sr"
      aria-hidden="true"
      data-on={visible ? "true" : "false"}
      data-drag={dragging ? "true" : undefined}
    >
      <div ref={trackRef} className="ca-sr-track">
        {Array.from({ length: TICK_COUNT }, (_, i) => (
          <i
            key={i}
            ref={(el) => {
              tickRefs.current[i] = el;
            }}
            className={i % MAJOR_STEP === 0 ? "major" : undefined}
            style={{ "--d": `${i * 8}ms` } as CSSProperties}
          />
        ))}
        <div ref={indRef} className="ca-sr-ind" />
        <span ref={pctRef} className="ca-sr-pct">
          0%
        </span>
      </div>
    </div>
  );
}
