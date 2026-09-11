import { Link, Outlet, createRootRoute } from '@tanstack/react-router'

export const Route = createRootRoute({
  component: RootLayout,
})

function RootLayout() {
  return (
    <div className="flex h-screen flex-col">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-[var(--color-border)] px-4">
        <Link to="/" className="flex items-center gap-2 font-semibold">
          <span className="grid h-6 w-6 place-items-center rounded bg-[var(--color-primary)] text-xs text-[var(--color-primary-foreground)]">
            CM
          </span>
          Cost Modeling
        </Link>
      </header>
      {/* The grid does its own scrolling, so the shell itself never scrolls. */}
      <main className="min-h-0 flex-1 overflow-hidden">
        <Outlet />
      </main>
    </div>
  )
}
