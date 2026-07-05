import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  Gauge,
  RefreshCw,
  Route,
  ShieldCheck,
  UserRound,
} from "lucide-react";

import { BentoCard } from "@/components/ui/bento-card";
import { Button } from "@/components/ui/button";
import { ButtonBusyContent } from "@/components/ui/button-busy-content";
import { Badge } from "@/components/ui/badge";
import { PageErrorBanner, PageListSkeleton } from "@/components/ui/page-state";
import { VisualPageHeader } from "@/components/ui/visual-page-header";
import { toast } from "@/hooks/use-toast";
import { api } from "@/lib/api";
import { formatDateTime, formatRelative } from "@/lib/format-time";
import { formatInvokeError } from "@/lib/invoke-error";
import { cn } from "@/lib/utils";
import type { AccountSummaryPayload, RateLimitWindow } from "@/types";

type ActionKey = "launch" | "import" | "rebuild" | "usage" | "preview";

export function AccountsPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const accountsQuery = useQuery({
    queryKey: ["accounts"],
    queryFn: () => api.listAccounts(),
  });

  const accounts = accountsQuery.data?.data.items ?? [];
  const payload = accountsQuery.data?.data;
  const active = accounts.find((account) => account.active) ?? null;

  const invalidateAccounts = () => {
    queryClient.invalidateQueries({ queryKey: ["accounts"] });
    queryClient.invalidateQueries({ queryKey: ["overview"] });
    queryClient.invalidateQueries({ queryKey: ["maintenance"] });
  };

  const launchMutation = useMutation({
    mutationFn: () => api.launchCodex(),
    onSuccess: () =>
      toast({
        title: t("accounts.codexOpened"),
        description: t("accounts.codexOpenedDesc"),
      }),
    onError: (error) =>
      toast({
        title: t("accounts.codexOpenFailed"),
        description: formatInvokeError(error, t("accounts.codexOpenFailedDesc")),
        variant: "destructive",
      }),
  });

  const importMutation = useMutation({
    mutationFn: () => api.importCurrentAccount(),
    onSuccess: (res) => {
      invalidateAccounts();
      toast({
        title: t("accounts.importSuccess"),
        description: t("accounts.importSuccessDesc", { count: res.data.accountCount }),
      });
    },
    onError: (error) =>
      toast({
        title: t("accounts.importFailed"),
        description: formatInvokeError(error, t("accounts.importFailedDesc")),
        variant: "destructive",
      }),
  });

  const rebuildMutation = useMutation({
    mutationFn: () => api.rebuildRegistry(),
    onSuccess: (res) => {
      invalidateAccounts();
      toast({
        title: t("accounts.rebuildSuccess"),
        description: t("accounts.rebuildSuccessDesc", { count: res.data.accountCount }),
      });
    },
    onError: (error) =>
      toast({
        title: t("accounts.rebuildFailed"),
        description: formatInvokeError(error, t("accounts.rebuildFailedDesc")),
        variant: "destructive",
      }),
  });

  const usageMutation = useMutation({
    mutationFn: () => api.loadUsage(),
    onSuccess: (res) => {
      invalidateAccounts();
      toast({
        title: t("accounts.usageRefreshSuccess"),
        description: res.data.reachable
          ? t("accounts.usageRefreshSuccessDesc")
          : formatInvokeError(res.data.error, t("accounts.usageRefreshPartialDesc")),
      });
    },
    onError: (error) =>
      toast({
        title: t("accounts.usageRefreshFailed"),
        description: formatInvokeError(error, t("accounts.usageRefreshFailedDesc")),
        variant: "destructive",
      }),
  });

  const previewMutation = useMutation({
    mutationFn: () => api.previewAutoSwitch(),
    onSuccess: (res) => {
      invalidateAccounts();
      toast({
        title: t("accounts.previewSuccess"),
        description: res.data.decision.message,
      });
    },
    onError: (error) =>
      toast({
        title: t("accounts.previewFailed"),
        description: formatInvokeError(error, t("accounts.previewFailedDesc")),
        variant: "destructive",
      }),
  });

  const busy: Record<ActionKey, boolean> = {
    launch: launchMutation.isPending,
    import: importMutation.isPending,
    rebuild: rebuildMutation.isPending,
    usage: usageMutation.isPending,
    preview: previewMutation.isPending,
  };

  const openPath = (path?: string) => {
    if (!path) return;
    void api.openPath(path).catch((error) => {
      toast({
        title: t("accounts.openPathFailed"),
        description: formatInvokeError(error, t("accounts.openPathFailedDesc")),
        variant: "destructive",
      });
    });
  };

  const copyPath = (path?: string) => {
    if (!path) return;
    void navigator.clipboard
      .writeText(path)
      .then(() => {
        toast({
          title: t("accounts.pathCopied"),
          description: t("accounts.pathCopiedDesc"),
        });
      })
      .catch((error) => {
        toast({
          title: t("accounts.copyPathFailed"),
          description: formatInvokeError(error, t("accounts.copyPathFailedDesc")),
          variant: "destructive",
        });
      });
  };

  return (
    <div className="space-y-6">
      <VisualPageHeader
        title={t("accounts.title")}
        description={t("accounts.description")}
        icon={<UserRound className="h-5 w-5" />}
        tone={accounts.length > 0 ? "jade" : "gold"}
        stat={{ label: t("accounts.totalAccounts"), value: String(payload?.total ?? 0) }}
        actions={
          <>
          <Button variant="outline" size="sm" onClick={() => launchMutation.mutate()} disabled={busy.launch}>
            <ButtonBusyContent
              busy={busy.launch}
              idleIcon={<ExternalLink />}
              idleLabel={t("accounts.openCodex")}
              busyLabel={t("accounts.opening")}
            />
          </Button>
          <Button size="sm" onClick={() => importMutation.mutate()} disabled={busy.import}>
            <ButtonBusyContent
              busy={busy.import}
              idleIcon={<Download />}
              idleLabel={t("accounts.syncCurrent")}
              busyLabel={t("accounts.syncing")}
            />
          </Button>
          <Button variant="outline" size="sm" onClick={() => rebuildMutation.mutate()} disabled={busy.rebuild}>
            <ButtonBusyContent
              busy={busy.rebuild}
              idleIcon={<RefreshCw />}
              idleLabel={t("accounts.rebuild")}
              busyLabel={t("accounts.rebuilding")}
            />
          </Button>
          </>
        }
      />

      {accountsQuery.isError && (
        <PageErrorBanner
          title={t("common.error")}
          description={formatInvokeError(accountsQuery.error, t("common.toastErrorGenericDesc"))}
          actionLabel={t("overview.retry")}
          onRetry={() => void accountsQuery.refetch()}
        />
      )}

      <BentoCard compact className="overflow-visible">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Route className="h-4 w-4 text-cyan" />
              {t("accounts.safeActions")}
            </div>
            <p className="mt-1 max-w-2xl text-xs leading-5 text-muted-foreground">
              {t("accounts.safeActionsDesc")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => usageMutation.mutate()} disabled={busy.usage || !active}>
              <ButtonBusyContent
                busy={busy.usage}
                idleIcon={<Gauge />}
                idleLabel={t("accounts.refreshUsage")}
                busyLabel={t("common.refreshing")}
              />
            </Button>
            <Button variant="outline" size="sm" onClick={() => previewMutation.mutate()} disabled={busy.preview}>
              <ButtonBusyContent
                busy={busy.preview}
                idleIcon={<ShieldCheck />}
                idleLabel={t("accounts.previewSwitch")}
                busyLabel={t("accounts.previewing")}
              />
            </Button>
            <Button variant="outline" size="sm" onClick={() => openPath(payload?.accountsPath)} disabled={!payload?.accountsPath}>
              <FolderOpen />
              {t("accounts.openAccountsFolder")}
            </Button>
          </div>
        </div>
      </BentoCard>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <BentoCard className="p-0">
          {accountsQuery.isLoading ? (
            <PageListSkeleton rows={5} />
          ) : accountsQuery.isError ? (
            <div className="px-5 py-12 text-center text-sm text-muted-foreground">
              {t("accounts.loadFailed")}
            </div>
          ) : accounts.length === 0 ? (
            <EmptyAccounts onLaunch={() => launchMutation.mutate()} onImport={() => importMutation.mutate()} busy={busy} />
          ) : (
            <div className="divide-y divide-border">
              {accounts.map((account) => (
                <AccountRow
                  key={account.accountKey}
                  account={account}
                  onCopyPath={() => copyPath(account.snapshotPath)}
                  onOpenPath={() => openPath(account.snapshotPath)}
                />
              ))}
            </div>
          )}
        </BentoCard>

        <BentoCard compact>
          <div className="flex items-center gap-2 text-sm font-semibold">
            <FolderOpen className="h-4 w-4 text-jade" />
            {t("accounts.localFiles")}
          </div>
          <div className="mt-4 space-y-3">
            <PathRow label={t("accounts.authPath")} path={payload?.authPath} onCopy={copyPath} onOpen={openPath} />
            <PathRow label={t("accounts.registryPath")} path={payload?.registryPath} onCopy={copyPath} onOpen={openPath} />
            <PathRow label={t("accounts.quotaStorePath")} path={payload?.quotaStorePath} onCopy={copyPath} onOpen={openPath} />
            <PathRow label={t("accounts.accountsPath")} path={payload?.accountsPath} onCopy={copyPath} onOpen={openPath} />
          </div>
        </BentoCard>
      </div>
    </div>
  );
}

