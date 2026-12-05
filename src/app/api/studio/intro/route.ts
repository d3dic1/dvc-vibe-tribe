import { currentUser } from "@/lib/auth";
import { AliveError, introStatus, saveIntro } from "@/lib/alive";

/** GET the owner's intros and their review status; POST multipart "file" records a new one for review */
export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  return Response.json({ intros: await introStatus(user.id) });
}

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "Attach the recording as 'file'." }, { status: 400 });
  try {
    return Response.json(await saveIntro(user.id, file));
  } catch (e) {
    if (e instanceof AliveError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
