import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { ClipboardList, LayoutDashboard, Library, Settings } from "lucide-react";
import { useLiquidGlass } from "@/lib/liquidGlass";

export type CompactTab = "courses" | "study" | "queue" | "settings";

const TABS: { key: CompactTab; i18nKey: string; Icon: typeof Library }[] = [
  { key: "courses", i18nKey: "bottomTab.courses", Icon: Library },
  { key: "study", i18nKey: "bottomTab.study", Icon: LayoutDashboard },
  { key: "queue", i18nKey: "bottomTab.queue", Icon: ClipboardList },
  { key: "settings", i18nKey: "bottomTab.settings", Icon: Settings },
];

/** 窄屏(compact/medium)常驻底部主导航：融入 MARGIN 液态玻璃质感与弹簧选中胶囊。 */
export function BottomTabBar({
  active,
  queueCount = 0,
  onSelect,
}: {
  active: CompactTab;
  queueCount?: number;
  onSelect: (tab: CompactTab) => void;
}) {
  const { t } = useTranslation();
  const navRef = useRef<HTMLElement>(null);
  useLiquidGlass(navRef, { blur: 12, strength: 14, saturation: "160%" });

  return (
    <nav ref={navRef} className="ca-bottom-tab" aria-label={t("nav.mainNav")}>
      {TABS.map(({ key, i18nKey, Icon }) => {
        const label = t(i18nKey);
        const isActive = key === active;
        return (
          <button
            key={key}
            type="button"
            aria-label={label}
            data-tour={key === "settings" ? "settings" : undefined}
            aria-current={isActive ? "page" : undefined}
            className={`ca-bottom-tab-btn ${isActive ? "on" : ""}`}
            onClick={() => onSelect(key)}
          >
            <span className="ca-bottom-tab-pill" aria-hidden="true" />
            <span className="relative z-[1] inline-flex">
              <Icon className="h-[22px] w-[22px]" />
              {key === "queue" && queueCount > 0 && (
                <span className="ca-bottom-tab-badge">{queueCount}</span>
              )}
            </span>
            <span className="ca-bottom-tab-label relative z-[1]">{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
