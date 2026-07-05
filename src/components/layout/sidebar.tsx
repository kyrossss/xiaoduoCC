import { useTranslation } from "react-i18next";
import {
  LayoutDashboard,
  UserRound,
  MessagesSquare,
  FileCode2,
  Server,
  Sparkles,
  Wrench,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { imageAssets } from "@/lib/image-assets";
import type { Route } from "@/types/navigation";
import { SafeImage } from "@/components/ui/safe-image";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

export const appNavItems: {
  route: Route;
  icon: LucideIcon;
  labelKey: string;
}[] = [
  { route: "overview", icon: LayoutDashboard, labelKey: "nav.overview" },
  { route: "accounts", icon: UserRound, labelKey: "nav.accounts" },
  { route: "sessions", icon: MessagesSquare, labelKey: "nav.sessions" },
  { route: "customInstructions", icon: FileCode2, labelKey: "nav.customInstructions" },
  { route: "mcp", icon: Server, labelKey: "nav.mcp" },
  { route: "skills", icon: Sparkles, labelKey: "nav.skills" },
  { route: "maintenance", icon: Wrench, labelKey: "nav.maintenance" },
  { route: "settings", icon: SlidersHorizontal, labelKey: "nav.settings" },
];

const hiddenNavRoutes = new Set<Route>([]);

export const SIDEBAR_EXPANDED_WIDTH_PX = 232;
export const SIDEBAR_COLLAPSED_WIDTH_PX = 64;

const navButtonClassName =
  "group-data-[state=expanded]:!h-9 group-data-[state=expanded]:!rounded-[10px] group-data-[state=expanded]:!px-2.5 group-data-[state=expanded]:!py-2 group-data-[state=expanded]:gap-[11px]";

interface AppSidebarProps {
  activeRoute: Route;
  onNavigate: (route: Route) => void;
}

export function AppSidebar({
  activeRoute,
  onNavigate,
}: AppSidebarProps) {
  const { t } = useTranslation();
  const sections = [
    {
      labelKey: "nav.sectionWorkspace",
      routes: ["overview", "accounts", "sessions", "customInstructions"] satisfies Route[],
    },
    {
      labelKey: "nav.sectionExtensions",
      routes: ["mcp", "skills", "maintenance", "settings"] satisfies Route[],
    },
  ];
  const navByRoute = new Map(appNavItems.map((item) => [item.route, item]));

  return (
    <Sidebar collapsible="icon" variant="sidebar" className="border-r border-sidebar-border bg-sidebar">
      <SidebarHeader className="!gap-0 !px-3.5 !pb-3 !pt-0">
        <div className="h-12 shrink-0" data-tauri-drag-region />
        <div className="hidden justify-center group-data-[collapsible=icon]/sidebar:flex">
          <button
            type="button"
            onClick={() => onNavigate("overview")}
            className="grid h-[34px] w-[34px] place-items-center rounded-[10px] bg-primary font-display text-[15px] font-bold text-primary-foreground shadow-[0_4px_14px_-6px_hsl(var(--primary))]"
            data-tauri-no-drag
            aria-label="小哆CC"
          >
            <SafeImage
              src={imageAssets.appIcon}
              alt={t("app.name")}
              className="h-[26px] w-[26px] rounded-[8px]"
              fallback={<span>哆</span>}
            />
          </button>
        </div>
        <button
          type="button"
          onClick={() => onNavigate("overview")}
          className="group/header flex w-full items-center gap-2.5 rounded-[10px] px-2 py-1.5 text-left transition-colors hover:bg-sidebar-accent group-data-[collapsible=icon]/sidebar:hidden"
          data-tauri-no-drag
        >
          <div className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-[8px] bg-primary font-display text-[13px] font-bold text-primary-foreground shadow-[0_4px_14px_-6px_hsl(var(--primary))]">
            <SafeImage
              src={imageAssets.appIcon}
              alt={t("app.name")}
              className="h-5 w-5 rounded-[6px]"
              fallback={<span>哆</span>}
            />
          </div>
          <div className="flex min-w-0 flex-col leading-tight">
            <span className="truncate font-display text-[16px] font-semibold text-sidebar-foreground">
              小哆CC
            </span>
            <span className="truncate text-[10px] uppercase tracking-[0.14em] text-sidebar-foreground/45">
              Codex Console
            </span>
          </div>
        </button>
      </SidebarHeader>
      <SidebarContent className="gap-0 px-3.5 pt-0">
        {sections.map((section) => (
          <div key={section.labelKey}>
            <SidebarGroupLabel className="h-auto px-2.5 pb-1.5 pt-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-sidebar-foreground/42 group-data-[collapsible=icon]/sidebar:hidden">
              {t(section.labelKey)}
            </SidebarGroupLabel>
            <SidebarMenu>
              {section.routes
                .map((route) => navByRoute.get(route))
                .filter((item): item is (typeof appNavItems)[number] => Boolean(item))
                .filter((item) => !hiddenNavRoutes.has(item.route))
                .map(({ route, icon: Icon, labelKey }) => {
              const isActive = activeRoute === route;
              return (
                <SidebarMenuItem
                  key={route}
                  className={cn(
                    isActive &&
                      "before:absolute before:-left-3.5 before:top-1/2 before:h-[17px] before:w-[3px] before:-translate-y-1/2 before:rounded-r before:bg-primary",
                  )}
                >
                  <SidebarMenuButton
                    isActive={isActive}
                    tooltip={t(labelKey)}
                    className={navButtonClassName}
                    onClick={() => onNavigate(route)}
                  >
                    <Icon
                      strokeWidth={1.75}
                      className={cn(
                        "size-4 shrink-0",
                        isActive
                          ? "text-primary"
                          : "text-sidebar-foreground/80 group-hover/menu-item:text-sidebar-accent-foreground",
                      )}
                    />
                    <span className="truncate">{t(labelKey)}</span>
                    {route === "mcp" && <SidebarMenuBadge className="text-sidebar-foreground/45">M</SidebarMenuBadge>}
                    {route === "skills" && <SidebarMenuBadge className="text-sidebar-foreground/45">S</SidebarMenuBadge>}
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
                })}
            </SidebarMenu>
          </div>
        ))}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border px-3.5 pb-2.5 pt-3">
        <button
          type="button"
          onClick={() => onNavigate("settings")}
          className="flex w-full items-center gap-2.5 rounded-[10px] px-2 py-2 text-left transition-colors hover:bg-sidebar-accent group-data-[collapsible=icon]/sidebar:justify-center group-data-[collapsible=icon]/sidebar:px-0"
          data-tauri-no-drag
        >
          <div className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-[7px] border border-sidebar-border bg-card text-[11px] font-semibold text-sidebar-foreground/80">
            K
          </div>
          <div className="min-w-0 group-data-[collapsible=icon]/sidebar:hidden">
            <div className="truncate text-[12.5px] font-medium text-sidebar-foreground">Kyros</div>
            <div className="truncate text-[10.5px] text-sidebar-foreground/55">
              {t("nav.localWorkspaceStatus")}
            </div>
          </div>
        </button>
      </SidebarFooter>
    </Sidebar>
  );
}
