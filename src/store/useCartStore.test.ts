import { beforeEach, describe, expect, it } from "vitest";
import { useCartStore } from "./useCartStore";
import type { Product } from "@/types";

function product(overrides: Partial<Product> = {}): Product {
  return {
    id: "p1",
    business_id: "b1",
    name: "Widget",
    sku: "W-1",
    description: null,
    category_id: null,
    price: 10,
    cost_price: 4,
    quantity: 5,
    low_stock_threshold: 2,
    image_url: null,
    is_active: true,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

const cart = () => useCartStore.getState();

beforeEach(() => {
  useCartStore.getState().clearCart();
});

describe("addItem", () => {
  it("adds a new line at the product's price", () => {
    cart().addItem(product());
    expect(cart().items).toHaveLength(1);
    expect(cart().items[0].unit_price).toBe(10);
    expect(cart().items[0].quantity).toBe(1);
  });

  it("increments an existing line rather than duplicating it", () => {
    cart().addItem(product());
    cart().addItem(product());
    expect(cart().items).toHaveLength(1);
    expect(cart().items[0].quantity).toBe(2);
  });

  it("refuses to add an out-of-stock product", () => {
    cart().addItem(product({ quantity: 0 }));
    expect(cart().items).toHaveLength(0);
  });

  it("will not exceed available stock", () => {
    const p = product({ quantity: 2 });
    cart().addItem(p);
    cart().addItem(p);
    cart().addItem(p);
    expect(cart().items[0].quantity).toBe(2);
  });
});

describe("updateQuantity", () => {
  it("clamps to available stock", () => {
    cart().addItem(product({ quantity: 3 }));
    cart().updateQuantity("p1", 99);
    expect(cart().items[0].quantity).toBe(3);
  });

  it("removes the line when set to zero", () => {
    cart().addItem(product());
    cart().updateQuantity("p1", 0);
    expect(cart().items).toHaveLength(0);
  });

  it("removes the line on a negative quantity", () => {
    cart().addItem(product());
    cart().updateQuantity("p1", -3);
    expect(cart().items).toHaveLength(0);
  });
});

describe("discounts", () => {
  it("caps a line discount at the line total", () => {
    cart().addItem(product()); // 1 x 10
    cart().updateItemDiscount("p1", 999);
    expect(cart().items[0].discount_amount).toBe(10);
  });

  it("floors a negative line discount at zero", () => {
    cart().addItem(product());
    cart().updateItemDiscount("p1", -50);
    expect(cart().items[0].discount_amount).toBe(0);
  });

  it("floors a negative cart discount at zero", () => {
    cart().setDiscount(-25);
    expect(cart().discount_amount).toBe(0);
  });
});

describe("totals", () => {
  it("sums line totals net of line discounts", () => {
    cart().addItem(product({ id: "p1", price: 10, quantity: 10 }));
    cart().updateQuantity("p1", 3);
    cart().updateItemDiscount("p1", 5);
    expect(cart().subtotal()).toBe(25);
  });

  it("subtracts the cart-level discount", () => {
    cart().addItem(product({ price: 10, quantity: 10 }));
    cart().updateQuantity("p1", 4);
    cart().setDiscount(15);
    expect(cart().total()).toBe(25);
  });

  it("never returns a negative total", () => {
    cart().addItem(product({ price: 10, quantity: 10 }));
    cart().setDiscount(1000);
    expect(cart().total()).toBe(0);
  });

  it("counts units rather than lines", () => {
    cart().addItem(product({ id: "p1", quantity: 10 }));
    cart().updateQuantity("p1", 3);
    expect(cart().itemCount()).toBe(3);
  });
});

describe("clearCart", () => {
  it("resets every field", () => {
    cart().addItem(product());
    cart().setCustomer("c1", "Ada");
    cart().setDiscount(5);
    cart().setNotes("rush");
    cart().setPaymentMethod("card");
    cart().clearCart();

    const s = cart();
    expect(s.items).toHaveLength(0);
    expect(s.customer_id).toBeNull();
    expect(s.customer_name).toBeNull();
    expect(s.discount_amount).toBe(0);
    expect(s.notes).toBe("");
    expect(s.payment_method).toBe("cash");
  });
});
