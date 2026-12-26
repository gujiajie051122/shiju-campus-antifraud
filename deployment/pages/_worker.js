// Only the five public, same-origin application endpoints use Pages Functions.
const routes = new Map([
  ["/api/status","GET"], ["/api/usage","GET"], ["/api/dialogue","POST"],
  ["/api/knowledge","POST"], ["/api/reflection","POST"]
]);
const fail=(status,error)=>Response.json({error},{status,headers:{"Cache-Control":"no-store"}});
const pagesHandler = {
  async fetch(request, env) {
    const url = new URL(request.url);
    const method = routes.get(url.pathname);
    if (!method) return url.pathname.startsWith("/api/") ? fail(404,"接口不存在") : env.ASSETS.fetch(request);
    if (method !== request.method) return fail(405,"不支持的请求方法");
    const origin = request.headers.get("Origin");
    if ((origin && origin !== url.origin) || request.headers.get("Sec-Fetch-Site")==="cross-site")
      return fail(403,"请求来源不匹配");
    const headers = new Headers({Accept:request.headers.get("Accept")?.includes("application/x-ndjson")?"application/x-ndjson":"application/json"});
    // Discard account, authorization, unrelated cookies and forwarded identity headers.
    const guests=(request.headers.get("Cookie")||"").split(";").map(s=>s.trim()).filter(v=>/^shiju_ai_visitor=[0-9a-f-]{36}$/.test(v));
    if (guests.length===1) headers.set("Cookie",guests[0]);
    // Each installation must select its own backend. Reject relative URLs,
    // credentials and self-loops. The public demo has its own server-side binding.
    let upstream;
    try {
      const base = new URL(env.SHIJU_BACKEND_URL);
      if (base.protocol !== "https:" || base.origin === url.origin || base.username || base.password ||
          base.pathname !== "/" || base.hash || base.search) return fail(503,"请检查后端地址");
      upstream = base.origin;
    } catch { return fail(503,"请配置独立后端"); }
    const endpoint = new URL(url.pathname,upstream);
    if (method === "POST") {
      if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("Content-Type")||"")) return fail(415,"需要 JSON 格式");
      if (Number(request.headers.get("Content-Length"))>1640100) return fail(413,"内容过长");
      if (url.pathname==="/api/dialogue" && url.searchParams.get("attachment")==="image") endpoint.search="?attachment=image";
      headers.set("Content-Type","application/json");
      // A request validated against the public host is forwarded as a same-origin request.
      headers.set("Origin",upstream);
    }
    try {
      const res = await fetch(endpoint.href, {method, headers, body:method==="POST"?request.body:undefined, redirect:"manual",signal:request.signal,cache:"no-store"});
      const type=res.headers.get("Content-Type")||"";
      if (!/^application\/(json|x-ndjson)(?:;|$)/i.test(type)||res.status>=300&&res.status<400) return fail(502,"智能服务暂时不可用");
      const reply = new Headers({"Content-Type":type,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"});
      const cookies = res.headers.getSetCookie?.() ?? res.headers.getAll?.("Set-Cookie") ?? [res.headers.get("Set-Cookie")];
      for(const cookie of cookies){
        const m=/^shiju_ai_visitor=([a-f0-9-]{36});/i.exec(cookie||"");
        const age=/;\s*Max-Age=(\d+)/i.exec(cookie||"");
        if(m && age) reply.append("Set-Cookie","shiju_ai_visitor="+m[1]+"; Path=/; Max-Age="+Math.min(86400,Number(age[1]))+"; Secure; HttpOnly; SameSite=Lax");
      }
      return new Response(res.body,{status:res.status,headers:reply});
    } catch {return fail(502,"智能服务暂时不可用，请稍后重试");}
  }
};
export default pagesHandler;
