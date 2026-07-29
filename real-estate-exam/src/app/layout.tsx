import type { Metadata } from "next";
import "./globals.css";
import { auth, signOut } from "@/lib/auth";
import Link from "next/link";

export const metadata: Metadata = {
  title: "KY Real Estate Exam Prep",
  description:
    "Quiz generator, score tracking, and weakness analysis for the Kentucky Real Estate Sales Associate exam.",
};

function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="rounded-lg px-3 py-1.5 text-sm font-medium text-ink-soft transition hover:bg-slate-100 hover:text-ink"
    >
      {children}
    </Link>
  );
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();

  return (
    <html lang="en">
      <body>
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2 px-4 py-3">
            <Link href="/" className="mr-2 flex items-center gap-2">
              <span className="grid h-7 w-7 place-items-center rounded-md bg-brand-600 text-sm font-bold text-white">
                KY
              </span>
              <span className="font-semibold tracking-tight">Exam Prep</span>
            </Link>

            {session?.user && (
              <nav className="flex items-center gap-1">
                <NavLink href="/">Dashboard</NavLink>
                <NavLink href="/quiz/new">New quiz</NavLink>
                <NavLink href="/progress">Progress</NavLink>
                <NavLink href="/review">Review</NavLink>
              </nav>
            )}

            <div className="ml-auto flex items-center gap-3">
              {session?.user ? (
                <>
                  <span className="hidden text-sm text-ink-faint sm:inline">
                    {session.user.email}
                  </span>
                  <form
                    action={async () => {
                      "use server";
                      await signOut({ redirectTo: "/signin" });
                    }}
                  >
                    <button className="btn-secondary" type="submit">
                      Sign out
                    </button>
                  </form>
                </>
              ) : (
                <Link className="btn-primary" href="/signin">
                  Sign in
                </Link>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-5xl px-4 py-8">{children}</main>

        <footer className="mx-auto max-w-5xl px-4 pb-10 pt-4 text-xs text-ink-faint">
          Study aid only — verify current requirements with the Kentucky Real
          Estate Commission and PSI before your exam date.
        </footer>
      </body>
    </html>
  );
}
