"use server";

import { createClient } from "@/lib/supabase/server";
import { authorize } from "@/lib/auth/guard";
import { DashboardStats, SalesTrend, TopProduct } from "@/types";
import { rangeWindow, type DashboardRange } from "@/lib/dashboard-range";

const EMPTY_STATS: DashboardStats = {
  total_revenue: 0,
  total_expenses: 0,
  net_profit: 0,
  total_sales: 0,
  revenue_change: 0,
  sales_change: 0,
  expenses_change: 0,
};

/**
 * Totals for the KPI row. Summed in Postgres — the previous version
 * fetched every row and reduced in Node, which silently truncated at
 * PostgREST's 1000-row cap once a business had real volume.
 */
export async function getDashboardStats(
  range: DashboardRange = "month",
): Promise<DashboardStats> {
  const auth = await authorize();
  if (!auth.ok) return EMPTY_STATS;

  const { curStart, curEnd, prevStart, prevEnd } = rangeWindow(range);
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("dashboard_stats", {
    p_cur_start: curStart.toISOString(),
    p_cur_end: curEnd.toISOString(),
    p_prev_start: prevStart.toISOString(),
    p_prev_end: prevEnd.toISOString(),
  });

  if (error || !data) return EMPTY_STATS;

  const row = data as unknown as Record<string, number>;
  return {
    total_revenue: Number(row.total_revenue ?? 0),
    total_expenses: Number(row.total_expenses ?? 0),
    net_profit: Number(row.net_profit ?? 0),
    total_sales: Number(row.total_sales ?? 0),
    revenue_change: Number(row.revenue_change ?? 0),
    sales_change: Number(row.sales_change ?? 0),
    expenses_change: Number(row.expenses_change ?? 0),
  };
}

export async function getSalesTrend(days = 30): Promise<SalesTrend[]> {
  const auth = await authorize();
  if (!auth.ok) return [];

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("sales_trend", { p_days: days });
  if (error || !data) return [];

  return (data as unknown as SalesTrend[]).map((r) => ({
    date: r.date,
    revenue: Number(r.revenue),
    sales: Number(r.sales),
  }));
}

/**
 * Top sellers. Now scoped to completed sales only — the previous version
 * sampled the 100 highest-value line items regardless of sale status, so
 * voided sales counted toward the ranking.
 */
export async function getTopProducts(limit = 5): Promise<TopProduct[]> {
  const auth = await authorize();
  if (!auth.ok) return [];

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("top_products", { p_limit: limit });
  if (error || !data) return [];

  return (
    data as unknown as Array<{
      product_id: string;
      name: string;
      units_sold: number;
      revenue: number;
    }>
  ).map((r) => ({
    product_id: r.product_id,
    product_name: r.name,
    total_sold: Number(r.units_sold),
    revenue: Number(r.revenue),
  }));
}

export async function getRecentSales(limit = 8) {
  const auth = await authorize();
  if (!auth.ok) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from("sales")
    .select(
      "id, sale_number, total_amount, payment_method, status, created_at, customers(name)",
    )
    .eq("business_id", auth.profile.business_id)
    .order("created_at", { ascending: false })
    .limit(limit);

  return (data ?? []) as unknown as Array<{
    id: string;
    sale_number: string;
    total_amount: number;
    payment_method: string;
    status: string;
    created_at: string;
    customers: { name: string } | null;
  }>;
}

export async function getLowStockProducts(limit = 5) {
  const auth = await authorize();
  if (!auth.ok) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from("products")
    .select("id, name, quantity, low_stock_threshold, sku")
    .eq("business_id", auth.profile.business_id)
    .eq("is_active", true)
    .eq("is_low_stock", true)
    .order("quantity", { ascending: true })
    .limit(limit);

  return (data ?? []) as Array<{
    id: string;
    name: string;
    quantity: number;
    low_stock_threshold: number;
    sku: string | null;
  }>;
}
