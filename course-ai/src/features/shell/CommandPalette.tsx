import {
  BookOpen,
  ClipboardList,
  Command,
  LayoutDashboard,
  MessageSquareText,
  Moon,
  PanelLeft,
  Play,
  Search,
  Settings,
  Sparkles,
  Sun,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Course, Video } from "@/lib/types";
import { displayTitle } from "@/lib/videoTitle";
import { cycleGlassMode, readGlassMode, type GlassMode } from "@/lib/marginMotion";

/**
 * Raycast 风格两栏命令面板（移植自 jiuyang5354/bilibili-margin command-palette.ts）。
 * - 快捷键：Ctrl/⌘ + K 或在非输入态按 `/` 唤出
 * - 左栏：课程与视频实时检索（命中高亮）
 * - 右栏：常用快捷命令（按使用频次自动前置）
 * - 键盘：↑↓ 切换、Tab 切换左右栏、Enter 执行、Esc 关闭
 */

type FilterTab = "all" | "courses" | "videos" | "commands";
type Column = "left" | "right";

interface PaletteItem {
  id: string;
  kind: "course" | "video" | "command";
  title: string;
  subtitle?: string;
  icon: ReactNode;
  shortcut?: string;
  run: () => void;
}

const USAGE_KEY = "course-ai-cp-usage";

