import { ArrowLeft, Headphones, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { isMotionReduced } from "@/lib/marginMotion";
import { formatMs } from "@/lib/time";
import { findActiveSegmentIndex } from "@/lib/transcript";

/**
 * 沉浸聆听模式（复刻 jiuyang5354/bilibili-margin music-mode.ts / music-mode.css）。
 * - 从工作台悬浮菜单进入，按 Esc 或「返回普通工作台」退出
 * - 左侧展示课程封面卡片与 24 柱播放状态装饰律动条（减动效时静止）
 * - 右侧展示同步字幕 / 文稿流，点击任意一句即可跳转到对应时间点
 */

export interface ListeningLine {
  id: string;
  start_ms: number;
  end_ms: number;
  text: string;
}

const BAR_COUNT = 24;

export function ListeningModeOverlay({
  open,
  title,
  courseName,
  currentMs,
  playing,
  lines,
  loading = false,
  loadError = false,
  onTogglePlay,
  onSeekMs,
  onClose,
}: {
  open: boolean;
  title: string;
  courseName?: string | null;
  currentMs: number;
  playing?: boolean;
  lines: ListeningLine[];
  loading?: boolean;
  loadError?: boolean;
  onTogglePlay?: () => void;
  onSeekMs: (ms: number) => void;
  onClose: () => void;
}) {
  const [reduced, setReduced] = useState(() => isMotionReduced());

  useEffect(() => {
    if (!open) return;
    setReduced(isMotionReduced());
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const activeIdx = findActiveSegmentIndex(lines, currentMs);
  const activeLine = useRef<HTMLButtonElement>(null);
  const activeId = lines[activeIdx]?.id;
  useEffect(() => {
    if (open && activeId !== undefined) {
      activeLine.current?.scrollIntoView?.({ block: "nearest", behavior: "auto" });
    }
  }, [open, activeId]);

  if (!open) return null;

  return (
    <div
      className="ca-listen"
      role="dialog"
      aria-modal="true"
      aria-label="沉浸聆听模式"
      data-playing={playing && !reduced ? "true" : "false"}
    >
      <div className="ca-listen-bg" aria-hidden="true" />
      <header className="ca-listen-head">
        <div className="ca-listen-brand">
          <Headphones className="h-5 w-5" />
          <span>聆听模式</span>
          <small>LISTENING</small>
        </div>
        <button
          type="button"
          className="ca-listen-back"
          onClick={onClose}
        >
          <ArrowLeft className="h-4 w-4" />
          <span>返回普通工作台</span>
        </button>
      </header>

      <div className="ca-listen-body">
        <div className="ca-listen-left">
          <div className="ca-listen-cover">
            <span className="ca-listen-course">{courseName || "CoursePilot"}</span>
            <h2 className="ca-listen-title">{title}</h2>
            <div className="ca-listen-bars" aria-hidden="true">
              {Array.from({ length: BAR_COUNT }, (_, i) => (
                <i
                  key={i}
                  style={
                    {
                      "--b-delay": `${(i % 8) * 90}ms`,
                      "--b-scale": `${0.35 + ((i * 37) % 65) / 100}`,
                    } as CSSProperties
                  }
                />
              ))}
            </div>
          </div>

          <div className="ca-listen-controls">
            {onTogglePlay && (
              <button
                type="button"
                className="ca-listen-play"
                onClick={onTogglePlay}
                aria-label={playing ? "暂停" : "播放"}
              >
                {playing ? (
                  <Pause className="h-5 w-5" />
                ) : (
                  <Play className="h-5 w-5" />
                )}
              </button>
            )}
            <span className="ca-listen-time">{formatMs(currentMs)}</span>
          </div>
        </div>

        <div className="ca-listen-lyrics" role="list" aria-label="同步文稿">
          {loadError && lines.length === 0 ? (
            <div className="ca-listen-empty" role="alert">文稿加载失败，请返回工作台重试。</div>
          ) : loading && lines.length === 0 ? (
            <div className="ca-listen-empty" role="status">正在加载课程文稿…</div>
          ) : lines.length === 0 ? (
            <div className="ca-listen-empty">
              暂无字幕文稿，可在工作台生成字幕后进入沉浸精听。
            </div>
          ) : (
            lines.map((line, i) => {
              const isCurrent = i === activeIdx;
              return (
                <button
                  key={line.id}
                  ref={isCurrent ? activeLine : undefined}
                  aria-current={isCurrent ? "true" : undefined}
                  type="button"
                  role="listitem"
                  className={`ca-listen-line${isCurrent ? " is-now" : ""}`}
                  onClick={() => onSeekMs(line.start_ms)}
                >
                  <span className="ca-listen-ts">{formatMs(line.start_ms)}</span>
                  <span className="ca-listen-txt">{line.text}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
