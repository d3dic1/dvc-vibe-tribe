import { NextResponse } from "next/server";
import { askQuestion, questionsFor, QuestionError } from "@/lib/questions";

/** GET ?room=&visitor= the island's public Q&A board and your own questions; POST { roomId, visitor, name, text } asks one */
export async function GET(req: Request) {
  const u = new URL(req.url).searchParams;
  return NextResponse.json(await questionsFor(u.get("room") ?? "", u.get("visitor")));
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  try {
    return NextResponse.json(await askQuestion(body));
  } catch (e) {
    if (e instanceof QuestionError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
