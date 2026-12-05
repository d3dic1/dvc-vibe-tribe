import Link from "next/link";
import { SignOut } from "./SignOut";

export function DocTop({ user }: { user?: { username: string; role: string } | null }) {
  return (
    <header className="doc-top">
      <Link href="/" className="wordmark">
        <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden>
          <path d="M4 20 V10 a7 7 0 0 1 14 0 V20 M8 20 V11 a3 3 0 0 1 6 0 V20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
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
