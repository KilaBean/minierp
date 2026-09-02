"use server";

import { createClient } from "@/lib/supabase/server";
import { authorize } from "@/lib/auth/guard";

/**
 * Every figure on the reports page is now aggregated in Postgres. The
 * previous implementation selected raw rows and reduced them in Node,
 * which meant each number silently capped at PostgREST's 1000-row limit.
 */

export interface SalesOverTimePoint {
  date: string;
  label: string;
  revenue: number;
  sales: number;
}

export interface ProfitLossPoint {
  label: string;
  revenue: number;
  expense: number;
  profit: number;
}

export interface ValuationRow {
  id: string;
  name: string;
  sku: string | null;
  category: string;
  quantity: number;
  cost_price: number;
  sell_price: number;
  cost_value: number;
  retail_value: number;
  potential_profit: number;
}

export interface TopProductRow {
  product_id: string;
  name: string;
  sku: string | null;
  category: string;
  units_sold: number;
  revenue: number;
}

export interface ReportSummary {
  month_revenue: number;
  month_profit: number;
  month_expenses: number;
  year_revenue: number;
  stock_value: number;
  total_sales_mtd: number;
}

const EMPTY_SUMMARY: ReportSummary = {
  month_revenue: 0,
  month_profit: 0,
  month_expenses: 0,
  year_revenue: 0,
  stock_value: 0,
  total_sales_mtd: 0,
};

export async function getSalesOverTime(
  period: "daily" | "monthly",
  count = 30,
): Promise<SalesOverTimePoint[]> {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) return [];

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("sales_over_time", {
    p_period: period,
    p_count: count,
  });
  if (error || !data) return [];

  return (data as unknown as SalesOverTimePoint[]).map((r) => ({
    date: r.date,
    label: r.label,
    revenue: Number(r.revenue),
    sales: Number(r.sales),
  }));
}

export async function getProfitLoss(months = 6): Promise<ProfitLossPoint[]> {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) return [];

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("profit_loss", { p_months: months });
  if (error || !data) return [];

  return (data as unknown as ProfitLossPoint[]).map((r) => ({
    label: r.label,
    revenue: Number(r.revenue),
    expense: Number(r.expense),
    profit: Number(r.profit),
  }));
}

export async function getInventoryValuation(): Promise<ValuationRow[]> {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) return [];

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("inventory_valuation", {});
  if (error || !data) return [];

  return (data as unknown as ValuationRow[]).map((r) => ({
    ...r,
    quantity: Number(r.quantity),
    cost_price: Number(r.cost_price),
    sell_price: Number(r.sell_price),
    cost_value: Number(r.cost_value),
    retail_value: Number(r.retail_value),
    potential_profit: Number(r.potential_profit),
  }));
}

export async function getTopProductsReport(
  limit = 10,
  dateFrom?: string,
  dateTo?: string,
): Promise<TopProductRow[]> {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) return [];

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("top_products", {
    p_limit: limit,
    p_date_from: dateFrom ?? null,
    p_date_to: dateTo ?? null,
  });
  if (error || !data) return [];

  return (data as unknown as TopProductRow[]).map((r) => ({
    ...r,
    units_sold: Number(r.units_sold),
    revenue: Number(r.revenue),
  }));
}

export async function getReportSummary(): Promise<ReportSummary> {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) return EMPTY_SUMMARY;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("report_summary", {});
  if (error || !data) return EMPTY_SUMMARY;

  const row = data as unknown as Record<string, number>;
  return {
    month_revenue: Number(row.month_revenue ?? 0),
    month_profit: Number(row.month_profit ?? 0),
    month_expenses: Number(row.month_expenses ?? 0),
    year_revenue: Number(row.year_revenue ?? 0),
    stock_value: Number(row.stock_value ?? 0),
    total_sales_mtd: Number(row.total_sales_mtd ?? 0),
  };
}
