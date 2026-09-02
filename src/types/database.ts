export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

/**
 * Hand-maintained mirror of supabase/schema.sql plus the migrations in
 * supabase/migrations. It must satisfy postgrest-js's `GenericSchema`:
 * every table needs Row/Insert/Update **and** a `Relationships` array,
 * otherwise the client silently degrades every query result to `never`
 * and callers are forced into `as any`.
 *
 * Regenerate with:
 *   npx supabase gen types typescript --project-id <id> > src/types/database.ts
 */
export interface Database {
  public: {
    Tables: {
      businesses: {
        Row: {
          id: string;
          name: string;
          slug: string;
          logo_url: string | null;
          address: string | null;
          phone: string | null;
          email: string | null;
          currency: string;
          tax_rate: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          logo_url?: string | null;
          address?: string | null;
          phone?: string | null;
          email?: string | null;
          currency?: string;
          tax_rate?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          name?: string;
          slug?: string;
          logo_url?: string | null;
          address?: string | null;
          phone?: string | null;
          email?: string | null;
          currency?: string;
          tax_rate?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_profiles: {
        Row: {
          id: string;
          email: string;
          full_name: string | null;
          avatar_url: string | null;
          role: "admin" | "manager" | "cashier";
          business_id: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email: string;
          full_name?: string | null;
          avatar_url?: string | null;
          role?: "admin" | "manager" | "cashier";
          business_id: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          email?: string;
          full_name?: string | null;
          avatar_url?: string | null;
          role?: "admin" | "manager" | "cashier";
          business_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_profiles_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      categories: {
        Row: {
          id: string;
          business_id: string;
          name: string;
          description: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          name: string;
          description?: string | null;
          created_at?: string;
        };
        Update: {
          name?: string;
          description?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "categories_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      products: {
        Row: {
          id: string;
          business_id: string;
          category_id: string | null;
          name: string;
          sku: string | null;
          description: string | null;
          price: number;
          cost_price: number;
          quantity: number;
          low_stock_threshold: number;
          image_url: string | null;
          is_active: boolean;
          /** Generated column: quantity <= low_stock_threshold. Read-only. */
          is_low_stock: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          category_id?: string | null;
          name: string;
          sku?: string | null;
          description?: string | null;
          price: number;
          cost_price?: number;
          quantity?: number;
          low_stock_threshold?: number;
          image_url?: string | null;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          category_id?: string | null;
          name?: string;
          sku?: string | null;
          description?: string | null;
          price?: number;
          cost_price?: number;
          quantity?: number;
          low_stock_threshold?: number;
          image_url?: string | null;
          is_active?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "products_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "products_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
      };
      customers: {
        Row: {
          id: string;
          business_id: string;
          name: string;
          email: string | null;
          phone: string | null;
          address: string | null;
          notes: string | null;
          total_purchases: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          name: string;
          email?: string | null;
          phone?: string | null;
          address?: string | null;
          notes?: string | null;
          total_purchases?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          name?: string;
          email?: string | null;
          phone?: string | null;
          address?: string | null;
          notes?: string | null;
          total_purchases?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "customers_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      sales: {
        Row: {
          id: string;
          business_id: string;
          customer_id: string | null;
          cashier_id: string;
          sale_number: string;
          subtotal: number;
          discount_amount: number;
          tax_amount: number;
          total_amount: number;
          payment_method: "cash" | "card" | "bank_transfer" | "mobile_money";
          status: "completed" | "pending" | "cancelled" | "refunded";
          notes: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          customer_id?: string | null;
          cashier_id: string;
          sale_number: string;
          subtotal?: number;
          discount_amount?: number;
          tax_amount?: number;
          total_amount?: number;
          payment_method?: "cash" | "card" | "bank_transfer" | "mobile_money";
          status?: "completed" | "pending" | "cancelled" | "refunded";
          notes?: string | null;
          created_at?: string;
        };
        Update: {
          customer_id?: string | null;
          status?: "completed" | "pending" | "cancelled" | "refunded";
          notes?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sales_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_cashier_id_profile_fkey";
            columns: ["cashier_id"];
            isOneToOne: false;
            referencedRelation: "user_profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      sale_items: {
        Row: {
          id: string;
          sale_id: string;
          product_id: string;
          quantity: number;
          unit_price: number;
          discount_amount: number;
          total_price: number;
        };
        Insert: {
          id?: string;
          sale_id: string;
          product_id: string;
          quantity: number;
          unit_price: number;
          discount_amount?: number;
          total_price: number;
        };
        Update: {
          quantity?: number;
          unit_price?: number;
          discount_amount?: number;
          total_price?: number;
        };
        Relationships: [
          {
            foreignKeyName: "sale_items_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      expenses: {
        Row: {
          id: string;
          business_id: string;
          category_id: string | null;
          title: string;
          amount: number;
          date: string;
          notes: string | null;
          receipt_url: string | null;
          created_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          category_id?: string | null;
          title: string;
          amount: number;
          date?: string;
          notes?: string | null;
          receipt_url?: string | null;
          created_by: string;
          created_at?: string;
        };
        Update: {
          category_id?: string | null;
          title?: string;
          amount?: number;
          date?: string;
          notes?: string | null;
          receipt_url?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "expenses_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expenses_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "expense_categories";
            referencedColumns: ["id"];
          },
        ];
      };
      expense_categories: {
        Row: {
          id: string;
          business_id: string;
          name: string;
          color: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          name: string;
          color?: string | null;
          created_at?: string;
        };
        Update: {
          name?: string;
          color?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "expense_categories_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      stock_movements: {
        Row: {
          id: string;
          business_id: string;
          product_id: string;
          type: "in" | "out" | "adjustment" | "sale" | "return";
          quantity: number;
          reference: string | null;
          notes: string | null;
          created_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          product_id: string;
          type: "in" | "out" | "adjustment" | "sale" | "return";
          quantity: number;
          reference?: string | null;
          notes?: string | null;
          created_by: string;
          created_at?: string;
        };
        Update: {
          reference?: string | null;
          notes?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "stock_movements_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_movements_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      notifications: {
        Row: {
          id: string;
          business_id: string;
          user_id: string | null;
          title: string;
          body: string | null;
          type: "info" | "warning" | "success" | "error";
          read: boolean;
          link: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          user_id?: string | null;
          title: string;
          body?: string | null;
          type?: "info" | "warning" | "success" | "error";
          read?: boolean;
          link?: string | null;
          created_at?: string;
        };
        Update: {
          title?: string;
          body?: string | null;
          type?: "info" | "warning" | "success" | "error";
          read?: boolean;
          link?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      get_my_business_id: { Args: Record<string, never>; Returns: string };
      get_my_role: { Args: Record<string, never>; Returns: string };
      create_sale: {
        Args: {
          p_items: Json;
          p_customer_id?: string | null;
          p_discount_amount?: number;
          p_payment_method?: string;
          p_notes?: string | null;
        };
        Returns: Json;
      };
      void_sale: { Args: { p_sale_id: string }; Returns: Json };
      adjust_stock: {
        Args: {
          p_product_id: string;
          p_quantity: number;
          p_type: string;
          p_notes?: string | null;
        };
        Returns: Json;
      };
      dashboard_stats: {
        Args: {
          p_cur_start: string;
          p_cur_end: string;
          p_prev_start: string;
          p_prev_end: string;
        };
        Returns: Json;
      };
      sales_trend: { Args: { p_days?: number }; Returns: Json };
      sales_over_time: {
        Args: { p_period?: string; p_count?: number };
        Returns: Json;
      };
      profit_loss: { Args: { p_months?: number }; Returns: Json };
      report_summary: { Args: Record<string, never>; Returns: Json };
      top_products: {
        Args: {
          p_limit?: number;
          p_date_from?: string | null;
          p_date_to?: string | null;
        };
        Returns: Json;
      };
      customer_stats: { Args: Record<string, never>; Returns: Json };
      inventory_valuation: { Args: Record<string, never>; Returns: Json };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
}
