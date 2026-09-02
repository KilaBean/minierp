"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { authorize, getBusinessContext } from "@/lib/auth/guard";
import { formatCurrency } from "@/lib/utils/index";
import {
  ApiResponse,
  SaleWithCustomer,
  PaginatedResponse,
  SaleFilters,
} from "@/types";
import { createNotification } from "./notifications";

/**
 * What the client is allowed to say about a line: which product and how
 * many. Unit price, tax rate and every total are derived in the database
 * by `create_sale` — a client can no longer name its own price.
 */
export interface CheckoutItemInput {
  product_id: string;
  quantity: number;
  discount_amount: number;
}

export interface CreateSaleInput {
  items: CheckoutItemInput[];
  customer_id: string | null;
  discount_amount: number;
  payment_method: string;
  notes: string;
}

interface CreateSaleResult {
  id: string;
  sale_number: string;
  total_amount: number;
}

/** Turns the RPC's coded exceptions into something a cashier can act on. */
function checkoutErrorMessage(raw: string): string {
  if (raw.includes("INSUFFICIENT_STOCK")) {
    const parts = raw.slice(raw.indexOf("INSUFFICIENT_STOCK")).split(":");
    const name = parts[1]?.trim();
    const left = parts[2]?.trim();
    return name
      ? `Not enough stock for ${name} — only ${left} left`
      : "Not enough stock to complete this sale";
  }
  if (raw.includes("PRODUCT_NOT_FOUND")) return "A product in the cart is no longer available";
  if (raw.includes("CUSTOMER_NOT_FOUND")) return "That customer no longer exists";
  if (raw.includes("DUPLICATE_PRODUCT")) return "The same product appears twice in the cart";
  if (raw.includes("INVALID_QUANTITY")) return "Every line must have a quantity of at least 1";
  if (raw.includes("INVALID_PAYMENT_METHOD")) return "Unsupported payment method";
  if (raw.includes("EMPTY_CART")) return "The cart is empty";
  if (raw.includes("NOT_AUTHENTICATED")) return "Your session has expired — please sign in again";
  if (raw.includes("PROFILE_NOT_FOUND")) return "Profile not found";
  return raw;
}

/**
 * Checkout. One database transaction: prices are read from `products`,
 * tax from `businesses`, stock is checked and decremented under a row
 * lock, and line items, stock movements and the customer's running total
 * all commit together or not at all.
 */
export async function createSale(
  input: CreateSaleInput,
): Promise<ApiResponse<CreateSaleResult>> {
  const auth = await authorize();
  if (!auth.ok) return { data: null, error: auth.error, success: false };

  const items = (input.items ?? [])
    .filter((i) => i && i.product_id)
    .map((i) => ({
      product_id: i.product_id,
      quantity: Math.trunc(Number(i.quantity) || 0),
      discount_amount: Math.max(0, Number(i.discount_amount) || 0),
    }));

  if (items.length === 0) {
    return { data: null, error: "The cart is empty", success: false };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_sale", {
    p_items: items,
    p_customer_id: input.customer_id || null,
    p_discount_amount: Math.max(0, Number(input.discount_amount) || 0),
    p_payment_method: input.payment_method,
    p_notes: input.notes || null,
  });

  if (error) {
    return { data: null, error: checkoutErrorMessage(error.message), success: false };
  }

  const sale = data as unknown as CreateSaleResult;

  const business = await getBusinessContext();
  await createNotification({
    business_id: auth.profile.business_id,
    title: "Sale completed",
    body: `${sale.sale_number} — ${formatCurrency(
      Number(sale.total_amount),
      business?.currency,
    )} via ${input.payment_method.replace("_", " ")}`,
    type: "success",
    link: `/dashboard/sales/${sale.id}`,
  });

  revalidatePath("/dashboard/pos");
  revalidatePath("/dashboard/sales");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard");
  return { data: sale, error: null, success: true };
}

export type SaleSort = "created_at" | "total_amount";
const SALE_SORT_COLUMNS: SaleSort[] = ["created_at", "total_amount"];

export async function getSales(
  filters: SaleFilters = {},
  page = 1,
  perPage = 20,
  sort: SaleSort = "created_at",
  dir: "asc" | "desc" = "desc",
): Promise<PaginatedResponse<SaleWithCustomer>> {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) {
    return { data: [], total: 0, page, per_page: perPage, total_pages: 0 };
  }

  const supabase = await createClient();
  const sortCol = SALE_SORT_COLUMNS.includes(sort) ? sort : "created_at";

  let query = supabase
    .from("sales")
    .select("*, customers(id, name), sale_items(id)", { count: "exact" })
    .eq("business_id", auth.profile.business_id)
    .order(sortCol, { ascending: dir === "asc" });

  if (filters.search) query = query.ilike("sale_number", `%${filters.search}%`);
  if (filters.status) query = query.eq("status", filters.status);
  if (filters.payment_method) query = query.eq("payment_method", filters.payment_method);
  if (filters.date_from) query = query.gte("created_at", filters.date_from);
  if (filters.date_to) query = query.lte("created_at", filters.date_to);

  const from = (page - 1) * perPage;
  const { data, count, error } = await query.range(from, from + perPage - 1);
  if (error) {
    return { data: [], total: 0, page, per_page: perPage, total_pages: 0 };
  }

  return {
    data: (data ?? []) as unknown as SaleWithCustomer[],
    total: count ?? 0,
    page,
    per_page: perPage,
    total_pages: Math.ceil((count ?? 0) / perPage),
  };
}

export async function getSale(id: string) {
  const auth = await authorize();
  if (!auth.ok) return null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sales")
    .select(
      "*, customers(id, name, email, phone), user_profiles!sales_cashier_id_profile_fkey(id, full_name), sale_items(*, products(id, name, sku))",
    )
    .eq("id", id)
    .eq("business_id", auth.profile.business_id)
    .single();

  if (error) return null;
  return data;
}

/**
 * Voids a sale and reverses its side effects — stock is returned, the
 * customer's lifetime spend is decremented and a `return` movement is
 * recorded. Admin/manager only, enforced here and again in the RPC.
 */
export async function voidSale(id: string): Promise<ApiResponse<null>> {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) return { data: null, error: auth.error, success: false };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("void_sale", { p_sale_id: id });

  if (error) {
    const raw = error.message;
    if (raw.includes("ALREADY_VOIDED")) {
      return { data: null, error: "This sale has already been voided", success: false };
    }
    if (raw.includes("SALE_NOT_FOUND")) {
      return { data: null, error: "Sale not found", success: false };
    }
    if (raw.includes("FORBIDDEN")) {
      return { data: null, error: "You do not have permission to void sales", success: false };
    }
    return { data: null, error: raw, success: false };
  }

  const voided = data as unknown as { sale_number: string };
  await createNotification({
    business_id: auth.profile.business_id,
    title: "Sale voided",
    body: `${voided.sale_number} has been cancelled and stock returned`,
    type: "error",
    link: `/dashboard/sales/${id}`,
  });

  revalidatePath("/dashboard/sales");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard");
  return { data: null, error: null, success: true };
}
