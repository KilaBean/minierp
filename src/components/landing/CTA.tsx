import Link from "next/link";
import { ArrowRight, Zap } from "lucide-react";

export function CTA() {
  return (
    <section className="py-24 px-4">
      <div className="max-w-4xl mx-auto">
        <div className="relative rounded-lg overflow-hidden bg-primary p-12 md:p-16 text-center">
          <div className="absolute inset-0 overflow-hidden pointer-events-none">
            <div className="absolute top-0 right-0 w-64 h-64 bg-primary-foreground/5 rounded-full -translate-y-1/2 translate-x-1/4" />
            <div className="absolute bottom-0 left-0 w-48 h-48 bg-primary-foreground/5 rounded-full translate-y-1/2 -translate-x-1/4" />
            <div className="absolute inset-0 opacity-10"
              style={{ backgroundImage: "linear-gradient(hsl(var(--primary-foreground) / 0.3) 1px,transparent 1px),linear-gradient(90deg,hsl(var(--primary-foreground) / 0.3) 1px,transparent 1px)", backgroundSize: "40px 40px" }} />
          </div>
          <div className="relative">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary-foreground/10 text-primary-foreground/80 text-xs font-medium mb-6">
              <Zap size={12} /> Ready to transform your business?
            </div>
            <h2 className="text-3xl md:text-5xl font-bold text-primary-foreground mb-4 leading-tight">
              Start running your business<br />smarter today
            </h2>
            <p className="text-primary-foreground/70 text-lg mb-8 max-w-xl mx-auto">
              Join thousands of small businesses using MiniERP. Free forever for starters. No credit card required.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <Link href="/auth/register"
                className="group inline-flex items-center gap-2 px-7 py-3.5 bg-primary-foreground text-primary rounded-md font-semibold hover:bg-primary-foreground/90 transition-colors duration-200 shadow-sm">
                Get started for free
                <ArrowRight size={16} className="group-hover:translate-x-1 transition-transform" />
              </Link>
              <Link href="/auth/login"
                className="inline-flex items-center gap-2 px-7 py-3.5 border border-primary-foreground/20 text-primary-foreground hover:bg-primary-foreground/10 rounded-md font-medium transition-colors duration-200">
                Sign in to your account
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}