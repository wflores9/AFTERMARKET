import {boundedJSON} from '../../src/provider.mjs';

function bytes(segment){
  if(!/^[A-Za-z0-9_-]+$/.test(segment))throw Error('Invalid JWT encoding');
  return Uint8Array.from(atob(segment.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
}
const decode=segment=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes(segment)));

export function ownerAccess({clock=Date.now,fetchImpl=fetch}={}){
  let cache;
  return async (assertion,env)=>{
    try{
      const {ACCESS_TEAM_HOST:host,ACCESS_AUD:audience,ACCESS_OWNER_EMAIL:owner}=env;
      if(!/^[a-z0-9][a-z0-9-]{0,62}\.cloudflareaccess\.com$/.test(host??'')||
         !/^[a-f0-9]{64}$/.test(audience??'')||
         !/^[^\s@]+@[^\s@]+$/.test(owner??'')||
         typeof assertion!=='string'||assertion.length>8192)return false;
      const parts=assertion.split('.');
      if(parts.length!==3)return false;
      const [header,payload,signature]=parts;
      const {alg,kid}=decode(header);
      const claims=decode(payload),now=clock(),epoch=Math.floor(now/1000);
      if(alg!=='RS256'||!/^[a-zA-Z0-9_-]{1,128}$/.test(kid??'')||
         claims.iss!=='https://'+host||!Array.isArray(claims.aud)||!claims.aud.includes(audience)||
         claims.type!=='app'||claims.email!==owner||typeof claims.sub!=='string'||!claims.sub||
         !Number.isSafeInteger(claims.exp)||claims.exp<=epoch||
         !Number.isSafeInteger(claims.iat)||claims.iat>epoch||
         (claims.nbf!==undefined&&(!Number.isSafeInteger(claims.nbf)||claims.nbf>epoch)))return false;
      if(cache?.host!==host||cache.expires<=now){
        const url='https://'+host+'/cdn-cgi/access/certs';
        const pending=(async()=>{
          const response=await fetchImpl(url,{redirect:'manual',signal:AbortSignal.timeout(3000)});
          if(response.redirected||(response.url&&response.url!==url))throw Error('Unexpected Access key origin');
          const jwks=await boundedJSON(response,32768);
          if(!Array.isArray(jwks?.keys)||jwks.keys.length>16)throw Error('Invalid Access keys');
          return jwks.keys;
        })();
        cache={host,expires:now+300000,pending,keys:new Map()};
        pending.catch(()=>{if(cache?.pending===pending)cache=undefined;});
      }
      const current=cache;
      const keys=await current.pending;
      if(!current.keys.has(kid)){
        const candidates=keys.filter(key=>key.kid===kid&&key.kty==='RSA'&&(!key.alg||key.alg==='RS256'));
        if(candidates.length!==1)return false;
        current.keys.set(kid,crypto.subtle.importKey('jwk',candidates[0],
          {name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']));
      }
      return await crypto.subtle.verify('RSASSA-PKCS1-v1_5',await current.keys.get(kid),
        bytes(signature),new TextEncoder().encode(header+'.'+payload));
    }catch{return false;}
  };
}
