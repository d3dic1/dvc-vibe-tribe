import { apiRoute } from "@/lib/apiRoute";
import { AgentError, uploadPng } from "@/lib/agent";

/** POST a transparent PNG: raw body (Content-Type: image/png) or multipart field "file". */
export const POST = apiRoute(async ({ req, user, base }) => {
  const type = req.headers.get("content-type") ?? "";
  let bytes: Uint8Array;
  if (type.startsWith("multipart/form-data")) {
    const form = await req.formData();
    const f = form.get("file");
    if (!(f instanceof Blob)) throw new AgentError("Attach the PNG in a form field named 'file'.");
    bytes = new Uint8Array(await f.arrayBuffer());
  } else {
    bytes = new Uint8Array(await req.arrayBuffer());
  }
  return uploadPng(user, "api", bytes, base);
});