function readUsage(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(USAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function bumpUsage(id: string): void {
  try {
    const map = readUsage();
    map[id] = (map[id] ?? 0) + 1;
    window.localStorage.setItem(USAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

function highlightMatch(text: string, query: string): ReactNode {
  const q = query.trim();
  if (!q) return text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark>{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  );
}

const GLASS_LABEL: Record<GlassMode, string> = {
  liquid: "液态玻璃",
  frosted: "磨砂玻璃",
  flat: "极简平面",
};

export function CommandPalette({
  open,
  onClose,
  courses,
  videos,
  theme,
  onSelectCourse,
  onOpenVideo,
  onToggleTheme,
  onToggleSidebar,
  onOpenDashboard,
  onToggleQueue,
  onToggleAssistant,
  onOpenSettings,
  onOpenRecycleBin,
}: {
  open: boolean;
  onClose: () => void;
  courses: Course[];
  videos: Video[];
  theme: "light" | "dark";
  onSelectCourse: (courseId: string) => void;
  onOpenVideo: (videoId: string) => void;
  onToggleTheme: () => void;
  onToggleSidebar: () => void;
  onOpenDashboard: () => void;
  onToggleQueue: () => void;
  onToggleAssistant: () => void;
  onOpenSettings: () => void;
  onOpenRecycleBin: () => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterTab>("all");
  const [activeCol, setActiveCol] = useState<Column>("left");
  const [leftIdx, setLeftIdx] = useState(0);
  const [rightIdx, setRightIdx] = useState(0);
  const [glassMode, setGlassMode] = useState<GlassMode>(() => readGlassMode());
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setFilter("all");
    setActiveCol("left");
    setLeftIdx(0);
    setRightIdx(0);
    setGlassMode(readGlassMode());
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  const commands = useMemo<PaletteItem[]>(() => {
    const usage = readUsage();
    const list: PaletteItem[] = [
      {
        id: "cmd-theme",
        kind: "command",
        title: theme === "light" ? "切换为暗色黑板主题" : "切换为浅色暖纸主题",
        subtitle: "外观",
        icon: theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />,
        run: () => {
          onToggleTheme();
          onClose();
        },
      },
      {
        id: "cmd-glass",
        kind: "command",
        title: `切换玻璃材质（当前：${GLASS_LABEL[glassMode]}）`,
        subtitle: "材质",
        icon: <Sparkles className="h-4 w-4" />,
        run: () => {
          const next = cycleGlassMode();
          setGlassMode(next);
        },
      },
      {
        id: "cmd-sidebar",
        kind: "command",
        title: "折叠 / 展开左侧导航栏",
        subtitle: "布局",
        icon: <PanelLeft className="h-4 w-4" />,
        run: () => {
          onToggleSidebar();
          onClose();
        },
      },
      {
        id: "cmd-assistant",
        kind: "command",
        title: "打开 / 收起 AI 学习助手",
        subtitle: "助手",
        icon: <MessageSquareText className="h-4 w-4" />,
        run: () => {
          onToggleAssistant();
          onClose();
        },
      },
      {
        id: "cmd-dashboard",
        kind: "command",
        title: "前往学习面板与复习进度",
        subtitle: "导航",
        icon: <LayoutDashboard className="h-4 w-4" />,
        run: () => {
          onOpenDashboard();
          onClose();
        },
      },
      {
        id: "cmd-queue",
        kind: "command",
        title: "查看转录与处理队列",
        subtitle: "导航",
        icon: <ClipboardList className="h-4 w-4" />,
        run: () => {
          onToggleQueue();
          onClose();
        },
      },
      {
        id: "cmd-settings",
        kind: "command",
        title: "打开应用设置",
        subtitle: "系统",
        icon: <Settings className="h-4 w-4" />,
        run: () => {
          onOpenSettings();
          onClose();
        },
      },
      {
        id: "cmd-recycle",
        kind: "command",
        title: "打开回收站",
        subtitle: "系统",
        icon: <Trash2 className="h-4 w-4" />,
        run: () => {
          onOpenRecycleBin();
          onClose();
        },
      },
    ];
    return list.sort((a, b) => (usage[b.id] ?? 0) - (usage[a.id] ?? 0));
  }, [
    theme,
    glassMode,
    onToggleTheme,
    onToggleSidebar,
    onToggleAssistant,
    onOpenDashboard,
    onToggleQueue,
    onOpenSettings,
    onOpenRecycleBin,
    onClose,
  ]);

  const { leftItems, rightItems } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = (text: string) => !q || text.toLowerCase().includes(q);

    const courseItems: PaletteItem[] =
      filter === "all" || filter === "courses"
        ? courses
            .filter((c) => matches(c.name))
            .slice(0, 12)
            .map((course) => ({
              id: `course-${course.id}`,
              kind: "course",
              title: course.name,
              subtitle: "课程",
              icon: <BookOpen className="h-4 w-4" />,
              run: () => {
                onSelectCourse(course.id);
                onClose();
              },
            }))
        : [];

    const videoItems: PaletteItem[] =
      filter === "all" || filter === "videos"
        ? videos
            .filter((v) => matches(displayTitle(v.title)))
            .slice(0, 16)
            .map((video) => ({
              id: `video-${video.id}`,
              kind: "video",
              title: displayTitle(video.title),
              subtitle: "视频",
              icon: <Play className="h-4 w-4" />,
              run: () => {
                onOpenVideo(video.id);
                onClose();
              },
            }))
        : [];

    const filteredCommands = commands.filter(
      (cmd) => matches(cmd.title) || (cmd.subtitle && matches(cmd.subtitle)),
    );

    if (filter === "commands") {
      return { leftItems: filteredCommands, rightItems: filteredCommands };
    }
    return {
      leftItems: [...courseItems, ...videoItems],
      rightItems: filteredCommands,
    };
  }, [query, filter, courses, videos, commands, onSelectCourse, onOpenVideo, onClose]);

  useEffect(() => {
    setLeftIdx(0);
    setRightIdx(0);
  }, [query, filter]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "Tab") {
        e.preventDefault();
        setActiveCol((c) => (c === "left" ? "right" : "left"));
        return;
      }
      const list = activeCol === "left" ? leftItems : rightItems;
      const idx = activeCol === "left" ? leftIdx : rightIdx;
      const setIdx = activeCol === "left" ? setLeftIdx : setRightIdx;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (list.length > 0) setIdx((idx + 1) % list.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (list.length > 0) setIdx((idx - 1 + list.length) % list.length);
      } else if (e.key === "Enter") {
        e.preventDefault();
        const chosen = list[idx];
        if (chosen) {
          if (chosen.kind === "command") bumpUsage(chosen.id);
          chosen.run();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, activeCol, leftItems, rightItems, leftIdx, rightIdx, onClose]);

  if (!open) return null;

  const chips: { key: FilterTab; label: string }[] = [
    { key: "all", label: "全部" },
    { key: "courses", label: "课程" },
    { key: "videos", label: "视频" },
    { key: "commands", label: "命令" },
  ];

  return (
    <div
      className="ca-cp"
      role="dialog"
      aria-modal="true"
      aria-label="快捷命令面板"
    >
      <div className="ca-cp-scrim" onClick={onClose} />
      <div className="ca-cp-panel">
        <div className="ca-cp-input-row">
          <Search className="h-[18px] w-[18px] flex-none" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索课程、视频或输入快捷命令…"
            aria-label="搜索课程、视频或命令"
          />
          <kbd>ESC</kbd>
        </div>

        <div className="ca-cp-chips" role="tablist" aria-label="过滤分类">
          {chips.map((c) => (
            <button
              key={c.key}
              type="button"
              role="tab"
              aria-selected={filter === c.key}
              className="ca-cp-chip"
              onClick={() => setFilter(c.key)}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="ca-cp-body">
          <div className="ca-cp-list" role="listbox" aria-label="课程与视频">
            <div className="ca-cp-group-title">
              <span>{filter === "commands" ? "快捷命令" : "课程与视频"}</span>
              <span>{leftItems.length}</span>
            </div>
            {leftItems.length === 0 ? (
              <div className="ca-cp-empty">
                <Command className="h-5 w-5 opacity-50" />
                <span>没有匹配的内容，试试按 Tab 切换右侧命令</span>
              </div>
            ) : (
              leftItems.map((item, i) => (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={activeCol === "left" && leftIdx === i}
                  className="ca-cp-item"
                  onMouseEnter={() => {
                    setActiveCol("left");
                    setLeftIdx(i);
                  }}
                  onClick={() => {
                    if (item.kind === "command") bumpUsage(item.id);
                    item.run();
                  }}
                >
                  <span className="ca-cp-ic">{item.icon}</span>
                  <span className="ca-cp-title">{highlightMatch(item.title, query)}</span>
                  {item.subtitle && <span className="ca-cp-sub">{item.subtitle}</span>}
                </button>
              ))
            )}
          </div>

          <div className="ca-cp-side" role="listbox" aria-label="快捷命令">
            <div className="ca-cp-group-title">
              <span>常用命令</span>
              <span>{rightItems.length}</span>
            </div>
            {rightItems.map((item, i) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={activeCol === "right" && rightIdx === i}
                className="ca-cp-item"
                onMouseEnter={() => {
                  setActiveCol("right");
                  setRightIdx(i);
                }}
                onClick={() => {
                  bumpUsage(item.id);
                  item.run();
                }}
              >
                <span className="ca-cp-ic">{item.icon}</span>
                <span className="ca-cp-title">{highlightMatch(item.title, query)}</span>
                {item.subtitle && <span className="ca-cp-sub">{item.subtitle}</span>}
              </button>
            ))}
          </div>
        </div>

        <div className="ca-cp-foot">
          <div className="ca-cp-hints">
            <span className="ca-cp-hint">
              <kbd>↑</kbd>
              <kbd>↓</kbd> 选择
            </span>
            <span className="ca-cp-hint">
              <kbd>Tab</kbd> 切栏
            </span>
            <span className="ca-cp-hint">
              <kbd>↵</kbd> 执行
            </span>
          </div>
          <span>MARGIN Command</span>
        </div>
      </div>
    </div>
  );
}
