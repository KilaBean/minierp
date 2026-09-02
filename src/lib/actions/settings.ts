"use server";

import { revalidatePath } from "next/cache";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { authorize } from "@/lib/auth/guard";
import { businessSettingsSchema } from "@/lib/validations";
import { ApiResponse, UserRole } from "@/types";
import { createNotification } from "./notifications";

const ROLES: UserRole[] = ["admin", "manager", "cashier"];

export interface TeamMember {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
  created_at: string;
}

export async function getBusinessSettings() {
  const auth = await authorize();
  if (!auth.ok) return null;

  const supabase = await createClient();
  const { data } = await supabase
    .from("businesses")
    .select("*")
    .eq("id", auth.profile.business_id)
    .single();

  return data ?? null;
}

export async function updateBusinessSettings(
  formData: FormData,
): Promise<ApiResponse<null>> {
  const auth = await authorize("admin");
  if (!auth.ok) return { data: null, error: auth.error, success: false };

  const parsed = businessSettingsSchema.safeParse({
    name: formData.get("name") as string,
    email: formData.get("email") as string,
    phone: formData.get("phone") as string,
    address: formData.get("address") as string,
    currency: formData.get("currency") as string,
    tax_rate: formData.get("tax_rate") as string,
  });
  if (!parsed.success) {
    return { data: null, error: parsed.error.errors[0].message, success: false };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("businesses")
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq("id", auth.profile.business_id);

  if (error) return { data: null, error: error.message, success: false };

  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard", "layout");
  return { data: null, error: null, success: true };
}

export async function getTeamMembers(): Promise<TeamMember[]> {
  const auth = await authorize();
  if (!auth.ok) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from("user_profiles")
    .select("id, email, full_name, role, created_at")
    .eq("business_id", auth.profile.business_id)
    .order("created_at");

  return (data ?? []) as TeamMember[];
}

export async function createMember(formData: FormData): Promise<ApiResponse<null>> {
  const auth = await authorize("admin");
  if (!auth.ok) return { data: null, error: auth.error, success: false };

  const full_name = (formData.get("full_name") as string)?.trim();
  const email = (formData.get("email") as string)?.trim();
  const password = formData.get("password") as string;
  const role = formData.get("role") as UserRole;

  if (!full_name) return { data: null, error: "Full name is required", success: false };
  if (!email) return { data: null, error: "Email is required", success: false };
  if (!password || password.length < 8) {
    return { data: null, error: "Password must be at least 8 characters", success: false };
  }
  if (!ROLES.includes(role)) {
    return { data: null, error: "Invalid role", success: false };
  }

  const adminClient = createAdminClient();
  const { data: newUser, error: createError } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name },
  });
  if (createError || !newUser.user) {
    return {
      data: null,
      error: createError?.message ?? "Failed to create user account",
      success: false,
    };
  }

  const { error: profileError } = await adminClient.from("user_profiles").insert({
    id: newUser.user.id,
    email,
    full_name,
    role,
    business_id: auth.profile.business_id,
  });

  if (profileError) {
    await adminClient.auth.admin.deleteUser(newUser.user.id);
    return { data: null, error: profileError.message, success: false };
  }

  await createNotification({
    business_id: auth.profile.business_id,
    title: "New team member added",
    body: `${full_name} joined as ${role}`,
    type: "info",
    link: "/dashboard/settings",
  });

  revalidatePath("/dashboard/settings");
  return { data: null, error: null, success: true };
}

/**
 * Confirms the target is a real member of the caller's own business.
 * Without this, both of the mutations below took a raw user id from the
 * client and acted on it with the service-role key.
 */
async function findMemberInMyBusiness(
  businessId: string,
  userId: string,
): Promise<TeamMember | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("user_profiles")
    .select("id, email, full_name, role, created_at")
    .eq("id", userId)
    .eq("business_id", businessId)
    .maybeSingle();

  return (data as TeamMember | null) ?? null;
}

/** True when demoting or deleting this member would leave no admin behind. */
async function isLastAdmin(businessId: string, userId: string): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("user_profiles")
    .select("id")
    .eq("business_id", businessId)
    .eq("role", "admin");

  const admins = (data ?? []) as { id: string }[];
  return admins.length <= 1 && admins.some((a) => a.id === userId);
}

export async function updateMemberRole(
  userId: string,
  role: UserRole,
): Promise<ApiResponse<null>> {
  const auth = await authorize("admin");
  if (!auth.ok) return { data: null, error: auth.error, success: false };

  if (!ROLES.includes(role)) {
    return { data: null, error: "Invalid role", success: false };
  }
  if (auth.profile.id === userId) {
    return { data: null, error: "You cannot change your own role", success: false };
  }

  const member = await findMemberInMyBusiness(auth.profile.business_id, userId);
  if (!member) {
    return { data: null, error: "Member not found in your business", success: false };
  }
  if (member.role === "admin" && role !== "admin" &&
      (await isLastAdmin(auth.profile.business_id, userId))) {
    return {
      data: null,
      error: "Your business must keep at least one admin",
      success: false,
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("user_profiles")
    .update({ role, updated_at: new Date().toISOString() })
    .eq("id", userId)
    .eq("business_id", auth.profile.business_id);

  if (error) return { data: null, error: error.message, success: false };

  revalidatePath("/dashboard/settings");
  return { data: null, error: null, success: true };
}

export async function removeMember(userId: string): Promise<ApiResponse<null>> {
  const auth = await authorize("admin");
  if (!auth.ok) return { data: null, error: auth.error, success: false };

  if (auth.profile.id === userId) {
    return { data: null, error: "You cannot remove yourself", success: false };
  }

  const member = await findMemberInMyBusiness(auth.profile.business_id, userId);
  if (!member) {
    return { data: null, error: "Member not found in your business", success: false };
  }
  if (await isLastAdmin(auth.profile.business_id, userId)) {
    return {
      data: null,
      error: "Your business must keep at least one admin",
      success: false,
    };
  }

  const adminClient = createAdminClient();
  const { error } = await adminClient.auth.admin.deleteUser(userId);
  if (error) {
    // sales.cashier_id references auth.users, so a member who has rung up
    // sales cannot be deleted without orphaning those records.
    if (/foreign key|violates/i.test(error.message)) {
      return {
        data: null,
        error:
          `${member.full_name ?? member.email} has recorded sales and cannot be deleted. ` +
          "Change their role to cashier to revoke access instead.",
        success: false,
      };
    }
    return { data: null, error: error.message, success: false };
  }

  revalidatePath("/dashboard/settings");
  return { data: null, error: null, success: true };
}
