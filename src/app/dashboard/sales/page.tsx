import Link from "next/link";
import { ShoppingCart } from "lucide-react";
import { getSales, type SaleSort } from "@/lib/actions/sales";
import { requireRole, getBusinessContext } from "@/lib/auth/guard";
import { DEFAULT_CURRENCY } from "@/lib/constants";
import { SalesTable } from "@/components/sales/SalesTable";
import { SalesFilters } from "@/components/sales/SalesFilters";
import { PageHeader } from "@/components/ui/PageHeader";
import type { PaymentMethod, SaleStatus } from "@/types";

interface PageProps {
  searchParams: Promise<{
    search?: string;
    status?: string;
    payment_method?: string;
    page?: string;
    date_from?: string;
    date_to?: string;
    sort?: string;
    dir?: string;
  }>;
}

const VALID_SORTS: SaleSort[] = ["created_at", "total_amount"];
const VALID_STATUSES: SaleStatus[] = ["completed", "pending", "cancelled", "refunded"];
const VALID_METHODS: PaymentMethod[] = ["cash", "card", "bank_transfer", "mobile_money"];

export default async function SalesPage({ searchParams }: PageProps) {
  await requireRole("admin", "manager");

  const sp = await searchParams;
  const page = parseInt(sp.page ?? "1");
  const sort = (VALID_SORTS.includes(sp.sort as SaleSort) ? sp.sort : "created_at") as SaleSort;
  const dir = sp.dir === "asc" ? "asc" : "desc";

  const filters = {
    search: sp.search,
    status: VALID_STATUSES.includes(sp.status as SaleStatus)
      ? (sp.status as SaleStatus)
      : undefined,
    payment_method: VALID_METHODS.includes(sp.payment_method as PaymentMethod)
      ? (sp.payment_method as PaymentMethod)
      : undefined,
    date_from: sp.date_from,
    date_to: sp.date_to,
  };

  const [{ data, total, total_pages }, business] = await Promise.all([
    getSales(filters, page, 20, sort, dir),
    getBusinessContext(),
  ]);

  return (
    <div className="max-w-7xl mx-auto space-y-4">
      <PageHeader
        title="Sales"
        subtitle={`${total} transaction${total !== 1 ? "s" : ""}`}
        action={
          <Link
            href="/dashboard/pos"
            className="flex items-center gap-2 px-4 py-2.5 text-sm bg-primary hover:bg-primary/90 text-primary-foreground rounded-md font-semibold transition-colors"
          >
            <ShoppingCart size={15} /> New Sale
          </Link>
        }
      />

      <SalesFilters />

      <SalesTable
        data={data}
        total={total}
        page={page}
        totalPages={total_pages}
        currency={business?.currency ?? DEFAULT_CURRENCY}
        sort={sort}
        dir={dir}
      />
    </div>
  );
}
