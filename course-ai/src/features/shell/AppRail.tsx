import {
  ClipboardList,
  LayoutDashboard,
  Library,
  MessageSquareText,
  Moon,
  PanelLeftOpen,
  Search,
  Settings,
  Sun,
  Trash2,
} from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAssistantUi } from "@/stores/assistant";
import { toggleThemeFrom, type ShellNav } from "./shellNav";
import { BackgroundTasksButton } from "./BackgroundTasks";
import { FocusTimerButton } from "./FocusTimer";

/**
 * 侧栏收起时的细 rail：结合 MARGIN Expandable Tabs 滑动指示片（.ca-rail-thumb），
 * 悬停图标时滑块以弹簧曲线跟随预览，不挤压布局；顶部集成 ⌘K 命令面板入口。
 */
export function AppRail({
  nav,
  onExpandSidebar,
  onOpenCommandPalette,
}: {
  nav: ShellNav;
  onExpandSidebar: () => void;
  onOpenCommandPalette?: () => void;
}) {
  const assistantUnread = useAssistantUi((state) => state.unread);
  const { t } = useTranslation();
  const navRef = useRef<HTMLElement>(null);
  const [thumbY, setThumbY] = useState<number | null>(null);

  const moveThumbTo = useCallback((el: HTMLElement | null) => {
    const navEl = navRef.current;
    if (!navEl || !el) {
      setThumbY(null);
      return;
    }
    setThumbY(el.offsetTop);
  }, []);

  return (
    <nav
      ref={navRef}
      className="ca-rail"
      aria-label={t("nav.toolbar")}
      onPointerLeave={() => setThumbY(null)}
    >
      <span
        className="ca-rail-thumb"
        aria-hidden="true"
        data-on={thumbY !== null ? "true" : "false"}
        style={thumbY !== null ? { transform: `translateY(${thumbY}px)` } : undefined}
      />
      <button
        className="rail-btn"
        data-tip={t("nav.expandSidebar")}
        aria-label={t("nav.expandSidebar")}
        onPointerEnter={(e) => moveThumbTo(e.currentTarget)}
        onClick={onExpandSidebar}
      >
        <PanelLeftOpen className="h-[18px] w-[18px]" />
      </button>
      {onOpenCommandPalette && (
        <button
          className="rail-btn"
          data-tip="快捷命令 (⌘K)"
          aria-label="打开快捷命令面板"
          onPointerEnter={(e) => moveThumbTo(e.currentTarget)}
          onClick={onOpenCommandPalette}
        >
          <Search className="h-[18px] w-[18px]" />
        </button>
      )}
      <div className="rail-divider" aria-hidden="true" />
      <button
        className={`rail-btn ${nav.libraryHomeActive ? "active" : ""}`}
        data-tip={t("nav.libraryHome")}
        aria-label={t("nav.libraryHome")}
        onPointerEnter={(e) => moveThumbTo(e.currentTarget)}
        onClick={nav.onGoLibraryHome}
      >
        <Library className="h-[18px] w-[18px]" />
      </button>
      <button
        className={`rail-btn ${nav.dashboardOpen ? "active" : ""}`}
        data-tip={t("nav.dashboard")}
        aria-label={t("nav.dashboard")}
        onPointerEnter={(e) => moveThumbTo(e.currentTarget)}
        onClick={nav.onOpenDashboard}
      >
        <LayoutDashboard className="h-[18px] w-[18px]" />
      </button>
      {nav.view === "library" && (
        <button
          className={`rail-btn ${nav.queueOpen ? "active" : ""}`}
          data-tip={t("nav.queue")}
          aria-label={t("nav.queue")}
          onPointerEnter={(e) => moveThumbTo(e.currentTarget)}
          onClick={nav.onToggleQueue}
        >
          <ClipboardList className="h-[18px] w-[18px]" />
          {nav.queueCount > 0 && <span className="rail-badge">{nav.queueCount}</span>}
        </button>
      )}
      <button
        className={`rail-btn ${nav.assistantActive ? "active" : ""}`}
        data-tip={t("assistant.toggleAssistant")}
        data-tour="assistant"
        aria-label={t("assistant.toggleAssistant")}
        onPointerEnter={(e) => moveThumbTo(e.currentTarget)}
        onClick={nav.onToggleAssistant}
      >
        <MessageSquareText className="h-[18px] w-[18px]" />
        {assistantUnread && !nav.assistantActive && (
          <span className="rail-dot" aria-hidden="true" />
        )}
      </button>
      <FocusTimerButton variant="rail" />
      <BackgroundTasksButton variant="rail" onOpenTask={nav.onOpenTask} />
      <div className="rail-sp" />
      <div className="rail-divider" aria-hidden="true" />
      <button
        className="rail-btn"
        data-tip={nav.themeToggleLabel}
        aria-label={nav.themeToggleLabel}
        onPointerEnter={(e) => moveThumbTo(e.currentTarget)}
        onClick={(event) => toggleThemeFrom(event, nav.onToggleTheme)}
      >
        {nav.theme === "light" ? (
          <Moon className="h-[18px] w-[18px]" />
        ) : (
          <Sun className="h-[18px] w-[18px]" />
        )}
      </button>
      <button
        className={`rail-btn ${nav.recycleOpen ? "active" : ""}`}
        data-tip={t("nav.recycleBin")}
        aria-label={t("nav.recycleBin")}
        onPointerEnter={(e) => moveThumbTo(e.currentTarget)}
        onClick={nav.onOpenRecycleBin}
      >
        <Trash2 className="h-[18px] w-[18px]" />
      </button>
      <button
        className={`rail-btn ${nav.settingsOpen ? "active" : ""}`}
        data-tip={t("nav.settings")}
        data-tour="settings"
        aria-label={t("nav.settings")}
        onPointerEnter={(e) => moveThumbTo(e.currentTarget)}
        onClick={nav.onOpenSettings}
      >
        <Settings className="h-[18px] w-[18px]" />
      </button>
    </nav>
  );
}
