"use server";

import { revalidatePath } from "next/cache";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { authorize } from "@/lib/auth/guard";

export interface Notification {
  id: string;
  business_id: string;
  user_id: string | null;
  title: string;
  body: string | null;
  type: "info" | "warning" | "success" | "error";
  read: boolean;
  link: string | null;
  created_at: string;
}

interface CreateNotificationInput {
  business_id: string;
  user_id?: string | null;
  title: string;
  body?: string;
  type?: "info" | "warning" | "success" | "error";
  link?: string;
}

/**
 * Called from other server actions, which have already authorised the
 * caller and resolved the business. Uses the admin client so a
 * notification can be written for the whole business, not just the actor.
 */
export async function createNotification(
  input: CreateNotificationInput,
): Promise<void> {
  try {
    const adminClient = createAdminClient();
    await adminClient.from("notifications").insert({
      business_id: input.business_id,
      user_id: input.user_id ?? null,
      title: input.title,
      body: input.body ?? null,
      type: input.type ?? "info",
      link: input.link ?? null,
    });
  } catch (err) {
    // Never throw — notifications are non-critical.
    console.error("Failed to create notification:", err);
  }
}

export async function getNotifications(limit = 20): Promise<Notification[]> {
  const auth = await authorize();
  if (!auth.ok) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from("notifications")
    .select("*")
    .eq("business_id", auth.profile.business_id)
    .order("created_at", { ascending: false })
    .limit(limit);

  return (data ?? []) as Notification[];
}

export async function getUnreadCount(): Promise<number> {
  const auth = await authorize();
  if (!auth.ok) return 0;

  const supabase = await createClient();
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("business_id", auth.profile.business_id)
    .eq("read", false);

  return count ?? 0;
}

export async function markAsRead(id: string): Promise<void> {
  const auth = await authorize();
  if (!auth.ok) return;

  const supabase = await createClient();
  await supabase
    .from("notifications")
    .update({ read: true })
    .eq("id", id)
    .eq("business_id", auth.profile.business_id);

  revalidatePath("/dashboard", "layout");
}

export async function markAllAsRead(): Promise<void> {
  const auth = await authorize();
  if (!auth.ok) return;

  const supabase = await createClient();
  await supabase
    .from("notifications")
    .update({ read: true })
    .eq("business_id", auth.profile.business_id)
    .eq("read", false);

  revalidatePath("/dashboard", "layout");
}

export async function deleteNotification(id: string): Promise<void> {
  const auth = await authorize();
  if (!auth.ok) return;

  const supabase = await createClient();
  await supabase
    .from("notifications")
    .delete()
    .eq("id", id)
    .eq("business_id", auth.profile.business_id);

  revalidatePath("/dashboard", "layout");
}
