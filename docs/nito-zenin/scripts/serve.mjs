// Preview a production export with Node alone, including one built for a subpath.
import {createServer} from 'node:http';
import {readFileSync,statSync,createReadStream} from 'node:fs';
import {resolve,sep} from 'node:path';
const root=resolve('out');
const html=readFileSync(resolve(root,'index.html'),'utf8');
const prefix=html.match(/(?:src|href)="([^"]*)\/_next\//)?.[1]||'';
const port=Number(process.env.PORT||3000);
const mime={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css',svg:'image/svg+xml',png:'image/png',webp:'image/webp',txt:'text/plain; charset=utf-8',woff2:'font/woff2',json:'application/json'};
createServer((req,res)=>{
  try {
    let path=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    if(prefix&&path==='/'){res.writeHead(302,{location:prefix+'/'});res.end();return}
    if(prefix&&path.startsWith(prefix+'/'))path=path.slice(prefix.length);
    let file=resolve(root,'.'+path);
    if(file!==root&&!file.startsWith(root+sep))throw Error('outside export');
    if(statSync(file).isDirectory())file=resolve(file,'index.html');
    if(!statSync(file).isFile())throw Error('missing');
    res.setHeader('Content-Type',mime[file.split('.').pop()]||'application/octet-stream');
    const stream=createReadStream(file);
    stream.on('error',()=>res.destroy());
    stream.pipe(res);
  }catch{res.writeHead(404,{'Content-Type':'text/plain'});res.end('Page not found.')}
}).listen(port,'127.0.0.1',()=>console.log('Preview at http://127.0.0.1:'+port+prefix+'/'));
