export default function Loading() {
  return (
    <div className="max-w-5xl mx-auto space-y-4 animate-pulse">
      <div className="h-3.5 w-32 bg-muted/60 rounded" />
      <div className="flex items-center justify-between">
        <div><div className="h-6 w-36 bg-muted rounded mb-1" /><div className="h-3 w-24 bg-muted/60 rounded" /></div>
        <div className="h-10 w-32 bg-muted rounded-md" />
      </div>
      <div className="bg-card border border-border rounded-lg overflow-hidden">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 px-3 py-2 border-b border-border last:border-0">
            <div className="w-8 h-8 bg-muted rounded-md flex-shrink-0" />
            <div className="flex-1"><div className="h-3.5 w-40 bg-muted rounded mb-1" /><div className="h-2.5 w-24 bg-muted/60 rounded" /></div>
            <div className="h-8 w-8 bg-muted/60 rounded-md" />
            <div className="h-8 w-8 bg-muted/60 rounded-md" />
          </div>
        ))}
      </div>
    </div>
  );
}
