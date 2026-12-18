// Accept the preview runner's Vite-style flags and forward ordinary Next flags.
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
const args=process.argv.slice(2).filter(a=>a!=='--strictPort').map(a=>a==='--host'?'--hostname':a);
const cli=createRequire(import.meta.url).resolve('next/dist/bin/next');
const child=spawn(process.execPath,[cli,'dev',...args],{stdio:'inherit'});
child.on('exit',code=>process.exitCode=code??0);
for(const event of ['SIGTERM','SIGINT']) process.on(event,()=>child.kill(event));
