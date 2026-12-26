export const SECURITY_HEADERS:ReadonlyArray<readonly [string,string]>=[
 ['X-Content-Type-Options','nosniff'],
 ['X-Frame-Options','SAMEORIGIN'],
 ['Referrer-Policy','strict-origin-when-cross-origin'],
 ['Permissions-Policy','camera=(), microphone=(self), geolocation=()'],
 ['X-XSS-Protection','0'],
];

export function withSecurityHeaders(response:Response):Response{
 const headers=new Headers(response.headers);
 let changed=false;
 for(const [name,value] of SECURITY_HEADERS){
  if(!headers.has(name)){
   headers.set(name,value);
   changed=true;
  }
 }
 if(!changed)return response;
 return new Response(response.body,{
  status:response.status,
  statusText:response.statusText,
  headers,
 });
}
