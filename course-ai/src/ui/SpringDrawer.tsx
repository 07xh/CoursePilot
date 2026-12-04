import { X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * 右侧弹簧抽屉（移植自 jiuyang5354/bilibili-margin drawer.ts）。
 * - 适配 CoursePilot 的「稍后学习 / 待看队列」或 B 站快捷导入列表
 * - 支持按住头部拖拽向右甩出关闭、遮罩随拖拽距离联动透明、Esc 键盘关闭
 */

export function SpringDrawer({
  open,
  title,
  count,
  subtitle,
  onClose,
  children,
  footer,
}: {
  open: boolean;
  title: string;
  count?: number;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const startRef = useRef({ x: 0, t: 0 });
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDragX(0);
    setDragging(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    startRef.current = { x: e.clientX, t: performance.now() };
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const dx = Math.max(0, e.clientX - startRef.current.x);
    setDragX(dx);
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const dx = Math.max(0, e.clientX - startRef.current.x);
    const dt = Math.max(1, performance.now() - startRef.current.t);
    const velocity = dx / dt;
    setDragging(false);
    if (dx > 110 || velocity > 0.55) {
      onClose();
    } else {
      setDragX(0);
    }
  };

  const scrimOpacity = Math.max(0, 1 - dragX / 360);

  return (
    <div className="ca-dw" role="dialog" aria-modal="true" aria-label={title}>
      <div
        className="ca-dw-scrim"
        style={{ opacity: scrimOpacity }}
        onClick={onClose}
      />
      <div
        ref={panelRef}
        className={`ca-dw-panel${dragging ? " dragging" : ""}`}
        style={dragX > 0 ? { transform: `translateX(${dragX}px)` } : undefined}
      >
        <div
          className="ca-dw-head"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => {
            setDragging(false);
            setDragX(0);
          }}
        >
          <span className="ca-dw-grip" aria-hidden="true" />
          <div className="ca-dw-ht">
            <h2>
              {title}
              {typeof count === "number" && (
                <span className="ca-dw-count">{count}</span>
              )}
            </h2>
            {subtitle && <p className="ca-dw-sub">{subtitle}</p>}
          </div>
          <button
            type="button"
            className="ca-dw-close"
            aria-label="关闭抽屉"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="ca-dw-body">{children}</div>
        {footer && <div className="ca-dw-foot">{footer}</div>}
      </div>
    </div>
  );
}
