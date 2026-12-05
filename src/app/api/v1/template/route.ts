import { apiRoute } from "@/lib/apiRoute";
import { template } from "@/lib/agent";

export const GET = apiRoute(async ({ base }) => template(base));
