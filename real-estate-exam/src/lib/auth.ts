import NextAuth, { type NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "./db";

const googleConfigured = Boolean(
  process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET
);

/**
 * Set ALLOW_DEV_LOGIN=true to sign in with just an email address, so the app
 * is usable before you've set up a Google OAuth client. Never enable it in
 * production — it grants access to any address typed into the form.
 */
const devLoginEnabled =
  process.env.ALLOW_DEV_LOGIN === "true" &&
  process.env.NODE_ENV !== "production";

export const authFeatures = { googleConfigured, devLoginEnabled };

const providers: NextAuthConfig["providers"] = [];

if (googleConfigured) {
  providers.push(
    Google({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
      allowDangerousEmailAccountLinking: true,
    })
  );
}

if (devLoginEnabled) {
  providers.push(
    Credentials({
      id: "dev",
      name: "Development sign-in",
      credentials: { email: { label: "Email", type: "email" } },
      async authorize(credentials) {
        const email = String(credentials?.email ?? "").trim().toLowerCase();
        if (!email || !email.includes("@")) return null;

        const user = await prisma.user.upsert({
          where: { email },
          update: {},
          create: { email, name: email.split("@")[0] },
        });
        return { id: user.id, email: user.email, name: user.name };
      },
    })
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  providers,
  // The Credentials provider requires JWT sessions; we resolve the database
  // user id in the callbacks below so both providers behave identically.
  session: { strategy: "jwt" },
  pages: { signIn: "/signin" },
  callbacks: {
    async jwt({ token, user }) {
      if (user?.id) token.uid = user.id;

      // On later requests the token already has uid. If a Google sign-in
      // created the user through the adapter, backfill from the email.
      if (!token.uid && token.email) {
        const found = await prisma.user.findUnique({
          where: { email: token.email },
          select: { id: true },
        });
        if (found) token.uid = found.id;
      }
      return token;
    },
    session({ session, token }) {
      if (session.user && token.uid) session.user.id = String(token.uid);
      return session;
    },
  },
  trustHost: true,
});

/** Returns the signed-in user's database id, or null when unauthenticated. */
export async function currentUserId(): Promise<string | null> {
  const session = await auth();
  return session?.user?.id ?? null;
}
