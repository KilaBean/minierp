// Removes any leftover __smoke_test__ tenants, in FK-safe order.
// sale_items.product_id has no ON DELETE, so it pins products; sales must go
// first, and sales.cashier_id pins the auth users until they do.
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n").map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")]; }),
);
const svc = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const { data: tenants } = await svc.from("businesses").select("id,name").like("name", "__smoke_test__%");
console.log("leftover smoke tenants:", (tenants ?? []).length);

for (const t of tenants ?? []) {
  console.log("\ncleaning", t.name);
  const { data: profiles } = await svc.from("user_profiles").select("id").eq("business_id", t.id);

  for (const [table] of [["stock_movements"], ["sales"], ["expenses"], ["products"], ["customers"], ["notifications"], ["categories"], ["expense_categories"]]) {
    const { error, count } = await svc.from(table).delete({ count: "exact" }).eq("business_id", t.id);
    console.log(`  ${table}: ${error ? "ERROR " + error.message.slice(0, 60) : (count ?? 0) + " deleted"}`);
  }
  const { error: pe } = await svc.from("user_profiles").delete().eq("business_id", t.id);
  console.log("  user_profiles:", pe ? "ERROR " + pe.message.slice(0, 60) : "deleted");

  for (const p of profiles ?? []) {
    const { error } = await svc.auth.admin.deleteUser(p.id);
    console.log("  auth user", p.id.slice(0, 8), error ? "ERROR " + error.message.slice(0, 50) : "deleted");
  }
  const { error: be } = await svc.from("businesses").delete().eq("id", t.id);
  console.log("  business:", be ? "ERROR " + be.message.slice(0, 60) : "deleted");
}

const { data: after } = await svc.from("businesses").select("id").like("name", "__smoke_test__%");
const { data: orphanUsers } = await svc.auth.admin.listUsers();
const strays = (orphanUsers?.users ?? []).filter((u) => (u.email || "").includes("__smoke_test__"));
console.log("\nremaining smoke tenants:", (after ?? []).length, "| stray smoke auth users:", strays.length);
for (const u of strays) {
  const { error } = await svc.auth.admin.deleteUser(u.id);
  console.log("  removed stray", u.email, error ? "ERROR " + error.message.slice(0, 50) : "");
}
