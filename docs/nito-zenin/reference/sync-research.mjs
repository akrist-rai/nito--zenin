// The existing docs renderer reads Markdown with frontmatter. Keep one source per study.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const here = fileURLToPath(new URL('../', import.meta.url));
const root = path.resolve(here,'../..');
const research = 'research/2026-12-17';
const learning = 'docs/learning';
const pages = [
 ['trip-planner',learning,'trip-planner.md','Trip planner guide','Run the separate map, pick stops and compare route options.','Getting started',2],
 ['adaptive',research,'adaptive-architecture.md','Adaptive forecasting','When to use a daily pattern, a graph or a selective state model.','Forecasting',1],
 ['hourly-results',research,'hourly-results.md','Forecast evaluation','How the selector handles ordinary traffic and outliers across three training seeds.','Forecasting',2],
 ['india-system',learning,'india-system.md','City data pipeline','From bus observations to route costs and model decisions.','Guides',1],
 ['india-study',research,'india.md','Five-city study','Measured Indian bus speeds and the limits of traffic control inference.','Forecasting',3],
 ['route-study',research,'request-routing.md','Fixed-network selector','The original two-expert five-minute comparison.','Forecasting',4],
 ['benchmark',research,'validation.md','METR-LA validation','Earlier validation results on the fixed road network.','Forecasting',5],
 ['system-atlas',learning,'system-design.md','System design atlas','Eight diagrams for training, serving and simulation experiments.','Guides',21],
 ['kaggle-training',learning,'kaggle-training.md','Train on Kaggle','Run a benchmark, save progress and resume compatible checkpoints.','Guides',20],
 ['research','research/2026-12-14','synthesis.md','Research synthesis','Background from the original traffic forecasting literature review.','Forecasting',6],
];
const mapped = new Map(pages.map(([slug,folder,file])=>[path.resolve(root,folder,file),slug]));
mapped.set(path.resolve(root,learning,'video-topics.md'),'video-topics');
const assets = path.join(here,'public/learning');
fs.mkdirSync(assets,{recursive:true});
fs.copyFileSync(path.join(root,'research/2026-12-14/catalog.json'),path.join(assets,'catalog.json'));
fs.copyFileSync(path.resolve(root,learning,'india-system.svg'),path.join(assets,'india-system.svg'));
fs.cpSync(path.resolve(root,learning,'diagrams'),path.join(assets,'diagrams'),{recursive:true});
for(const [slug,folder,file,title,description,group,order] of pages){
 const source=fs.readFileSync(path.join(root,folder,file),'utf8').replace(/^# .*\n/,'');
 const body=source.replace(/\]\((?!https?:|#|\/)([^)]+)\)/g,(_,ref)=>{
   const target=path.resolve(root,folder,ref.split('#')[0]);
   if(mapped.has(target))return '](/docs/'+mapped.get(target)+'/)';
   if(slug==='research' && ref==='catalog.json')return '](/learning/catalog.json)';
   if(ref==='india-system.svg'||ref.startsWith('diagrams/'))return '](/learning/'+ref+')';
   return '](https://github.com/akrist-rai/nito--zenin/blob/main/'+encodeURI(path.relative(root,target))+')';
 });
 fs.writeFileSync(path.join(here,'content',slug+'.md'),`---\ntitle: ${title}\ndescription: ${description}\ngroup: ${group}\norder: ${order}\n---\n\n${body.trim()}\n`);
}
console.log('Updated the Nito Zenin manual from '+pages.length+' source documents.');
