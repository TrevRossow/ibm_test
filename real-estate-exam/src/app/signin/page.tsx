import { redirect } from "next/navigation";
import { auth, signIn, authFeatures } from "@/lib/auth";
import { BANK_STATS } from "@/lib/questions";

export default async function SignInPage() {
  const session = await auth();
  if (session?.user) redirect("/");

  const { googleConfigured, devLoginEnabled } = authFeatures;

  return (
    <div className="mx-auto max-w-md">
      <div className="card p-8">
        <h1 className="text-2xl">Kentucky Real Estate Exam Prep</h1>
        <p className="mt-2 text-sm text-ink-soft">
          {BANK_STATS.total} explained practice questions across{" "}
          {BANK_STATS.topics} topics. Sign in to generate quizzes, track scores,
          and see where you&apos;re weak.
        </p>

        <div className="mt-6 space-y-3">
          {googleConfigured && (
            <form
              action={async () => {
                "use server";
                await signIn("google", { redirectTo: "/" });
              }}
            >
              <button
                className="btn-primary w-full py-2.5"
                type="submit"
                aria-label="Continue with Google"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M12 11v3.2h7.6c-.3 1.9-2.2 5.6-7.6 5.6-4.6 0-8.3-3.8-8.3-8.4S7.4 3 12 3c2.6 0 4.4 1.1 5.4 2.1l2.6-2.5C18.3 1 15.5 0 12 0 5.4 0 0 5.4 0 12s5.4 12 12 12c6.9 0 11.5-4.9 11.5-11.7 0-.8-.1-1.3-.2-1.9H12z"
                  />
                </svg>
                Continue with Google
              </button>
            </form>
          )}

          {devLoginEnabled && (
            <form
              action={async (formData: FormData) => {
                "use server";
                await signIn("dev", {
                  email: String(formData.get("email") ?? ""),
                  redirectTo: "/",
                });
              }}
              className="space-y-2"
            >
              {googleConfigured && (
                <div className="flex items-center gap-3 py-1">
                  <span className="h-px flex-1 bg-slate-200" />
                  <span className="text-xs text-ink-faint">or</span>
                  <span className="h-px flex-1 bg-slate-200" />
                </div>
              )}
              <label className="label" htmlFor="email">
                Development sign-in
              </label>
              <input
                id="email"
                name="email"
                type="email"
                required
                placeholder="you@example.com"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button className="btn-secondary w-full" type="submit">
                Sign in without Google
              </button>
              <p className="text-xs text-ink-faint">
                Enabled by <code>ALLOW_DEV_LOGIN=true</code> for local use only.
              </p>
            </form>
          )}

          {!googleConfigured && !devLoginEnabled && (
            <div className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
              <p className="font-medium">No sign-in method configured.</p>
              <p className="mt-1">
                Set <code>AUTH_GOOGLE_ID</code> and{" "}
                <code>AUTH_GOOGLE_SECRET</code> for Google SSO, or set{" "}
                <code>ALLOW_DEV_LOGIN=true</code> to try the app locally first.
                See the README for the 3-minute Google Cloud setup.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
