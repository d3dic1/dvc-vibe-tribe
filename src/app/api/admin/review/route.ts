import { sessionRoute } from "@/lib/session";
import { AgentError } from "@/lib/agent";
import { approveVersion, DraftError, rejectVersion } from "@/lib/rooms";

export const POST = sessionRoute(
  async ({ req }) => {
    const { versionId, action, note } = await req.json().catch(() => ({}));
    try {
      if (action === "approve") {
        const r = await approveVersion(String(versionId));
        return { ok: true, message: `Approved. ${r.slug} is on the map.`, slug: r.slug };
      }
      if (action === "reject") {
        const n = String(note ?? "").trim();
        if (n.length < 4) throw new AgentError("Add a note so the owner knows what to change.");
        await rejectVersion(String(versionId), n.slice(0, 400));
        return { ok: true, message: "Sent back with your note." };
      }
    } catch (e) {
      if (e instanceof DraftError) throw new AgentError(e.message);
      throw e;
    }
    throw new AgentError("Choose approve or send back.");
  },
  { admin: true },
);
