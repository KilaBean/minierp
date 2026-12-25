export default function Loading() {
  return (
    <div className="max-w-7xl mx-auto space-y-4 animate-pulse">
      <div className="h-3.5 w-32 bg-muted/60 rounded" />
      <div className="bg-card border border-border rounded-lg p-4 space-y-4">
        <div><div className="h-5 w-40 bg-muted rounded mb-1" /><div className="h-3 w-56 bg-muted/60 rounded" /></div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i}>
              <div className="h-3 w-24 bg-muted/60 rounded mb-2" />
              <div className="h-10 w-full bg-muted rounded-md" />
            </div>
          ))}
        </div>
        <div className="flex gap-2 pt-2">
          <div className="h-10 w-28 bg-muted rounded-md" />
          <div className="h-10 w-20 bg-muted/60 rounded-md" />
        </div>
      </div>
    </div>
  );
}
