import { sessionRoute } from "@/lib/session";
import { reviewIntro } from "@/lib/alive";

/** POST { id, action: "approve" | "reject", note } */
export const POST = sessionRoute(
  async ({ req }) => {
    const { id, action, note } = await req.json().catch(() => ({}));
    return reviewIntro(String(id ?? ""), action === "approve", typeof note === "string" ? note : null);
  },
  { admin: true },
);
