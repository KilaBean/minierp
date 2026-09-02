import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/guard";
import { getBusinessSettings, getTeamMembers } from "@/lib/actions/settings";
import { BusinessProfileForm } from "@/components/settings/BusinessProfileForm";
import { TeamMembers } from "@/components/settings/TeamMembers";
import { AddMemberDialog } from "@/components/settings/AddMemberDialog";
import { PageHeader } from "@/components/ui/PageHeader";

export default async function SettingsPage() {
  // Verifies the token with Supabase and redirects unless the caller is
  // an admin of their own business.
  await requireRole("admin");

  const [business, members] = await Promise.all([
    getBusinessSettings(),
    getTeamMembers(),
  ]);

  if (!business) redirect("/dashboard");

  return (
    <div className="max-w-3xl mx-auto space-y-8">
      <PageHeader
        title="Settings"
        subtitle="Manage your business profile and team"
      />

      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide">Business profile</h3>
          <p className="text-xs text-muted-foreground mt-0.5">Name, currency, and tax settings used across the app.</p>
        </div>
        <BusinessProfileForm business={business} />
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide">Team members</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {members.length} member{members.length !== 1 ? "s" : ""} in your business
            </p>
          </div>
          <AddMemberDialog />
        </div>
        <TeamMembers members={members} />
      </section>
    </div>
  );
}