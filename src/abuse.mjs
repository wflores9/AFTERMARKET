export function limiter({windowMs=60000,limit=30,capacity=1024,clock=Date.now}={}){
  if(!Number.isSafeInteger(windowMs)||windowMs<1000||!Number.isSafeInteger(limit)||limit<1||!Number.isSafeInteger(capacity)||capacity<1)throw Error('invalid limiter');
  const buckets=new Map();
  return key=>{
    const now=clock();for(const [k,v] of buckets)if(now>=v.until)buckets.delete(k);
    if(!buckets.has(key)){if(buckets.size>=capacity)return false;buckets.set(key,{used:0,until:now+windowMs});}
    const v=buckets.get(key);if(v.used>=limit)return false;v.used++;return true;
  };
}
