import Link from "next/link";
import { SignOut } from "./SignOut";

export function DocTop({ user }: { user?: { username: string; role: string } | null }) {
  return (
    <header className="doc-top">
      <Link href="/" className="wordmark">
        <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden>
          <path d="M3 13 h20 l-4 5 l-6 6 l-6 -6 z" fill="currentColor" opacity=".25" />
          <path d="M7 13 V9 a6 6 0 0 1 12 0 V13" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M3 13 h20" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
        Vibe Tribe
      </Link>
      <nav>
        <Link href="/">World map</Link>
        {user && <Link href="/studio">Your room</Link>}
        {user?.role === "admin" && <Link href="/admin">Review queue</Link>}
        {user ? (
          <SignOut username={user.username} />
        ) : (
          <Link href="/login">Sign in</Link>
        )}
      </nav>
    </header>
  );
}
