import { bearer } from "@/lib/auth";
import { handleMcp } from "@/lib/mcp";

export const dynamic = "force-dynamic";

/** The personal server URL a member pastes into their agent: the link token is the account link. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return handleMcp(req, bearer(req) ?? token);
}
export const GET = (req: Request) => handleMcp(req, null);
