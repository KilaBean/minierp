import { cn } from "@/lib/utils";

export type PillTone = "success" | "warning" | "danger" | "info" | "neutral";

const toneClasses: Record<PillTone, string> = {
  success: "bg-positive/15 text-positive",
  warning: "bg-warning/15 text-warning",
  danger:  "bg-negative/15 text-negative",
  info:    "bg-primary/15 text-primary",
  neutral: "bg-muted text-muted-foreground",
};

interface StatusPillProps {
  label: string;
  tone?: PillTone;
  icon?: React.ReactNode;
  className?: string;
}

/** Small colored status badge. Presentational only. */
export function StatusPill({ label, tone = "neutral", icon, className }: StatusPillProps) {
  return (
    <span className={cn(
      "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium capitalize",
      toneClasses[tone],
      className,
    )}>
      {icon}
      {label}
    </span>
  );
}
