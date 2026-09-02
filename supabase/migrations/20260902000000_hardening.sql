-- ============================================================
-- MiniERP — security & correctness hardening
--
-- Idempotent. Apply this to an existing deployment BEFORE
-- deploying the matching application code: the app now calls
-- create_sale/void_sale and the reporting RPCs defined here.
-- ============================================================

-- ------------------------------------------------------------
-- 1. NOTIFICATIONS  (used by the app but never in schema.sql)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id     UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  body        TEXT,
  type        TEXT NOT NULL DEFAULT 'info' CHECK (type IN ('info','warning','success','error')),
  read        BOOLEAN NOT NULL DEFAULT FALSE,
  link        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_business ON notifications(business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_unread   ON notifications(business_id) WHERE read = FALSE;

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "users_manage_own_notifications" ON notifications;
CREATE POLICY "users_manage_own_notifications" ON notifications
  FOR ALL USING (
    business_id = get_my_business_id()
    AND (user_id IS NULL OR user_id = auth.uid())
  );

-- ------------------------------------------------------------
-- 2. ROLE HELPER + TIGHTENED user_profiles RLS
--    Previously ANY member could UPDATE any profile in the
--    business, including the `role` column.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION get_my_role()
RETURNS TEXT
LANGUAGE SQL SECURITY DEFINER STABLE
SET search_path = public, pg_temp
AS $fn$
  SELECT role FROM user_profiles WHERE id = auth.uid();
$fn$;

DROP POLICY IF EXISTS "users_see_own_business_profiles" ON user_profiles;
DROP POLICY IF EXISTS "profiles_select_own_business"    ON user_profiles;
DROP POLICY IF EXISTS "profiles_insert_admin_only"      ON user_profiles;
DROP POLICY IF EXISTS "profiles_update_self_or_admin"   ON user_profiles;
DROP POLICY IF EXISTS "profiles_delete_admin_only"      ON user_profiles;

-- Everyone in the business may read the roster.
CREATE POLICY "profiles_select_own_business" ON user_profiles
  FOR SELECT USING (business_id = get_my_business_id());

-- Only admins may add profiles, and only to their own business.
CREATE POLICY "profiles_insert_admin_only" ON user_profiles
  FOR INSERT WITH CHECK (
    business_id = get_my_business_id() AND get_my_role() = 'admin'
  );

-- A member may edit their own profile; admins may edit anyone in the business.
CREATE POLICY "profiles_update_self_or_admin" ON user_profiles
  FOR UPDATE USING (
    business_id = get_my_business_id()
    AND (id = auth.uid() OR get_my_role() = 'admin')
  ) WITH CHECK (
    business_id = get_my_business_id()
    AND (id = auth.uid() OR get_my_role() = 'admin')
  );

CREATE POLICY "profiles_delete_admin_only" ON user_profiles
  FOR DELETE USING (
    business_id = get_my_business_id() AND get_my_role() = 'admin'
  );

-- Belt and braces: a non-admin can never change a role, and nobody
-- can change their own. Service-role callers (auth.uid() IS NULL)
-- are exempt so the admin API can still seed profiles.
CREATE OR REPLACE FUNCTION guard_profile_role_change()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role AND auth.uid() IS NOT NULL THEN
    IF COALESCE(get_my_role(), '') <> 'admin' THEN
      RAISE EXCEPTION 'FORBIDDEN: only admins may change roles';
    END IF;
    IF NEW.id = auth.uid() THEN
      RAISE EXCEPTION 'FORBIDDEN: you cannot change your own role';
    END IF;
  END IF;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_guard_profile_role_change ON user_profiles;
CREATE TRIGGER trg_guard_profile_role_change
  BEFORE UPDATE ON user_profiles
  FOR EACH ROW EXECUTE FUNCTION guard_profile_role_change();

-- ------------------------------------------------------------
-- 3. LOW STOCK AS A REAL COLUMN
--    Lets the inventory list filter in the database instead of
--    post-filtering an already-paginated page.
-- ------------------------------------------------------------
ALTER TABLE products
  ADD COLUMN IF NOT EXISTS is_low_stock BOOLEAN
  GENERATED ALWAYS AS (quantity <= low_stock_threshold) STORED;

CREATE INDEX IF NOT EXISTS idx_products_low_stock
  ON products(business_id) WHERE is_low_stock;

-- ------------------------------------------------------------
-- 3b. CASHIER -> PROFILE FOREIGN KEY
--     sales.cashier_id only referenced auth.users, which PostgREST
--     cannot embed, so the sale detail page read `sale.user_profiles`
--     and always got undefined. Added NOT VALID so existing rows are
--     not re-checked.
-- ------------------------------------------------------------
DO $fk$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sales_cashier_id_profile_fkey'
  ) THEN
    ALTER TABLE sales
      ADD CONSTRAINT sales_cashier_id_profile_fkey
      FOREIGN KEY (cashier_id) REFERENCES user_profiles(id) NOT VALID;
  END IF;