function EmptyAccounts({
  onLaunch,
  onImport,
  busy,
}: {
  onLaunch: () => void;
  onImport: () => void;
  busy: Record<ActionKey, boolean>;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-[320px] flex-col items-center justify-center px-6 text-center">
      <UserRound className="h-10 w-10 text-muted-foreground/40" />
      <div className="mt-4 text-sm font-semibold">{t("accounts.emptyTitle")}</div>
      <p className="mt-2 max-w-md text-xs leading-5 text-muted-foreground">{t("accounts.emptyDesc")}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Button variant="outline" size="sm" onClick={onLaunch} disabled={busy.launch}>
          <ButtonBusyContent
            busy={busy.launch}
            idleIcon={<ExternalLink />}
            idleLabel={t("accounts.openCodex")}
            busyLabel={t("accounts.opening")}
          />
        </Button>
        <Button size="sm" onClick={onImport} disabled={busy.import}>
          <ButtonBusyContent
            busy={busy.import}
            idleIcon={<Download />}
            idleLabel={t("accounts.syncCurrent")}
            busyLabel={t("accounts.syncing")}
          />
        </Button>
      </div>
    </div>
  );
}

function AccountRow({
  account,
  onCopyPath,
  onOpenPath,
}: {
  account: AccountSummaryPayload;
  onCopyPath: () => void;
  onOpenPath: () => void;
}) {
  const { t } = useTranslation();
  const primary = account.cachedPrimaryWindow;
  const weekly = account.cachedSecondaryWindow;
  return (
    <div className={cn("px-5 py-4", account.active && "bg-primary/5")}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-[14px] font-semibold">{account.displayName}</span>
            {account.active && (
              <Badge variant="outline" className="border-jade/35 bg-jade/10 text-jade">
                <CheckCircle2 className="mr-1 h-3 w-3" />
                {t("accounts.active")}
              </Badge>
            )}
            <Badge variant="outline" className="border-border text-muted-foreground">
              {account.authMode}
            </Badge>
            <Badge variant="outline" className="border-border text-muted-foreground">
              {account.plan}
            </Badge>
            {!account.snapshotExists && (
              <Badge variant="outline" className="border-cinnabar/35 bg-cinnabar/10 text-cinnabar">
                {t("accounts.snapshotMissing")}
              </Badge>
            )}
          </div>
          <div className="mt-1 truncate text-xs text-muted-foreground">{account.email}</div>
          <div className="mt-2 grid gap-2 text-[11px] text-muted-foreground sm:grid-cols-2">
            <span>{t("accounts.createdAt")}: {formatDateTime(account.createdAt)}</span>
            <span>
              {t("accounts.lastUsed")}:{" "}
              {account.lastUsedAt ? formatRelative(account.lastUsedAt) : t("accounts.never")}
            </span>
          </div>
        </div>

        <div className="grid min-w-0 gap-2 sm:grid-cols-2 lg:w-[360px]">
          <QuotaChip label={t("accounts.primaryWindow")} window={primary} />
          <QuotaChip label={t("accounts.weeklyWindow")} window={weekly} />
        </div>
      </div>

      <div className="mt-3 flex flex-col gap-2 border-t border-border/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 truncate font-mono text-[10.5px] text-muted-foreground">
          {account.snapshotPath}
        </div>
        <div className="flex shrink-0 gap-2">
          <Button variant="outline" size="xs" onClick={onCopyPath}>
            <Copy className="h-3 w-3" />
            {t("accounts.copyPath")}
          </Button>
          <Button variant="outline" size="xs" onClick={onOpenPath} disabled={!account.snapshotExists}>
            <FolderOpen className="h-3 w-3" />
            {t("accounts.openSnapshot")}
          </Button>
        </div>
      </div>
      {account.quotaCapturedAt && (
        <div className="mt-2 text-[11px] text-muted-foreground">
          {t("accounts.quotaCapturedAt")}: {formatRelative(account.quotaCapturedAt)}
          {account.tokenStatus ? ` · ${account.tokenStatus}` : ""}
        </div>
      )}
    </div>
  );
}

