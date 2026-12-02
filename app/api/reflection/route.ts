import {forwardAi} from "@/lib/netlify-ai-upstream";

export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return forwardAi(request, "reflection");
}
