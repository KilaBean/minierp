"use server";

import { createClient } from "@/lib/supabase/server";
import { authorize } from "@/lib/auth/guard";

export interface SearchResults {
  products: { id: string; name: string; sku: string | null }[];
  customers: { id: string; name: string }[];
  sales: {
    id: string;
    sale_number: string;
    total_amount: number;
    status: string;
  }[];
}

const EMPTY: SearchResults = { products: [], customers: [], sales: [] };

/**
 * Lightweight global search for the command palette. Three capped
 * `ilike` lookups in parallel, scoped to the caller's business. Sales
 * and customers are omitted for cashiers, who cannot open those pages.
 */
export async function globalSearch(query: string): Promise<SearchResults> {
  const q = query.trim();
  if (q.length < 1) return EMPTY;

  const auth = await authorize();
  if (!auth.ok) return EMPTY;

  const supabase = await createClient();
  const businessId = auth.profile.business_id;
  const like = `%${q}%`;
  const privileged = auth.profile.role === "admin" || auth.profile.role === "manager";

  const [products, customers, sales] = await Promise.all([
    supabase
      .from("products")
      .select("id, name, sku")
      .eq("business_id", businessId)
      .or(`name.ilike.${like},sku.ilike.${like}`)
      .limit(5),
    privileged
      ? supabase
          .from("customers")
          .select("id, name")
          .eq("business_id", businessId)
          .ilike("name", like)
          .limit(5)
      : Promise.resolve({ data: [] }),
    privileged
      ? supabase
          .from("sales")
          .select("id, sale_number, total_amount, status")
          .eq("business_id", businessId)
          .ilike("sale_number", like)
          .limit(5)
      : Promise.resolve({ data: [] }),
  ]);

  return {
    products: (products.data ?? []) as SearchResults["products"],
    customers: (customers.data ?? []) as SearchResults["customers"],
    sales: (sales.data ?? []) as SearchResults["sales"],
  };
}
