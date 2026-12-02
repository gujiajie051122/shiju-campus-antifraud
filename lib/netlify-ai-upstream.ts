import {readJSON} from "./request-body";
import {tradeImageRequestLimit} from "./trade-image";

const backend = "https://archived-upstream.invalid";
const visitorCookie = "shiju_ai_visitor";
const limits = {dialogue: 40_000, knowledge: 20_000, reflection: 16_000};

type ReadApi = "status" | "usage";
type WriteApi = keyof typeof limits;

export async function forwardAi(request: Request, endpoint: ReadApi | WriteApi) {
  const upstreamUrl = new URL(`/api/${endpoint}`, backend);
  const headers = new Headers({Accept: "application/json"});
  const cookies = (request.headers.get("cookie") ?? "").split(";").map(value => value.trim());
  const guest = cookies.filter(value => value.startsWith(visitorCookie + "="));
  if (guest.length === 1) headers.set("Cookie", guest[0]);

  let body: string | undefined;
  if (endpoint !== "status" && endpoint !== "usage") {
    const imageTurn = endpoint === "dialogue" && new URL(request.url).searchParams.get("attachment") === "image";
    if (imageTurn) upstreamUrl.searchParams.set("attachment", "image");
    const requestUrl = new URL(request.url);
    const host = request.headers.get("host") ?? requestUrl.host;
    const protocol = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? requestUrl.protocol : "https:";
    const expectedOrigin = `${protocol}//${host}`;
    const input = await readJSON(request, imageTurn ? tradeImageRequestLimit : limits[endpoint], expectedOrigin);
    if ("response" in input) return input.response;
    body = JSON.stringify(input.value);
    headers.set("Content-Type", "application/json");
  }

  try {
    const upstream = await fetch(upstreamUrl, {
      method: body === undefined ? "GET" : "POST",
      headers,
      body,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(body === undefined ? 9000 : 20500)]),
    });
    const contentType = upstream.headers.get("content-type") ?? "";
    if (!/^application\/json(?:;|$)/i.test(contentType)) throw new Error("Unexpected content type");
    const outgoing = new Headers({"Content-Type":contentType,"Cache-Control":"no-store"});
    for (const cookie of upstream.headers.getSetCookie()) {
      if (cookie.startsWith(visitorCookie + "=")) outgoing.append("Set-Cookie",cookie);
    }
    return new Response(upstream.body, {status:upstream.status,headers:outgoing});
  } catch {
    return Response.json({error:"演练服务暂时无法连接，请稍后重试。"}, {status: 502,headers:{"Cache-Control":"no-store"}});
  }
}


