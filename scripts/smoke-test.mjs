// Throwaway-tenant smoke test for the hardening migration.
// Creates an isolated business, exercises every money/stock path, then
// deletes everything it made. Never reads or modifies pre-existing data.
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"))
    .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")]; }),
);

const URL = env.NEXT_PUBLIC_SUPABASE_URL;
const svc = createClient(URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const TAG = "__smoke_test__" + Math.random().toString(36).slice(2, 8);
const results = [];
const ok = (n, d = "") => { results.push([true, n, d]); console.log("  PASS  " + n + (d ? "  — " + d : "")); };
const bad = (n, d = "") => { results.push([false, n, d]); console.log("  FAIL  " + n + (d ? "  — " + d : "")); };
const eq = (n, actual, expected) =>
  Number(actual) === Number(expected) ? ok(n, `${actual}`) : bad(n, `expected ${expected}, got ${actual}`);
const check = (cond, n, passDetail = "", failDetail = "") => (cond ? ok(n, passDetail) : bad(n, failDetail));
const raises = (n, error, token) =>
  error && String(error.message).includes(token) ? ok(n, token) : bad(n, error ? String(error.message).slice(0, 70) : "no error raised");

let businessId, adminUserId, cashierUserId;

async function mkUser(role) {
  const email = `${TAG}.${role}@example.invalid`;
  const password = "Sm0ke!" + Math.random().toString(36).slice(2, 12);
  const { data, error } = await svc.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw new Error("createUser: " + error.message);
  const { error: pe } = await svc.from("user_profiles").insert({
    id: data.user.id, email, full_name: `Smoke ${role}`, role, business_id: businessId,
  });
  if (pe) throw new Error("profile: " + pe.message);
  const anon = createClient(URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data: s, error: se } = await anon.auth.signInWithPassword({ email, password });
  if (se) throw new Error("signIn: " + se.message);
  return { id: data.user.id, client: anon, token: s.session.access_token };
}

try {
  console.log("tenant tag:", TAG, "\n");

  // ---- setup -------------------------------------------------------
  const { data: biz, error: be } = await svc.from("businesses").insert({
    name: TAG, slug: TAG, currency: "GHS", tax_rate: 10,
  }).select().single();
  if (be) throw new Error("business: " + be.message);
  businessId = biz.id;

  const admin = await mkUser("admin");
  adminUserId = admin.id;
  const cashier = await mkUser("cashier");
  cashierUserId = cashier.id;
  const A = admin.client;

  const { data: products, error: pe } = await svc.from("products").insert([
    { business_id: businessId, name: "Widget", sku: TAG + "-W", price: 100, cost_price: 40, quantity: 5, low_stock_threshold: 2 },
    { business_id: businessId, name: "LastOne", sku: TAG + "-L", price: 50, cost_price: 20, quantity: 1, low_stock_threshold: 1 },
  ]).select();
  if (pe) throw new Error("products: " + pe.message);
  const widget = products.find((p) => p.name === "Widget");
  const lastOne = products.find((p) => p.name === "LastOne");

  const { data: cust } = await svc.from("customers")
    .insert({ business_id: businessId, name: "Smoke Customer" }).select().single();

  console.log("1. Prices and tax come from the database, not the client");
  {
    // Deliberately send a fake price and tax rate alongside the real fields.
    // The function no longer has a p_tax_rate parameter at all: PostgREST
    // resolves by exact argument names, so passing one must fail to resolve.
    const { error: taxArg } = await A.rpc("create_sale", {
      p_items: [{ product_id: widget.id, quantity: 1, discount_amount: 0 }],
      p_payment_method: "cash", p_tax_rate: 0,
    });
    check(taxArg && /Could not find the function/i.test(taxArg.message),
      "create_sale exposes no p_tax_rate parameter", "", "still accepts a client tax rate");

    // Fake per-line prices inside the items payload must be ignored.
    const { data, error } = await A.rpc("create_sale", {
      p_items: [{ product_id: widget.id, quantity: 2, discount_amount: 0, unit_price: 0.01, price: 0.01, total_price: 0.02 }],
      p_customer_id: cust.id, p_discount_amount: 0, p_payment_method: "cash", p_notes: null,
    });
    if (error) { bad("create_sale accepted", error.message.slice(0, 80)); }
    else {
      // 2 x 100 = 200 subtotal, 10% tax = 20, total 220 — the 0.01 is ignored.
      eq("client-supplied unit_price ignored (total from products.price)", data.total_amount, 220);
      const { data: sale } = await svc.from("sales").select("subtotal,tax_amount,total_amount").eq("id", data.id).single();
      eq("subtotal from DB price", sale.subtotal, 200);
      eq("tax from businesses.tax_rate, not client", sale.tax_amount, 20);
      globalThis.__saleId = data.id;
    }
  }

  console.log("\n2. Stock decremented atomically");
  {
    const { data: p } = await svc.from("products").select("quantity,is_low_stock").eq("id", widget.id).single();
    eq("Widget 5 -> 3 after selling 2", p.quantity, 3);
    const { data: mv } = await svc.from("stock_movements").select("type,quantity").eq("product_id", widget.id);
    eq("one 'sale' movement written", mv.filter((m) => m.type === "sale").length, 1);
    eq("movement quantity is negative", mv.find((m) => m.type === "sale").quantity, -2);
  }

  console.log("\n3. Overselling is refused, not clamped");
  {
    const { error } = await A.rpc("create_sale", {
      p_items: [{ product_id: widget.id, quantity: 99, discount_amount: 0 }],
      p_payment_method: "cash",
    });
    raises("selling 99 of 3 raises INSUFFICIENT_STOCK", error, "INSUFFICIENT_STOCK");
    const { data: p } = await svc.from("products").select("quantity").eq("id", widget.id).single();
    eq("stock unchanged after the failed attempt", p.quantity, 3);
    const { count } = await svc.from("sales").select("id", { count: "exact", head: true }).eq("business_id", businessId);
    eq("no orphan sale row created", count, 1);
  }

  console.log("\n4. Two tills cannot both take the last unit");
  {
    const buyLast = () => A.rpc("create_sale", {
      p_items: [{ product_id: lastOne.id, quantity: 1, discount_amount: 0 }], p_payment_method: "cash",
    });
    const [r1, r2] = await Promise.all([buyLast(), buyLast()]);
    const wins = [r1, r2].filter((r) => !r.error).length;
    eq("exactly one of two concurrent sales succeeds", wins, 1);
    const { data: p } = await svc.from("products").select("quantity").eq("id", lastOne.id).single();
    eq("last unit not oversold (quantity floors at 0)", p.quantity, 0);
  }

  console.log("\n5. Discount cannot drive the total negative");
  {
    const { data, error } = await A.rpc("create_sale", {
      p_items: [{ product_id: widget.id, quantity: 1, discount_amount: 0 }],
      p_discount_amount: 99999, p_payment_method: "cash",
    });
    if (error) bad("oversized discount accepted", error.message.slice(0, 70));
    else { eq("total floors at 0", data.total_amount, 0); globalThis.__discountSaleId = data.id; }
  }

  console.log("\n6. Voiding reverses stock and customer spend");
  {
    const { data: before } = await svc.from("customers").select("total_purchases").eq("id", cust.id).single();
    eq("customer spend accrued from the first sale", before.total_purchases, 220);

    const { error } = await A.rpc("void_sale", { p_sale_id: globalThis.__saleId });
    if (error) bad("void_sale failed", error.message.slice(0, 80));
    else {
      const { data: p } = await svc.from("products").select("quantity").eq("id", widget.id).single();
      eq("Widget stock returned (3 -> 5, minus the 1 sold in step 5)", p.quantity, 4);
      const { data: after } = await svc.from("customers").select("total_purchases").eq("id", cust.id).single();
      eq("customer spend reversed", after.total_purchases, 0);
      const { data: mv } = await svc.from("stock_movements").select("type").eq("product_id", widget.id);
      eq("'return' movement written", mv.filter((m) => m.type === "return").length, 1);
      const { data: s } = await svc.from("sales").select("status").eq("id", globalThis.__saleId).single();
      check(s.status === "cancelled", "sale marked cancelled", "", s.status);
    }
    const { error: e2 } = await A.rpc("void_sale", { p_sale_id: globalThis.__saleId });
    raises("second void is rejected", e2, "ALREADY_VOIDED");
  }

  console.log("\n7. Role enforcement inside the database");
  {
    const C = cashier.client;
    const { error: e1 } = await C.rpc("void_sale", { p_sale_id: globalThis.__discountSaleId });
    raises("cashier cannot void", e1, "FORBIDDEN");
    const { error: e2 } = await C.rpc("adjust_stock", { p_product_id: widget.id, p_quantity: 100, p_type: "in" });
    raises("cashier cannot adjust stock", e2, "FORBIDDEN");
    const { data: sale } = await C.rpc("create_sale", {
      p_items: [{ product_id: widget.id, quantity: 1, discount_amount: 0 }], p_payment_method: "cash",
    });
    check(Boolean(sale), "cashier CAN ring up a sale", "", "cashier blocked from selling");

    // Privilege escalation attempts. RLS filters non-matching rows out of the
    // UPDATE rather than raising, so a blocked write returns success with zero
    // rows changed -- the assertion has to read the stored role back.
    await C.from("user_profiles").update({ role: "admin" }).eq("id", cashierUserId);
    const { data: self } = await svc.from("user_profiles").select("role").eq("id", cashierUserId).single();
    check(self.role === "cashier", "cashier cannot self-promote", "still " + self.role, "SELF-PROMOTION SUCCEEDED: " + self.role);

    await C.from("user_profiles").update({ role: "cashier" }).eq("id", adminUserId);
    const { data: adm } = await svc.from("user_profiles").select("role").eq("id", adminUserId).single();
    check(adm.role === "admin", "cashier cannot demote the admin", "still " + adm.role, "ADMIN DEMOTION SUCCEEDED: " + adm.role);

    // And the admin's own colleague-role change must still work.
    await A.from("user_profiles").update({ role: "manager" }).eq("id", cashierUserId);
    const { data: promoted } = await svc.from("user_profiles").select("role").eq("id", cashierUserId).single();
    check(promoted.role === "manager", "admin CAN change a colleague's role", "", "blocked, role is " + promoted.role);
    await svc.from("user_profiles").update({ role: "cashier" }).eq("id", cashierUserId);
  }

  console.log("\n8. Stock adjustment is transactional");
  {
    const { data, error } = await A.rpc("adjust_stock", { p_product_id: widget.id, p_quantity: 10, p_type: "in", p_notes: "restock" });
    if (error) bad("adjust_stock failed", error.message.slice(0, 70));
    else eq("in: 3 -> 13", data.new_quantity, 13);
    const { error: e2 } = await A.rpc("adjust_stock", { p_product_id: widget.id, p_quantity: 999, p_type: "out" });
    raises("removing more than held is refused", e2, "INSUFFICIENT_STOCK");
  }

  console.log("\n9. Aggregates read from SQL");
  {
    const { data: sum } = await A.rpc("report_summary", {});
    check(Number(sum.month_revenue) > 0, "report_summary returns revenue", String(sum.month_revenue), "revenue is 0");
    check(Number(sum.stock_value) > 0, "report_summary returns stock value", String(sum.stock_value), "stock_value is 0");
    const { data: top } = await A.rpc("top_products", { p_limit: 5 });
    check(Array.isArray(top) && top.length > 0, "top_products returns rows", `${top.length} row(s)`, "empty");
    // Compute what the ranking *should* be from completed sales only, rather
    // than guessing at a threshold.
    const { data: allItems } = await svc.from("sale_items")
      .select("product_id,total_price,sales!inner(status,business_id)")
      .eq("sales.business_id", businessId);
    const completed = {}, everything = {};
    for (const i of allItems ?? []) {
      everything[i.product_id] = (everything[i.product_id] ?? 0) + Number(i.total_price);
      if (i.sales.status === "completed") completed[i.product_id] = (completed[i.product_id] ?? 0) + Number(i.total_price);
    }
    const reported = Object.fromEntries((top ?? []).map((t) => [t.product_id, Number(t.revenue)]));
    const mismatches = Object.keys(completed).filter((id) => Number(completed[id].toFixed(2)) !== Number((reported[id] ?? 0).toFixed(2)));
    check(mismatches.length === 0, "top_products revenue matches completed-sales total exactly",
      "", JSON.stringify({ expected: completed, reported }));
    const totalAll = Object.values(everything).reduce((a, b) => a + b, 0);
    const totalCompleted = Object.values(completed).reduce((a, b) => a + b, 0);
    check(totalAll > totalCompleted, "cancelled sale excluded",
      `${totalAll} incl. cancelled vs ${totalCompleted} reported`, "no cancelled revenue present");
  }

  console.log("\n10. Tenant isolation");
  {
    const { count } = await A.from("products").select("id", { count: "exact", head: true });
    eq("admin sees only this tenant's 2 products", count, 2);
    const { count: allProducts } = await svc.from("products").select("id", { count: "exact", head: true });
    check(allProducts > 2, "other tenants' products exist but are invisible",
      `${allProducts} total in project`, "no other tenant data to compare against");
  }
} catch (err) {
  bad("harness error", err.message);
} finally {
  console.log("\n--- cleanup ---");
  if (businessId) {
    // sale_items.product_id has no ON DELETE, so it pins products until the
    // sales (and their cascaded items) are gone. And sales.cashier_id pins the
    // auth users until the sales are gone. Hence this explicit order.
    for (const table of ["stock_movements", "sales", "expenses", "products", "customers", "notifications", "categories", "expense_categories", "user_profiles"]) {
      const { error } = await svc.from(table).delete().eq("business_id", businessId);
      if (error) console.log(`  ${table} delete FAILED: ${error.message.slice(0, 70)}`);
    }
    const { error } = await svc.from("businesses").delete().eq("id", businessId);
    console.log(error ? "  business delete FAILED: " + error.message : "  tenant rows deleted");
  }
  for (const [label, id] of [["admin", adminUserId], ["cashier", cashierUserId]]) {
    if (!id) continue;
    const { error } = await svc.auth.admin.deleteUser(id);
    console.log(error ? `  ${label} user delete FAILED: ${error.message}` : `  ${label} auth user deleted`);
  }
  const { data: leftovers } = await svc.from("businesses").select("id,name").like("name", "__smoke_test__%");
  console.log("  leftover smoke tenants:", (leftovers ?? []).length);

  const failed = results.filter(([p]) => !p);
  console.log(`\n=== ${results.length - failed.length}/${results.length} assertions passed ===`);
  if (failed.length) { failed.forEach(([, n, d]) => console.log("  FAILED: " + n + " — " + d)); process.exitCode = 1; }
}
