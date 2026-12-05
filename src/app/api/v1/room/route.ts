import { apiRoute } from "@/lib/apiRoute";
import { myRoom } from "@/lib/agent";

export const GET = apiRoute(async ({ user, base }) => myRoom(user, base));
