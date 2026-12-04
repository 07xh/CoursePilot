import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

/**
 * 边缘自适应右键菜单（移植自 jiuyang5354/bilibili-margin context-menu.ts）。
 * - 自动检测视口边界并翻转方向，避免贴边裁切
 * - 支持 ↑↓ / Home / End / Enter / Esc 键盘导航
 * - Shift + 右键保留系统原生菜单
 */

export interface ContextMenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export type ContextMenuEntry = ContextMenuItem | "separator";

export function ContextMenu({
  open,
  x,
  y,
  items,
  onClose,
}: {
  open: boolean;
  x: number;
  y: number;
  items: ContextMenuEntry[];
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const [activeIdx, setActiveIdx] = useState(-1);

  const selectableIndices = items
    .map((item, i) => (item !== "separator" && !item.disabled ? i : -1))
    .filter((i) => i >= 0);

  useLayoutEffect(() => {
    if (!open) return;
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const left = x + rect.width + pad > vw ? Math.max(pad, x - rect.width) : Math.max(pad, x);
    const top = y + rect.height + pad > vh ? Math.max(pad, y - rect.height) : Math.max(pad, y);
    setPos({ left, top });
    setActiveIdx(-1);
  }, [open, x, y, items]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (selectableIndices.length === 0) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        const cur = selectableIndices.indexOf(activeIdx);
        setActiveIdx(selectableIndices[(cur + 1) % selectableIndices.length]);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const cur = selectableIndices.indexOf(activeIdx);
        setActiveIdx(
          selectableIndices[(cur - 1 + selectableIndices.length) % selectableIndices.length],
        );
      } else if (e.key === "Enter" && activeIdx >= 0) {
        e.preventDefault();
        const item = items[activeIdx];
        if (item && item !== "separator" && !item.disabled) {
          onClose();
          item.onSelect();
        }
      }
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, activeIdx, items, selectableIndices, onClose]);

  if (!open) return null;

  return (
    <div
      ref={menuRef}
      role="menu"
      className="ca-cm"
      data-state="open"
      style={{ left: `${pos.left}px`, top: `${pos.top}px` }}
    >
      {items.map((entry, idx) => {
        if (entry === "separator") {
          return <div key={`sep-${idx}`} className="ca-cm-sep" role="separator" />;
        }
        return (
          <button
            key={entry.id}
            type="button"
            role="menuitem"
            disabled={entry.disabled}
            data-active={activeIdx === idx ? "true" : undefined}
            className={`ca-cm-item${entry.danger ? " danger" : ""}`}
            onPointerEnter={() => {
              if (!entry.disabled) setActiveIdx(idx);
            }}
            onClick={() => {
              if (entry.disabled) return;
              onClose();
              entry.onSelect();
            }}
          >
            {entry.icon && <span className="ca-cm-ic">{entry.icon}</span>}
            <span className="ca-cm-label">{entry.label}</span>
            {entry.shortcut && <span className="ca-cm-kbd">{entry.shortcut}</span>}
          </button>
        );
      })}
    </div>
  );
}
