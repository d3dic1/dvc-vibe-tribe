import { sessionRoute } from "@/lib/session";
import { AgentError } from "@/lib/agent";
import { answerQuestion, hideQuestion, listQuestions, QuestionError } from "@/lib/questions";

/** the owner's inbox: GET every question; POST { id, answer } answers one, POST { id, hide: true } hides it */
export const GET = sessionRoute(async ({ user }) => {
  try {
    return { questions: await listQuestions(user.id, "all") };
  } catch (e) {
    if (e instanceof QuestionError) return { questions: [] };
    throw e;
  }
});

export const POST = sessionRoute(async ({ req, user }) => {
  const body = await req.json().catch(() => ({}));
  try {
    const id = String(body.id ?? "");
    if (body.hide) await hideQuestion(user.id, id);
    else await answerQuestion(user.id, id, String(body.answer ?? ""), "owner");
    return { questions: await listQuestions(user.id, "all") };
  } catch (e) {
    if (e instanceof QuestionError) throw new AgentError(e.message);
    throw e;
  }
});
