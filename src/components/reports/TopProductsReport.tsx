"use client";

import { formatCurrency } from "@/lib/utils/index";

interface ProductRow {
  product_id: string;
  name: string;
  sku: string | null;
  category: string;
  units_sold: number;
  revenue: number;
}

interface Props { data: ProductRow[]; currency?: string; }

// Ordered ramp, cycled. Rank is the only thing colour encodes here.
const COLORS = [
  "hsl(var(--chart-1))",
  "hsl(var(--chart-2))",
  "hsl(var(--chart-3))",
  "hsl(var(--chart-4))",
  "hsl(var(--chart-5))",
];

export function TopProductsReport({ data, currency = "USD" }: Props) {
  const maxRevenue = data[0]?.revenue ?? 1;

  return (
    <div className="bg-card border border-border rounded-lg overflow-hidden">
      <div className="px-4 py-2.5 border-b border-border">
        <h3 className="text-sm font-semibold text-foreground">Top Products by Revenue</h3>
        <p className="text-xs text-muted-foreground mt-0.5">All time</p>
      </div>

      {data.length === 0 ? (
        <div className="py-16 text-center text-muted-foreground text-sm">No sales data yet</div>
      ) : (
        <div className="divide-y divide-border">
          {data.map((row, i) => (
            <div key={row.product_id} className="px-4 py-2.5 hover:bg-muted/20 transition-colors">
              <div className="flex items-start gap-4">
                {/* Rank */}
                <span className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold flex-shrink-0 mt-0.5"
                  style={{ background: `${COLORS[i % COLORS.length]}20`, color: COLORS[i % COLORS.length] }}>
                  {i + 1}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-4 mb-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{row.name}</p>
                      <p className="text-xs text-muted-foreground">{row.category}{row.sku ? ` · ${row.sku}` : ""}</p>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className="text-sm font-semibold text-foreground">{formatCurrency(row.revenue, currency)}</p>
                      <p className="text-xs text-muted-foreground">{row.units_sold} units</p>
                    </div>
                  </div>
                  {/* Progress bar */}
                  <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                    <div className="h-full rounded-full transition-colors"
                      style={{ width: `${(row.revenue / maxRevenue) * 100}%`, background: COLORS[i % COLORS.length] }} />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
