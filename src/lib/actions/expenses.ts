"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { authorize, getBusinessContext } from "@/lib/auth/guard";
import { expenseSchema } from "@/lib/validations";
import { formatCurrency } from "@/lib/utils/index";
import {
  ApiResponse,
  Expense,
  ExpenseWithCategory,
  PaginatedResponse,
  ExpenseFilters,
} from "@/types";
import { createNotification } from "./notifications";

/** Threshold for the "large expense" notification, in business currency. */
const LARGE_EXPENSE_THRESHOLD = 1000;

function expenseFormData(formData: FormData) {
  return {
    title: formData.get("title") as string,
    amount: formData.get("amount") as string,
    date: formData.get("date") as string,
    category_id: formData.get("category_id") as string,
    notes: formData.get("notes") as string,
  };
}

export async function getExpenses(
  filters: ExpenseFilters = {},
  page = 1,
  perPage = 20,
): Promise<PaginatedResponse<ExpenseWithCategory>> {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) {
    return { data: [], total: 0, page, per_page: perPage, total_pages: 0 };
  }

  const supabase = await createClient();
  let query = supabase
    .from("expenses")
    .select("*, expense_categories(id,name,color)", { count: "exact" })
    .eq("business_id", auth.profile.business_id)
    .order("date", { ascending: false });

  if (filters.search) query = query.ilike("title", `%${filters.search}%`);
  if (filters.category_id) query = query.eq("category_id", filters.category_id);
  if (filters.date_from) query = query.gte("date", filters.date_from);
  if (filters.date_to) query = query.lte("date", filters.date_to);

  const from = (page - 1) * perPage;
  const { data, count, error } = await query.range(from, from + perPage - 1);
  if (error) {
    return { data: [], total: 0, page, per_page: perPage, total_pages: 0 };
  }

  return {
    data: (data ?? []) as unknown as ExpenseWithCategory[],
    total: count ?? 0,
    page,
    per_page: perPage,
    total_pages: Math.ceil((count ?? 0) / perPage),
  };
}

export async function createExpense(
  formData: FormData,
): Promise<ApiResponse<Expense>> {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) return { data: null, error: auth.error, success: false };

  const parsed = expenseSchema.safeParse(expenseFormData(formData));
  if (!parsed.success) {
    return { data: null, error: parsed.error.errors[0].message, success: false };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("expenses")
    .insert({
      ...parsed.data,
      category_id: parsed.data.category_id || null,
      business_id: auth.profile.business_id,
      created_by: auth.profile.id,
    })
    .select()
    .single();

  if (error) return { data: null, error: error.message, success: false };

  if (parsed.data.amount >= LARGE_EXPENSE_THRESHOLD) {
    const business = await getBusinessContext();
    await createNotification({
      business_id: auth.profile.business_id,
      title: "Large expense recorded",
      body: `${parsed.data.title} — ${formatCurrency(
        parsed.data.amount,
        business?.currency,
      )}`,
      type: "warning",
      link: "/dashboard/expenses",
    });
  }

  revalidatePath("/dashboard/expenses");
  revalidatePath("/dashboard");
  return { data: data as unknown as Expense, error: null, success: true };
}

export async function updateExpense(
  id: string,
  formData: FormData,
): Promise<ApiResponse<Expense>> {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) return { data: null, error: auth.error, success: false };

  const parsed = expenseSchema.safeParse(expenseFormData(formData));
  if (!parsed.success) {
    return { data: null, error: parsed.error.errors[0].message, success: false };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("expenses")
    .update({ ...parsed.data, category_id: parsed.data.category_id || null })
    .eq("id", id)
    .eq("business_id", auth.profile.business_id)
    .select()
    .single();

  if (error) return { data: null, error: error.message, success: false };

  revalidatePath("/dashboard/expenses");
  revalidatePath("/dashboard");
  return { data: data as unknown as Expense, error: null, success: true };
}

export async function deleteExpense(id: string): Promise<ApiResponse<null>> {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) return { data: null, error: auth.error, success: false };

  const supabase = await createClient();
  const { error } = await supabase
    .from("expenses")
    .delete()
    .eq("id", id)
    .eq("business_id", auth.profile.business_id);

  if (error) return { data: null, error: error.message, success: false };

  revalidatePath("/dashboard/expenses");
  revalidatePath("/dashboard");
  return { data: null, error: null, success: true };
}

export async function getExpenseCategories() {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from("expense_categories")
    .select("*")
    .eq("business_id", auth.profile.business_id)
    .order("name");

  return data ?? [];
}

export async function createExpenseCategory(name: string, color?: string) {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) return null;

  const supabase = await createClient();
  const { data } = await supabase
    .from("expense_categories")
    .insert({
      name,
      color: color ?? "#4f46e5",
      business_id: auth.profile.business_id,
    })
    .select()
    .single();

  revalidatePath("/dashboard/expenses");
  return data;
}
