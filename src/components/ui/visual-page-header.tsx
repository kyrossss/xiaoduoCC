import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type VisualTone = "jade" | "cyan" | "gold" | "cinnabar" | "muted";

const toneClasses: Record<VisualTone, { rail: string; icon: string; tile: string; text: string }> = {
  jade: {
    rail: "border-jade/35",
    icon: "bg-jade text-background",
    tile: "border-jade/20 bg-jade/8",
    text: "text-jade",
  },
  cyan: {
    rail: "border-cyan/35",
    icon: "bg-cyan text-background",
    tile: "border-cyan/20 bg-cyan/8",
    text: "text-cyan",
  },
  gold: {
    rail: "border-gold/35",
    icon: "bg-gold text-background",
    tile: "border-gold/20 bg-gold/8",
    text: "text-gold",
  },
  cinnabar: {
    rail: "border-cinnabar/35",
    icon: "bg-cinnabar text-background",
    tile: "border-cinnabar/20 bg-cinnabar/8",
    text: "text-cinnabar",
  },
  muted: {
    rail: "border-border",
    icon: "bg-muted-foreground/40 text-background",
    tile: "border-border bg-muted/25",
    text: "text-muted-foreground",
  },
};

interface VisualPageHeaderProps {
  title: string;
  description: string;
  icon: ReactNode;
  tone?: VisualTone;
  stat?: {
    label: string;
    value: string;
  };
  actions?: ReactNode;
  children?: ReactNode;
}

export function VisualPageHeader({
  title,
  description,
  icon,
  tone = "jade",
  stat,
  actions,
  children,
}: VisualPageHeaderProps) {
  const toneClass = toneClasses[tone];

  return (
    <section
      className={cn(
        "overflow-hidden rounded-[16px] border border-l-2 bg-card px-4 py-4 shadow-[var(--shadow-card)]",
        toneClass.rail,
      )}
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <div className={cn("grid h-12 w-12 shrink-0 place-items-center rounded-[14px]", toneClass.icon)}>
            {icon}
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-[18px] font-semibold leading-tight">{title}</h2>
            <p className="mt-1 max-w-2xl text-[13px] leading-5 text-muted-foreground">{description}</p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {stat && (
            <div className={cn("rounded-[12px] border px-3 py-2 text-right", toneClass.tile)}>
              <div className="text-[10.5px] text-muted-foreground">{stat.label}</div>
              <div className={cn("mt-0.5 font-mono text-[18px] font-semibold leading-none", toneClass.text)}>
                {stat.value}
              </div>
            </div>
          )}
          {actions}
        </div>
      </div>
      {children && <div className="mt-4">{children}</div>}
    </section>
  );
}

