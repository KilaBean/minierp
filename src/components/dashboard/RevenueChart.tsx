"use client";

import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer,
} from "recharts";
import { SalesTrend } from "@/types";
import { formatCurrency } from "@/lib/utils/index";
import { format, parseISO, isValid } from "date-fns";

import type { ChartTooltipProps } from "@/types/charts";

interface Props { data: SalesTrend[]; currency?: string; }

function CustomTooltip({ active, payload, currency }: ChartTooltipProps<{ label?: string }> & { currency?: string }) {
  if (!active || !payload?.length) return null;
  const isoDate = payload[0]?.payload?.label as string | undefined;
  const parsed  = isoDate ? parseISO(isoDate) : null;
  const dateStr = parsed && isValid(parsed) ? format(parsed, "MMM d, yyyy") : "";
  return (
    <div className="bg-popover border border-border rounded-md p-3 shadow-sm">
      <p className="text-xs text-muted-foreground mb-1">{dateStr}</p>
      <p className="text-sm font-semibold text-primary">{formatCurrency(payload[0]?.value ?? 0, currency)}</p>
      <p className="text-xs text-muted-foreground">{payload[1]?.value ?? 0} orders</p>
    </div>
  );
}

export function RevenueChart({ data, currency = "USD" }: Props) {
  const formatted = data.map((d) => ({
    ...d,
    label:     d.date,
    shortDate: format(parseISO(d.date), "MMM d"),
  }));

  return (
    <div className="bg-card border border-border rounded-lg p-4">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Revenue</h3>
          <p className="text-xs text-muted-foreground mt-0.5">Last 30 days</p>
        </div>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="w-2 h-2 rounded-full bg-primary" />Revenue
        </span>
      </div>
      <ResponsiveContainer width="100%" height={220}>
        <AreaChart data={formatted} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
          <defs>
            <linearGradient id="revenueGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%"  stopColor="hsl(var(--chart-1))" stopOpacity={0.25} />
              <stop offset="95%" stopColor="hsl(var(--chart-1))" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis dataKey="shortDate" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} interval={4} />
          <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false}
            tickFormatter={(v) => `$${v >= 1000 ? `${(v/1000).toFixed(0)}k` : v}`} />
          <Tooltip content={<CustomTooltip currency={currency} />} />
          <Area type="monotone" dataKey="revenue" stroke="hsl(var(--chart-1))" strokeWidth={2}
            fill="url(#revenueGrad)" dot={false} activeDot={{ r: 4, fill: "hsl(var(--chart-1))" }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function RevenueChartSkeleton() {
  return (
    <div className="bg-card border border-border rounded-lg p-4 animate-pulse">
      <div className="mb-4">
        <div className="h-4 w-20 bg-muted rounded mb-1" />
        <div className="h-3 w-24 bg-muted rounded" />
      </div>
      <div className="h-[220px] bg-muted/50 rounded-md" />
    </div>
  );
}