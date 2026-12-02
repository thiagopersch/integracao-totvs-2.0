import { ActionBar } from "@/components/shared/action-bar"

interface PageHeaderProps {
  title: string
  description?: string
  children?: React.ReactNode
}

export function PageHeader({ title, description, children }: PageHeaderProps) {
  return (
    <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <div className="min-w-0">
        <h1 className="font-heading text-[clamp(1.25rem,1rem+1.2vw,1.5rem)] font-bold leading-tight break-words">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {children && <ActionBar className="max-md:w-full">{children}</ActionBar>}
    </div>
  )
}
