import {createServer} from 'node:http';
import {readFileSync,existsSync} from 'node:fs';
import {readAtlas,ADDRESS} from './atlas.mjs';
const assets=new Map([
  ['/', ['index.html','text/html; charset=utf-8']],
  ['/terminal.css',['terminal.css','text/css; charset=utf-8']],
  ['/terminal.js',['terminal.js','text/javascript; charset=utf-8']]
]);
export function terminalHandler({database='data/market.sqlite',clock=Date.now}={}){
  return (req,res)=>{
    const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"};
    function send(status,type,body){res.writeHead(status,{...headers,'Content-Type':type});res.end(body);}
    const json=(status,body)=>send(status,'application/json; charset=utf-8',JSON.stringify(body));
    if(req.method!=='GET')return json(405,{error:'method not allowed'});
    if(typeof req.url!=='string'||req.url.length>512||!req.url.startsWith('/')||req.url.startsWith('//'))return json(400,{error:'invalid path'});
    try{
      const url=new URL(req.url,'http://localhost');
      if(url.pathname==='/api/atlas'){
        if([...url.searchParams.keys()].some(k=>!['asOf','mint'].includes(k))||url.searchParams.getAll('asOf').length>1||url.searchParams.getAll('mint').length>1)return json(400,{error:'invalid query'});
        const asOf=url.searchParams.get('asOf')??new Date(clock()).toISOString(),mint=url.searchParams.get('mint')||null;
        if(!Number.isFinite(Date.parse(asOf))||new Date(asOf).toISOString()!==asOf||Date.parse(asOf)>clock()||mint!==null&&!ADDRESS.test(mint))return json(400,{error:'invalid cutoff or mint'});
        if(!existsSync(database))return json(503,{state:'no-dataset',error:'No authorized market database is available.'});
        return json(200,readAtlas(database,{asOf,mint}));
      }
      const asset=assets.get(url.pathname);
      if(asset)return send(200,asset[1],readFileSync(new URL('../terminal/'+asset[0],import.meta.url)));
      return json(404,{error:'not found'});
    }catch{return json(503,{state:'unavailable',error:'Research dataset unavailable or exceeds local reporting limits.'});}
  };
}
export function startTerminal(){
  const server=createServer(terminalHandler());
  server.requestTimeout=10000;server.headersTimeout=5000;
  server.listen(4173,'127.0.0.1',()=>console.log('AFTERMARKET research preview: http://127.0.0.1:4173'));
  return server;
}
