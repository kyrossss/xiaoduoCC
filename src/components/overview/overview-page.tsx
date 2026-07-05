import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  MessagesSquare,
  Network,
  Plus,
  RefreshCw,
  Route as RouteIcon,
  Settings2,
} from "lucide-react";

import { ApiProxyDialog } from "@/components/runtime/api-proxy-dialog";
import { Button } from "@/components/ui/button";
import { ButtonBusyContent } from "@/components/ui/button-busy-content";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { DonutChart, LineChart, type DonutSegment } from "@/components/ui/svg-charts";
import { toast } from "@/hooks/use-toast";
import { api } from "@/lib/api";
import { formatRelative, formatResetLabel } from "@/lib/format-time";
import { formatInvokeError } from "@/lib/invoke-error";
import { isTauriRuntime } from "@/lib/tauri-runtime";
import { cn } from "@/lib/utils";
import type {
  AccountSummaryPayload,
  ApiReachabilityStatus,
  AutoSwitchRuntimeState,
  QuotaHistoryPoint,
  RecentSessionItem,
  SessionDetailPayload,
} from "@/types";
import type { Route } from "@/types/navigation";

interface OverviewPageProps {
  onNavigate: (route: Route) => void;
}

// Four-way semantic accent system: jade = healthy/primary, cyan = active/info,
// gold = needs-attention, cinnabar = risk/danger, muted = neutral/inactive.
type MetricTone = "ok" | "warn" | "muted" | "accent" | "danger";

const cardClass =
  "rounded-[16px] border border-border bg-card p-4 shadow-[var(--shadow-card)]";

const toneText: Record<MetricTone, string> = {
  ok: "text-jade",
  warn: "text-gold",
  accent: "text-cyan",
  danger: "text-cinnabar",
  muted: "text-muted-foreground",
};

const toneBg: Record<MetricTone, string> = {
  ok: "bg-jade",
  warn: "bg-gold",
  accent: "bg-cyan",
  danger: "bg-cinnabar",
  muted: "bg-muted-foreground/40",
};

const toneBorder: Record<MetricTone, string> = {
  ok: "border-jade/35",
  warn: "border-gold/35",
  accent: "border-cyan/35",
  danger: "border-cinnabar/35",
  muted: "border-border",
};

const chartColor = {
  jade: "hsl(var(--jade))",
  cyan: "hsl(var(--cyan))",
  gold: "hsl(var(--gold))",
  cinnabar: "hsl(var(--cinnabar))",
  muted: "hsl(var(--muted-foreground) / 0.45)",
};

