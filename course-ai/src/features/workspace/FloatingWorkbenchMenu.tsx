import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useLiquidGlass } from "@/lib/liquidGlass";

/**
 * 工作台左下角墨韵变形悬浮菜单（移植自 jiuyang5354/bilibili-margin floating-menu.ts）。
 * 收起时为 46px 半透明液态玻璃圆钮；展开时平滑形变为 236px 墨韵面板，
 * 伴随底部墨圆上涌、菜单项错峰淡入与逐字翻滚悬停动效。
 */

export interface FloatingMenuAction {
  id: string;
  label: string;
  en: string;
  onSelect: () => void;
}

function RollingChars({ text }: { text: string }) {
  return (
    <span className="ca-fm-chars" aria-hidden="true">
      {[...text].map((ch, i) => (
        <span key={`${ch}-${i}`} className="ca-fm-ch">
          <span
            className="ca-fm-col"
            style={{ "--d": `${i * 22}ms` } as CSSProperties}
          >
            <span>{ch}</span>
            <span>{ch}</span>
          </span>
        </span>
      ))}
    </span>
  );
}

export function FloatingWorkbenchMenu({
  actions,
}: {
  actions: FloatingMenuAction[];
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useLiquidGlass(boxRef, { blur: 10, strength: 16, saturation: "145%" });

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div
      ref={rootRef}
      className="ca-fm"
      data-open={open ? "true" : "false"}
      role="region"
      aria-label="工作台快捷菜单"
    >
      <div ref={boxRef} className="ca-fm-box">
        <div className="ca-fm-fill" aria-hidden="true" />
        <div className="ca-fm-ink" aria-hidden="true" />
        <div className="ca-fm-list" aria-hidden={!open}>
          {actions.map((action, index) => (
            <button
              key={action.id}
              type="button"
              className="ca-fm-item"
              style={{ "--i": index } as CSSProperties}
              aria-label={action.label}
              tabIndex={open ? 0 : -1}
              onClick={() => {
                setOpen(false);
                action.onSelect();
              }}
            >
              <RollingChars text={action.label} />
              <span className="ca-fm-en">{action.en}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          className="ca-fm-bar"
          aria-expanded={open}
          aria-label={open ? "收起快捷菜单" : "展开工作台快捷菜单"}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="ca-fm-label">工作台</span>
          <span className="ca-fm-burger" aria-hidden="true">
            <i />
            <i />
          </span>
        </button>
      </div>
    </div>
  );
}
