import { AlertCircle, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface PageErrorBannerProps {
  title: string;
  description: string;
  actionLabel?: string;
  onRetry?: () => void;
  className?: string;
}

export function PageErrorBanner({
  title,
  description,
  actionLabel,
  onRetry,
  className,
}: PageErrorBannerProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-[12px] border border-cinnabar/30 bg-cinnabar/10 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <div className="flex min-w-0 gap-3">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-cinnabar" />
        <div className="min-w-0">
          <div className="font-semibold text-cinnabar">{title}</div>
          <div className="mt-0.5 break-words text-xs leading-5 text-muted-foreground">
            {description}
          </div>
        </div>
      </div>
      {onRetry && actionLabel && (
        <Button variant="outline" size="sm" onClick={onRetry} className="shrink-0">
          <RefreshCw className="h-3.5 w-3.5" />
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

interface PageListSkeletonProps {
  rows?: number;
  compact?: boolean;
  className?: string;
}

export function PageListSkeleton({ rows = 4, compact, className }: PageListSkeletonProps) {
  return (
    <div className={cn("divide-y divide-border", className)}>
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className={cn("px-5", compact ? "py-3" : "py-4")}>
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-2/5 max-w-[220px]" />
              <Skeleton className="h-3 w-4/5 max-w-[520px]" />
            </div>
            <div className="hidden shrink-0 gap-2 sm:flex">
              <Skeleton className="h-8 w-16 rounded-[8px]" />
              <Skeleton className="h-8 w-8 rounded-[8px]" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

interface SettingsSkeletonProps {
  rows?: number;
}

export function SettingsSkeleton({ rows = 4 }: SettingsSkeletonProps) {
  return (
    <div className="divide-y divide-border">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="flex items-center justify-between gap-4 px-5 py-4">
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-64 max-w-full" />
          </div>
          <Skeleton className="h-8 w-20 rounded-[999px]" />
        </div>
      ))}
    </div>
  );
}
