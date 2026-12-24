export function PermissionList({ title, rows }: { title: string; rows: { resource: string; label: string; actions: string[] }[] }) {
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nada.</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {rows.map((row) => (
            <li key={row.resource}>
              <span className="font-medium">{row.label}:</span> <span className="text-muted-foreground">{row.actions.join(", ")}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
