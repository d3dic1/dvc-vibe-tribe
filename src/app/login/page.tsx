import { AuthForm } from "@/components/AuthForm";
import { DocTop } from "@/components/DocTop";

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <div className="doc">
      <DocTop />
      <main className="doc-main narrow">
        <h1>Sign in</h1>
        <p className="lede">Welcome back to the neighbourhood.</p>
        <AuthForm mode="login" next={next} />
      </main>
    </div>
  );
}
