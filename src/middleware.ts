import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { encodeHint, resolveTenantHint } from "@/lib/tenant/resolve";

const PUBLIC_PATHS = ["/login", "/auth", "/invite", "/portal", "/api/portal", "/api/client-errors", "/api/inngest"];

export async function middleware(request: NextRequest) {
  // 1. Tenant hint from Host (custom domain / subdomain). Branding only, never data access.
  const hint = encodeHint(resolveTenantHint(request.headers.get("host"), process.env.PLATFORM_ROOT_DOMAIN));
  const requestHeaders = new Headers(request.headers);
  if (hint) requestHeaders.set("x-workspace-hint", hint);
  else requestHeaders.delete("x-workspace-hint");

  let response = NextResponse.next({ request: { headers: requestHeaders } });

  // 2. Refresh the Supabase session cookie.
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request: { headers: requestHeaders } });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
      },
    },
  });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // 3. Gate app routes.
  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC_PATHS.some((p) => path === p || path.startsWith(`${p}/`));
  if (!user && !isPublic && !path.startsWith("/api/webhooks")) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = path !== "/" ? `?next=${encodeURIComponent(path + request.nextUrl.search)}` : "";
    return NextResponse.redirect(url);
  }
  if (user && path === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/overview";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
