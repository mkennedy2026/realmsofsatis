// node tools/art/heroes/suit_preview.mjs STAGE knight_scoutmail ...
import {build} from 'esbuild';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {readFileSync, existsSync, writeFileSync, mkdtempSync, rmSync} from 'node:fs';
import {resolve} from 'node:path';
const [dir,...keys]=process.argv.slice(2);
if (!keys.length || keys.some(k=>!/^[a-z]+(_[a-z]+)?$/.test(k))) throw Error('Supply stage directory and hero pack names');
const stage=resolve(dir);
const script=(await build({entryPoints:['tools/art/heroes/suit_studio.js'],bundle:true,write:false, define:{'import.meta.env.DEV':'false'}})).outputFiles[0].contents;
const profile=mkdtempSync(stage+'/chrome-');
let browser;
const server=createServer(async(req,res)=>{
  const name=req.url.slice(8);
  if(req.url==='/')return res.end(`<script>window.keys=${JSON.stringify(keys)}</script><script src="/studio.js"></script>`);
  if(req.url==='/studio.js')return res.end(script);
  if(req.url.startsWith('/assets/') && /^[a-z0-9_]+\.(json|webp)$/.test(name)){
    const staged=keys.some(k=>k.includes('_') && (name===k+'.json'||name.startsWith(k+'_')));
    const file=staged?stage+'/'+name:'public/assets/'+name;
    if(existsSync(file))return res.end(readFileSync(file));
  }
  if(req.method==='POST'){
    const data=[];for await(const part of req)data.push(part);
    const buf=Buffer.concat(data);res.end('ok');
    if(keys.includes(req.url.slice(1)) && buf.toString('hex',0,4)==='89504e47'){
      writeFileSync(stage+req.url+'.png',buf);console.log(req.url,buf.length);return;
    }
    if(req.url!='/done'){console.error(buf.toString());process.exitCode=1;}
    clearTimeout(timer);server.close();browser.kill();return;
  }
  res.writeHead(404);res.end();
});
const timer=setTimeout(()=>{browser.kill();server.close();process.exitCode=1;},120000);
server.listen(0,'127.0.0.1',()=>{
  browser=spawn(process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new','--no-first-run','--no-default-browser-check','--user-data-dir='+profile,'--use-angle=swiftshader','--enable-unsafe-swiftshader',`http://127.0.0.1:${server.address().port}/`],{stdio:'ignore'});
  browser.on('exit',()=>{rmSync(profile,{recursive:true,force:true,maxRetries:5});});
});
