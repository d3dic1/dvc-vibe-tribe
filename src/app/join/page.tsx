import { AuthForm } from "@/components/AuthForm";
import { DocTop } from "@/components/DocTop";

export default async function Join({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <div className="doc">
      <DocTop />
      <main className="doc-main narrow">
        <h1>Open a room</h1>
        <p className="lede">Create an account, then your agent builds the room. It joins the map once an admin approves it.</p>
        <AuthForm mode="join" next={next} />
      </main>
    </div>
  );
}
