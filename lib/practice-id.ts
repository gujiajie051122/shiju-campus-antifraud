// Local exercise identifiers only. Safari on a LAN preview can expose
// getRandomValues without exposing the secure-context randomUUID method.
export function practiceId(provider: Pick<Crypto,'getRandomValues'> & Partial<Pick<Crypto,'randomUUID'>> = globalThis.crypto): ReturnType<Crypto['randomUUID']> {
 if(typeof provider.randomUUID==='function')return provider.randomUUID();
 const bytes=provider.getRandomValues(new Uint8Array(16));
 bytes[6]=(bytes[6]&15)|64;
 bytes[8]=(bytes[8]&63)|128;
 const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}
