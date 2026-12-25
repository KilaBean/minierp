import Link from "next/link";
import { Zap } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center px-4 text-center">
      <div className="w-14 h-14 rounded-lg bg-primary flex items-center justify-center mb-4">
        <Zap size={26} className="text-primary-foreground" />
      </div>
      <h1
        className="text-6xl font-bold text-foreground mb-3"
      >
        404
      </h1>
      <p className="text-xl font-semibold text-foreground mb-2">Page not found</p>
      <p className="text-sm text-muted-foreground mb-8 max-w-sm">
        The page you&apos;re looking for doesn&apos;t exist or has been moved.
      </p>
      <div className="flex items-center gap-3">
        <Link
          href="/dashboard"
          className="px-4 py-1.5.5 bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-semibold rounded-md transition-colors"
        >
          Go to Dashboard
        </Link>
        <Link
          href="/"
          className="px-4 py-1.5.5 border border-border text-muted-foreground hover:text-foreground text-sm rounded-md transition-colors"
        >
          Back to Home
        </Link>
      </div>
    </div>
  );
}
