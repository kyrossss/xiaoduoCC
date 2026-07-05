import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Copy, FolderOpen, MessageSquareText, RefreshCw, Search } from "lucide-react";

import { BentoCard } from "@/components/ui/bento-card";
import { Button } from "@/components/ui/button";
import { ButtonBusyContent } from "@/components/ui/button-busy-content";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { VisualPageHeader } from "@/components/ui/visual-page-header";
import { PageErrorBanner, PageListSkeleton } from "@/components/ui/page-state";
import { toast } from "@/hooks/use-toast";
import { api } from "@/lib/api";
import { formatInvokeError } from "@/lib/invoke-error";
import { formatDateTime } from "@/lib/format-time";
import type { RecentSessionItem, SessionDetailPayload } from "@/types";

const SESSION_LIMIT = 50;

export function SessionsPage() {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [previewPath, setPreviewPath] = useState<string | null>(null);
  const sessionsQuery = useQuery({
    queryKey: ["sessions", "recent", SESSION_LIMIT],
    queryFn: () => api.loadRecentSessions(SESSION_LIMIT),
  });

  const payload = sessionsQuery.data?.data;
  const sessions = payload?.items ?? [];
  const filteredSessions = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return sessions;
    return sessions.filter((session) =>
      `${session.title} ${session.path}`.toLowerCase().includes(needle),
    );
  }, [query, sessions]);

  const copyPath = (path: string) => {
    void navigator.clipboard
      .writeText(path)
      .then(() => {
        toast({
          title: t("sessions.pathCopied"),
          description: t("sessions.pathCopiedDesc"),
        });
      })
      .catch((error) => {
        toast({
          title: t("sessions.copyPathFailed"),
          description: formatInvokeError(error, t("sessions.copyPathFailedDesc")),
          variant: "destructive",
        });
      });
  };

  const openPath = (path?: string) => {
    if (!path) return;
    void api.openPath(path).catch((error) => {
      toast({
        title: t("common.error"),
        description: formatInvokeError(error, t("common.toastErrorGenericDesc")),
        variant: "destructive",
      });
    });
  };

  return (
    <div className="space-y-6">
      <VisualPageHeader
        title={t("sessions.title")}
        description={t("sessions.description")}
        icon={<MessageSquareText className="h-5 w-5" />}
        tone={sessions.length > 0 ? "cyan" : "muted"}
        stat={{ label: t("sessions.totalSessions"), value: String(payload?.total ?? 0) }}
        actions={
          <>
          <Button
            variant="outline"
            size="sm"
            onClick={() => sessionsQuery.refetch()}
            disabled={sessionsQuery.isFetching}
          >
            <ButtonBusyContent
              busy={sessionsQuery.isFetching}
              idleIcon={<RefreshCw />}
              idleLabel={t("common.refresh")}
              busyLabel={t("common.refreshing")}
            />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => openPath(payload?.sessionsDir)}
            disabled={!payload?.sessionsDir}
          >
            <FolderOpen />
            {t("sessions.openSessionsFolder")}
          </Button>
          </>
        }
      />

      <BentoCard compact>
        <div className="flex items-center gap-2 rounded-[10px] border border-border bg-background px-3 py-2">
          <Search className="h-4 w-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("sessions.searchPlaceholder")}
            className="h-auto border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
          />
        </div>
        <div className="mt-2 truncate font-mono text-[10.5px] text-muted-foreground">
          {payload?.sessionsDir ?? "~/.codex/sessions"}
        </div>
      </BentoCard>

      {sessionsQuery.isError && (
        <PageErrorBanner
          title={t("common.error")}
          description={formatInvokeError(sessionsQuery.error, t("common.toastErrorGenericDesc"))}
          actionLabel={t("overview.retry")}
          onRetry={() => void sessionsQuery.refetch()}
        />
      )}

      <BentoCard className="p-0">
        {sessionsQuery.isLoading ? (
          <PageListSkeleton rows={6} />
        ) : filteredSessions.length === 0 ? (
          <div className="flex min-h-[320px] flex-col items-center justify-center px-6 text-center">
            <MessageSquareText className="h-10 w-10 text-muted-foreground/40" />
            <div className="mt-4 text-sm font-semibold">{t("sessions.emptyTitle")}</div>
            <p className="mt-2 max-w-md text-xs leading-5 text-muted-foreground">
              {query ? t("sessions.emptySearchDesc") : t("sessions.emptyDesc")}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {filteredSessions.map((session) => (
              <SessionRow
                key={`${session.id}-${session.path}`}
                session={session}
                onCopy={() => copyPath(session.path)}
                onOpen={() => openPath(session.path)}
                onPreview={() => setPreviewPath(session.path)}
              />
            ))}
          </div>
        )}
      </BentoCard>
      <SessionPreviewDialog
        path={previewPath}
        open={Boolean(previewPath)}
        onOpenChange={(open) => !open && setPreviewPath(null)}
        onCopyPath={copyPath}
        onOpenPath={openPath}
      />
    </div>
  );
}

