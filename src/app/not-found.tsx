import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <div className="max-w-sm rounded-2xl bg-white p-6 text-center shadow-sm">
        <h1 className="text-lg font-semibold text-ink">Page not found</h1>
        <p className="mt-2 text-sm text-ink-muted">That page doesn&apos;t exist or has moved.</p>
        <Link href="/" className="mt-4 inline-flex h-9 items-center rounded-full bg-slate-950 px-4 text-sm font-medium text-white hover:bg-slate-800">
          Go home
        </Link>
      </div>
    </main>
  );
}