export function OverviewPage({ onNavigate }: OverviewPageProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const runtime = isTauriRuntime();
  const forceEmptyPreview = false;
  const [accountDialogOpen, setAccountDialogOpen] = useState(false);
  const [threadDialogOpen, setThreadDialogOpen] = useState(false);
  const [relayDialogOpen, setRelayDialogOpen] = useState(false);
  const [proxyDialogOpen, setProxyDialogOpen] = useState(false);
  const [previewSessionPath, setPreviewSessionPath] = useState<string | null>(null);

  const snapshotQuery = useQuery({
    queryKey: ["overview", "snapshot"],
    queryFn: () => api.loadSnapshot(true),
    enabled: runtime,
    staleTime: 30_000,
    retry: false,
  });

  const diagnoseQuery = useQuery({
    queryKey: ["overview", "diagnose"],
    queryFn: () => api.diagnose(),
    enabled: runtime,
    staleTime: 60_000,
    retry: false,
  });

  const mcpQuery = useQuery({
    queryKey: ["overview", "mcp-servers"],
    queryFn: () => api.loadMcpServers(),
    enabled: runtime,
    staleTime: 60_000,
    retry: false,
  });

  const skillsQuery = useQuery({
    queryKey: ["overview", "skills"],
    queryFn: () => api.loadInstalledSkills(),
    enabled: runtime,
    staleTime: 60_000,
    retry: false,
  });

  const sessionsQuery = useQuery({
    queryKey: ["overview", "recent-sessions"],
    queryFn: () => api.loadRecentSessions(6),
    enabled: runtime,
    staleTime: 30_000,
    retry: false,
  });

  const usageQuery = useQuery({
    queryKey: ["overview", "usage"],
    queryFn: () => api.loadUsage(),
    enabled: runtime,
    staleTime: 30_000,
    retry: false,
  });

  const accountsQuery = useQuery({
    queryKey: ["overview", "accounts"],
    queryFn: () => api.listAccounts(),
    enabled: runtime,
    staleTime: 30_000,
    retry: false,
  });

  const threadListQuery = useQuery({
    queryKey: ["overview", "thread-window-sessions"],
    queryFn: () => api.loadRecentSessions(12),
    enabled: runtime && threadDialogOpen,
    staleTime: 15_000,
    retry: false,
  });

  const sessionDetailQuery = useQuery({
    queryKey: ["overview", "thread-window-detail", previewSessionPath],
    queryFn: () => api.loadSessionDetail(previewSessionPath ?? ""),
    enabled: runtime && threadDialogOpen && Boolean(previewSessionPath),
    retry: false,
  });

  const customInstructionQuery = useQuery({
    queryKey: ["overview", "custom-instructions-state"],
    queryFn: () => api.loadCustomInstructionState(),
    enabled: runtime,
    staleTime: 30_000,
    retry: false,
  });

  const status = snapshotQuery.data?.data.status;
  const paths = status?.paths ?? diagnoseQuery.data?.data.paths;
  const autoSwitch = status?.autoSwitch;
  const apiStatus = status?.apiConnectivity.usageStatus ?? "unknown";
  const accountCount = diagnoseQuery.data?.data.registryState.accountCount;
  const mcpServers = mcpQuery.data?.data.items ?? [];
  const skills = skillsQuery.data?.data.items ?? [];
  const enabledMcpCount = mcpServers.filter((server) => server.enabled).length;
  const recentSessions = sessionsQuery.data?.data.items ?? [];
  const accountItems = accountsQuery.data?.data.items ?? [];
  const activeAccount = accountItems.find((account) => account.active) ?? null;
  const threadWindowSessions = threadListQuery.data?.data.items ?? recentSessions;
  const selectedSessionDetail = sessionDetailQuery.data?.data ?? null;
  const customInstructionState = customInstructionQuery.data?.data.current ?? null;
  const sessionsTotal = sessionsQuery.data?.data.total ?? 0;
  const sessionsLoading = runtime && sessionsQuery.isLoading && !sessionsQuery.data;
  const usage = usageQuery.data?.data;
  const primaryWindow = usage?.primary ?? null;
  const secondaryWindow = usage?.secondary ?? null;
  const quotaTrend = buildQuotaTrend(usage?.history ?? [], usage?.fetchedAt ?? null);
  const usageLoading = runtime && usageQuery.isLoading && !usageQuery.data;
  const apiConnectivityError =
    apiStatus === "unreachable"
      ? status?.apiConnectivity.usageLastError ?? t("overview.apiChannelUnreachable")
      : null;
  const authExpired =
    isAuthExpiredError(apiConnectivityError) || isAuthExpiredError(usage?.error ?? null);
  const usageUnavailableLabel = authExpired ? t("overview.loginExpired") : t("overview.quotaUnavailable");
  const usageFallbackLabel = usageLoading
    ? t("overview.quotaLoading")
    : usage?.source === "apikey"
      ? t("overview.apiKeyNoWindow")
      : usage && !usage.reachable
        ? usageUnavailableLabel
        : autoSwitch?.enabled
          ? "AUTO SWITCH ON"
          : "AUTO SWITCH OFF";
  const usageSourceLabel =
    usage?.source === "api" ? "API" : usage?.source === "apikey" ? "API Key" : "Local";
  const accountSummary = accountCount == null ? t("overview.localAccount") : t("overview.accountCount", { count: accountCount });
  const isRefreshing =
    snapshotQuery.isFetching ||
    diagnoseQuery.isFetching ||
    mcpQuery.isFetching ||
    skillsQuery.isFetching ||
    sessionsQuery.isFetching ||
    usageQuery.isFetching;
  const isInitialLoading =
    runtime &&
    !snapshotQuery.data &&
    !diagnoseQuery.data &&
    (snapshotQuery.isLoading || diagnoseQuery.isLoading);

  const lastUpdated = status?.lastScanAt ? formatRelative(status.lastScanAt) : t("overview.waitingFirstScan");
  const threshold5h = autoSwitch?.threshold5hPercent ?? 15;
  const thresholdWeekly = autoSwitch?.thresholdWeeklyPercent ?? 10;
  const activeRemainingPercent =
    primaryWindow?.remainingPercent ?? secondaryWindow?.remainingPercent ?? null;
  const authReady = Boolean(paths?.authExists);
  const registryReady = Boolean(paths?.registryExists);
  const sessionsReady = Boolean(paths?.sessionsExists);
  const showEmptyState = forceEmptyPreview || !authReady;
  const backupAccountCount = Math.max((accountCount ?? 1) - 1, 0);
  const backupAccountLabel =
    backupAccountCount > 0 ? t("overview.backupAccountCount", { count: backupAccountCount }) : t("overview.waitingBackupAccount");
  const accountPoolSegments = buildAccountPoolSegments(accountItems, threshold5h, thresholdWeekly, t);
  const autoSwitchServiceState = autoSwitch?.serviceState ?? "unknown";
  const autoSwitchStateLabel = formatAutoSwitchServiceState(autoSwitchServiceState, t);
  const autoSwitchServiceTone = autoSwitchStateTone(autoSwitchServiceState);
  const autoSwitchHeaderLabel = formatAutoSwitchHeaderLabel(
    autoSwitch?.enabled ?? false,
    autoSwitchServiceState,
    t,
  );
  const autoSwitchDescription = formatAutoSwitchDescription(
    autoSwitch?.enabled ?? false,
    autoSwitchServiceState,
    t,
  );
  const proxyMode = status?.api.proxy.mode ?? "direct";
  const proxyMeta =
    proxyMode === "manual" && status?.api.proxy.url
      ? shortenEndpoint(status.api.proxy.url)
      : t("overview.directMode");
  const statusSummary = showEmptyState
    ? t("overview.emptyStatusSummary", {
        path: shortenPath(paths?.codexHome ?? "~/.codex"),
        time: lastUpdated,
      })
    : t("overview.statusSummary", {
        accountSummary,
        authStatus: authReady ? t("overview.authReady") : t("overview.authPending"),
        registryStatus: registryReady ? t("overview.registryReady") : t("overview.registryPending"),
        time: lastUpdated,
      });
  const localError = errorMessage(snapshotQuery.error, t) ?? errorMessage(diagnoseQuery.error, t);
  const apiError = apiConnectivityError;

  const refreshAll = () => {
    void Promise.allSettled([
      snapshotQuery.refetch(),
      diagnoseQuery.refetch(),
      mcpQuery.refetch(),
      skillsQuery.refetch(),
      sessionsQuery.refetch(),
      usageQuery.refetch(),
      accountsQuery.refetch(),
      customInstructionQuery.refetch(),
    ]);
  };

  const refreshOverviewData = async () => {
    await Promise.allSettled([
      snapshotQuery.refetch(),
      diagnoseQuery.refetch(),
      usageQuery.refetch(),
      queryClient.invalidateQueries({ queryKey: ["runtime-state", "display"] }),
      accountsQuery.refetch(),
    ]);
  };

  const importAccountMutation = useMutation({
    mutationFn: () => api.importCurrentAccount(),
    onSuccess: async (res) => {
      await refreshOverviewData();
      toast({
        title: t("overview.accountImportSuccess"),
        description: t("overview.accountImportSuccessDesc", { count: res.data.accountCount }),
        variant: "success",
      });
    },
    onError: (error) => {
      toast({
        title: t("overview.accountImportFailed"),
        description: formatInvokeError(error, t("overview.accountImportFailedDesc")),
        variant: "destructive",
      });
    },
  });

  const rebuildAccountPoolMutation = useMutation({
    mutationFn: () => api.rebuildRegistry(),
    onSuccess: async (res) => {
      await refreshOverviewData();
      toast({
        title: t("overview.accountPoolRebuilt"),
        description: t("overview.accountPoolRebuiltDesc", { count: res.data.accountCount }),
        variant: "success",
      });
    },
    onError: (error) => {
      toast({
        title: t("overview.accountPoolRebuildFailed"),
        description: formatInvokeError(error, t("overview.accountPoolRebuildFailedDesc")),
        variant: "destructive",
      });
    },
  });

  const launchCodexMutation = useMutation({
    mutationFn: () => api.launchCodex(),
    onSuccess: () => {
      toast({
        title: t("overview.codexOpened"),
        description: t("overview.codexOpenedDesc"),
        variant: "success",
      });
    },
    onError: (error) => {
      toast({
        title: t("overview.codexOpenFailed"),
        description: formatInvokeError(error, t("overview.codexOpenFailedDesc")),
        variant: "destructive",
      });
    },
  });

  const openAccountsFolder = () => {
    if (!paths?.accountsPath) return;
    void api.openPath(paths.accountsPath).catch((error) => {
      toast({
        title: t("overview.openAccountsFolderFailed"),
        description: formatInvokeError(error, t("overview.openAccountsFolderFailedDesc")),
        variant: "destructive",
      });
    });
  };

  const openSessionPath = (path?: string) => {
    if (!path) return;
    void api.openPath(path).catch((error) => {
      toast({
        title: t("overview.threadOpenFailed"),
        description: formatInvokeError(error, t("overview.threadOpenFailedDesc")),
        variant: "destructive",
      });
    });
  };

  const copyText = (text?: string | null) => {
    if (!text) return;
    void navigator.clipboard
      .writeText(text)
      .then(() => {
        toast({
          title: t("overview.pathCopied"),
          description: t("overview.pathCopiedDesc"),
        });
      })
      .catch((error) => {
        toast({
          title: t("overview.copyPathFailed"),
          description: formatInvokeError(error, t("overview.copyPathFailedDesc")),
          variant: "destructive",
        });
      });
  };

  return (
    <div className="space-y-[18px]">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-[24px] font-semibold leading-[1.1] text-foreground md:text-[26px]">
            {t("overview.mainTitle")}
            {!showEmptyState && autoSwitch?.enabled && (
              <span className="ml-3 inline-flex align-middle">
                <StatusPill tone={autoSwitchServiceTone}>{autoSwitchHeaderLabel}</StatusPill>
              </span>
            )}
          </h1>
          <p className="mt-1.5 text-[13px] text-muted-foreground">
            {statusSummary}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {!showEmptyState && (
            <Button
              variant="outline"
              onClick={refreshAll}
              disabled={isRefreshing}
              className="h-9 rounded-[10px]"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")} />
              {t("overview.refreshQuota")}
            </Button>
          )}
          <Button className="h-9 rounded-[10px]" onClick={() => setAccountDialogOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            {t("overview.addAccount")}
          </Button>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <WorkbenchWindowButton
          icon={<Plus className="h-4 w-4" />}
          title={t("overview.workbenchAccountsTitle")}
          description={t("overview.workbenchAccountsDesc", { count: accountItems.length })}
          tone={accountItems.length > 0 ? "ok" : "warn"}
          onClick={() => setAccountDialogOpen(true)}
        />
        <WorkbenchWindowButton
          icon={<MessagesSquare className="h-4 w-4" />}
          title={t("overview.workbenchThreadsTitle")}
          description={t("overview.workbenchThreadsDesc", { count: sessionsTotal })}
          tone={sessionsTotal > 0 ? "accent" : "muted"}
          onClick={() => setThreadDialogOpen(true)}
        />
        <WorkbenchWindowButton
          icon={<Network className="h-4 w-4" />}
          title={t("overview.workbenchRelayTitle")}
          description={t("overview.workbenchRelayDesc", {
            proxy: proxyMode === "manual" ? t("overview.configured") : t("overview.direct"),
          })}
          tone={proxyMode === "manual" ? "accent" : "muted"}
          onClick={() => setRelayDialogOpen(true)}
        />
      </div>

      {isInitialLoading && <OverviewSkeleton />}
      {!isInitialLoading && localError && (
        <StatusBanner
          tone="danger"
          title={t("overview.localStatusReadFailed")}
          message={localError}
          action={t("overview.retry")}
          onAction={refreshAll}
        />
      )}
      {!isInitialLoading && apiError && (
        <StatusBanner
          tone="warn"
          title={authExpired ? t("overview.codexLoginExpired") : t("overview.apiChannelTemporarilyUnavailable")}
          message={
            authExpired
              ? t("overview.codexLoginExpiredDesc")
              : apiError
          }
          action={authExpired ? t("overview.refresh") : t("overview.proxy")}
          onAction={authExpired ? refreshAll : () => onNavigate("settings")}
        />
      )}

      {!isInitialLoading && (
        <div className="grid grid-cols-12 gap-3">
        <section className={cn(cardClass, "col-span-12 flex min-h-[292px] flex-col p-4 min-[1120px]:col-span-8")}>
          <CardTop
            dotClass={showEmptyState ? "bg-muted-foreground/45" : "bg-jade"}
            title={t("overview.currentAccountRateLimit")}
            action={t("overview.threshold")}
            onAction={() => onNavigate("settings")}
          />

          {showEmptyState ? (
            <EmptyAccountState
              authPath={shortenPath(paths?.authPath ?? "~/.codex/auth.json")}
              isPreview={forceEmptyPreview}
              onImport={() => importAccountMutation.mutate()}
              importing={importAccountMutation.isPending}
              onAccounts={() => setAccountDialogOpen(true)}
            />
          ) : (
            <>
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                <RadialGauge
                  percent={primaryWindow?.usedPercent ?? null}
                  thresholdRemaining={threshold5h}
                  centerLabel={t("overview.primaryWindow")}
                  fallbackLabel={usageFallbackLabel}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] border border-border bg-muted font-display text-sm font-semibold">
                      O
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-[14px] font-semibold">{t("overview.openaiLocalCodexAccount")}</div>
                      <div className="truncate font-mono text-[11px] text-muted-foreground">
                        {shortenPath(paths?.authPath ?? "~/.codex/auth.json")}
                      </div>
                    </div>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <StatusPill tone="muted">{t("overview.authJsonReady")}</StatusPill>
                    <StatusPill tone="muted">{accountSummary}</StatusPill>
                    <StatusPill tone={usage?.source === "api" ? "accent" : "muted"}>
                      {usageSourceLabel}
                    </StatusPill>
                  </div>
                  <WeeklyBar
                    label={t("overview.weeklyWindow")}
                    usedPercent={secondaryWindow?.usedPercent ?? null}
                    resetsAt={secondaryWindow?.resetsAt ?? null}
                    thresholdRemaining={thresholdWeekly}
                    fallbackLabel={usageFallbackLabel}
                  />
                  <QuotaTrendMiniChart trend={quotaTrend} />
                </div>
              </div>
              <AccountStrip
                accountCount={accountCount}
                backupAccountCount={backupAccountCount}
                activeRemainingPercent={activeRemainingPercent}
                authPath={shortenPath(paths?.authPath ?? "~/.codex/auth.json")}
                segments={accountPoolSegments}
                onManage={() => setAccountDialogOpen(true)}
              />
            </>
          )}
        </section>

        <section
          className={cn(
            cardClass,
            "col-span-12 flex min-h-[292px] flex-col min-[1120px]:col-span-4",
            showEmptyState && "border-dashed bg-card/80",
          )}
        >
          <CardTop title={t("overview.recentSessions")} action={showEmptyState ? undefined : t("overview.all")} onAction={() => setThreadDialogOpen(true)} />
          {showEmptyState ? (
            <CardEmptyState
              icon={<Activity className="h-5 w-5" />}
              title={t("overview.noSessions")}
              description={t("overview.noSessionsDesc")}
            />
          ) : (
            <>
              {sessionsLoading ? (
                <div className="grid content-start gap-1.5">
                  {[0, 1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-8 w-full rounded-[10px]" />
                  ))}
                </div>
              ) : recentSessions.length > 0 ? (
                <div className="grid content-start gap-0.5">
                  {recentSessions.map((session) => (
                    <button
                      key={session.id}
                      type="button"
                      onClick={() => {
                        setPreviewSessionPath(session.path);
                        setThreadDialogOpen(true);
                      }}
                      title={session.title}
                      className="group flex items-center gap-3 rounded-[10px] border-l-2 border-transparent px-2 py-2 text-left transition-colors hover:border-jade/60 hover:bg-muted/40"
                    >
                      <span className="truncate text-[12.5px] text-foreground/85">{session.title}</span>
                      <span className="ml-auto shrink-0 font-mono text-[10.5px] text-muted-foreground">
                        {formatRelative(session.updatedAt)}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="grid content-start gap-2">
                  <RailRow
                    label={t("overview.sessionsDirectory")}
                    value={sessionsReady ? t("overview.scannable") : t("overview.notFound")}
                    detail={shortenPath(paths?.sessionsPath ?? "~/.codex/sessions")}
                    tone={sessionsReady ? "ok" : "warn"}
                  />
                  <p className="px-1 text-[11.5px] leading-relaxed text-muted-foreground">
                    {t("overview.noSessionRecordsDesc")}
                  </p>
                </div>
              )}
              <div className="mt-auto rounded-[10px] border border-border bg-muted/25 px-3 py-2.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[12.5px] font-medium">
                    {sessionsTotal > 0 ? t("overview.totalSessions", { count: sessionsTotal }) : t("overview.noLocalSessions")}
                  </span>
                  <span className="font-mono text-[10.5px] text-muted-foreground">{lastUpdated}</span>
                </div>
              </div>
            </>
          )}
        </section>

        <section className={cn(cardClass, "col-span-12 min-[1120px]:col-span-6", showEmptyState && "border-dashed bg-card/80")}>
          <CardTop
            dotClass={autoSwitch?.enabled && !showEmptyState ? "bg-jade" : "bg-muted-foreground"}
            title={t("overview.autoSwitch")}
            action={showEmptyState ? undefined : t("overview.strategy")}
            onAction={() => onNavigate("settings")}
          />
          {showEmptyState ? (
            <CardEmptyState
              icon={<Activity className="h-5 w-5" />}
              title={t("overview.notEnabled")}
              description={t("overview.autoSwitchNeedAccounts")}
            />
          ) : (
            <>
              <p className="text-[13px] leading-5 text-muted-foreground">
                {autoSwitchDescription}
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 min-[1120px]:grid-cols-4">
                <KvRow label={t("overview.threshold5hShort")} value={`≤${threshold5h}%`} detail={t("overview.remainingTrigger")} tone="accent" />
                <KvRow label={t("overview.thresholdWeeklyShort")} value={`≤${thresholdWeekly}%`} detail={t("overview.remainingTrigger")} tone="warn" />
                <KvRow label={t("overview.backupAccounts")} value={backupAccountLabel} detail={t("overview.localRegistry")} tone="accent" />
                <KvRow
                  label={t("overview.serviceStatus")}
                  value={autoSwitchStateLabel}
                  detail={autoSwitch?.serviceLabel ?? t("overview.launchAgent")}
                  tone={autoSwitchServiceTone}
                />
              </div>
            </>
          )}
        </section>

        <section className={cn(cardClass, "col-span-12 min-[1120px]:col-span-6")}>
          <CardTop
            dotClass="bg-cyan"
            title={t("overview.smartRouting")}
            action={t("overview.manageProxy")}
            onAction={() => setRelayDialogOpen(true)}
          />
          <RouteRow
            name={t("overview.openaiOfficial")}
            meta="api.openai.com"
            enabled={apiStatus !== "unreachable"}
            status={apiStatusLabel(apiStatus, t)}
          />
          <RouteRow
            name={t("overview.apiProxy")}
            meta={proxyMeta}
            enabled={proxyMode === "manual" || apiStatus !== "unreachable"}
            status={proxyMode === "manual" ? t("overview.configured") : t("overview.direct")}
          />
          <RouteRow
            name={t("overview.mcpSkills")}
            meta={t("overview.mcpSkillsMeta", {
              enabled: enabledMcpCount,
              total: mcpServers.length || 0,
              skills: skills.length || 0,
            })}
            enabled={enabledMcpCount > 0 || skills.length > 0}
            status={t("overview.local")}
          />
        </section>

        </div>
      )}
      <AccountManagerDialog
        open={accountDialogOpen}
        onOpenChange={setAccountDialogOpen}
        authPath={shortenPath(paths?.authPath ?? "~/.codex/auth.json")}
        accountsPath={shortenPath(paths?.accountsPath ?? "~/.codex/accounts")}
        accountCount={accountCount ?? 0}
        activeReady={authReady}
        launchCodexPending={launchCodexMutation.isPending}
        importPending={importAccountMutation.isPending}
        rebuildPending={rebuildAccountPoolMutation.isPending}
        onLaunchCodex={() => launchCodexMutation.mutate()}
        onImport={() => importAccountMutation.mutate()}
        onRebuild={() => rebuildAccountPoolMutation.mutate()}
        onOpenFolder={openAccountsFolder}
        accounts={accountItems}
        activeAccount={activeAccount}
        accountsLoading={accountsQuery.isLoading}
        onOpenAccountsPage={() => onNavigate("accounts")}
        onCopyPath={copyText}
      />
      <ThreadManagerDialog
        open={threadDialogOpen}
        onOpenChange={(open) => {
          setThreadDialogOpen(open);
          if (!open) setPreviewSessionPath(null);
        }}
        sessions={threadWindowSessions}
        total={threadListQuery.data?.data.total ?? sessionsTotal}
        sessionsDir={threadListQuery.data?.data.sessionsDir ?? sessionsQuery.data?.data.sessionsDir ?? paths?.sessionsPath ?? "~/.codex/sessions"}
        loading={threadListQuery.isLoading}
        selectedPath={previewSessionPath}
        detail={selectedSessionDetail}
        detailLoading={sessionDetailQuery.isLoading}
        detailError={sessionDetailQuery.isError}
        onSelect={(path) => setPreviewSessionPath(path)}
        onOpenSession={openSessionPath}
        onCopyPath={copyText}
        onOpenSessionsPage={() => onNavigate("sessions")}
      />
      <RelayInjectionDialog
        open={relayDialogOpen}
        onOpenChange={setRelayDialogOpen}
        proxyMode={proxyMode}
        proxyMeta={proxyMeta}
        apiStatus={apiStatus}
        customInstructionState={customInstructionState}
        onConfigureProxy={() => {
          setRelayDialogOpen(false);
          setProxyDialogOpen(true);
        }}
        onOpenSettings={() => {
          setRelayDialogOpen(false);
          onNavigate("settings");
        }}
        onOpenCustomInstructions={() => {
          setRelayDialogOpen(false);
          onNavigate("customInstructions");
        }}
      />
      <ApiProxyDialog
        open={proxyDialogOpen}
        onOpenChange={setProxyDialogOpen}
        currentProxy={status?.api.proxy ?? null}
        onSaved={refreshOverviewData}
      />
    </div>
  );
}

function CardTop({
  title,
  dotClass,
  action,
  onAction,
}: {
  title: string;
  dotClass?: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className="mb-3 flex items-center gap-2.5">
      {dotClass && <span className={cn("h-1.5 w-1.5 rounded-[2px]", dotClass)} />}
      <span className="text-[12.5px] font-semibold text-foreground">{title}</span>
      {action && (
        <button
          type="button"
          onClick={onAction}
          className="ml-auto inline-flex items-center gap-1 rounded-[6px] text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          {action}
          <ArrowRight className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

function StatusBanner({
  tone,
  title,
  message,
  action,
  onAction,
}: {
  tone: "warn" | "danger";
  title: string;
  message: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-[14px] border px-4 py-3 sm:flex-row sm:items-center",
        tone === "warn" && "border-gold/35 bg-gold/8 text-gold",
        tone === "danger" && "border-cinnabar/35 bg-cinnabar/8 text-cinnabar",
      )}
    >
      <AlertTriangle className="h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-semibold">{title}</div>
        <div className="mt-0.5 text-[12px] leading-5 opacity-85">{message}</div>
      </div>
      <button
        type="button"
        onClick={onAction}
        className="self-start rounded-[7px] border border-current/25 px-3 py-1 text-[12px] font-medium transition-colors hover:bg-current/10 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring sm:self-center"
      >
        {action}
      </button>
    </div>
  );
}

function WorkbenchWindowButton({
  icon,
  title,
  description,
  tone,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  tone: MetricTone;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group flex items-center gap-3 rounded-[14px] border border-l-2 bg-card px-4 py-3 text-left shadow-[var(--shadow-card)] transition-colors hover:bg-muted/35 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
        toneBorder[tone],
      )}
    >
      <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-[10px] text-background", toneBg[tone])}>
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-semibold">{title}</span>
        <span className="mt-0.5 block truncate text-[11.5px] text-muted-foreground">{description}</span>
      </span>
      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
    </button>
  );
}

function OverviewSkeleton() {
  return (
    <div className="grid grid-cols-12 gap-3">
      <section className={cn(cardClass, "col-span-12 min-h-[292px] p-4 min-[1120px]:col-span-8")}>
        <div className="mb-5 flex items-center gap-3">
          <Skeleton className="h-11 w-11 rounded-[12px]" />
          <div className="space-y-2">
            <Skeleton className="h-4 w-44" />
            <Skeleton className="h-3 w-56" />
          </div>
        </div>
        <div className="space-y-5">
          <Skeleton className="h-12 w-full rounded-[10px]" />
          <Skeleton className="h-12 w-full rounded-[10px]" />
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <Skeleton className="h-[66px] w-full rounded-[10px]" />
          <Skeleton className="h-[66px] w-full rounded-[10px]" />
        </div>
      </section>
      <section className={cn(cardClass, "col-span-12 min-h-[292px] min-[1120px]:col-span-4")}>
        <div className="space-y-2.5">
          <Skeleton className="h-[68px] w-full rounded-[10px]" />
          <Skeleton className="h-[68px] w-full rounded-[10px]" />
          <Skeleton className="h-[68px] w-full rounded-[10px]" />
        </div>
      </section>
      {Array.from({ length: 2 }).map((_, index) => (
        <section key={index} className={cn(cardClass, "col-span-12 min-[1120px]:col-span-6")}>
          <div className="space-y-3">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-9 w-full rounded-[10px]" />
            <Skeleton className="h-9 w-full rounded-[10px]" />
            <Skeleton className="h-9 w-full rounded-[10px]" />
          </div>
        </section>
      ))}
    </div>
  );
}

function EmptyAccountState({
  authPath,
  isPreview,
  onImport,
  importing,
  onAccounts,
}: {
  authPath: string;
  isPreview: boolean;
  onImport: () => void;
  importing: boolean;
  onAccounts: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-1 items-center rounded-[12px] border border-dashed border-border bg-muted/25 p-5">
      <div className="flex items-start gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[11px] border border-border bg-card">
          <Activity className="h-4 w-4 text-muted-foreground" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold">
            {isPreview ? t("overview.emptyPreviewTitle") : t("overview.noAccount")}
          </div>
          <p className="mt-1 max-w-xl text-[13px] leading-5 text-muted-foreground">
            {t("overview.noAccountDesc")}
          </p>
          <div className="mt-2 truncate font-mono text-[11px] text-muted-foreground">{authPath}</div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button size="sm" onClick={onAccounts}>
              <Plus className="h-3.5 w-3.5" />
              {t("overview.addAccount")}
            </Button>
            <Button variant="outline" size="sm" onClick={onImport} disabled={importing}>
              <ButtonBusyContent
                busy={importing}
                idleIcon={<Download className="h-3.5 w-3.5" />}
                idleLabel={t("overview.importFromCodex")}
                busyLabel={t("overview.importingFromCodex")}
              />
            </Button>
          </div>
          <div className="mt-3 font-mono text-[10.5px] text-muted-foreground">
            {t("overview.localOnlyAuthRead")}
          </div>
        </div>
      </div>
    </div>
  );
}

function AccountManagerDialog({
  open,
  onOpenChange,
  authPath,
  accountsPath,
  accountCount,
  activeReady,
  launchCodexPending,
  importPending,
  rebuildPending,
  onLaunchCodex,
  onImport,
  onRebuild,
  onOpenFolder,
  accounts,
  activeAccount,
  accountsLoading,
  onOpenAccountsPage,
  onCopyPath,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  authPath: string;
  accountsPath: string;
  accountCount: number;
  activeReady: boolean;
  launchCodexPending: boolean;
  importPending: boolean;
  rebuildPending: boolean;
  onLaunchCodex: () => void;
  onImport: () => void;
  onRebuild: () => void;
  onOpenFolder: () => void;
  accounts: AccountSummaryPayload[];
  activeAccount: AccountSummaryPayload | null;
  accountsLoading: boolean;
  onOpenAccountsPage: () => void;
  onCopyPath: (path?: string | null) => void;
}) {
  const { t } = useTranslation();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("overview.accountDialogTitle")}</DialogTitle>
          <DialogDescription>{t("overview.accountDialogDesc")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <AccountActionRow
            index="1"
            title={t("overview.accountStepLoginTitle")}
            description={t("overview.accountStepLoginDesc")}
            meta={authPath}
            action={
              <Button variant="outline" size="sm" onClick={onLaunchCodex} disabled={launchCodexPending}>
                <ButtonBusyContent
                  busy={launchCodexPending}
                  idleIcon={<ExternalLink className="h-3.5 w-3.5" />}
                  idleLabel={t("overview.openCodexLogin")}
                  busyLabel={t("overview.openingCodex")}
                />
              </Button>
            }
          />
          <AccountActionRow
            index="2"
            title={t("overview.accountStepImportTitle")}
            description={t("overview.accountStepImportDesc")}
            meta={activeReady ? t("overview.authJsonDetected") : t("overview.authJsonMissing")}
            tone={activeReady ? "ok" : "warn"}
            action={
              <Button size="sm" onClick={onImport} disabled={importPending}>
                <ButtonBusyContent
                  busy={importPending}
                  idleIcon={<Download className="h-3.5 w-3.5" />}
                  idleLabel={t("overview.syncCurrentCodexLogin")}
                  busyLabel={t("overview.importingFromCodex")}
                />
              </Button>
            }
          />
          <AccountActionRow
            index="3"
            title={t("overview.accountStepPoolTitle")}
            description={t("overview.accountStepPoolDesc", { count: accountCount })}
            meta={accountsPath}
            tone={accountCount > 1 ? "accent" : "muted"}
            action={
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" size="sm" onClick={onOpenFolder}>
                  <FolderOpen className="h-3.5 w-3.5" />
                  {t("overview.openAccountFolder")}
                </Button>
                <Button variant="outline" size="sm" onClick={onRebuild} disabled={rebuildPending}>
                  <ButtonBusyContent
                    busy={rebuildPending}
                    idleIcon={<RefreshCw className="h-3.5 w-3.5" />}
                    idleLabel={t("overview.rebuildAccountPool")}
                    busyLabel={t("overview.rebuildingAccountPool")}
                  />
                </Button>
              </div>
            }
          />
          <div className="rounded-[12px] border border-border bg-muted/15 px-3 py-3">
            <div className="mb-2 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[13px] font-semibold">{t("overview.accountWindowListTitle")}</div>
                <div className="mt-0.5 truncate text-[11.5px] text-muted-foreground">
                  {activeAccount
                    ? t("overview.accountWindowActiveDesc", { name: activeAccount.displayName })
                    : t("overview.accountWindowNoActive")}
                </div>
              </div>
              <Button variant="outline" size="sm" onClick={onOpenAccountsPage}>
                <ArrowRight className="h-3.5 w-3.5" />
                {t("overview.openFullAccountsPage")}
              </Button>
            </div>
            {accountsLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-12 rounded-[10px]" />
                <Skeleton className="h-12 rounded-[10px]" />
              </div>
            ) : accounts.length === 0 ? (
              <div className="rounded-[10px] border border-dashed border-border px-3 py-5 text-center text-[12px] text-muted-foreground">
                {t("overview.accountWindowEmpty")}
              </div>
            ) : (
              <div className="max-h-[220px] space-y-2 overflow-y-auto pr-1">
                {accounts.map((account) => (
                  <AccountDialogRow
                    key={account.accountKey}
                    account={account}
                    onCopyPath={() => onCopyPath(account.snapshotPath)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AccountActionRow({
  index,
  title,
  description,
  meta,
  tone = "muted",
  action,
}: {
  index: string;
  title: string;
  description: string;
  meta: string;
  tone?: MetricTone;
  action: ReactNode;
}) {
  return (
    <div className={cn("rounded-[12px] border-l-2 bg-muted/20 px-3 py-3", toneBorder[tone])}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className={cn("grid h-5 w-5 place-items-center rounded-[6px] text-[10px] font-semibold", toneBg[tone], tone === "muted" ? "text-background" : "text-background")}>
              {index}
            </span>
            <span className="text-[13px] font-semibold">{title}</span>
          </div>
          <p className="mt-1 text-[12px] leading-5 text-muted-foreground">{description}</p>
          <div className="mt-1 truncate font-mono text-[10.5px] text-muted-foreground">{meta}</div>
        </div>
        <div className="shrink-0 sm:max-w-[240px]">{action}</div>
      </div>
    </div>
  );
}

function AccountDialogRow({
  account,
  onCopyPath,
}: {
  account: AccountSummaryPayload;
  onCopyPath: () => void;
}) {
  const { t } = useTranslation();
  const primary = account.cachedPrimaryWindow;
  const quota = primary ? t("overview.accountWindowQuota", { value: Math.round(primary.remainingPercent) }) : t("overview.accountWindowNoQuota");

  return (
    <div className={cn("rounded-[10px] border-l-2 bg-background px-3 py-2.5", account.active ? toneBorder.ok : toneBorder.muted)}>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-[12.5px] font-medium">{account.displayName}</span>
            {account.active && <StatusPill tone="ok">{t("accounts.active")}</StatusPill>}
            {!account.snapshotExists && <StatusPill tone="warn">{t("accounts.snapshotMissing")}</StatusPill>}
          </div>
          <div className="mt-1 truncate font-mono text-[10.5px] text-muted-foreground">
            {account.email || account.accountKey}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className={cn("text-[11px] font-semibold", primary ? "text-jade" : "text-muted-foreground")}>{quota}</div>
          <button
            type="button"
            onClick={onCopyPath}
            className="mt-1 inline-flex items-center gap-1 rounded-[6px] text-[10.5px] text-muted-foreground hover:text-foreground"
          >
            <Copy className="h-3 w-3" />
            {t("overview.copySnapshotPath")}
          </button>
        </div>
      </div>
    </div>
  );
}

function ThreadManagerDialog({
  open,
  onOpenChange,
  sessions,
  total,
  sessionsDir,
  loading,
  selectedPath,
  detail,
  detailLoading,
  detailError,
  onSelect,
  onOpenSession,
  onCopyPath,
  onOpenSessionsPage,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sessions: RecentSessionItem[];
  total: number;
  sessionsDir: string;
  loading: boolean;
  selectedPath: string | null;
  detail: SessionDetailPayload | null;
  detailLoading: boolean;
  detailError: boolean;
  onSelect: (path: string) => void;
  onOpenSession: (path?: string) => void;
  onCopyPath: (path?: string | null) => void;
  onOpenSessionsPage: () => void;
}) {
  const { t } = useTranslation();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl">
        <DialogHeader>
          <DialogTitle>{t("overview.threadWindowTitle")}</DialogTitle>
          <DialogDescription>{t("overview.threadWindowDesc", { count: total })}</DialogDescription>
        </DialogHeader>
        <div className="grid min-h-[420px] gap-3 lg:grid-cols-[320px_minmax(0,1fr)]">
          <div className="rounded-[12px] border border-border bg-muted/15 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[12.5px] font-semibold">{t("overview.threadWindowRecent")}</div>
                <div className="truncate font-mono text-[10.5px] text-muted-foreground">{shortenPath(sessionsDir)}</div>
              </div>
              <Button variant="outline" size="xs" onClick={() => onOpenSession(sessionsDir)}>
                <FolderOpen className="h-3 w-3" />
              </Button>
            </div>
            {loading ? (
              <div className="space-y-2">
                {Array.from({ length: 5 }).map((_, index) => (
                  <Skeleton key={index} className="h-12 rounded-[10px]" />
                ))}
              </div>
            ) : sessions.length === 0 ? (
              <div className="flex min-h-[240px] flex-col items-center justify-center rounded-[10px] border border-dashed border-border px-4 text-center">
                <MessagesSquare className="h-8 w-8 text-muted-foreground/40" />
                <div className="mt-3 text-[12.5px] font-semibold">{t("overview.threadWindowEmpty")}</div>
                <p className="mt-1 text-[11.5px] leading-5 text-muted-foreground">{t("overview.threadWindowEmptyDesc")}</p>
              </div>
            ) : (
              <div className="max-h-[360px] space-y-1 overflow-y-auto pr-1">
                {sessions.map((session) => (
                  <button
                    key={`${session.id}-${session.path}`}
                    type="button"
                    onClick={() => onSelect(session.path)}
                    className={cn(
                      "w-full rounded-[10px] border-l-2 px-3 py-2 text-left transition-colors hover:bg-background",
                      selectedPath === session.path ? "border-cyan bg-background" : "border-transparent",
                    )}
                  >
                    <div className="truncate text-[12.5px] font-medium">{session.title}</div>
                    <div className="mt-1 flex items-center justify-between gap-2 text-[10.5px] text-muted-foreground">
                      <span>{formatRelative(session.updatedAt)}</span>
                      <span>{formatBytes(session.sizeBytes)}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-[12px] border border-border bg-muted/15 p-3">
            {!selectedPath ? (
              <div className="flex h-full min-h-[340px] flex-col items-center justify-center text-center">
                <MessagesSquare className="h-9 w-9 text-muted-foreground/40" />
                <div className="mt-3 text-sm font-semibold">{t("overview.threadWindowSelectTitle")}</div>
                <p className="mt-1 max-w-md text-[12px] leading-5 text-muted-foreground">{t("overview.threadWindowSelectDesc")}</p>
              </div>
            ) : detailLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-8 w-2/3 rounded-[10px]" />
                <Skeleton className="h-20 rounded-[10px]" />
                <Skeleton className="h-20 rounded-[10px]" />
                <Skeleton className="h-20 rounded-[10px]" />
              </div>
            ) : detailError ? (
              <div className="rounded-[10px] border border-cinnabar/30 bg-cinnabar/10 px-3 py-3 text-sm text-cinnabar">
                {t("sessions.previewFailed")}
              </div>
            ) : detail ? (
              <div className="space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">{detail.title}</div>
                    <div className="mt-1 truncate font-mono text-[10.5px] text-muted-foreground">
                      {detail.cwd ? `${t("sessions.cwd")}: ${detail.cwd}` : detail.path}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Button variant="outline" size="xs" onClick={() => onCopyPath(detail.path)}>
                      <Copy className="h-3 w-3" />
                      {t("sessions.copyPath")}
                    </Button>
                    <Button variant="outline" size="xs" onClick={() => onOpenSession(detail.path)}>
                      <FolderOpen className="h-3 w-3" />
                      {t("sessions.openSession")}
                    </Button>
                  </div>
                </div>
                <div className="max-h-[320px] space-y-2 overflow-y-auto pr-1">
                  {detail.entries.length === 0 ? (
                    <div className="rounded-[10px] border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                      {t("sessions.previewEmpty")}
                    </div>
                  ) : (
                    detail.entries.map((entry) => (
                      <div key={`${entry.line}-${entry.role}`} className="rounded-[10px] border border-border bg-background px-3 py-2">
                        <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                          <span className="font-semibold uppercase">{displayRole(entry.role, t)}</span>
                          <span className="font-mono">#{entry.line}</span>
                        </div>
                        <p className="whitespace-pre-wrap text-[12.5px] leading-5">{entry.text}</p>
                      </div>
                    ))
                  )}
                </div>
                {detail.truncated && <div className="text-[11px] text-muted-foreground">{t("sessions.previewTruncated")}</div>}
              </div>
            ) : null}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onOpenSessionsPage}>
            <ArrowRight className="h-3.5 w-3.5" />
            {t("overview.openFullThreadsPage")}
          </Button>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RelayInjectionDialog({
  open,
  onOpenChange,
  proxyMode,
  proxyMeta,
  apiStatus,
  customInstructionState,
  onConfigureProxy,
  onOpenSettings,
  onOpenCustomInstructions,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  proxyMode: string;
  proxyMeta: string;
  apiStatus: ApiReachabilityStatus;
  customInstructionState: {
    managedBlockPresent: boolean;
    protectionState: string;
    globalPath: string;
    lastAppliedAt: number | null;
    lastTemplateTitle: string | null;
  } | null;
  onConfigureProxy: () => void;
  onOpenSettings: () => void;
  onOpenCustomInstructions: () => void;
}) {
  const { t } = useTranslation();
  const injectionReady = Boolean(customInstructionState?.managedBlockPresent);
  const protectedMode = customInstructionState?.protectionState === "protected";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t("overview.relayWindowTitle")}</DialogTitle>
          <DialogDescription>{t("overview.relayWindowDesc")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 md:grid-cols-2">
          <div className={cn("rounded-[12px] border-l-2 bg-muted/15 px-4 py-4", proxyMode === "manual" ? toneBorder.accent : toneBorder.muted)}>
            <div className="mb-3 flex items-center gap-2">
              <Network className="h-4 w-4 text-cyan" />
              <div className="text-sm font-semibold">{t("overview.relayProxyTitle")}</div>
              <StatusPill tone={apiStatus === "reachable" ? "ok" : apiStatus === "unreachable" ? "warn" : "muted"}>
                {apiStatusLabel(apiStatus, t)}
              </StatusPill>
            </div>
            <div className="space-y-2">
              <RelayKv label={t("overview.relayProxyMode")} value={proxyMode === "manual" ? t("overview.configured") : t("overview.direct")} />
              <RelayKv label={t("overview.relayProxyEndpoint")} value={proxyMeta} mono />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" onClick={onConfigureProxy}>
                <Settings2 className="h-3.5 w-3.5" />
                {t("overview.configureRelayProxy")}
              </Button>
              <Button variant="outline" size="sm" onClick={onOpenSettings}>
                <ArrowRight className="h-3.5 w-3.5" />
                {t("overview.openSettings")}
              </Button>
            </div>
          </div>

          <div className={cn("rounded-[12px] border-l-2 bg-muted/15 px-4 py-4", protectedMode ? toneBorder.warn : injectionReady ? toneBorder.ok : toneBorder.muted)}>
            <div className="mb-3 flex items-center gap-2">
              <RouteIcon className="h-4 w-4 text-jade" />
              <div className="text-sm font-semibold">{t("overview.relayInjectionTitle")}</div>
              <StatusPill tone={protectedMode ? "warn" : injectionReady ? "ok" : "muted"}>
                {protectedMode
                  ? t("customInstructions.stateProtected")
                  : injectionReady
                    ? t("customInstructions.stateManaged")
                    : t("customInstructions.stateUnmanaged")}
              </StatusPill>
            </div>
            <div className="space-y-2">
              <RelayKv label={t("overview.relayInjectionFile")} value={shortenPath(customInstructionState?.globalPath ?? "~/.codex/AGENTS.md")} mono />
              <RelayKv
                label={t("overview.relayInjectionTemplate")}
                value={customInstructionState?.lastTemplateTitle ?? t("overview.relayInjectionManualOrEmpty")}
              />
              <RelayKv
                label={t("overview.relayInjectionUpdated")}
                value={customInstructionState?.lastAppliedAt ? formatRelative(customInstructionState.lastAppliedAt) : t("overview.waitingFirstScan")}
              />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" onClick={onOpenCustomInstructions}>
                <Settings2 className="h-3.5 w-3.5" />
                {t("overview.manageInjection")}
              </Button>
              {injectionReady && (
                <span className="inline-flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
                  <CheckCircle2 className="h-3.5 w-3.5 text-jade" />
                  {t("overview.injectionLocalOnly")}
                </span>
              )}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RelayKv({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-[10px] border border-border bg-background px-3 py-2">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className={cn("mt-1 truncate text-[12.5px] font-medium", mono && "font-mono text-[11px]")}>{value}</div>
    </div>
  );
}

function CardEmptyState({
  icon,
  title,
  description,
}: {
  icon: ReactNode;
  title: string;
  description: string;
}) {
  return (
    <div className="flex min-h-[142px] flex-1 flex-col items-center justify-center gap-2 rounded-[10px] border border-dashed border-border bg-muted/20 px-4 py-6 text-center text-muted-foreground">
      <div className="grid h-9 w-9 place-items-center rounded-[10px] border border-border bg-card">
        {icon}
      </div>
      <div className="text-[12.5px] font-medium text-foreground/80">{title}</div>
      <div className="max-w-[260px] text-[11.5px] leading-5">{description}</div>
    </div>
  );
}

function AccountStrip({
  accountCount,
  backupAccountCount,
  activeRemainingPercent,
  authPath,
  segments,
  onManage,
}: {
  accountCount: number | undefined;
  backupAccountCount: number;
  activeRemainingPercent: number | null;
  authPath: string;
  segments: DonutSegment[];
  onManage: () => void;
}) {
  const { t } = useTranslation();
  const activeValue =
    activeRemainingPercent == null ? t("overview.current") : `${Math.round(activeRemainingPercent)}%`;

  return (
    <div className="mt-4 border-t border-border pt-3">
      <div className="mb-2 flex items-center justify-between gap-3">
        <div>
          <div className="text-[12.5px] font-semibold">{t("overview.accountSwitcher")}</div>
          <div className="font-mono text-[10.5px] text-muted-foreground">
            {accountCount == null ? t("overview.localAccountPool") : t("overview.accountsInRegistry", { count: accountCount })}
          </div>
        </div>
        <button
          type="button"
          onClick={onManage}
          className="rounded-[7px] border border-border px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-jade/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          {t("overview.manage")}
        </button>
      </div>
      <AccountPoolDonut segments={segments} total={accountCount ?? 0} />
      <div className="scrollbar-hide flex gap-2.5 overflow-x-auto pb-1">
        <AccountChip
          title={t("overview.openaiLocalCodex")}
          meta={authPath}
          value={activeValue}
          meter={activeRemainingPercent}
          tone="ok"
        />
        <AccountChip
          title={backupAccountCount > 0 ? t("overview.backupAccountPool") : t("overview.backupAccountPending")}
          meta={backupAccountCount > 0 ? t("overview.backupCandidateCount", { count: backupAccountCount }) : t("overview.addAccountForAutoSwitch")}
          value={backupAccountCount > 0 ? t("overview.countValue", { count: backupAccountCount }) : t("overview.pending")}
          meter={null}
          tone={backupAccountCount > 0 ? "accent" : "muted"}
        />
      </div>
    </div>
  );
}

function AccountPoolDonut({ segments, total }: { segments: DonutSegment[]; total: number }) {
  const { t } = useTranslation();
  const visibleSegments = segments.filter((segment) => segment.value > 0);

  if (total <= 0 || visibleSegments.length === 0) {
    return null;
  }

  return (
    <div className="mb-3 rounded-[12px] border border-border bg-muted/20 px-3 py-3">
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="text-[12.5px] font-semibold">{t("overview.accountPoolHealth")}</span>
        <span className="font-mono text-[10.5px] text-muted-foreground">{total}</span>
      </div>
      <DonutChart
        segments={visibleSegments}
        centerLabel={String(total)}
        centerSub={t("overview.accountSwitcher")}
        size={124}
        className="mx-auto"
        renderTooltip={(index) => {
          const segment = visibleSegments[index];
          return (
            <div>
              <div className="font-semibold text-foreground">{segment.label}</div>
              <div className="text-muted-foreground">{segment.value}</div>
            </div>
          );
        }}
      />
    </div>
  );
}

function AccountChip({
  title,
  meta,
  value,
  meter,
  tone,
}: {
  title: string;
  meta: string;
  value: string;
  meter: number | null;
  tone: MetricTone;
}) {
  return (
    <div
      className={cn(
        "w-[220px] shrink-0 rounded-[12px] border-l-2 bg-muted/25 px-3 py-2.5",
        toneBorder[tone],
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-[12.5px] font-medium">{title}</div>
          <div className="truncate font-mono text-[10.5px] text-muted-foreground">{meta}</div>
        </div>
        <span className={cn("shrink-0 font-mono text-[11px] font-semibold", toneText[tone])}>{value}</span>
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted">
        {meter != null && (
          <span className={cn("block h-full rounded-full", toneBg[tone])} style={{ width: `${clamp(meter, 0, 100)}%` }} />
        )}
      </div>
    </div>
  );
}

/**
 * Signature hero visual — replaces the old dual linear "threshold meter" bars
 * with a single radial arc gauge for the primary (5h) rate-limit window.
 */
function RadialGauge({
  percent,
  thresholdRemaining,
  centerLabel,
  fallbackLabel,
}: {
  percent: number | null;
  thresholdRemaining: number;
  centerLabel: string;
  fallbackLabel: string;
}) {
  const { t } = useTranslation();
  const size = 128;
  const stroke = 10;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const hasData = percent != null;
  const used = clamp(percent ?? 0, 0, 100);
  const remaining = 100 - used;
  const near = hasData && remaining <= thresholdRemaining;
  const tone: MetricTone = !hasData ? "muted" : near ? "warn" : "ok";
  const dashOffset = circumference * (1 - used / 100);

  return (
    <div className="relative mx-auto shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          className="stroke-muted"
        />
        {hasData && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className={cn("transition-[stroke-dashoffset] duration-500", toneText[tone])}
            stroke="currentColor"
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        {hasData ? (
          <>
            <span className={cn("font-display text-[26px] font-semibold leading-none", toneText[tone])}>
              {Math.round(used)}
            </span>
            <span className="mt-0.5 text-[10px] text-muted-foreground">{t("overview.usedPercentSuffix")}</span>
          </>
        ) : (
          <span className="px-4 text-center text-[10.5px] leading-tight text-muted-foreground">{fallbackLabel}</span>
        )}
        <span className="mt-1 max-w-[92px] truncate text-center text-[9.5px] uppercase tracking-wide text-muted-foreground/70">
          {centerLabel}
        </span>
      </div>
    </div>
  );
}

function WeeklyBar({
  label,
  usedPercent,
  resetsAt,
  thresholdRemaining,
  fallbackLabel,
}: {
  label: string;
  usedPercent: number | null;
  resetsAt: number | null;
  thresholdRemaining: number;
  fallbackLabel: string;
}) {
  const { t } = useTranslation();
  const hasData = usedPercent != null;
  const used = clamp(usedPercent ?? 0, 0, 100);
  const remaining = 100 - used;
  const near = hasData && remaining <= thresholdRemaining;
  const tone: MetricTone = !hasData ? "muted" : near ? "warn" : "ok";
  const rightLabel = hasData && resetsAt ? formatResetLabel(resetsAt) : fallbackLabel;

  return (
    <div className="mt-3">
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2 text-[11.5px] font-medium text-foreground/80">
          <span className="shrink-0">{label}</span>
          <span className="truncate font-mono text-[10px] text-muted-foreground">{rightLabel}</span>
        </div>
        <span className={cn("shrink-0 font-mono text-[12px] font-semibold", toneText[tone])}>
          {hasData ? `${Math.round(used)}${t("overview.usedPercentSuffix")}` : t("overview.noData")}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        {hasData && <span className={cn("block h-full rounded-full", toneBg[tone])} style={{ width: `${used}%` }} />}
      </div>
    </div>
  );
}

interface QuotaTrendData {
  labels: string[];
  primaryValues: number[];
  secondaryValues: number[];
  points: QuotaHistoryPoint[];
}

function QuotaTrendMiniChart({ trend }: { trend: QuotaTrendData }) {
  const { t } = useTranslation();

  if (trend.labels.length < 2) {
    return (
      <div className="mt-3 rounded-[10px] border border-dashed border-border bg-muted/20 px-3 py-2 text-[11.5px] text-muted-foreground">
        {t("overview.quotaTrendEmpty")}
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-[10px] border border-border bg-muted/20 px-3 py-2">
      <div className="mb-1 flex items-center justify-between gap-3">
        <span className="text-[11.5px] font-medium text-foreground/80">{t("overview.quotaTrend")}</span>
        <span className="font-mono text-[10px] text-muted-foreground">{trend.labels.length}</span>
      </div>
      <LineChart
        labels={trend.labels}
        series={[
          { label: t("overview.primaryWindow"), values: trend.primaryValues },
          { label: t("overview.weeklyWindow"), values: trend.secondaryValues },
        ]}
        colors={[chartColor.jade, chartColor.cyan]}
        height={104}
        yMax={100}
        ySuffix="%"
        renderTooltip={(index) => {
          const point = trend.points[index];
          const primary = trend.primaryValues[index] ?? 0;
          const secondary = trend.secondaryValues[index] ?? 0;
          return (
            <div>
              <div className="font-semibold text-foreground">{formatRelative(point.capturedAt)}</div>
              <div className="text-muted-foreground">
                {t("overview.quotaTrendTooltip", {
                  time: formatRelative(point.capturedAt),
                  primary: Math.round(primary),
                  secondary: Math.round(secondary),
                })}
              </div>
            </div>
          );
        }}
      />
    </div>
  );
}

function StatusPill({
  tone,
  children,
}: {
  tone: MetricTone;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[6px] border border-l-2 px-2.5 py-1 text-[11px] font-medium",
        toneBorder[tone],
        toneText[tone],
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-[2px]", toneBg[tone])} />
      {children}
    </span>
  );
}

function RailRow({
  label,
  value,
  detail,
  tone,
}: {
  label: string;
  value: string;
  detail: string;
  tone: MetricTone;
}) {
  return (
    <div className={cn("rounded-[10px] border-l-2 bg-muted/25 px-3 py-2", toneBorder[tone])}>
      <div className="mb-1 flex items-center justify-between gap-3">
        <span className="text-[11.5px] text-muted-foreground">{label}</span>
        <StatusDot tone={tone} />
      </div>
      <div className="truncate text-[12.5px] font-medium">{value}</div>
      <div className="mt-1 truncate font-mono text-[10.5px] text-muted-foreground">{detail}</div>
    </div>
  );
}

function KvRow({
  label,
  value,
  detail,
  tone,
}: {
  label: string;
  value: string;
  detail: string;
  tone: MetricTone;
}) {
  return (
    <div className={cn("rounded-[10px] border-l-2 bg-muted/25 px-2.5 py-2", toneBorder[tone])}>
      <div className="mb-1 flex items-center justify-between gap-3">
        <span className="text-[11.5px] text-muted-foreground">{label}</span>
        <StatusDot tone={tone} />
      </div>
      <div className="truncate text-[12.5px] font-medium">{value}</div>
      <div className="mt-1 truncate font-mono text-[10.5px] text-muted-foreground">{detail}</div>
    </div>
  );
}

function StatusDot({ tone }: { tone: MetricTone }) {
  return <span className={cn("h-1.5 w-1.5 shrink-0 rounded-[2px]", toneBg[tone])} />;
}

function RouteRow({
  name,
  meta,
  enabled,
  status,
}: {
  name: string;
  meta: string;
  enabled: boolean;
  status: string;
}) {
  return (
    <div className="flex items-center gap-3 border-t border-border py-2.5 first:border-t-0 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12.5px] font-medium">{name}</div>
        <div className="truncate font-mono text-[11px] text-muted-foreground">{meta}</div>
      </div>
      <span className="shrink-0 text-[11px] text-muted-foreground">{status}</span>
      <StatusDot tone={enabled ? "ok" : "muted"} />
    </div>
  );
}

function apiStatusLabel(status: ApiReachabilityStatus, t: TFunction): string {
  if (status === "reachable") return t("overview.apiReachable");
  if (status === "unreachable") return t("overview.apiUnreachable");
  return t("overview.apiPending");
}

function displayRole(role: string, t: TFunction): string {
  switch (role) {
    case "user":
      return t("sessions.roleUser");
    case "assistant":
      return t("sessions.roleAssistant");
    case "system":
      return t("sessions.roleSystem");
    case "tool":
      return t("sessions.roleTool");
    default:
      return role;
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatAutoSwitchServiceState(state: AutoSwitchRuntimeState, t: TFunction): string {
  if (state === "running") return t("overview.serviceRunning");
  if (state === "stopped") return t("overview.serviceStopped");
  if (state === "notInstalled") return t("overview.serviceNotInstalled");
  return t("overview.serviceUnknown");
}

function autoSwitchStateTone(state: AutoSwitchRuntimeState): MetricTone {
  if (state === "running") return "ok";
  if (state === "stopped") return "warn";
  return "muted";
}

function formatAutoSwitchHeaderLabel(enabled: boolean, state: AutoSwitchRuntimeState, t: TFunction): string {
  if (!enabled) return t("overview.autoSwitchOff");
  if (state === "running") return t("overview.autoSwitchRunning");
  return t("overview.autoSwitchNotRunning");
}

function formatAutoSwitchDescription(enabled: boolean, state: AutoSwitchRuntimeState, t: TFunction): string {
  if (!enabled) {
    return t("overview.autoSwitchDisabledDesc");
  }
  if (state === "running") {
    return t("overview.autoSwitchRunningDesc");
  }
  if (state === "stopped") {
    return t("overview.autoSwitchStoppedDesc");
  }
  if (state === "notInstalled") {
    return t("overview.autoSwitchNotInstalledDesc");
  }
  return t("overview.autoSwitchUnknownDesc");
}

function errorMessage(error: unknown, t: TFunction): string | null {
  if (!error) return null;
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return t("overview.localConfigCheckDesc");
}

function isAuthExpiredError(message: string | null): boolean {
  if (!message) return false;
  const normalized = message.toLowerCase();
  return (
    normalized.includes("access token expired") ||
    normalized.includes("unauthorized") ||
    normalized.includes("re-login") ||
    normalized.includes("401") ||
    normalized.includes("403")
  );
}

function shortenPath(path: string): string {
  return path.replace(/^\/Users\/[^/]+/, "~");
}

function shortenEndpoint(endpoint: string): string {
  try {
    return new URL(endpoint).host;
  } catch {
    return endpoint.replace(/^https?:\/\//, "").replace(/\/$/, "");
  }
}

function buildQuotaTrend(history: QuotaHistoryPoint[], fetchedAt: number | null): QuotaTrendData {
  const sorted = history
    .filter((point) => point.primaryUsedPercent != null || point.secondaryUsedPercent != null)
    .sort((a, b) => a.capturedAt - b.capturedAt)
    .slice(-24);

  return {
    labels: sorted.map((point) => formatTrendLabel(point.capturedAt, fetchedAt)),
    primaryValues: sorted.map((point) => clamp(point.primaryUsedPercent ?? 0, 0, 100)),
    secondaryValues: sorted.map((point) => clamp(point.secondaryUsedPercent ?? 0, 0, 100)),
    points: sorted,
  };
}

function formatTrendLabel(capturedAt: number, fetchedAt: number | null): string {
  const date = new Date(capturedAt * 1000);
  const now = fetchedAt ? new Date(fetchedAt * 1000) : new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

function buildAccountPoolSegments(
  accounts: AccountSummaryPayload[],
  threshold5h: number,
  thresholdWeekly: number,
  t: TFunction,
): DonutSegment[] {
  const counts = {
    healthy: 0,
    near: 0,
    limited: 0,
    attention: 0,
  };

  for (const account of accounts) {
    if (!account.snapshotExists) {
      counts.attention += 1;
      continue;
    }
    const primaryRemaining = account.cachedPrimaryWindow?.remainingPercent ?? null;
    const secondaryRemaining = account.cachedSecondaryWindow?.remainingPercent ?? null;
    const remaining = [primaryRemaining, secondaryRemaining].filter((value): value is number => value != null);

    if (remaining.length === 0) {
      counts.attention += 1;
      continue;
    }
    if (remaining.some((value) => value <= 0)) {
      counts.limited += 1;
      continue;
    }
    if (
      (primaryRemaining != null && primaryRemaining <= threshold5h) ||
      (secondaryRemaining != null && secondaryRemaining <= thresholdWeekly)
    ) {
      counts.near += 1;
      continue;
    }
    counts.healthy += 1;
  }

  return [
    { label: t("overview.accountHealthy"), value: counts.healthy, color: chartColor.jade },
    { label: t("overview.accountNearLimit"), value: counts.near, color: chartColor.gold },
    { label: t("overview.accountLimited"), value: counts.limited, color: chartColor.cinnabar },
    { label: t("overview.accountAttention"), value: counts.attention, color: chartColor.muted },
  ];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
