"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { authorize } from "@/lib/auth/guard";
import { productSchema } from "@/lib/validations";
import { ApiResponse, Product, PaginatedResponse, ProductFilters } from "@/types";
import { createNotification } from "./notifications";

const EMPTY_PAGE = (page: number, perPage: number) => ({
  data: [] as Product[],
  total: 0,
  page,
  per_page: perPage,
  total_pages: 0,
});

/**
 * Readable by every role — the POS grid depends on it. Note that
 * `low_stock` filters in the database via the generated `is_low_stock`
 * column; it used to filter the already-paginated page in Node, which
 * left short pages and a total count that disagreed with the rows.
 */
export async function getProducts(
  filters: ProductFilters = {},
  page = 1,
  perPage = 20,
): Promise<PaginatedResponse<Product>> {
  const auth = await authorize();
  if (!auth.ok) return EMPTY_PAGE(page, perPage);

  const supabase = await createClient();
  let query = supabase
    .from("products")
    .select("*, categories(id, name)", { count: "exact" })
    .eq("business_id", auth.profile.business_id)
    .order("created_at", { ascending: false });

  if (filters.search) {
    query = query.or(`name.ilike.%${filters.search}%,sku.ilike.%${filters.search}%`);
  }
  if (filters.category_id) query = query.eq("category_id", filters.category_id);
  if (filters.is_active !== undefined) query = query.eq("is_active", filters.is_active);
  if (filters.low_stock) query = query.eq("is_low_stock", true);

  const from = (page - 1) * perPage;
  const { data, count, error } = await query.range(from, from + perPage - 1);
  if (error) return EMPTY_PAGE(page, perPage);

  return {
    data: (data ?? []) as unknown as Product[],
    total: count ?? 0,
    page,
    per_page: perPage,
    total_pages: Math.ceil((count ?? 0) / perPage),
  };
}

export async function getProduct(id: string): Promise<Product | null> {
  const auth = await authorize();
  if (!auth.ok) return null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .select("*, categories(id, name)")
    .eq("id", id)
    .eq("business_id", auth.profile.business_id)
    .single();

  if (error) return null;
  return data as unknown as Product;
}

export async function createProduct(formData: FormData): Promise<ApiResponse<Product>> {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) return { data: null, error: auth.error, success: false };

  const raw: Record<string, unknown> = {};
  formData.forEach((v, k) => {
    raw[k] = v;
  });
  raw.is_active = formData.get("is_active") === "true";

  const parsed = productSchema.safeParse(raw);
  if (!parsed.success) {
    return { data: null, error: parsed.error.errors[0].message, success: false };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .insert({
      ...parsed.data,
      category_id: parsed.data.category_id || null,
      business_id: auth.profile.business_id,
    })
    .select("*, categories(id, name)")
    .single();

  if (error) return { data: null, error: error.message, success: false };
  const product = data as unknown as Product;

  if (parsed.data.quantity > 0) {
    await supabase.from("stock_movements").insert({
      business_id: auth.profile.business_id,
      product_id: product.id,
      type: "in",
      quantity: parsed.data.quantity,
      reference: "Initial stock",
      created_by: auth.profile.id,
    });
  }

  if (
    parsed.data.quantity <= parsed.data.low_stock_threshold &&
    parsed.data.quantity > 0
  ) {
    await createNotification({
      business_id: auth.profile.business_id,
      title: "Low stock on new product",
      body: `${parsed.data.name} was added with only ${parsed.data.quantity} units`,
      type: "warning",
      link: `/dashboard/inventory/${product.id}`,
    });
  }

  revalidatePath("/dashboard/inventory");
  return { data: product, error: null, success: true };
}

