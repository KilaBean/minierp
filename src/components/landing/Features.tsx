import { Package, ShoppingCart, Users, Receipt, BarChart3, Shield, Zap, Globe } from "lucide-react";

const features = [
  { icon: Package,      title: "Inventory Management",  description: "Track stock levels in real-time. Get low stock alerts before you run out. Manage categories effortlessly.", color: "bg-primary",      bg: "bg-primary/10",    border: "border-primary/20"    },
  { icon: ShoppingCart, title: "POS & Sales System",    description: "Process sales with a lightning-fast point-of-sale interface. Apply discounts and accept multiple payment methods.", color: "bg-primary", bg: "bg-primary/10",  border: "border-primary/20"  },
  { icon: Users,        title: "Customer Management",   description: "Build rich customer profiles. Track purchase history, preferences, and contact info.", color: "bg-primary", bg: "bg-primary/10",  border: "border-primary/20"  },
  { icon: Receipt,      title: "Expense Tracking",      description: "Log business expenses with ease. Categorise spending and see exactly where your money goes.", color: "bg-negative",     bg: "bg-negative/10",    border: "border-negative/20"    },
  { icon: BarChart3,    title: "Reports & Analytics",   description: "Beautiful dashboards with real-time insights. Track revenue trends, top products, and profit margins.", color: "bg-warning",  bg: "bg-warning/10",   border: "border-warning/20"   },
  { icon: Shield,       title: "Role-Based Access",     description: "Control who sees what with Admin, Manager, and Cashier roles. Your data stays secure.", color: "bg-positive",  bg: "bg-positive/10", border: "border-positive/20" },
  { icon: Zap,          title: "PDF Invoices",          description: "Generate professional PDF invoices and receipts in one click. Print or share with customers instantly.", color: "bg-primary",      bg: "bg-primary/10",     border: "border-primary/20"     },
  { icon: Globe,        title: "Multi-Business",        description: "Running multiple businesses? Each gets its own isolated workspace, users, and data.", color: "bg-primary",  bg: "bg-primary/10", border: "border-primary/20" },
];

export function Features() {
  return (
    <section id="features" className="py-24 px-4 relative">
      <div className="absolute inset-0 from-transparent to-transparent pointer-events-none" />
      <div className="max-w-7xl mx-auto relative">
        <div className="text-center mb-16">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-primary/30 bg-primary/10 text-primary text-xs font-medium mb-4">
            Everything you need
          </div>
          <h2 className="text-3xl md:text-5xl font-bold text-foreground mb-4">
            All-in-one business<br />
            <span className="text-primary">management platform</span>
          </h2>
          <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
            Stop juggling multiple apps. MiniERP brings every part of your business into a single, unified workspace.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {features.map((feature) => (
            <div key={feature.title}
              className={`group relative p-6 rounded-2xl border ${feature.border} ${feature.bg} hover:shadow-md transition-all duration-300 hover:-translate-y-1`}>
              <div className={`w-10 h-10 rounded-xl ${feature.color} p-0.5 mb-4`}>
                <div className="w-full h-full rounded-[10px] bg-background flex items-center justify-center">
                  <feature.icon size={18} className="text-foreground" />
                </div>
              </div>
              <h3 className="text-base font-semibold text-foreground mb-2">{feature.title}</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">{feature.description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}