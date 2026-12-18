import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/tenant/server";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login?next=/admin/workspaces");
  if (!session.profile.is_platform_admin) redirect("/overview");
  return (
    <div className="min-h-screen">
      <header className="sidebar-gradient text-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
          <div className="flex items-center gap-5">
            <Link href="/admin/workspaces" className="font-semibold">
              Platform admin
            </Link>
            <Link href="/admin/workspaces" className="text-sm text-white/80 hover:text-white">
              Workspaces
            </Link>
            <Link href="/admin/usage" className="text-sm text-white/80 hover:text-white">
              AI usage
            </Link>
          </div>
          <Link href="/overview" className="text-sm text-white/80 hover:text-white">
            Back to app
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
