import { forwardRef, useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Bell,
  BookOpen,
  CheckCircle2,
  CircleAlert,
  FolderOpen,
  HelpCircle,
  Moon,
  Search,
  Sun,
} from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { appNavItems } from "@/components/layout/sidebar";
import { api } from "@/lib/api";
import { formatInvokeError } from "@/lib/invoke-error";
import { useThemeValue, type Theme } from "@/hooks/use-theme";
import { useToast } from "@/hooks/use-toast";
import { isMacPlatform } from "@/lib/platform";
import { cn } from "@/lib/utils";
import type { Route } from "@/types/navigation";

interface SiteHeaderProps {
  title: string;
  activeRoute: Route;
  onNavigate: (route: Route) => void;
  onThemeChange: (theme: Theme) => void;
}

export function SiteHeader({ title, activeRoute, onNavigate, onThemeChange }: SiteHeaderProps) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const resolvedTheme = useThemeValue();
  const reserveMacWindowControls = isMacPlatform();
  const [commandOpen, setCommandOpen] = useState(false);
  const [query, setQuery] = useState("");

  const commands = useMemo(
    () => [
      ...appNavItems.map((item) => ({
        key: item.route,
        title: t(item.labelKey),
        description: t("header.commandNavigate"),
        action: () => onNavigate(item.route),
      })),
      {
        key: "codex-home",
        title: t("header.openCodexHome"),
        description: t("header.openCodexHomeDesc"),
        action: () => openSnapshotPath("codexHome", t("header.openCodexHome")),
      },
      {
        key: "accounts",
        title: t("header.openAccountsFolder"),
        description: t("header.openAccountsFolderDesc"),
        action: () => openSnapshotPath("accountsPath", t("header.openAccountsFolder")),
      },
      {
        key: "codex",
        title: t("header.openCodex"),
        description: t("header.openCodexDesc"),
        action: () => launchCodexWithFeedback(t, toast),
      },
    ],
    [onNavigate, t, toast],
  );

  const filteredCommands = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return commands;
    return commands.filter((item) =>
      `${item.title} ${item.description} ${item.key}`.toLowerCase().includes(needle),
    );
  }, [commands, query]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const runCommand = (action: () => void) => {
    action();
    setCommandOpen(false);
    setQuery("");
  };

  function openSnapshotPath(pathKey: "codexHome" | "accountsPath", label: string) {
    void api
      .loadSnapshot(true)
      .then((snapshot) => api.openPath(snapshot.data.status.paths[pathKey]))
      .catch((error) => {
        toast({
          title: t("header.openPathFailed", { label }),
          description: formatInvokeError(error, t("header.openPathFailedDesc")),
          variant: "destructive",
        });
      });
  }

  return (
    <header
      className={cn(
        "flex h-[52px] shrink-0 items-center gap-3.5 border-b border-border bg-background px-[22px]",
        reserveMacWindowControls && "pl-[88px] md:pl-[22px]",
      )}
    >
      <SidebarTrigger
        className="-ml-1 h-8 w-8 rounded-[9px] border border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground"
        data-tauri-no-drag
      />
      <button
        type="button"
        aria-label={t("header.searchAria", { title })}
        onClick={() => setCommandOpen(true)}
        className="flex min-w-0 max-w-[360px] flex-1 items-center gap-2 rounded-[9px] border border-border bg-card px-2.5 py-1.5 text-[12.5px] text-muted-foreground"
        data-tauri-no-drag
      >
        <Search className="h-3.5 w-3.5" />
        <span className="truncate">{t("header.searchPlaceholder")}</span>
        <span className="ml-auto hidden rounded-[5px] border border-border px-1.5 py-px font-mono text-[10.5px] text-muted-foreground/75 sm:inline">
          ⌘K
        </span>
      </button>
      <div className="ml-auto flex items-center gap-2">
        <NotificationsMenu onNavigate={onNavigate} />
        <HelpMenu onNavigate={onNavigate} />
        <IconTopButton
          label={resolvedTheme === "dark" ? t("header.switchLight") : t("header.switchDark")}
          onClick={() => onThemeChange(resolvedTheme === "dark" ? "light" : "dark")}
        >
          {resolvedTheme === "dark" ? (
            <Moon className="h-[15px] w-[15px]" />
          ) : (
            <Sun className="h-[15px] w-[15px]" />
          )}
        </IconTopButton>
      </div>
      <Dialog open={commandOpen} onOpenChange={setCommandOpen}>
        <DialogContent className="max-w-[520px] p-0">
          <DialogHeader className="px-5 pt-5">
            <DialogTitle>{t("header.commandTitle")}</DialogTitle>
            <DialogDescription>{t("header.commandDesc")}</DialogDescription>
          </DialogHeader>
          <div className="border-y border-border px-5 py-3">
            <div className="flex items-center gap-2 rounded-[10px] border border-border bg-background px-3 py-2">
              <Search className="h-4 w-4 text-muted-foreground" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                autoFocus
                placeholder={t("header.commandInputPlaceholder")}
                className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
            </div>
          </div>
          <div className="max-h-[360px] overflow-y-auto p-2">
            {filteredCommands.length === 0 ? (
              <div className="px-3 py-8 text-center text-sm text-muted-foreground">
                {t("header.commandEmpty")}
              </div>
            ) : (
              filteredCommands.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => runCommand(item.action)}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-[10px] px-3 py-2.5 text-left transition-colors hover:bg-accent",
                    item.key === activeRoute && "bg-accent/70",
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-medium">{item.title}</span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                      {item.description}
                    </span>
                  </span>
                  {item.key === activeRoute && (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-jade" />
                  )}
                </button>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </header>
  );
}

