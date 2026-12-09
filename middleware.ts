import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  SECTION_COOKIE, isClientScopedIlmPath, isGrundfosPath, toGrundfosPath, toIlmPath,
} from "./lib/client-sections";

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Refresh session — keeps tokens alive
  const { data: { user } } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;

  // Already on login: redirect to home if already logged in
  if (pathname === "/login") {
    if (user) {
      return NextResponse.redirect(new URL("/", request.url));
    }
    return response;
  }

  // Not logged in: redirect to login
  if (!user) {
    const loginUrl = new URL("/login", request.url);
    if (pathname !== "/") loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Keep each client inside its own section (GRUNDFOS → /grundfos/...).
  // No cookie (or "ilm") = ILM, so ILM keeps working exactly as before.
  const section = request.cookies.get(SECTION_COOKIE)?.value;
  const target =
    section === "grundfos" && isClientScopedIlmPath(pathname) ? toGrundfosPath(pathname)
    : section !== "grundfos" && isGrundfosPath(pathname) ? toIlmPath(pathname)
    : null;
  if (target) {
    const url = request.nextUrl.clone();
    url.pathname = target;
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon\\.ico|manifest\\.json|icons|sw\\.js|.*\\.png$|.*\\.ico$).*)",
  ],
};