END
$fk$;

-- ------------------------------------------------------------
-- 4. TRANSACTIONAL CHECKOUT
--    Prices, tax and totals are derived from the database — the
--    client only says *what* and *how many*. Stock is checked and
--    decremented atomically under a row lock.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION create_sale(
  p_items           JSONB,
  p_customer_id     UUID    DEFAULT NULL,
  p_discount_amount NUMERIC DEFAULT 0,
  p_payment_method  TEXT    DEFAULT 'cash',
  p_notes           TEXT    DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_user_id     UUID := auth.uid();
  v_business_id UUID;
  v_tax_rate    NUMERIC;
  v_subtotal    NUMERIC := 0;
  v_net         NUMERIC;
  v_tax         NUMERIC;
  v_total       NUMERIC;
  v_discount    NUMERIC := GREATEST(COALESCE(p_discount_amount, 0), 0);
  v_sale_id     UUID;
  v_sale_number TEXT;
  v_item        JSONB;
  v_product     RECORD;
  v_qty         INTEGER;
  v_line_disc   NUMERIC;
  v_attempt     INTEGER;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  SELECT business_id INTO v_business_id FROM user_profiles WHERE id = v_user_id;
  IF v_business_id IS NULL THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'EMPTY_CART';
  END IF;

  IF p_payment_method NOT IN ('cash','card','bank_transfer','mobile_money') THEN
    RAISE EXCEPTION 'INVALID_PAYMENT_METHOD';
  END IF;

  -- One line per product, so the stock check below cannot be split and bypassed.
  IF (SELECT count(*) FROM jsonb_array_elements(p_items) e)
     <> (SELECT count(DISTINCT e->>'product_id') FROM jsonb_array_elements(p_items) e) THEN
    RAISE EXCEPTION 'DUPLICATE_PRODUCT';
  END IF;

  IF p_customer_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM customers WHERE id = p_customer_id AND business_id = v_business_id
  ) THEN
    RAISE EXCEPTION 'CUSTOMER_NOT_FOUND';
  END IF;

  SELECT COALESCE(b.tax_rate, 0) INTO v_tax_rate FROM businesses b WHERE b.id = v_business_id;
  v_tax_rate := COALESCE(v_tax_rate, 0);

  -- Pass 1: lock every product row, validate it, and price the sale from the
  -- database. The locks are held until commit, so quantities cannot move
  -- between this check and the decrement in pass 2.
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := COALESCE((v_item->>'quantity')::INTEGER, 0);
    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'INVALID_QUANTITY';
    END IF;

    SELECT p.id, p.name, p.price, p.quantity
      INTO v_product
      FROM products p
     WHERE p.id = (v_item->>'product_id')::UUID
       AND p.business_id = v_business_id
       AND p.is_active = TRUE
     FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'PRODUCT_NOT_FOUND:%', v_item->>'product_id';
    END IF;

    IF v_product.quantity < v_qty THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK:%:%', v_product.name, v_product.quantity;
    END IF;

    v_line_disc := LEAST(
      GREATEST(COALESCE((v_item->>'discount_amount')::NUMERIC, 0), 0),
      v_product.price * v_qty
    );
    v_subtotal := v_subtotal + (v_product.price * v_qty - v_line_disc);
  END LOOP;

  v_discount := LEAST(v_discount, v_subtotal);
  v_net      := ROUND(GREATEST(v_subtotal - v_discount, 0), 2);
  v_tax      := ROUND(v_net * v_tax_rate / 100, 2);
  v_total    := ROUND(v_net + v_tax, 2);

  -- Insert the sale, retrying if the generated number collides.
  FOR v_attempt IN 1..5 LOOP
    v_sale_number := 'INV-'
      || UPPER(TO_HEX((EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::BIGINT))
      || '-' || UPPER(SUBSTR(MD5(random()::TEXT), 1, 3));
    BEGIN
      INSERT INTO sales (
        business_id, customer_id, cashier_id, sale_number,
        subtotal, discount_amount, tax_amount, total_amount,
        payment_method, status, notes
      ) VALUES (
        v_business_id, p_customer_id, v_user_id, v_sale_number,
        ROUND(v_subtotal, 2), ROUND(v_discount, 2), v_tax, v_total,
        p_payment_method, 'completed', NULLIF(p_notes, '')
      )
      RETURNING sales.id INTO v_sale_id;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_attempt = 5 THEN RAISE; END IF;
    END;
  END LOOP;

  -- Pass 2: write line items, decrement stock, record movements.
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := (v_item->>'quantity')::INTEGER;

    SELECT p.id, p.price INTO v_product
      FROM products p
     WHERE p.id = (v_item->>'product_id')::UUID
       AND p.business_id = v_business_id;

    v_line_disc := LEAST(
      GREATEST(COALESCE((v_item->>'discount_amount')::NUMERIC, 0), 0),
      v_product.price * v_qty
    );

    INSERT INTO sale_items (sale_id, product_id, quantity, unit_price, discount_amount, total_price)
    VALUES (
      v_sale_id, v_product.id, v_qty, v_product.price, ROUND(v_line_disc, 2),
      ROUND(v_product.price * v_qty - v_line_disc, 2)
    );

    UPDATE products
       SET quantity = quantity - v_qty, updated_at = NOW()
     WHERE id = v_product.id;

    INSERT INTO stock_movements (business_id, product_id, type, quantity, reference, created_by)
    VALUES (v_business_id, v_product.id, 'sale', -v_qty, v_sale_number, v_user_id);
  END LOOP;

  IF p_customer_id IS NOT NULL THEN
    UPDATE customers
       SET total_purchases = total_purchases + v_total, updated_at = NOW()
     WHERE id = p_customer_id AND business_id = v_business_id;
  END IF;

  RETURN jsonb_build_object(
    'id',           v_sale_id,
    'sale_number',  v_sale_number,
    'total_amount', v_total
  );
END;
$fn$;

-- ------------------------------------------------------------
-- 5. VOIDING A SALE RESTORES STOCK AND CUSTOMER SPEND
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION void_sale(p_sale_id UUID)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_user_id     UUID := auth.uid();
  v_business_id UUID;
  v_role        TEXT;
  v_sale        RECORD;
  v_item        RECORD;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  SELECT up.business_id, up.role INTO v_business_id, v_role
    FROM user_profiles up WHERE up.id = v_user_id;
  IF v_business_id IS NULL THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;
  IF v_role NOT IN ('admin','manager') THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;

  SELECT s.id, s.sale_number, s.status, s.total_amount, s.customer_id
    INTO v_sale
    FROM sales s
   WHERE s.id = p_sale_id AND s.business_id = v_business_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SALE_NOT_FOUND';
  END IF;
  IF v_sale.status = 'cancelled' THEN
    RAISE EXCEPTION 'ALREADY_VOIDED';
  END IF;

  FOR v_item IN
    SELECT si.product_id, si.quantity FROM sale_items si WHERE si.sale_id = p_sale_id
  LOOP
    UPDATE products
       SET quantity = quantity + v_item.quantity, updated_at = NOW()
     WHERE id = v_item.product_id AND business_id = v_business_id;

    INSERT INTO stock_movements (business_id, product_id, type, quantity, reference, notes, created_by)
    VALUES (v_business_id, v_item.product_id, 'return', v_item.quantity,
            v_sale.sale_number, 'Sale voided', v_user_id);
  END LOOP;

  IF v_sale.customer_id IS NOT NULL THEN
    UPDATE customers
       SET total_purchases = GREATEST(total_purchases - v_sale.total_amount, 0),
           updated_at = NOW()
     WHERE id = v_sale.customer_id AND business_id = v_business_id;
  END IF;

  UPDATE sales SET status = 'cancelled' WHERE id = p_sale_id;

  RETURN jsonb_build_object('id', p_sale_id, 'sale_number', v_sale.sale_number);
END;
$fn$;

-- ------------------------------------------------------------
-- 5b. ATOMIC STOCK ADJUSTMENT
--     Same lost-update race as checkout had: read quantity, compute,
--     write back. Now a single locked statement.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION adjust_stock(
  p_product_id UUID,
  p_quantity   INTEGER,
  p_type       TEXT,
  p_notes      TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_user_id     UUID := auth.uid();
  v_business_id UUID;
  v_role        TEXT;
  v_product     RECORD;
  v_new_qty     INTEGER;
  v_delta       INTEGER;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  SELECT up.business_id, up.role INTO v_business_id, v_role
    FROM user_profiles up WHERE up.id = v_user_id;
  IF v_business_id IS NULL THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;
  IF v_role NOT IN ('admin','manager') THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;

  IF p_type NOT IN ('in','out','adjustment') THEN
    RAISE EXCEPTION 'INVALID_MOVEMENT_TYPE';
  END IF;
  IF p_quantity < 0 THEN
    RAISE EXCEPTION 'INVALID_QUANTITY';
  END IF;

  SELECT p.id, p.name, p.quantity, p.low_stock_threshold
    INTO v_product
    FROM products p
   WHERE p.id = p_product_id AND p.business_id = v_business_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PRODUCT_NOT_FOUND';
  END IF;

  IF p_type = 'in' THEN
    v_new_qty := v_product.quantity + p_quantity;
  ELSIF p_type = 'out' THEN
    IF p_quantity > v_product.quantity THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK:%:%', v_product.name, v_product.quantity;
    END IF;
    v_new_qty := v_product.quantity - p_quantity;
  ELSE
    v_new_qty := p_quantity;
  END IF;

  v_delta := v_new_qty - v_product.quantity;

  UPDATE products SET quantity = v_new_qty, updated_at = NOW() WHERE id = p_product_id;

  INSERT INTO stock_movements (business_id, product_id, type, quantity, notes, created_by)
  VALUES (
    v_business_id, p_product_id, p_type,
    CASE WHEN p_type = 'adjustment' THEN v_delta
         WHEN p_type = 'out'        THEN -p_quantity
         ELSE p_quantity END,
    NULLIF(p_notes, ''), v_user_id
  );

  RETURN jsonb_build_object(
    'product_id',          p_product_id,
    'name',                v_product.name,
    'previous_quantity',   v_product.quantity,
    'new_quantity',        v_new_qty,
    'low_stock_threshold', v_product.low_stock_threshold
  );
END;
$fn$;

-- ------------------------------------------------------------
-- 6. REPORTING AGGREGATES
--    These previously ran as `select * ... reduce()` in Node, so
--    every figure silently truncated at PostgREST's 1000-row cap.
--    Each returns a single JSONB value, which is not row-capped.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION dashboard_stats(
  p_cur_start  TIMESTAMPTZ,
  p_cur_end    TIMESTAMPTZ,
  p_prev_start TIMESTAMPTZ,
  p_prev_end   TIMESTAMPTZ
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER STABLE
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_bid       UUID := get_my_business_id();
  v_rev       NUMERIC := 0;
  v_cnt       BIGINT  := 0;
  v_prev_rev  NUMERIC := 0;
  v_prev_cnt  BIGINT  := 0;
  v_exp       NUMERIC := 0;
  v_prev_exp  NUMERIC := 0;
BEGIN
  IF v_bid IS NULL THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND'; END IF;

  SELECT COALESCE(SUM(s.total_amount), 0), COUNT(*) INTO v_rev, v_cnt
    FROM sales s WHERE s.business_id = v_bid AND s.status = 'completed'
     AND s.created_at >= p_cur_start AND s.created_at <= p_cur_end;

  SELECT COALESCE(SUM(s.total_amount), 0), COUNT(*) INTO v_prev_rev, v_prev_cnt
    FROM sales s WHERE s.business_id = v_bid AND s.status = 'completed'
     AND s.created_at >= p_prev_start AND s.created_at <= p_prev_end;

  SELECT COALESCE(SUM(e.amount), 0) INTO v_exp
    FROM expenses e WHERE e.business_id = v_bid
     AND e.date >= p_cur_start::date AND e.date <= p_cur_end::date;

  SELECT COALESCE(SUM(e.amount), 0) INTO v_prev_exp
    FROM expenses e WHERE e.business_id = v_bid
     AND e.date >= p_prev_start::date AND e.date <= p_prev_end::date;

  RETURN jsonb_build_object(
    'total_revenue',   v_rev,
    'total_expenses',  v_exp,
    'net_profit',      v_rev - v_exp,
    'total_sales',     v_cnt,
    'revenue_change',  CASE WHEN v_prev_rev = 0 THEN 0 ELSE ROUND((v_rev - v_prev_rev) / v_prev_rev * 100, 2) END,
    'sales_change',    CASE WHEN v_prev_cnt = 0 THEN 0 ELSE ROUND((v_cnt - v_prev_cnt)::numeric / v_prev_cnt * 100, 2) END,
    'expenses_change', CASE WHEN v_prev_exp = 0 THEN 0 ELSE ROUND((v_exp - v_prev_exp) / v_prev_exp * 100, 2) END
  );
END;
$fn$;

CREATE OR REPLACE FUNCTION sales_trend(p_days INTEGER DEFAULT 30)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER STABLE
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_bid UUID := get_my_business_id();
  v_out JSONB;
BEGIN
  IF v_bid IS NULL THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND'; END IF;

  SELECT COALESCE(jsonb_agg(row ORDER BY row->>'date'), '[]'::jsonb) INTO v_out
  FROM (
    SELECT jsonb_build_object(
             'date',    to_char(d.day::date, 'YYYY-MM-DD'),
             'revenue', COALESCE(s.revenue, 0),
             'sales',   COALESCE(s.sales, 0)
           ) AS row
      FROM generate_series(
             (CURRENT_DATE - (p_days - 1))::timestamp,
             CURRENT_DATE::timestamp,
             interval '1 day'
           ) AS d(day)
      LEFT JOIN (
        SELECT s.created_at::date AS day,
               SUM(s.total_amount) AS revenue,
               COUNT(*)            AS sales
          FROM sales s
         WHERE s.business_id = v_bid
           AND s.status = 'completed'
           AND s.created_at >= (CURRENT_DATE - (p_days - 1))
         GROUP BY 1
      ) s ON s.day = d.day::date
  ) t;

  RETURN v_out;
END;
$fn$;

CREATE OR REPLACE FUNCTION sales_over_time(
  p_period TEXT    DEFAULT 'daily',
  p_count  INTEGER DEFAULT 30
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER STABLE
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_bid UUID := get_my_business_id();
  v_out JSONB;
BEGIN
  IF v_bid IS NULL THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND'; END IF;

  IF p_period = 'monthly' THEN
    SELECT COALESCE(jsonb_agg(row ORDER BY row->>'date'), '[]'::jsonb) INTO v_out
    FROM (
      SELECT jsonb_build_object(
               'date',    to_char(m.month, 'YYYY-MM'),
               'label',   to_char(m.month, 'YYYY-MM'),
               'revenue', COALESCE(s.revenue, 0),
               'sales',   COALESCE(s.sales, 0)
             ) AS row
        FROM generate_series(
               date_trunc('month', CURRENT_DATE) - ((p_count - 1) || ' months')::interval,
               date_trunc('month', CURRENT_DATE),
               interval '1 month'
             ) AS m(month)
        LEFT JOIN (
          SELECT date_trunc('month', s.created_at) AS month,
                 SUM(s.total_amount)               AS revenue,
                 COUNT(*)                          AS sales
            FROM sales s
           WHERE s.business_id = v_bid AND s.status = 'completed'
           GROUP BY 1
        ) s ON s.month = m.month
    ) t;
  ELSE
    SELECT COALESCE(jsonb_agg(row ORDER BY row->>'date'), '[]'::jsonb) INTO v_out
    FROM (
      SELECT jsonb_build_object(
               'date',    to_char(d.day::date, 'YYYY-MM-DD'),
               'label',   to_char(d.day::date, 'YYYY-MM-DD'),
               'revenue', COALESCE(s.revenue, 0),
               'sales',   COALESCE(s.sales, 0)
             ) AS row
        FROM generate_series(
               (CURRENT_DATE - (p_count - 1))::timestamp,
               CURRENT_DATE::timestamp,
               interval '1 day'
             ) AS d(day)
        LEFT JOIN (
          SELECT s.created_at::date AS day,
                 SUM(s.total_amount) AS revenue,
                 COUNT(*)            AS sales
            FROM sales s
           WHERE s.business_id = v_bid AND s.status = 'completed'
             AND s.created_at >= (CURRENT_DATE - (p_count - 1))
           GROUP BY 1
        ) s ON s.day = d.day::date
    ) t;
  END IF;

  RETURN v_out;
END;
$fn$;

CREATE OR REPLACE FUNCTION profit_loss(p_months INTEGER DEFAULT 6)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER STABLE
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_bid UUID := get_my_business_id();
  v_out JSONB;
BEGIN
  IF v_bid IS NULL THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND'; END IF;

  SELECT COALESCE(jsonb_agg(row ORDER BY sort_key), '[]'::jsonb) INTO v_out
  FROM (
    SELECT m.month AS sort_key,
           jsonb_build_object(
             'label',   to_char(m.month, 'Mon YY'),
             'revenue', COALESCE(s.revenue, 0),
             'expense', COALESCE(e.expense, 0),
             'profit',  COALESCE(s.revenue, 0) - COALESCE(e.expense, 0)
           ) AS row
      FROM generate_series(
             date_trunc('month', CURRENT_DATE) - ((p_months - 1) || ' months')::interval,
             date_trunc('month', CURRENT_DATE),
             interval '1 month'
           ) AS m(month)
      LEFT JOIN (
        SELECT date_trunc('month', s.created_at) AS month, SUM(s.total_amount) AS revenue
          FROM sales s WHERE s.business_id = v_bid AND s.status = 'completed'
         GROUP BY 1
      ) s ON s.month = m.month
      LEFT JOIN (
        SELECT date_trunc('month', e.date::timestamp) AS month, SUM(e.amount) AS expense
          FROM expenses e WHERE e.business_id = v_bid
         GROUP BY 1
      ) e ON e.month = m.month
  ) t;

  RETURN v_out;
END;
$fn$;

CREATE OR REPLACE FUNCTION report_summary()
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER STABLE
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_bid       UUID := get_my_business_id();
  v_som       DATE := date_trunc('month', CURRENT_DATE)::date;
  v_soy       DATE := date_trunc('year',  CURRENT_DATE)::date;
  v_month_rev NUMERIC := 0;
  v_month_cnt BIGINT  := 0;
  v_year_rev  NUMERIC := 0;
  v_month_exp NUMERIC := 0;
  v_stock     NUMERIC := 0;
BEGIN
  IF v_bid IS NULL THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND'; END IF;

  SELECT COALESCE(SUM(s.total_amount), 0), COUNT(*) INTO v_month_rev, v_month_cnt
    FROM sales s WHERE s.business_id = v_bid AND s.status = 'completed'
     AND s.created_at >= v_som;

  SELECT COALESCE(SUM(s.total_amount), 0) INTO v_year_rev
    FROM sales s WHERE s.business_id = v_bid AND s.status = 'completed'
     AND s.created_at >= v_soy;

  SELECT COALESCE(SUM(e.amount), 0) INTO v_month_exp
    FROM expenses e WHERE e.business_id = v_bid AND e.date >= v_som;

  SELECT COALESCE(SUM(p.quantity * p.cost_price), 0) INTO v_stock
    FROM products p WHERE p.business_id = v_bid AND p.is_active = TRUE;

  RETURN jsonb_build_object(
    'month_revenue',   v_month_rev,
    'month_expenses',  v_month_exp,
    'month_profit',    v_month_rev - v_month_exp,
    'year_revenue',    v_year_rev,
    'stock_value',     v_stock,
    'total_sales_mtd', v_month_cnt
  );
END;
$fn$;

CREATE OR REPLACE FUNCTION top_products(
  p_limit     INTEGER     DEFAULT 10,
  p_date_from TIMESTAMPTZ DEFAULT NULL,
  p_date_to   TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER STABLE
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_bid UUID := get_my_business_id();
  v_out JSONB;
BEGIN
  IF v_bid IS NULL THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND'; END IF;

  SELECT COALESCE(jsonb_agg(row ORDER BY revenue DESC), '[]'::jsonb) INTO v_out
  FROM (
    SELECT SUM(si.total_price) AS revenue,
           jsonb_build_object(
             'product_id', si.product_id,
             'name',       COALESCE(p.name, 'Unknown'),
             'sku',        p.sku,
             'category',   COALESCE(c.name, '—'),
             'units_sold', SUM(si.quantity),
             'revenue',    SUM(si.total_price)
           ) AS row
      FROM sale_items si
      JOIN sales s      ON s.id = si.sale_id
      LEFT JOIN products   p ON p.id = si.product_id
      LEFT JOIN categories c ON c.id = p.category_id
     WHERE s.business_id = v_bid
       AND s.status = 'completed'
       AND (p_date_from IS NULL OR s.created_at >= p_date_from)
       AND (p_date_to   IS NULL OR s.created_at <= p_date_to)
     GROUP BY si.product_id, p.name, p.sku, c.name
     ORDER BY revenue DESC
     LIMIT p_limit
  ) t;

  RETURN v_out;
END;
$fn$;

CREATE OR REPLACE FUNCTION customer_stats()
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER STABLE
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_bid   UUID := get_my_business_id();
  v_total BIGINT  := 0;
  v_ltv   NUMERIC := 0;
  v_new   BIGINT  := 0;
BEGIN
  IF v_bid IS NULL THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND'; END IF;

  SELECT COUNT(*), COALESCE(SUM(c.total_purchases), 0) INTO v_total, v_ltv
    FROM customers c WHERE c.business_id = v_bid;

  SELECT COUNT(*) INTO v_new
    FROM customers c
   WHERE c.business_id = v_bid
     AND c.created_at >= date_trunc('month', CURRENT_DATE);

  RETURN jsonb_build_object('total', v_total, 'lifetimeValue', v_ltv, 'newThisMonth', v_new);
END;
$fn$;

CREATE OR REPLACE FUNCTION inventory_valuation()
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER STABLE
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_bid UUID := get_my_business_id();
  v_out JSONB;
BEGIN
  IF v_bid IS NULL THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND'; END IF;

  SELECT COALESCE(jsonb_agg(row ORDER BY sort_key), '[]'::jsonb) INTO v_out
  FROM (
    SELECT p.name AS sort_key,
           jsonb_build_object(
             'id',               p.id,
             'name',             p.name,
             'sku',              p.sku,
             'category',         COALESCE(c.name, 'Uncategorised'),
             'quantity',         p.quantity,
             'cost_price',       p.cost_price,
             'sell_price',       p.price,
             'cost_value',       p.quantity * p.cost_price,
             'retail_value',     p.quantity * p.price,
             'potential_profit', p.quantity * (p.price - p.cost_price)
           ) AS row
      FROM products p
      LEFT JOIN categories c ON c.id = p.category_id
     WHERE p.business_id = v_bid AND p.is_active = TRUE
  ) t;

  RETURN v_out;
END;
$fn$;

-- ------------------------------------------------------------
-- 7. EXECUTION GRANTS
--    Signed-in users only; anonymous visitors get nothing.
-- ------------------------------------------------------------
DO $grants$
DECLARE
  v_sig TEXT;
BEGIN
  FOR v_sig IN
    SELECT p.oid::regprocedure::text
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname IN (
         'create_sale','void_sale','adjust_stock','dashboard_stats','sales_trend',
         'sales_over_time','profit_loss','report_summary','top_products',
         'customer_stats','inventory_valuation','get_my_role'
       )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', v_sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', v_sig);
  END LOOP;
END
$grants$;
