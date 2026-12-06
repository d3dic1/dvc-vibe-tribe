"use client";
import { useState } from "react";
import Link from "next/link";

export function AuthForm({ mode, next }: { mode: "login" | "join"; next?: string }) {
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const data = Object.fromEntries(new FormData(e.currentTarget));
    const res = await fetch(`/api/auth/${mode === "login" ? "login" : "signup"}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data),
    });
    const j = await res.json();
    setBusy(false);
    if (!res.ok) return setErr(j.error);
    // only paths on this site: "//host" or "/\host" would leave it
    window.location.href = next && /^\/(?![/\\])/.test(next) ? next : "/studio";
  }
  return (
    <form onSubmit={submit} className="panel">
      {err && <p className="form-err" role="alert">{err}</p>}
      {mode === "join" && (
        <div className="field">
          <label htmlFor="name">Your name</label>
          <input id="name" name="name" autoComplete="name" />
        </div>
      )}
      <div className="field">
        <label htmlFor="username">{mode === "login" ? "Username or email" : "Username"}</label>
        <input id="username" name="username" required autoComplete="username" />
      </div>
      {mode === "join" && (
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" required autoComplete="email" />
        </div>
      )}
      <div className="field">
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" required minLength={mode === "join" ? 8 : 1} autoComplete={mode === "join" ? "new-password" : "current-password"} />
      </div>
      <button className="lit" disabled={busy} style={{ width: "100%", justifyContent: "center" }}>
        {mode === "login" ? "Sign in" : "Create account"}
      </button>
      <p className="muted" style={{ margin: "16px 0 0", fontSize: "0.9rem" }}>
        {mode === "login" ? (
          <>New here? <Link href="/join">Create an account</Link></>
        ) : (
          <>Already a member? <Link href="/login">Sign in</Link></>
        )}
      </p>
    </form>
  );
}
