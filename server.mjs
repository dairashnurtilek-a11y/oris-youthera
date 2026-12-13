import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {handleApi} from './api.mjs';
import {environment,root} from './local-db.mjs';

const env = environment();
const host = process.env.HOST || '127.0.0.1';
const firstPort = Number(process.env.PORT || 4173);
let port = firstPort;
const openBrowser = process.argv.includes('--open');
const publicDir = path.join(root,'public');
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp','.ico':'image/x-icon','.woff2':'font/woff2'};
const server = createServer(async (req,res)=>{
  try {
    const base = 'http://'+req.headers.host;
    const url = new URL(req.url,base);
    if (url.pathname.startsWith('/api/')) {
      const body=[];
      let size=0;
      for await (const chunk of req) {
        size+=chunk.length;
        if(size>8192) { res.writeHead(413); return res.end(); }
        body.push(chunk);
      }
      const request = new Request(url,{method:req.method,headers:req.headers,...(body.length ? {body:Buffer.concat(body)} : {})});
      const response = await handleApi(request,env);
      res.writeHead(response.status,Object.fromEntries(response.headers));
      return res.end(Buffer.from(await response.arrayBuffer()));
    }
    if (!['GET','HEAD'].includes(req.method)) { res.writeHead(405); return res.end(); }
    const filename = path.resolve(publicDir,'.'+decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!filename.startsWith(publicDir+path.sep)) { res.writeHead(404); return res.end(); }
    const content = await readFile(filename);
    res.writeHead(200,{'Content-Type':types[path.extname(filename)]||'application/octet-stream',
      'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Cache-Control':'no-cache',
      'Permissions-Policy':'geolocation=(), camera=(), microphone=()',
      ...(path.extname(filename)==='.html'?{'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"}:{})});
    return res.end(req.method === 'HEAD' ? undefined : content);
  } catch { if (!res.headersSent) res.writeHead(404); return res.end(); }
});
function launchBrowser(url) {
  if (!openBrowser || process.platform!=='win32') return;
  const child=spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{
    detached:true,stdio:'ignore',windowsHide:true
  });
  child.on('error',()=>console.log('Open the URL above in your browser.'));
  child.unref();
}
server.on('error',err=>{
  if (openBrowser && err.code==='EADDRINUSE' && port<firstPort+5) {
    port++;
    server.listen(port,host);
    return;
  }
  console.error('Unable to start the server: '+err.message);
  process.exitCode=1;
});
server.on('listening',()=>{
  const url='http://'+host+':'+port;
  console.log('Youthera: '+url+'\nOrganization links: node manage.mjs links '+url);
  launchBrowser(url);
});
server.listen(port,host);