function NotificationsMenu({ onNavigate }: { onNavigate: (route: Route) => void }) {
  const { t } = useTranslation();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconTopButton label={t("header.notifications")}>
          <Bell className="h-[15px] w-[15px]" />
        </IconTopButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel>{t("header.notifications")}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <div className="space-y-2 px-2 py-2">
          <NoticeRow
            tone="ok"
            title={t("header.noticeLocalReady")}
            description={t("header.noticeLocalReadyDesc")}
          />
          <NoticeRow
            tone="warn"
            title={t("header.noticeManualGates")}
            description={t("header.noticeManualGatesDesc")}
          />
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => onNavigate("maintenance")}>
          <CircleAlert className="h-4 w-4" />
          {t("header.openMaintenance")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function HelpMenu({ onNavigate }: { onNavigate: (route: Route) => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const openDoc = (doc: "validation-guide" | "release-notes") => {
    void api.openBundledDoc(doc).catch(() => {
      toast({
        title: t("header.docOpenFailed"),
        description: t("header.docOpenFailedDesc"),
        variant: "destructive",
      });
    });
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconTopButton label={t("header.help")}>
          <HelpCircle className="h-[15px] w-[15px]" />
        </IconTopButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel>{t("header.help")}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => onNavigate("maintenance")}>
          <CheckCircle2 className="h-4 w-4" />
          {t("header.openAlignmentCheck")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => openDoc("validation-guide")}>
          <BookOpen className="h-4 w-4" />
          {t("header.openValidationGuide")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => openDoc("release-notes")}>
          <BookOpen className="h-4 w-4" />
          {t("header.openReleaseNotes")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => launchCodexWithFeedback(t, toast)}>
          <FolderOpen className="h-4 w-4" />
          {t("header.openCodex")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function launchCodexWithFeedback(
  t: ReturnType<typeof useTranslation>["t"],
  toast: ReturnType<typeof useToast>["toast"],
) {
  void api.launchCodex().catch(() => {
    toast({
      title: t("header.codexOpenFailed"),
      description: t("header.codexOpenFailedDesc"),
      variant: "destructive",
    });
  });
}

function NoticeRow({
  tone,
  title,
  description,
}: {
  tone: "ok" | "warn";
  title: string;
  description: string;
}) {
  return (
    <div className="flex items-start gap-2 rounded-[8px] border border-border bg-card px-2.5 py-2">
      <span
        className={cn(
          "mt-1 h-2 w-2 shrink-0 rounded-[3px]",
          tone === "ok" ? "bg-jade" : "bg-gold",
        )}
      />
      <span className="min-w-0">
        <span className="block text-[12.5px] font-medium">{title}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
          {description}
        </span>
      </span>
    </div>
  );
}

const IconTopButton = forwardRef<HTMLButtonElement, {
  label: string;
  onClick?: () => void;
  children: ReactNode;
}>(function IconTopButton({
  label,
  onClick,
  children,
}, ref) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "grid h-8 w-8 place-items-center rounded-[9px] border border-border bg-card text-muted-foreground transition-colors",
        "hover:bg-accent hover:text-foreground",
      )}
      data-tauri-no-drag
    >
      {children}
    </button>
  );
});
