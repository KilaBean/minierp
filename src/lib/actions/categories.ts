"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { authorize } from "@/lib/auth/guard";
import { categorySchema } from "@/lib/validations";
import { ApiResponse, Category } from "@/types";

/** Any role — the POS product grid filters by category. */
export async function getCategories(): Promise<Category[]> {
  const auth = await authorize();
  if (!auth.ok) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("categories")
    .select("*")
    .eq("business_id", auth.profile.business_id)
    .order("name", { ascending: true });

  if (error) return [];
  return data as Category[];
}

export async function createCategory(
  formData: FormData,
): Promise<ApiResponse<Category>> {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) return { data: null, error: auth.error, success: false };

  const parsed = categorySchema.safeParse({
    name: formData.get("name") as string,
    description: formData.get("description") as string,
  });
  if (!parsed.success) {
    return { data: null, error: parsed.error.errors[0].message, success: false };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("categories")
    .insert({ ...parsed.data, business_id: auth.profile.business_id })
    .select()
    .single();

  if (error) return { data: null, error: error.message, success: false };

  revalidatePath("/dashboard/inventory");
  return { data: data as Category, error: null, success: true };
}

export async function updateCategory(
  id: string,
  formData: FormData,
): Promise<ApiResponse<Category>> {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) return { data: null, error: auth.error, success: false };

  const parsed = categorySchema.safeParse({
    name: formData.get("name") as string,
    description: formData.get("description") as string,
  });
  if (!parsed.success) {
    return { data: null, error: parsed.error.errors[0].message, success: false };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("categories")
    .update(parsed.data)
    .eq("id", id)
    .eq("business_id", auth.profile.business_id)
    .select()
    .single();

  if (error) return { data: null, error: error.message, success: false };

  revalidatePath("/dashboard/inventory");
  return { data: data as Category, error: null, success: true };
}

export async function deleteCategory(id: string): Promise<ApiResponse<null>> {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) return { data: null, error: auth.error, success: false };

  const supabase = await createClient();
  const { error } = await supabase
    .from("categories")
    .delete()
    .eq("id", id)
    .eq("business_id", auth.profile.business_id);

  if (error) return { data: null, error: error.message, success: false };

  revalidatePath("/dashboard/inventory");
  return { data: null, error: null, success: true };
}
