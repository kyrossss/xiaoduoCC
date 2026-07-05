import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { BentoCard } from "@/components/ui/bento-card";
import { VisualPageHeader } from "@/components/ui/visual-page-header";
import { Button } from "@/components/ui/button";
import { PageErrorBanner, PageListSkeleton } from "@/components/ui/page-state";
import { SegmentedOptions } from "@/components/ui/segmented-options";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "@/hooks/use-toast";
import { formatDateTime } from "@/lib/format-time";
import { formatInvokeError } from "@/lib/invoke-error";
import {
  Sparkles,
  Upload,
  Trash2,
  RotateCcw,
  Archive,
  Copy,
  FolderOpen,
} from "lucide-react";

type Tab = "installed" | "backups";

export function SkillsPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("installed");
  const [removing, setRemoving] = useState<string | null>(null);
  const [deletingBackup, setDeletingBackup] = useState<string | null>(null);

  const skillsQuery = useQuery({
    queryKey: ["installed-skills"],
    queryFn: () => api.loadInstalledSkills(),
    staleTime: Infinity,
  });

  const backupsQuery = useQuery({
    queryKey: ["skill-backups"],
    queryFn: () => api.loadSkillBackups(),
    enabled: tab === "backups",
  });

  useEffect(() => {
    if (!skillsQuery.isError) return;
    toast({
      title: t("common.error"),
      description: formatInvokeError(skillsQuery.error, t("common.toastErrorGenericDesc")),
      variant: "destructive",
    });
  }, [skillsQuery.error, skillsQuery.isError, t]);

  useEffect(() => {
    if (!backupsQuery.isError) return;
    toast({
      title: t("common.error"),
      description: formatInvokeError(backupsQuery.error, t("common.toastErrorGenericDesc")),
      variant: "destructive",
    });
  }, [backupsQuery.error, backupsQuery.isError, t]);

  const importMutation = useMutation({
    mutationFn: async () => {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const path = await open({ directory: true });
      if (typeof path === "string") return api.importSkill(path);
      throw new Error("cancelled");
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["installed-skills"] }),
    onError: (error) => {
      if (formatInvokeError(error) === "cancelled") return;
      toast({
        title: t("common.error"),
        description: formatInvokeError(error, t("common.toastErrorGenericDesc")),
        variant: "destructive",
      });
    },
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => api.removeSkill(id),
    onSuccess: () => {
      setRemoving(null);
      queryClient.invalidateQueries({ queryKey: ["installed-skills"] });
      queryClient.invalidateQueries({ queryKey: ["skill-backups"] });
    },
    onError: (error) => {
      toast({
        title: t("common.error"),
        description: formatInvokeError(error, t("common.toastErrorGenericDesc")),
        variant: "destructive",
      });
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) => api.restoreSkillBackup(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["installed-skills"] });
      queryClient.invalidateQueries({ queryKey: ["skill-backups"] });
    },
    onError: (error) => {
      toast({
        title: t("common.error"),
        description: formatInvokeError(error, t("common.toastErrorGenericDesc")),
        variant: "destructive",
      });
    },
  });

  const deleteBackupMutation = useMutation({
    mutationFn: (id: string) => api.deleteSkillBackup(id),
    onSuccess: () => {
      setDeletingBackup(null);
      queryClient.invalidateQueries({ queryKey: ["skill-backups"] });
    },
    onError: (error) => {
      toast({
        title: t("common.error"),
        description: formatInvokeError(error, t("common.toastErrorGenericDesc")),
        variant: "destructive",
      });
    },
  });

  const skills = skillsQuery.data?.data.items ?? [];
  const backups = backupsQuery.data?.data.items ?? [];
  const skillsRootPath = skillsQuery.data?.data.rootPath ?? "";
  const backupsRootPath = backupsQuery.data?.data.rootPath ?? "";

  const copyPath = (path: string) => {
    void navigator.clipboard
      .writeText(path)
      .then(() => {
        toast({
          title: t("skills.pathCopied"),
          description: t("skills.pathCopiedDesc"),
          variant: "default",
        });
      })
      .catch((error) => {
        toast({
          title: t("skills.copyPathFailed"),
          description: formatInvokeError(error, t("skills.copyPathFailedDesc")),
          variant: "destructive",
        });
      });
  };

  const openPath = (path: string) => {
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
        title={t("skills.title")}
        description={t("skills.description")}
        icon={<Sparkles className="h-5 w-5" />}
        tone={skills.length > 0 ? "jade" : "muted"}
        stat={{ label: t("skills.skillCount"), value: String(skills.length) }}
        actions={
          <>
          <SegmentedOptions
            items={[
              { value: "installed", label: t("skills.installed") },
              { value: "backups", label: t("skills.backups") },
            ]}
            value={tab}
            onChange={(value) => setTab(value as Tab)}
          />
          <Button size="sm" onClick={() => importMutation.mutate()} disabled={importMutation.isPending}>
            <Upload className="h-3.5 w-3.5" />
            {t("skills.import")}
          </Button>
          </>
        }
      />

      {/* Stats row */}
      <div className="grid grid-cols-4 gap-4">
        <BentoCard compact>
          <span className="text-xs text-muted-foreground">{t("skills.skillCount")}</span>
          <span className="mt-1 text-lg font-semibold">{skills.length}</span>
        </BentoCard>
        <BentoCard compact>
          <span className="text-xs text-muted-foreground">{t("skills.backupCount")}</span>
          <span className="mt-1 text-lg font-semibold">{backups.length}</span>
        </BentoCard>
        <BentoCard compact>
          <span className="text-xs text-muted-foreground">{t("skills.rootPath")}</span>
          <div className="mt-1 flex items-center gap-1.5">
            <button
              className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
              title={skillsRootPath}
              onClick={() => copyPath(skillsRootPath)}
            >
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{skillsRootPath}</span>
              <Copy className="h-3 w-3 shrink-0 text-muted-foreground" />
            </button>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => openPath(skillsRootPath)}
              disabled={!skillsRootPath}
              title={t("skills.openRootPath")}
            >
              <FolderOpen className="h-3.5 w-3.5" />
            </Button>
          </div>
        </BentoCard>
        <BentoCard compact>
          <span className="text-xs text-muted-foreground">{t("skills.backupRootPath")}</span>
          <div className="mt-1 flex items-center gap-1.5">
            <button
              className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
              title={backupsRootPath}
              onClick={() => copyPath(backupsRootPath)}
            >
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{backupsRootPath}</span>
              <Copy className="h-3 w-3 shrink-0 text-muted-foreground" />
            </button>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => openPath(backupsRootPath)}
              disabled={!backupsRootPath}
              title={t("skills.openBackupRootPath")}
            >
              <FolderOpen className="h-3.5 w-3.5" />
            </Button>
          </div>
        </BentoCard>
      </div>

      {skillsQuery.isError && (
        <PageErrorBanner
          title={t("common.error")}
          description={formatInvokeError(skillsQuery.error, t("common.toastErrorGenericDesc"))}
          actionLabel={t("overview.retry")}
          onRetry={() => void skillsQuery.refetch()}
        />
      )}
      {tab === "backups" && backupsQuery.isError && (
        <PageErrorBanner
          title={t("common.error")}
          description={formatInvokeError(backupsQuery.error, t("common.toastErrorGenericDesc"))}
          actionLabel={t("overview.retry")}
          onRetry={() => void backupsQuery.refetch()}
        />
      )}

      {/* List content */}
      {tab === "installed" ? (
        skillsQuery.isLoading ? (
          <BentoCard className="p-0">
            <PageListSkeleton rows={5} />
          </BentoCard>
        ) : skills.length === 0 ? (
          <BentoCard>
            <div className="flex h-48 flex-col items-center justify-center">
              <Sparkles className="h-10 w-10 text-muted-foreground/40" />
              <p className="mt-3 text-sm text-muted-foreground">{t("skills.empty")}</p>
            </div>
          </BentoCard>
        ) : (
          <BentoCard className="p-0">
            <div className="divide-y divide-border">
              {skills.map((skill) => (
                <div
                  key={skill.id}
                  className="group flex items-center justify-between px-5 py-4 transition-colors hover:bg-accent"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-semibold">{skill.title || skill.name}</p>
                    {skill.summary && (
                      <p className="mt-1.5 truncate text-[13px] text-muted-foreground">{skill.summary}</p>
                    )}
                  </div>
                  <div className="ml-4 flex shrink-0 items-center gap-2 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                    <Button
                      variant="outline"
                      size="icon-sm"
                      onClick={() => setRemoving(skill.id)}
                      className="text-muted-foreground hover:bg-destructive hover:text-white hover:border-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </BentoCard>
        )
      ) : backupsQuery.isLoading ? (
        <BentoCard className="p-0">
          <PageListSkeleton rows={5} />
        </BentoCard>
      ) : backups.length === 0 ? (
        <BentoCard>
          <div className="flex h-48 flex-col items-center justify-center">
            <Archive className="h-10 w-10 text-muted-foreground/40" />
            <p className="mt-3 text-sm text-muted-foreground">{t("skills.noBackups")}</p>
          </div>
        </BentoCard>
      ) : (
        <BentoCard className="p-0">
          <div className="divide-y divide-border">
            {backups.map((backup) => (
              <div
                key={backup.id}
                className="group flex items-center justify-between px-5 py-4 transition-colors hover:bg-accent"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold">{backup.title || backup.name}</p>
                  <p className="mt-1.5 text-[13px] text-muted-foreground">
                    {formatDateTime(backup.createdAt)} · {backup.relativePath}
                  </p>
                </div>
                <div className="ml-4 flex shrink-0 items-center gap-2 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                  <Button variant="outline" size="sm" onClick={() => restoreMutation.mutate(backup.id)} disabled={restoreMutation.isPending}>
                    <RotateCcw className="h-3.5 w-3.5" />
                    {t("skills.restore")}
                  </Button>
                  <Button
                    variant="outline"
                    size="icon-sm"
                    onClick={() => setDeletingBackup(backup.id)}
                    className="text-muted-foreground hover:bg-destructive hover:text-white hover:border-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </BentoCard>
      )}

      {/* Remove skill confirm dialog */}
      <AlertDialog
        open={removing !== null}
        onOpenChange={(v) => !v && !removeMutation.isPending && setRemoving(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("skills.remove")}</AlertDialogTitle>
            <AlertDialogDescription>{t("skills.confirmRemove")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removeMutation.isPending}>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={removeMutation.isPending}
              onClick={() => removing && removeMutation.mutate(removing)}
            >
              {t("skills.remove")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete backup confirm dialog */}
      <AlertDialog
        open={deletingBackup !== null}
        onOpenChange={(v) => !v && !deleteBackupMutation.isPending && setDeletingBackup(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("skills.deleteBackup")}</AlertDialogTitle>
            <AlertDialogDescription>{t("skills.confirmDeleteBackup")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteBackupMutation.isPending}>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteBackupMutation.isPending}
              onClick={() => deletingBackup && deleteBackupMutation.mutate(deletingBackup)}
            >
              {t("skills.deleteBackup")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
