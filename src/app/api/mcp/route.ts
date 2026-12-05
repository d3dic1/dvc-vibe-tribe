import { bearer } from "@/lib/auth";
import { handleMcp } from "@/lib/mcp";

export const dynamic = "force-dynamic";
export const POST = (req: Request) => handleMcp(req, bearer(req));
export const GET = (req: Request) => handleMcp(req, null);
