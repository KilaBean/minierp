import { describe, expect, it } from "vitest";
import {
  businessSettingsSchema,
  customerSchema,
  expenseSchema,
  loginSchema,
  productSchema,
  registerSchema,
} from "./index";

describe("loginSchema", () => {
  it("accepts a valid credential pair", () => {
    expect(
      loginSchema.safeParse({ email: "a@b.com", password: "password1" }).success,
    ).toBe(true);
  });

  it("rejects a malformed email", () => {
    expect(loginSchema.safeParse({ email: "nope", password: "password1" }).success).toBe(
      false,
    );
  });

  it("rejects a short password", () => {
    expect(loginSchema.safeParse({ email: "a@b.com", password: "short" }).success).toBe(
      false,
    );
  });
});

describe("registerSchema", () => {
  const base = {
    full_name: "Ada Lovelace",
    email: "ada@example.com",
    password: "Password1",
    confirm_password: "Password1",
    business_name: "Analytical Engines",
  };

  it("accepts a well-formed registration", () => {
    expect(registerSchema.safeParse(base).success).toBe(true);
  });

  it("requires an uppercase letter", () => {
    const r = registerSchema.safeParse({
      ...base,
      password: "password1",
      confirm_password: "password1",
    });
    expect(r.success).toBe(false);
  });

  it("requires a digit", () => {
    const r = registerSchema.safeParse({
      ...base,
      password: "Passwords",
      confirm_password: "Passwords",
    });
    expect(r.success).toBe(false);
  });

  it("requires the two passwords to match", () => {
    const r = registerSchema.safeParse({ ...base, confirm_password: "Password2" });
    expect(r.success).toBe(false);
  });
});

describe("productSchema", () => {
  const base = {
    name: "Widget",
    price: "10.50",
    cost_price: "4",
    quantity: "3",
    low_stock_threshold: "5",
    is_active: true,
  };

  it("coerces numeric strings from FormData", () => {
    const r = productSchema.safeParse(base);
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.price).toBe(10.5);
      expect(r.data.quantity).toBe(3);
    }
  });

  it("rejects a negative price", () => {
    expect(productSchema.safeParse({ ...base, price: "-1" }).success).toBe(false);
  });

  it("rejects a negative quantity", () => {
    expect(productSchema.safeParse({ ...base, quantity: "-2" }).success).toBe(false);
  });

  it("requires a name", () => {
    expect(productSchema.safeParse({ ...base, name: "" }).success).toBe(false);
  });
});

describe("expenseSchema", () => {
  const base = { title: "Rent", amount: "500", date: "2026-09-01" };

  it("accepts a valid expense", () => {
    expect(expenseSchema.safeParse(base).success).toBe(true);
  });

  it("rejects a zero amount", () => {
    expect(expenseSchema.safeParse({ ...base, amount: "0" }).success).toBe(false);
  });

  it("rejects a negative amount", () => {
    expect(expenseSchema.safeParse({ ...base, amount: "-5" }).success).toBe(false);
  });

  it("requires a date", () => {
    expect(expenseSchema.safeParse({ ...base, date: "" }).success).toBe(false);
  });
});

describe("customerSchema", () => {
  it("allows an empty email", () => {
    expect(customerSchema.safeParse({ name: "Walk-in", email: "" }).success).toBe(true);
  });

  it("rejects a malformed email", () => {
    expect(customerSchema.safeParse({ name: "Walk-in", email: "nope" }).success).toBe(
      false,
    );
  });
});

describe("businessSettingsSchema", () => {
  const base = { name: "Acme", currency: "GHS", tax_rate: "12.5", email: "" };

  it("accepts a valid settings payload", () => {
    const r = businessSettingsSchema.safeParse(base);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.tax_rate).toBe(12.5);
  });

  it("requires a three-letter currency code", () => {
    expect(businessSettingsSchema.safeParse({ ...base, currency: "GH" }).success).toBe(
      false,
    );
    expect(businessSettingsSchema.safeParse({ ...base, currency: "GHSS" }).success).toBe(
      false,
    );
  });

  it("keeps the tax rate within 0-100", () => {
    expect(businessSettingsSchema.safeParse({ ...base, tax_rate: "-1" }).success).toBe(
      false,
    );
    expect(businessSettingsSchema.safeParse({ ...base, tax_rate: "101" }).success).toBe(
      false,
    );
  });
});
