import { useState, useCallback } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { TFunction } from "i18next";
import { api } from "@/lib/api";
import { formatInvokeError } from "@/lib/invoke-error";
import { cn } from "@/lib/utils";
import { BentoCard } from "@/components/ui/bento-card";
import { VisualPageHeader } from "@/components/ui/visual-page-header";
import { Button } from "@/components/ui/button";
import { DonutChart, type DonutSegment } from "@/components/ui/svg-charts";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog";
import {
  Stethoscope,
  Trash2,
  RotateCw,
  RotateCcw,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  FolderOpen,
  ImageOff,
} from "lucide-react";

const MIN_FEEDBACK_MS = 800;

type AlignmentStatus = "ready" | "warning" | "blocked" | "manual";

interface AlignmentItem {
  key: string;
  label: string;
  detail: string;
  status: AlignmentStatus;
}

interface ActionResult {
  type: "success" | "error";
  message: string;
}

const chartColor = {
  jade: "hsl(var(--jade))",
  cyan: "hsl(var(--cyan))",
  gold: "hsl(var(--gold))",
  cinnabar: "hsl(var(--cinnabar))",
  muted: "hsl(var(--muted-foreground) / 0.45)",
};

export function MaintenancePage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [results, setResults] = useState<Record<string, ActionResult>>({});
  const [runningKeys, setRunningKeys] = useState<Record<string, boolean>>({});
  const [restartConfirmOpen, setRestartConfirmOpen] = useState(false);

  const alignmentQuery = useQuery({
    queryKey: ["maintenance", "feature-alignment"],
    queryFn: async () => {
      const [diagnose, installability, imageCompatibility] = await Promise.all([
        api.diagnose(),
        api.checkUpdateInstallability(),
        api.loadImageGenerationCompatibility(),
      ]);
      return { diagnose: diagnose.data, installability, imageCompatibility: imageCompatibility.data };
    },
    staleTime: 30_000,
  });

  const setActionResult = (key: string, result: ActionResult) => {
    setResults((prev) => ({ ...prev, [key]: result }));
  };

  const diagnoseMutation = useMutation({
    mutationFn: () => api.diagnose(),
    onSuccess: (res) => {
      const d = res.data;
      setActionResult("diagnose", {
        type: "success",
        message: t("maintenance.diagnoseResult", {
          os: d.platform.os,
          arch: d.platform.arch,
          version: d.coreVersion,
          count: d.registryState.accountCount,
        }),
      });
    },
    onError: (err) =>
      setActionResult("diagnose", {
        type: "error",
        message: formatInvokeError(err, t("common.toastErrorGenericDesc")),
      }),
  });

  const cleanMutation = useMutation({
    mutationFn: () => api.clean(),
    onSuccess: (res) => {
      queryClient.invalidateQueries();
      const d = res.data;
      setActionResult("clean", {
        type: "success",
        message: t("maintenance.cleanResult", {
          authBackups: d.authBackupsRemoved,
          registryBackups: d.registryBackupsRemoved,
          staleEntries: d.staleEntriesRemoved,
        }),
      });
    },
    onError: (err) =>
      setActionResult("clean", {
        type: "error",
        message: formatInvokeError(err, t("common.toastErrorGenericDesc")),
      }),
  });

  const rebuildMutation = useMutation({
    mutationFn: () => api.rebuildRegistry(),
    onSuccess: (res) => {
      queryClient.invalidateQueries();
      setActionResult("rebuild", {
        type: "success",
        message: t("maintenance.rebuildResult", { count: res.data.accountCount }),
      });
    },
    onError: (err) =>
      setActionResult("rebuild", {
        type: "error",
        message: formatInvokeError(err, t("common.toastErrorGenericDesc")),
      }),
  });

  const restartMutation = useMutation({
    mutationFn: () => api.restartCodex(),
    onSuccess: () => setActionResult("restart", { type: "success", message: t("maintenance.codexRestarted") }),
    onError: (err) =>
      setActionResult("restart", {
        type: "error",
        message: formatInvokeError(err, t("common.toastErrorGenericDesc")),
      }),
  });

  const imageCompatibilityMutation = useMutation({
    mutationFn: () => api.disableImageGenerationForRelay(),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["maintenance"] });
      setActionResult("image-compat", {
        type: "success",
        message: res.data.changed
          ? t("maintenance.imageCompatApplied")
          : t("maintenance.imageCompatAlreadyApplied"),
      });
    },
    onError: (err) =>
      setActionResult("image-compat", {
        type: "error",
        message: formatInvokeError(err, t("common.toastErrorGenericDesc")),
      }),
  });

  const runAction = useCallback(async (key: string, mutateAsync: () => Promise<unknown>) => {
    if (runningKeys[key]) return;
    flushSync(() => setRunningKeys((prev) => ({ ...prev, [key]: true })));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    const startedAt = Date.now();
    try {
      await mutateAsync();
    } finally {
      const elapsed = Date.now() - startedAt;
      if (elapsed < MIN_FEEDBACK_MS) {
        await new Promise((r) => setTimeout(r, MIN_FEEDBACK_MS - elapsed));
      }
      setRunningKeys((prev) => ({ ...prev, [key]: false }));
    }
  }, [runningKeys]);

  const handleRestartClick = () => {
    setRestartConfirmOpen(true);
  };

  const handleRestartConfirm = () => {
    setRestartConfirmOpen(false);
    runAction("restart", () => restartMutation.mutateAsync());
  };

  const openPath = (key: string, path: string) => {
    void runAction(key, async () => {
      try {
        await api.openPath(path);
      } catch (error) {
        setActionResult(key, {
          type: "error",
          message: formatInvokeError(error, t("maintenance.openPathFailedDesc")),
        });
      }
    });
  };

  const actions: {
    key: string;
    icon: typeof Stethoscope;
    iconColor: string;
    label: string;
    description: string;
    actionLabel: string;
    loadingLabel: string;
    onAction: () => void;
    variant?: "destructive";
  }[] = [
    {
      key: "diagnose",
      icon: Stethoscope,
      iconColor: "text-blue-500",
      label: t("maintenance.diagnose"),
      description: t("maintenance.diagnoseDesc"),
      actionLabel: t("maintenance.diagnoseAction"),
      loadingLabel: t("maintenance.diagnosing"),
      onAction: () => runAction("diagnose", () => diagnoseMutation.mutateAsync()),
    },
    {
      key: "clean",
      icon: Trash2,
      iconColor: "text-amber-500",
      label: t("maintenance.clean"),
      description: t("maintenance.cleanDesc"),
      actionLabel: t("maintenance.cleanAction"),
      loadingLabel: t("maintenance.cleaning"),
      onAction: () => runAction("clean", () => cleanMutation.mutateAsync()),
    },
    {
      key: "rebuild",
      icon: RotateCw,
      iconColor: "text-violet-500",
      label: t("maintenance.rebuild"),
      description: t("maintenance.rebuildDesc"),
      actionLabel: t("maintenance.rebuildAction"),
      loadingLabel: t("maintenance.rebuilding"),
      onAction: () => runAction("rebuild", () => rebuildMutation.mutateAsync()),
    },
    {
      key: "image-compat",
      icon: ImageOff,
      iconColor: "text-cyan",
      label: t("maintenance.imageCompat"),
      description: t("maintenance.imageCompatDesc"),
      actionLabel: t("maintenance.imageCompatAction"),
      loadingLabel: t("maintenance.running"),
      onAction: () => runAction("image-compat", () => imageCompatibilityMutation.mutateAsync()),
    },
    {
      key: "restart",
      icon: RotateCcw,
      iconColor: "text-red-500",
      label: t("maintenance.restartCodex"),
      description: t("maintenance.restartCodexDesc"),
      actionLabel: t("maintenance.restartCodexAction"),
      loadingLabel: t("maintenance.running"),
      onAction: handleRestartClick,
      variant: "destructive",
    },
  ];

  return (
    <div className="space-y-6">
      <VisualPageHeader
        title={t("maintenance.title")}
        description={t("maintenance.description")}
        icon={<ShieldCheck className="h-5 w-5" />}
        tone="jade"
        stat={{ label: t("maintenance.availableActions"), value: String(actions.length) }}
      />

      <BentoCard className="p-0">
        <div className="divide-y divide-border">
        {actions.map(({ key, icon: Icon, iconColor, label, description, actionLabel, loadingLabel, onAction, variant }) => {
          const result = results[key];
          const busy = !!runningKeys[key];
          return (
            <div key={key} className="px-5 py-4 transition-colors hover:bg-accent">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <Icon className={cn("h-[18px] w-[18px] shrink-0", iconColor)} />
                  <div className="min-w-0">
                    <span className="text-[14px] font-semibold">{label}</span>
                    <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">{description}</p>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onAction}
                  disabled={busy}
                  className={cn("shrink-0", variant === "destructive" ? "text-muted-foreground hover:bg-destructive hover:text-white hover:border-destructive" : "")}
                >
                  {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {busy ? loadingLabel : actionLabel}
                </Button>
              </div>
              {result && (
                <div
                  className={cn(
                    "mt-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs",
                    result.type === "success"
                      ? "border-emerald-500/20 bg-emerald-500/5 text-emerald-700 dark:text-emerald-400"
                      : "border-destructive/20 bg-destructive/5 text-destructive"
                  )}
                >
                  {result.type === "success" ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>{result.message}</span>
                </div>
              )}
            </div>
          );
        })}
        </div>
      </BentoCard>

      <FeatureAlignmentPanel
        loading={alignmentQuery.isFetching}
        data={alignmentQuery.data}
        onRefresh={() => alignmentQuery.refetch()}
        onOpenPath={openPath}
        runningKeys={runningKeys}
      />

      <AlertDialog open={restartConfirmOpen} onOpenChange={setRestartConfirmOpen}>
        <AlertDialogContent className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("maintenance.restartConfirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("maintenance.restartConfirmDesc")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleRestartConfirm}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {t("maintenance.restartCodexAction")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

type FeatureAlignmentData = {
  diagnose: Awaited<ReturnType<typeof api.diagnose>>["data"];
  installability: Awaited<ReturnType<typeof api.checkUpdateInstallability>>;
  imageCompatibility: Awaited<ReturnType<typeof api.loadImageGenerationCompatibility>>["data"];
};

function FeatureAlignmentPanel({
  loading,
  data,
  onRefresh,
  onOpenPath,
  runningKeys,
}: {
  loading: boolean;
  data?: FeatureAlignmentData;
  onRefresh: () => void;
  onOpenPath: (key: string, path: string) => void;
  runningKeys: Record<string, boolean>;
}) {
  const { t } = useTranslation();
  const diagnose = data?.diagnose;
  const installability = data?.installability;
  const imageCompatibility = data?.imageCompatibility;
  const accountCount = diagnose?.registryState.accountCount ?? 0;
  const paths = diagnose?.paths;
  const canInstall = installability?.canInstall ?? false;

  const items: AlignmentItem[] = [
    {
      key: "accounts",
      label: t("maintenance.alignmentAccounts"),
      detail: t("maintenance.alignmentAccountsDesc", { count: accountCount }),
      status: accountCount > 0 ? "ready" : "warning",
    },
    {
      key: "quota",
      label: t("maintenance.alignmentQuota"),
      detail: diagnose?.apiState.usageSuccessCount
        ? t("maintenance.alignmentQuotaDesc", {
            success: diagnose.apiState.usageSuccessCount,
            attempts: diagnose.apiState.usageAttemptCount,
          })
        : t("maintenance.alignmentQuotaPending"),
      status: diagnose?.apiState.usageSuccessCount ? "ready" : "manual",
    },
    {
      key: "autoswitch",
      label: t("maintenance.alignmentAutoSwitch"),
      detail: t("maintenance.alignmentAutoSwitchDesc"),
      status: accountCount >= 2 ? "ready" : "manual",
    },
    {
      key: "extensions",
      label: t("maintenance.alignmentExtensions"),
      detail: t("maintenance.alignmentExtensionsDesc"),
      status: "ready",
    },
    {
      key: "update",
      label: t("maintenance.alignmentUpdate"),
      detail: canInstall
        ? t("maintenance.alignmentUpdateReady")
        : t("maintenance.alignmentUpdateManual"),
      status: canInstall ? "ready" : "warning",
    },
    {
      key: "router",
      label: t("maintenance.alignmentRouter"),
      detail: t("maintenance.alignmentRouterDesc"),
      status: "manual",
    },
    {
      key: "image-compat",
      label: t("maintenance.alignmentImageCompat"),
      detail: imageCompatibility?.disabled
        ? t("maintenance.alignmentImageCompatReady")
        : t("maintenance.alignmentImageCompatPending"),
      status: imageCompatibility?.disabled ? "ready" : "warning",
    },
    {
      key: "voice",
      label: t("maintenance.alignmentVoice"),
      detail: t("maintenance.alignmentVoiceDesc"),
      status: "blocked",
    },
  ];
  const statusCounts = countAlignmentStatuses(items);
  const alignmentSegments = buildAlignmentSegments(statusCounts, t);
  const readyCount = statusCounts.ready;

  return (
    <BentoCard className="p-0">
      <div className="border-b border-border px-5 py-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <ShieldCheck className="h-[18px] w-[18px] shrink-0 text-jade" />
            <div className="min-w-0">
              <div className="text-[14px] font-semibold">{t("maintenance.alignmentTitle")}</div>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                {t("maintenance.alignmentDesc")}
              </p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={onRefresh} disabled={loading}>
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {t("maintenance.alignmentRefresh")}
          </Button>
        </div>
      </div>

      <div className="border-b border-border px-5 py-4">
        <div className="grid gap-4 lg:grid-cols-[180px_minmax(0,1fr)] lg:items-center">
          <div className="flex justify-center lg:justify-start">
            <DonutChart
              segments={alignmentSegments}
              centerLabel={`${readyCount}/${items.length}`}
              centerSub={t("maintenance.alignmentReadyShort")}
              size={140}
              renderTooltip={(index) => {
                const segment = alignmentSegments[index];
                return (
                  <div>
                    <div className="font-semibold text-foreground">{segment.label}</div>
                    <div className="text-muted-foreground">
                      {t("maintenance.alignmentCount", { count: segment.value })}
                    </div>
                  </div>
                );
              }}
            />
          </div>
          <div className="min-w-0">
            <div className="text-[13px] font-semibold">{t("maintenance.alignmentOverview")}</div>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {t("maintenance.alignmentOverviewDesc", {
                ready: readyCount,
                total: items.length,
              })}
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-4">
              {(["ready", "warning", "manual", "blocked"] as AlignmentStatus[]).map((status) => (
                <div key={status} className={cn("border-l-2 py-1 pl-3", alignmentStatusBorderClass(status))}>
                  <div className={cn("text-[18px] font-semibold leading-none", alignmentStatusTextClass(status))}>
                    {statusCounts[status]}
                  </div>
                  <div className="mt-1 text-[11px] text-muted-foreground">
                    {t(`maintenance.alignmentStatus.${status}`)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-0 divide-y divide-border lg:grid-cols-2 lg:divide-x lg:divide-y-0">
        <div className="divide-y divide-border">
          {items.map((item) => (
            <div key={item.key} className="flex items-start justify-between gap-4 px-5 py-3.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <AlignmentDot status={item.status} />
                  <span className="text-[13px] font-medium">{item.label}</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.detail}</p>
              </div>
              <span className={alignmentStatusClass(item.status)}>
                {t(`maintenance.alignmentStatus.${item.status}`)}
              </span>
            </div>
          ))}
        </div>

        <div className="divide-y divide-border">
          <AlignmentPathRow
            label={t("maintenance.alignmentCodexHome")}
            value={paths?.codexHome ?? t("common.loading")}
            onOpen={() => paths && onOpenPath("open-codex-home", paths.codexHome)}
            busy={!!runningKeys["open-codex-home"]}
          />
          <AlignmentPathRow
            label={t("maintenance.alignmentAccountsPath")}
            value={paths?.accountsPath ?? t("common.loading")}
            onOpen={() => paths && onOpenPath("open-accounts-path", paths.accountsPath)}
            busy={!!runningKeys["open-accounts-path"]}
          />
          <AlignmentPathRow
            label={t("maintenance.alignmentLogPath")}
            value={paths?.autoSwitchLogPath ?? t("common.loading")}
            onOpen={() => paths && onOpenPath("open-auto-switch-log", paths.autoSwitchLogPath)}
            busy={!!runningKeys["open-auto-switch-log"]}
          />
          <AlignmentPathRow
            label={t("maintenance.alignmentConfigPath")}
            value={paths?.configPath ?? t("common.loading")}
            onOpen={() => paths && onOpenPath("open-config-path", paths.configPath)}
            busy={!!runningKeys["open-config-path"]}
          />
          <AlignmentPathRow
            label={t("maintenance.alignmentAppPath")}
            value={installability?.bundlePath ?? installability?.executablePath ?? t("common.loading")}
            onOpen={() => {
              const path = installability?.bundlePath ?? installability?.executablePath;
              if (path) onOpenPath("open-app-path", path);
            }}
            busy={!!runningKeys["open-app-path"]}
          />
        </div>
      </div>
    </BentoCard>
  );
}

function AlignmentPathRow({
  label,
  value,
  onOpen,
  busy,
}: {
  label: string;
  value: string;
  onOpen: () => void;
  busy: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center justify-between gap-4 px-5 py-3.5">
      <div className="min-w-0">
        <div className="text-[13px] font-medium">{label}</div>
        <div className="mt-1 truncate font-mono text-[11px] text-muted-foreground">{value}</div>
      </div>
      <Button variant="outline" size="sm" onClick={onOpen} disabled={busy || value === t("common.loading")}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FolderOpen className="h-3.5 w-3.5" />}
        {t("maintenance.alignmentOpen")}
      </Button>
    </div>
  );
}

function AlignmentDot({ status }: { status: AlignmentStatus }) {
  return (
    <span
      className={cn(
        "h-2 w-2 shrink-0 rounded-[3px]",
        status === "ready" && "bg-jade",
        status === "warning" && "bg-gold",
        status === "manual" && "bg-cyan",
        status === "blocked" && "bg-cinnabar",
      )}
    />
  );
}

function alignmentStatusClass(status: AlignmentStatus) {
  return cn(
    "shrink-0 rounded-[6px] border px-2 py-1 text-[11px] font-medium",
    status === "ready" && "border-jade/25 bg-jade/8 text-jade",
    status === "warning" && "border-gold/30 bg-gold/8 text-gold",
    status === "manual" && "border-cyan/25 bg-cyan/8 text-cyan",
    status === "blocked" && "border-cinnabar/25 bg-cinnabar/8 text-cinnabar",
  );
}

function alignmentStatusBorderClass(status: AlignmentStatus) {
  return cn(
    status === "ready" && "border-jade",
    status === "warning" && "border-gold",
    status === "manual" && "border-cyan",
    status === "blocked" && "border-cinnabar",
  );
}

function alignmentStatusTextClass(status: AlignmentStatus) {
  return cn(
    status === "ready" && "text-jade",
    status === "warning" && "text-gold",
    status === "manual" && "text-cyan",
    status === "blocked" && "text-cinnabar",
  );
}

function countAlignmentStatuses(items: AlignmentItem[]): Record<AlignmentStatus, number> {
  return items.reduce<Record<AlignmentStatus, number>>(
    (counts, item) => {
      counts[item.status] += 1;
      return counts;
    },
    { ready: 0, warning: 0, manual: 0, blocked: 0 },
  );
}

function buildAlignmentSegments(
  counts: Record<AlignmentStatus, number>,
  t: TFunction,
): DonutSegment[] {
  return [
    { label: t("maintenance.alignmentStatus.ready"), value: counts.ready, color: chartColor.jade },
    { label: t("maintenance.alignmentStatus.warning"), value: counts.warning, color: chartColor.gold },
    { label: t("maintenance.alignmentStatus.manual"), value: counts.manual, color: chartColor.cyan },
    { label: t("maintenance.alignmentStatus.blocked"), value: counts.blocked, color: chartColor.cinnabar },
  ];
}
