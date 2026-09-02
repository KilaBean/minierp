import { Sidebar } from "@/components/dashboard/Sidebar";
import { TopBar } from "@/components/dashboard/TopBar";
import { QueryProvider } from "@/components/providers/QueryProvider";
import { UserHydrator } from "@/components/dashboard/UserHydrator";
import { SidebarOffset } from "@/components/dashboard/SidebarOffset";
import { requireAuth, getBusinessContext } from "@/lib/auth/guard";
import { DEFAULT_BUSINESS_NAME, DEFAULT_CURRENCY } from "@/lib/constants";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // `requireAuth` verifies the token with Supabase (getUser), not just the
  // cookie contents, and redirects to /auth/login when there is no session.
  // It is `cache`d, so the pages rendered below reuse this one lookup.
  const profile = await requireAuth();
  const business = await getBusinessContext();

  const hydrationUser = {
    id: profile.id,
    email: profile.email,
    full_name: profile.full_name,
    avatar_url: profile.avatar_url,
    role: profile.role,
    business_id: profile.business_id,
    business_name: business?.name ?? DEFAULT_BUSINESS_NAME,
    business_currency: business?.currency ?? DEFAULT_CURRENCY,
  };

  return (
    <QueryProvider>
      <UserHydrator user={hydrationUser} />
      <div className="min-h-screen bg-background text-foreground">
        <Sidebar />
        <TopBar />
        <SidebarOffset>
          <main className="pt-16 min-h-screen">
            <div className="p-6">{children}</div>
          </main>
        </SidebarOffset>
      </div>
    </QueryProvider>
  );
}
