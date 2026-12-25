export default function Loading() {
  return (
    <div className="max-w-3xl mx-auto space-y-4 animate-pulse">
      <div className="h-3.5 w-32 bg-muted/60 rounded" />
      <div className="bg-card border border-border rounded-lg p-4">
        <div className="flex items-start justify-between mb-4">
          <div><div className="h-5 w-44 bg-muted rounded mb-2" /><div className="h-3 w-32 bg-muted/60 rounded" /></div>
          <div className="h-6 w-20 bg-muted rounded-full" />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i}><div className="h-2.5 w-16 bg-muted/60 rounded mb-1.5" /><div className="h-3.5 w-20 bg-muted rounded" /></div>
          ))}
        </div>
      </div>
      <div className="bg-card border border-border rounded-lg overflow-hidden">
        <div className="border-b border-border px-3 py-2 flex gap-4">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-3 w-20 bg-muted rounded" />)}
        </div>
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 px-3 py-2 border-b border-border last:border-0">
            <div className="flex-1 h-3.5 bg-muted rounded" />
            <div className="h-3.5 w-16 bg-muted rounded" />
            <div className="h-3.5 w-12 bg-muted rounded" />
            <div className="h-3.5 w-20 bg-muted rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}
