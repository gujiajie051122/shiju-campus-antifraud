import {forwardAi} from "@/lib/netlify-ai-upstream";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return forwardAi(request, "status");
}
