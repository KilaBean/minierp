import { getCategories } from "@/lib/actions/categories";
import { ProductForm } from "@/components/inventory/ProductForm";
import { requireRole } from "@/lib/auth/guard";

export default async function NewProductPage() {
  await requireRole("admin", "manager");

  const categories = await getCategories();
  return (
    <div className="max-w-7xl mx-auto">
      <ProductForm categories={categories} />
    </div>
  );
}
