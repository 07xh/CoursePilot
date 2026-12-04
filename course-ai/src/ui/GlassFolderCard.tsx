import type { CSSProperties } from "react";

/**
 * 玻璃文件夹卡片（移植自 jiuyang5354/bilibili-margin 04-glass-folder.css）。
 * 前层为半透明磨砂玻璃口袋与高光边，内部叠放最近 3 讲课程卡片，悬停或键盘聚焦时呈扇形展开。
 */

export interface GlassFolderSheet {
  id: string;
  title: string;
  meta?: string;
  tint?: string;
}

export function GlassFolderCard({
  name,
  countLabel,
  sheets,
  accentColor,
  onOpen,
}: {
  name: string;
  countLabel: string;
  sheets: GlassFolderSheet[];
  accentColor?: string;
  onOpen: () => void;
}) {
  const visible = sheets.slice(0, 3);
  const spreadCount = Math.max(1, visible.length);

  return (
    <button
      type="button"
      className="ca-gf"
      onClick={onOpen}
      aria-label={`${name}，${countLabel}`}
    >
      <div className="ca-gf-back" style={accentColor ? { "--gf-accent": accentColor } as CSSProperties : undefined}>
        <span className="ca-gf-tab" aria-hidden="true" />
        <div className="ca-gf-sheets" aria-hidden="true">
          {visible.map((sheet, idx) => {
            const offset = idx - (spreadCount - 1) / 2;
            return (
              <div
                key={sheet.id}
                className="ca-gf-sheet"
                style={
                  {
                    "--gf-i": idx,
                    "--gf-offset": offset,
                    background: sheet.tint ?? undefined,
                  } as CSSProperties
                }
              >
                <span className="ca-gf-sheet-title">{sheet.title}</span>
                {sheet.meta && <span className="ca-gf-sheet-meta">{sheet.meta}</span>}
              </div>
            );
          })}
        </div>
        <div className="ca-gf-pocket">
          <span className="ca-gf-name">{name}</span>
          <span className="ca-gf-count">{countLabel}</span>
        </div>
      </div>
    </button>
  );
}
