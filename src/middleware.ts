import { NextResponse, type NextRequest } from "next/server";
import createMiddleware from "next-intl/middleware";
import { hasLocale } from "next-intl";
import { routing } from "./i18n/routing";

// Arabic is the default. The browser's Accept-Language is ignored; only the
// language the user picked with the toggle (NEXT_LOCALE cookie) is remembered.
const intl = createMiddleware({ ...routing, localeDetection: false });

export default function middleware(req: NextRequest) {
  if (req.nextUrl.pathname === "/") {
    const saved = req.cookies.get("NEXT_LOCALE")?.value;
    const locale = hasLocale(routing.locales, saved) ? saved : routing.defaultLocale;
    const url = req.nextUrl.clone();
    url.pathname = `/${locale}`;
    return NextResponse.redirect(url);
  }
  const res = intl(req);
  const first = req.nextUrl.pathname.split("/")[1];
  if (hasLocale(routing.locales, first)) {
    res.cookies.set("NEXT_LOCALE", first, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  }
  return res;
}

export const config = {
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