function SessionRow({
  session,
  onCopy,
  onOpen,
  onPreview,
}: {
  session: RecentSessionItem;
  onCopy: () => void;
  onOpen: () => void;
  onPreview: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="px-5 py-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <button type="button" onClick={onPreview} className="min-w-0 text-left">
          <div className="flex items-center gap-2">
            <MessageSquareText className="h-4 w-4 shrink-0 text-cyan" />
            <span className="truncate text-sm font-semibold">{session.title}</span>
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
            <span>{formatDateTime(session.updatedAt)}</span>
            <span>{formatBytes(session.sizeBytes)}</span>
          </div>
          <div className="mt-2 truncate font-mono text-[10.5px] text-muted-foreground">
            {session.path}
          </div>
        </button>
        <div className="flex shrink-0 gap-2">
          <Button variant="outline" size="xs" onClick={onPreview}>
            <MessageSquareText className="h-3 w-3" />
            {t("sessions.preview")}
          </Button>
          <Button variant="outline" size="xs" onClick={onCopy}>
            <Copy className="h-3 w-3" />
            {t("sessions.copyPath")}
          </Button>
          <Button variant="outline" size="xs" onClick={onOpen}>
            <FolderOpen className="h-3 w-3" />
            {t("sessions.openSession")}
          </Button>
        </div>
      </div>
    </div>
  );
}

function SessionPreviewDialog({
  path,
  open,
  onOpenChange,
  onCopyPath,
  onOpenPath,
}: {
  path: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCopyPath: (path: string) => void;
  onOpenPath: (path?: string) => void;
}) {
  const { t } = useTranslation();
  const detailQuery = useQuery({
    queryKey: ["sessions", "detail", path],
    queryFn: () => api.loadSessionDetail(path ?? ""),
    enabled: open && Boolean(path),
  });
  const detail = detailQuery.data?.data;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{detail?.title ?? t("sessions.previewTitle")}</DialogTitle>
          <DialogDescription>
            {detail ? formatSessionMeta(detail, t) : t("common.loading")}
          </DialogDescription>
        </DialogHeader>
        {detailQuery.isLoading ? (
          <div className="py-12 text-center text-sm text-muted-foreground">{t("common.loading")}</div>
        ) : detailQuery.isError ? (
          <div className="rounded-[10px] border border-cinnabar/30 bg-cinnabar/10 px-3 py-2 text-sm text-cinnabar">
            {t("sessions.previewFailed")}
          </div>
        ) : detail ? (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="xs" onClick={() => onCopyPath(detail.path)}>
                <Copy className="h-3 w-3" />
                {t("sessions.copyPath")}
              </Button>
              <Button variant="outline" size="xs" onClick={() => onOpenPath(detail.path)}>
                <FolderOpen className="h-3 w-3" />
                {t("sessions.openSession")}
              </Button>
            </div>
            <div className="max-h-[min(58vh,520px)] space-y-2 overflow-y-auto pr-1">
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
            {detail.truncated && (
              <div className="text-[11px] text-muted-foreground">{t("sessions.previewTruncated")}</div>
            )}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function formatSessionMeta(detail: SessionDetailPayload, t: ReturnType<typeof useTranslation>["t"]): string {
  const cwd = detail.cwd ? `${t("sessions.cwd")}: ${detail.cwd} · ` : "";
  return `${cwd}${formatDateTime(detail.updatedAt)} · ${formatBytes(detail.sizeBytes)}`;
}

function displayRole(role: string, t: ReturnType<typeof useTranslation>["t"]): string {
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