function QuotaChip({ label, window }: { label: string; window: RateLimitWindow | null }) {
  const { t } = useTranslation();
  const remaining = window?.remainingPercent;
  const tone =
    remaining == null ? "bg-muted-foreground/30" : remaining <= 15 ? "bg-cinnabar" : remaining <= 35 ? "bg-gold" : "bg-jade";
  return (
    <div className="rounded-[10px] border border-border bg-background px-3 py-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-muted-foreground">{label}</span>
        <span className="text-xs font-semibold">
          {remaining == null ? t("accounts.noQuota") : t("accounts.remainingPercent", { value: remaining })}
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full", tone)} style={{ width: `${remaining ?? 0}%` }} />
      </div>
    </div>
  );
}

function PathRow({
  label,
  path,
  onCopy,
  onOpen,
}: {
  label: string;
  path?: string;
  onCopy: (path?: string) => void;
  onOpen: (path?: string) => void;
}) {
  return (
    <div className="rounded-[10px] border border-border bg-background px-3 py-2">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="mt-1 flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-mono text-[10.5px]">{path ?? "-"}</span>
        <button type="button" onClick={() => onCopy(path)} disabled={!path} className="text-muted-foreground hover:text-foreground disabled:opacity-40">
          <Copy className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={() => onOpen(path)} disabled={!path} className="text-muted-foreground hover:text-foreground disabled:opacity-40">
          <FolderOpen className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