export async function updateProduct(
  id: string,
  formData: FormData,
): Promise<ApiResponse<Product>> {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) return { data: null, error: auth.error, success: false };

  const raw: Record<string, unknown> = {};
  formData.forEach((v, k) => {
    raw[k] = v;
  });
  raw.is_active = formData.get("is_active") === "true";

  const parsed = productSchema.safeParse(raw);
  if (!parsed.success) {
    return { data: null, error: parsed.error.errors[0].message, success: false };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .update({
      ...parsed.data,
      category_id: parsed.data.category_id || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("business_id", auth.profile.business_id)
    .select("*, categories(id, name)")
    .single();

  if (error) return { data: null, error: error.message, success: false };

  revalidatePath("/dashboard/inventory");
  revalidatePath(`/dashboard/inventory/${id}`);
  return { data: data as unknown as Product, error: null, success: true };
}

export async function deleteProduct(id: string): Promise<ApiResponse<null>> {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) return { data: null, error: auth.error, success: false };

  const supabase = await createClient();
  const { error } = await supabase
    .from("products")
    .delete()
    .eq("id", id)
    .eq("business_id", auth.profile.business_id);

  if (error) {
    // sale_items.product_id has no ON DELETE, so a product that has ever been
    // sold cannot be removed without orphaning sales history.
    if (/foreign key|violates/i.test(error.message)) {
      return {
        data: null,
        error:
          "This product appears on past sales and cannot be deleted. " +
          "Mark it inactive instead to hide it from the POS.",
        success: false,
      };
    }
    return { data: null, error: error.message, success: false };
  }
  revalidatePath("/dashboard/inventory");
  return { data: null, error: null, success: true };
}

/**
 * Stock adjustment goes through the `adjust_stock` RPC so the read,
 * the write and the movement record happen in one locked transaction.
 */
export async function adjustStock(
  productId: string,
  quantity: number,
  type: "in" | "out" | "adjustment",
  notes?: string,
): Promise<ApiResponse<null>> {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) return { data: null, error: auth.error, success: false };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("adjust_stock", {
    p_product_id: productId,
    p_quantity: Math.trunc(Number(quantity) || 0),
    p_type: type,
    p_notes: notes ?? null,
  });

  if (error) {
    const raw = error.message;
    if (raw.includes("INSUFFICIENT_STOCK")) {
      const parts = raw.slice(raw.indexOf("INSUFFICIENT_STOCK")).split(":");
      return {
        data: null,
        error: `Cannot remove that many — only ${parts[2]?.trim()} in stock`,
        success: false,
      };
    }
    if (raw.includes("PRODUCT_NOT_FOUND")) {
      return { data: null, error: "Product not found", success: false };
    }
    if (raw.includes("FORBIDDEN")) {
      return { data: null, error: "You do not have permission to adjust stock", success: false };
    }
    return { data: null, error: raw, success: false };
  }

  const result = data as unknown as {
    name: string;
    previous_quantity: number;
    new_quantity: number;
    low_stock_threshold: number;
  };

  if (
    result.new_quantity <= result.low_stock_threshold &&
    result.previous_quantity > result.low_stock_threshold
  ) {
    await createNotification({
      business_id: auth.profile.business_id,
      title: "Low stock alert",
      body: `${result.name} is running low — ${result.new_quantity} unit${
        result.new_quantity === 1 ? "" : "s"
      } remaining`,
      type: "warning",
      link: `/dashboard/inventory/${productId}/stock`,
    });
  }

  if (result.new_quantity === 0 && result.previous_quantity > 0) {
    await createNotification({
      business_id: auth.profile.business_id,
      title: "Out of stock",
      body: `${result.name} is now out of stock`,
      type: "error",
      link: `/dashboard/inventory/${productId}`,
    });
  }

  revalidatePath("/dashboard/inventory");
  revalidatePath(`/dashboard/inventory/${productId}/stock`);
  return { data: null, error: null, success: true };
}

export async function getStockMovements(productId: string) {
  const auth = await authorize("admin", "manager");
  if (!auth.ok) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_movements")
    .select("*")
    .eq("product_id", productId)
    .eq("business_id", auth.profile.business_id)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) return [];
  return data;
}
