"use client";
export function SignOut({ username }: { username: string }) {
  return (
    <button
      className="crumb"
      onClick={async () => {
        await fetch("/api/auth/logout", { method: "POST" });
        window.location.href = "/";
      }}
      title="Sign out"
    >
      @{username}, sign out
    </button>
  );
}
