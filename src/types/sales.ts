import type { getSale, getSales } from "@/lib/actions/sales";

/**
 * Derived from the actual PostgREST query shapes so the detail page,
 * receipt and print components stay in step with the `select()` strings
 * instead of each re-declaring `any`.
 */
export type SaleDetail = NonNullable<Awaited<ReturnType<typeof getSale>>>;
export type SaleDetailItem = SaleDetail["sale_items"][number];
export type SaleListRow = Awaited<ReturnType<typeof getSales>>["data"][number];
