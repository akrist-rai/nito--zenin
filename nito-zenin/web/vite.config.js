import {fileURLToPath} from 'node:url'

export default {
  server:{proxy:{'/api':'http://127.0.0.1:8787'}},
  build:{rollupOptions:{input:['index.html','lab.html'].map(name=>fileURLToPath(new URL(name,import.meta.url)))}}
}
