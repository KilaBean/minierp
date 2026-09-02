import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_CURRENCY } from "@/lib/constants";
import type { UserRole } from "@/types";

export interface SessionProfile {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  role: UserRole;
  business_id: string;
}

export interface BusinessContext {
  id: string;
  name: string;
  currency: string;
  tax_rate: number;
}

export type AuthResult =
  | { ok: true; profile: SessionProfile }
  | { ok: false; error: string };

/**
 * The authoritative identity check. `getUser()` verifies the token with
 * Supabase — unlike `getSession()`, which only decodes whatever is in the
 * cookie. Wrapped in `cache` so repeated calls within one request/render
 * collapse into a single round trip.
 */
export const getAuthUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  return user;
});

/** The caller's profile, or null when signed out. Cached per request. */
export const getProfile = cache(async (): Promise<SessionProfile | null> => {
  const user = await getAuthUser();
  if (!user) return null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_profiles")
    .select("id, email, full_name, avatar_url, role, business_id")
    .eq("id", user.id)
    .single();

  if (error || !data) return null;
  return data as SessionProfile;
});

/** The caller's business, or null when signed out. Cached per request. */
export const getBusinessContext = cache(
  async (): Promise<BusinessContext | null> => {
    const profile = await getProfile();
    if (!profile) return null;

    const supabase = await createClient();
    const { data, error } = await supabase
      .from("businesses")
      .select("id, name, currency, tax_rate")
      .eq("id", profile.business_id)
      .single();

    if (error || !data) return null;
    return {
      id: data.id,
      name: data.name,
      currency: data.currency ?? DEFAULT_CURRENCY,
      tax_rate: Number(data.tax_rate ?? 0),
    };
  },
);

/**
 * Page guard. Redirects rather than returning, so a Server Component can
 * call it as its first statement and treat the result as non-null.
 */
export async function requireRole(
  ...roles: UserRole[]
): Promise<SessionProfile> {
  const profile = await getProfile();
  if (!profile) redirect("/auth/login");
  if (roles.length > 0 && !roles.includes(profile.role)) redirect("/dashboard");
  return profile;
}

/** Page guard for "any signed-in user". */
export async function requireAuth(): Promise<SessionProfile> {
  return requireRole();
}

/**
 * Server-action guard. Returns a result instead of redirecting, because
 * actions report failure through their `ApiResponse` rather than by
 * navigating. Pass no roles to mean "any signed-in user".
 */
export async function authorize(...roles: UserRole[]): Promise<AuthResult> {
  const profile = await getProfile();
  if (!profile) return { ok: false, error: "Not authenticated" };
  if (roles.length > 0 && !roles.includes(profile.role)) {
    return { ok: false, error: "You do not have permission to do that" };
  }
  return { ok: true, profile };
}
