"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { authorize } from "@/lib/auth/guard";
import { customerSchema } from "@/lib/validations";
import { ApiResponse, Customer, PaginatedResponse } from "@/types";

export type CustomerSort = "name" | "total_purchases" | "created_at";
const CUSTOMER_SORT_COLUMNS: CustomerSort[] = ["name", "total_purchases", "created_at"];

function customerFormData(formData: FormData) {
  return {
    name: formData.get("name") as string,
    email: formData.get("email") as string,
    phone: formData.get("phone") as string,
    address: formData.get("address") as string,
    notes: formData.get("notes") as string,
  };
}

export async function getCustomers(
  search = "",
  page = 1,
  perPage = 20,
  sort: CustomerSort = "name",
  dir: "asc" | "desc" = "asc",
): Promise<PaginatedResponse<Customer>> {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) {
    return { data: [], total: 0, page, per_page: perPage, total_pages: 0 };
  }

  const supabase = await createClient();
  const sortCol = CUSTOMER_SORT_COLUMNS.includes(sort) ? sort : "name";

  let query = supabase
    .from("customers")
    .select("*", { count: "exact" })
    .eq("business_id", auth.profile.business_id)
    .order(sortCol, { ascending: dir === "asc" });

  if (search) query = query.ilike("name", `%${search}%`);

  const from = (page - 1) * perPage;
  const { data, count, error } = await query.range(from, from + perPage - 1);
  if (error) {
    return { data: [], total: 0, page, per_page: perPage, total_pages: 0 };
  }

  return {
    data: (data ?? []) as Customer[],
    total: count ?? 0,
    page,
    per_page: perPage,
    total_pages: Math.ceil((count ?? 0) / perPage),
  };
}

/** Header metrics for the customers page — aggregated in Postgres. */
export async function getCustomerStats(): Promise<{
  total: number;
  lifetimeValue: number;
  newThisMonth: number;
}> {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) return { total: 0, lifetimeValue: 0, newThisMonth: 0 };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("customer_stats", {});
  if (error || !data) return { total: 0, lifetimeValue: 0, newThisMonth: 0 };

  const row = data as unknown as Record<string, number>;
  return {
    total: Number(row.total ?? 0),
    lifetimeValue: Number(row.lifetimeValue ?? 0),
    newThisMonth: Number(row.newThisMonth ?? 0),
  };
}

export async function getCustomer(id: string): Promise<Customer | null> {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) return null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .select("*")
    .eq("id", id)
    .eq("business_id", auth.profile.business_id)
    .single();

  if (error) return null;
  return data as Customer;
}

/** Any role — the POS customer picker needs it. */
export async function createCustomer(
  formData: FormData,
): Promise<ApiResponse<Customer>> {
  const auth = await authorize();
  if (!auth.ok) return { data: null, error: auth.error, success: false };

  const parsed = customerSchema.safeParse(customerFormData(formData));
  if (!parsed.success) {
    return { data: null, error: parsed.error.errors[0].message, success: false };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .insert({ ...parsed.data, business_id: auth.profile.business_id })
    .select()
    .single();

  if (error) return { data: null, error: error.message, success: false };

  revalidatePath("/dashboard/customers");
  return { data: data as Customer, error: null, success: true };
}

export async function updateCustomer(
  id: string,
  formData: FormData,
): Promise<ApiResponse<Customer>> {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) return { data: null, error: auth.error, success: false };

  const parsed = customerSchema.safeParse(customerFormData(formData));
  if (!parsed.success) {
    return { data: null, error: parsed.error.errors[0].message, success: false };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("business_id", auth.profile.business_id)
    .select()
    .single();

  if (error) return { data: null, error: error.message, success: false };

  revalidatePath("/dashboard/customers");
  return { data: data as Customer, error: null, success: true };
}

export async function deleteCustomer(id: string): Promise<ApiResponse<null>> {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) return { data: null, error: auth.error, success: false };

  const supabase = await createClient();
  const { error } = await supabase
    .from("customers")
    .delete()
    .eq("id", id)
    .eq("business_id", auth.profile.business_id);

  if (error) return { data: null, error: error.message, success: false };

  revalidatePath("/dashboard/customers");
  return { data: null, error: null, success: true };
}

/** Any role — used by the POS customer picker. */
export async function searchCustomers(query: string): Promise<Customer[]> {
  const auth = await authorize();
  if (!auth.ok) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .select("*")
    .eq("business_id", auth.profile.business_id)
    .ilike("name", `%${query}%`)
    .limit(10);

  if (error) return [];
  return data as Customer[];
}

export async function getCustomerSales(customerId: string) {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from("sales")
    .select("id, sale_number, total_amount, status, payment_method, created_at")
    .eq("customer_id", customerId)
    .eq("business_id", auth.profile.business_id)
    .order("created_at", { ascending: false })
    .limit(20);

  return data ?? [];
}
