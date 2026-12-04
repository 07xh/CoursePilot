import { useState, type CSSProperties } from "react";
import type { HeatCell } from "@/lib/studyStats";

/**
 * 足迹玻璃透镜热力图卡片（复刻 jiuyang5354/bilibili-margin 05-footprint.css）。
 * 采用 21st「Glass Calendar」折射玻璃质感与 5 级强度方格，悬停展示单日学习详情。
 */

export function FootprintGlassCard({
  streakDays,
  totalMinutes,
  activeDays,
  cells,
}: {
  streakDays: number;
  totalMinutes: number;
  activeDays: number;
  cells: HeatCell[];
}) {
  const [hovered, setHovered] = useState<HeatCell | null>(null);

  return (
    <section className="ca-fp-card" aria-label="学习足迹玻璃热力图">
      <div className="ca-fp-side">
        <div className="ca-fp-eyebrow">FOOTPRINT · 学习足迹</div>
        <h3 className="ca-fp-head">连续学习 {streakDays} 天</h3>
        <div className="ca-fp-stats">
          <div className="ca-fp-stat">
            <b>{totalMinutes}m</b>
            <small>累计专注</small>
          </div>
          <div className="ca-fp-stat">
            <b>{activeDays}</b>
            <small>活跃天数</small>
          </div>
        </div>
        <div className="ca-fp-hover-info">
          {hovered
            ? `${hovered.day} · 学习 ${Math.round(hovered.ms / 60_000)} 分钟`
            : "悬停右侧方格查看单日学习记录"}
        </div>
      </div>

      <div className="ca-fp-main">
        <div className="ca-fp-cells">
          {cells.map((cell, idx) =>
            cell ? (
              <button
                key={cell.day}
                type="button"
                className={`ca-fp-cell${cell.level >= 3 ? " ca-fp-glass-day" : ""}`}
                data-level={cell.level}
                style={{ "--fp-l": cell.level } as CSSProperties}
                aria-label={`${cell.day}：${Math.round(cell.ms / 60_000)} 分钟`}
                onPointerEnter={() => setHovered(cell)}
                onFocus={() => setHovered(cell)}
                onPointerLeave={() => setHovered(null)}
              />
            ) : (
              <span
                key={`empty-${idx}`}
                className="ca-fp-cell"
                data-level={0}
                aria-hidden="true"
                style={{ opacity: 0.2, pointerEvents: "none" }}
              />
            ),
          )}
        </div>
        <div className="ca-fp-foot">
          <span>少</span>
          <div className="ca-fp-legend">
            {[0, 1, 2, 3, 4].map((lv) => (
              <span key={lv} className="ca-fp-cell" data-level={lv} />
            ))}
          </div>
          <span>多</span>
        </div>
      </div>
    </section>
  );
}
