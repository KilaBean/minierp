import { getProducts } from "@/lib/actions/products";
import { getCategories } from "@/lib/actions/categories";
import { POSShell } from "@/components/pos/POSShell";
import { requireAuth, getBusinessContext } from "@/lib/auth/guard";
import { DEFAULT_CURRENCY } from "@/lib/constants";

export default async function POSPage() {
  await requireAuth();

  const [products, categories, business] = await Promise.all([
    getProducts({ is_active: true }, 1, 200),
    getCategories(),
    getBusinessContext(),
  ]);

  return (
    <POSShell
      products={products.data}
      categories={categories}
      currency={business?.currency ?? DEFAULT_CURRENCY}
      taxRate={business?.tax_rate ?? 0}
    />
  );
}
