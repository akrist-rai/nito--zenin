"""Render the learning atlas with Graphviz and Python-Markdown for offline study.

Run: python3 scripts/build_learning_docs.py
Rendered SVG and HTML are checked in; viewing them needs no Python or network.
"""
import base64
import html
import json
from pathlib import Path
import re
import subprocess
from urllib.parse import quote_plus

import markdown

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / 'docs/learning'
DIAGRAMS = DOCS / 'diagrams'
# Node IDs, visible labels, and typed boundaries are the editable diagram source.
GRAPHS = {
'overview': ('Project system overview', [
 ('data','DATA / OFFLINE\nMETR-LA or synthetic world\nSpeeds + ordered sensors + adjacency','data'),
 ('train','TRAIN / OFFLINE\nWindowing → PyTorch training\nKaggle GPU · best.pt + last.pt','compute'),
 ('eval','EVALUATE / OFFLINE\nValidation + reference baselines\nFrozen recipe → held-out test','compute'),
 ('export','CANDIDATE ARTIFACT\nONNX + manifest + model card\nNumerical parity checks','data'),
 ('api','SERVE / IMPLEMENTED\nFastAPI + CPU ONNX Runtime\nFixed registered sensor network','compute'),
 ('browser','BROWSER / IMPLEMENTED\nDocs + saved forecast explorer\nAPI playground','user'),
 ('sim','SEPARATE / IMPLEMENTED\nBrowser city simulator\nLocal simulated speeds + incidents','user'),
 ('control','SEPARATE / RESEARCH\nPython closed-loop simulator\nPolicy comparisons on synthetic world','compute')],
 [('data','train','training windows'),('train','eval','best validation weights'),('eval','export','reviewed candidate'),('export','api','manual deployment'),('api','browser','HTTP JSON forecasts'),('browser','sim','local city controls'),('train','control','research checkpoint')]),
'data': ('Data pipeline and split boundaries', [
 ('raw','SOURCE FILES\nmetr-la.h5 + adj_mx.pkl\nTrusted source + checksums','data'),
 ('check','VALIDATE\nCadence · finite speeds · timezone\nAlign adjacency to sensor order','compute'),
 ('npz','PREPARED DATA\ntraffic.npz\n[time, sensors, 1] + metadata','data'),
 ('split','CHRONOLOGICAL SPLIT\n70% train / 10% val / 20% test\nOr separate 60 / 10 / 10 / 20 study','compute'),
 ('fit','TRAIN ONLY\nFit mean and standard deviation\nObserved positive speeds only','compute'),
 ('window','EACH PARTITION\n12-frame history → 12-frame target\nNo windows cross split boundaries','compute'),
 ('features','INPUT X [B,12,N,5]\nz-speed · mask · sin TOD\ncos TOD · weekday / 6','data'),
 ('target','TARGET Y [B,12,N]\nRaw mph · zero masked as missing\nLoss and metrics ignore missing targets','data')],
 [('raw','check','load'),('check','npz','preserve metadata'),('npz','split','time order'),('split','fit','train readings'),('split','window','separate partitions'),('fit','features','same scaler'),('window','features','history only'),('window','target','future only')]),
'model': ('ST-Mamba tensor architecture', [
 ('x','INPUT X\n[B,T=12,N,F=5]','data'),
 ('embed','PROJECTION + NODE EMBEDDING\n[B,T,N,D] · pilot D=32','compute'),
 ('prior','GRAPH PRIOR\n0.7 static + 0.3 adaptive\nLog-prior added to attention scores','data'),
 ('gat','REPEATED ST BLOCK · SPACE\nPre-norm → graph attention → residual\nAttention across N sensors per timestep','compute'),
 ('mamba','REPEATED ST BLOCK · TIME\n[B*N,T,D] → selective scan → residual\nMamba per sensor · pilot 2 blocks','compute'),
 ('last','LAST HIDDEN STATE\nNormalize [B,N,D]','compute'),
 ('head','MULTI-HORIZON HEAD\n12 residual means + 12 log-scales\nMean adds last normalized speed','compute'),
 ('out','OUTPUTS\nMean + log-scale [B,P=12,N]\nInverse scaler → mph','data'),
 ('loss','TRAINING ONLY\nMasked Laplace NLL → AdamW\nValidation MAE → best checkpoint','compute')],
 [('x','embed','linear features'),('embed','prior','history-conditioned graph'),('embed','gat','hidden features'),('prior','gat','attention bias'),('gat','mamba','spatial features'),('mamba','last','after all ST blocks'),('last','head','linear head'),('head','out','reshape horizons'),('out','loss','observed targets')]),
'kaggle': ('Kaggle saved-run lifecycle', [
 ('upload','YOUR COMPUTER\nUpload source ZIP + data\nImport kaggle_research.ipynb','user'),
 ('config','NOTEBOOK EDITOR\nSet input paths · GPU · run settings\nUse a one-epoch pilot first','user'),
 ('save','SAVE VERSION\nChoose Save & Run All\nFresh session executes every cell','compute'),
 ('cloud','KAGGLE BACKGROUND JOB\nTrain → evaluate → optional export\nClose tab after version starts','compute'),
 ('ckpt','WORKING STORAGE\nComplete-epoch last.pt + best.pt\nNot durable merely because written','data'),
 ('output','SUCCESSFULLY SAVED OUTPUT\nnito-training-output.zip\nDownload + retain exact source ZIP','data'),
 ('resume','NEXT SAVED VERSION\nAttach previous output as input\nCopy → restore state → raise total epochs','compute')],
 [('upload','config','attach inputs'),('config','save','start saved run'),('save','cloud','server execution'),('cloud','ckpt','save each epoch'),('ckpt','output','version completes'),('output','resume','same data + config + source'),('resume','save','Save & Run All again')]),
'serving': ('Forecast API request path', [
 ('client','CLIENT / BROWSER\nGET /v1/models for contract\nPOST /v1/forecast with JSON','user'),
 ('limits','INGRESS LIMITS\nBody ≤ 256 KiB · shared rate limit\nOptional API key · CORS policy','compute'),
 ('schema','VALIDATE REQUEST\nModel + network + ordered sensors\n12 frames · mph · aligned timestamp','compute'),
 ('features','BUILD FEATURES\nManifest scaler + calendar + mask\n[1,12,N,5] float32','compute'),
 ('ort','CPU INFERENCE\nBounded concurrent requests\nLoaded ONNX Runtime session','compute'),
 ('response','FORMAT RESPONSE\n12 future timestamps · point speeds\nNominal intervals + warnings + hashes','data'),
 ('artifact','IMMUTABLE ARTIFACT\nmodel.onnx + manifest.json\nLoad/check once at startup','data'),
 ('ops','OPERATIONS\n/healthz · /readyz\nRequest ID + duration + status','data')],
 [('client','limits','HTTP JSON'),('limits','schema','bounded request'),('schema','features','valid contract'),('features','ort','feature tensor'),('artifact','ort','verified model'),('ort','response','point + scale'),('response','client','HTTP JSON'),('ort','ops','runtime status')]),
'simulation': ('Separate browser and research simulators', [
 ('city','BROWSER INPUT\nCity · demand · incident · clock\n60 simulated sections per city','user'),
 ('js','LOCAL TYPESCRIPT ENGINE\nroads.ts + simulation.ts\nQueues and section speeds','compute'),
 ('map','BROWSER OUTPUT\nMap + charts + CSV\nIndia km/h · Los Angeles mph','data'),
 ('demand','PYTHON RESEARCH INPUT\nSynthetic world + OD demand\nShared seeds and scenario settings','data'),
 ('policy','ROUTING POLICY\nStatic / reactive / predictive\nRisk-aware / oracle references','compute'),
 ('world','CLOSED-LOOP WORLD\nRoute splits → road arrivals\nQueues → realized speeds','compute'),
 ('score','RESEARCH OUTPUT\nTravel time · switching · utilization\nEvidence limited to tested simulation','data')],
 [('city','js','user controls'),('js','map','local simulation'),('demand','policy','scenario'),('policy','world','route assignments'),('world','policy','next-step observations'),('world','score','realized trips')]),
'production': ('Proposed production ML platform', [
 ('sensors','PROPOSED / INGEST\nSensor gateway → event stream\nEvent time · deduplication · validation','future'),
 ('lake','PROPOSED / OFFLINE STORE\nVersioned raw and curated data\nObject storage + Parquet','future'),
 ('features','PROPOSED / ONLINE FEATURES\nRecent history by network + sensor\nFreshness checks + TTL','future'),
 ('train','PROPOSED / TRAINING PLATFORM\nOrchestrator + GPU jobs + tracking\nPoint-in-time datasets + holdouts','future'),
 ('registry','PROPOSED / MODEL REGISTRY\nQuality + parity + cost gates\nVersioned artifact + approval','future'),
 ('serve','PROPOSED / SERVING\nGateway → replicas → inference\nCanary rollout + fallback + rollback','future'),
 ('clients','PROPOSED / CONSUMERS\nForecast clients and dashboards\nContracted latency / availability','future'),
 ('monitor','PROPOSED / OBSERVABILITY\nLatency · missingness · drift\nJoin delayed labels → horizon errors','future')],
 [('sensors','lake','immutable events'),('sensors','features','validated recent data'),('lake','train','historical snapshots'),('train','registry','evaluated candidates'),('registry','serve','approved versions'),('features','serve','fresh histories'),('serve','clients','forecasts'),('serve','monitor','predictions + telemetry'),('lake','monitor','labels arrive later'),('monitor','train','investigate / retrain candidate')]),
'rag': ('Proposed RAG system to study', [
 ('docs','PROPOSED / INGESTION\nAuthorized documents\nParse → clean → chunk + metadata','future'),
 ('index','PROPOSED / SEARCH INDEX\nEmbeddings + vector index\nKeyword index + document ACLs','future'),
 ('query','PROPOSED / USER QUERY\nIdentity + question\nQuery embedding','future'),
 ('retrieve','PROPOSED / RETRIEVAL\nPermission-filtered hybrid search\nRerank → context budget','future'),
 ('llm','PROPOSED / GENERATION\nQuestion + grounded context → LLM\nUntrusted retrieved text boundary','future'),
 ('answer','PROPOSED / RESPONSE\nAnswer + verifiable citations\nAbstain when evidence is insufficient','future'),
 ('eval','PROPOSED / EVALUATION\nRetrieval recall · groundedness\nLatency · cost · injection tests','future')],
 [('docs','index','versioned chunks'),('query','retrieve','query + identity'),('index','retrieve','authorized candidates'),('retrieve','llm','ranked context'),('llm','answer','grounded answer'),('answer','eval','traces + offline test sets')])
}

TOPICS = [
('01 · Run the project', [
('Kaggle notebook GPU setup, Save Version, Save & Run All', 'Kaggle notebook GPU Save and Run All background training'),
('PyTorch checkpoints: model, optimizer, scheduler, RNG', 'PyTorch save resume training optimizer scheduler random state'),
('GPU memory, batch size, profiling and CUDA OOM', 'PyTorch GPU memory profiling batch size CUDA out of memory')]),
('02 · Follow the data diagram', [
('Chronological splits and time-series leakage', 'time series machine learning data leakage chronological split'),
('Sliding windows and multi-horizon forecasting', 'time series sliding window multi horizon forecasting'),
('Missing-data masks and train-only normalization', 'time series missing data masking normalization train test'),
('Data contracts, sensor identity, units and timezones', 'machine learning data contracts schema validation timezones')]),
('03 · Follow the model diagram', [
('Persistence, historical average, linear and GRU baselines', 'time series forecasting baselines persistence historical average GRU'),
('Graph neural networks and graph attention networks', 'Stanford CS224W graph attention networks'),
('State-space models, S4 and Mamba selective scan', 'Mamba selective state space model selective scan explained'),
('Residual connections, normalization, AdamW and clipping', 'deep learning residual connections layer normalization AdamW gradient clipping'),
('Laplace likelihood and probabilistic forecasting', 'probabilistic forecasting Laplace likelihood uncertainty'),
('Ablation studies and fair model comparisons', 'machine learning ablation studies fair baseline comparison')]),
('04 · Evaluate before deploying', [
('MAE, RMSE, MAPE and horizon-specific evaluation', 'forecasting MAE RMSE MAPE evaluation multi horizon'),
('Early stopping and validation vs test selection', 'machine learning validation test set early stopping leakage'),
('Random seeds, reproducibility and block bootstrap', 'time series block bootstrap machine learning reproducibility seeds'),
('Split conformal prediction and adaptive conformal inference', 'time series conformal prediction adaptive conformal inference'),
('Data drift, concept drift and delayed labels', 'machine learning data drift concept drift delayed labels monitoring')]),
('05 · Follow the serving diagram', [
('ONNX export, numerical parity and quantization', 'PyTorch ONNX export inference parity quantization'),
('FastAPI model serving and request validation', 'FastAPI machine learning model serving validation'),
('Training-serving skew and feature consistency', 'training serving skew feature store machine learning'),
('Latency percentiles, throughput and load testing', 'ML inference p50 p95 p99 latency throughput load testing'),
('Readiness, liveness, backpressure and rate limiting', 'system design readiness liveness backpressure rate limiting'),
('Docker, CI/CD, model registries and rollback', 'MLOps Docker CI CD model registry canary rollback')]),
('06 · Follow the simulation diagram', [
('Shortest paths, Dijkstra and traffic assignment', 'traffic assignment Dijkstra shortest path routing'),
('Queueing, congestion, feedback and driver compliance', 'traffic flow queueing congestion feedback route choice'),
('Closed-loop evaluation and counterfactual policy testing', 'closed loop simulation policy evaluation counterfactual'),
('SUMO traffic simulation and sim-to-real validation', 'SUMO traffic simulation tutorial validation')]),
('07 · Production AI system design', [
('ML system design: requirements, metrics and constraints', 'machine learning system design interview requirements metrics constraints'),
('Kafka event time, watermarks and idempotent processing', 'Kafka streaming event time watermarks idempotency'),
('Object storage, Parquet, lakehouse and data versioning', 'machine learning data lake Parquet versioning lineage'),
('Offline/online feature stores and point-in-time joins', 'feature store point in time correctness offline online'),
('Workflow orchestration, experiment tracking and HPO budgets', 'MLOps orchestration experiment tracking hyperparameter tuning budget'),
('Shadow deployments, canaries, SLOs and rollback', 'machine learning shadow deployment canary SLO rollback'),
('Autoscaling, batching, caching and fallback policies', 'ML inference autoscaling dynamic batching caching fallback')]),
('08 · Additional AI architectures', [
('RAG: ingestion, chunking, embedding and vector indexing', 'RAG system design ingestion chunking embeddings vector database'),
('Hybrid retrieval, BM25, reranking and retrieval evaluation', 'RAG hybrid search BM25 reranking retrieval evaluation'),
('Grounded generation, citations and prompt injection', 'RAG groundedness citations prompt injection security'),
('LLM serving: KV cache and continuous batching', 'LLM serving KV cache continuous batching vLLM'),
('LLM quantization and speculative decoding', 'LLM quantization speculative decoding inference'),
('AI agents: tool contracts, durable state and approval', 'AI agent system design durable execution tools human approval'),
('Recommendation systems: two towers, ANN and ranking', 'recommendation system design two tower candidate generation ranking'),
('Fraud detection: streaming features and delayed labels', 'fraud detection machine learning system design delayed labels'),
('Multimodal pipelines: image/audio encoders and alignment', 'multimodal AI system design image audio encoders alignment'),
('AI evaluation: offline suites, online tests, cost and safety', 'AI system evaluation offline online latency cost safety')])]

def render_diagrams():
    DIAGRAMS.mkdir(parents=True, exist_ok=True)
    colors={'data':'#e6f2ff','compute':'#edf5f2','user':'#f2ecff','future':'#fff2db'}
    for name,(title,nodes,edges) in GRAPHS.items():
        lines=['digraph G {', 'graph [rankdir=TB, bgcolor="white", pad="0.35", nodesep="0.35", ranksep="0.5", fontname="DejaVu Sans", fontsize=18, labelloc=t, label='+json.dumps(title, ensure_ascii=False)+'];',
            'node [shape=box, style="rounded,filled", color="#718096", fontcolor="#142c40", fontname="DejaVu Sans", fontsize=12, margin="0.20,0.14"];',
            'edge [color="#596b7a", fontcolor="#334b60", fontname="DejaVu Sans", fontsize=10, arrowsize=0.7];']
        for node,label,kind in nodes:
            style='rounded,filled,dashed' if kind=='future' else 'rounded,filled'
            lines.append(f'{node} [label={json.dumps(label, ensure_ascii=False)}, fillcolor="{colors[kind]}", style="{style}"];')
        for a,b,label in edges: lines.append(f'{a} -> {b} [label={json.dumps(label, ensure_ascii=False)}];')
        lines.append('}')
        dot=DIAGRAMS/f'{name}.dot'
        dot.write_text('\n'.join(lines)+'\n')
        subprocess.run(['dot','-Tsvg',str(dot),'-o',str(DIAGRAMS/f'{name}.svg')],check=True)
        svg=(DIAGRAMS/f'{name}.svg').read_text()
        svg=svg.replace('<svg ', '<svg role="img" aria-label='+json.dumps(title)+' ',1)
        (DIAGRAMS/f'{name}.svg').write_text(svg)

def topic_document():
    text=['# Video-first learning checklist',
          'Topics and YouTube search links only. Follow the order, or jump to the matching atlas diagram. These are search queries, not individually reviewed video recommendations. No video has to be watched before running the notebook.']
    for group,rows in TOPICS:
        text += ['## '+group, '| Done | Topic | Video search |','| --- | --- | --- |']
        for topic,query in rows:
            text.append(f'| ☐ | {topic} | [Search YouTube](https://www.youtube.com/results?search_query={quote_plus(query)}) |')
    (DOCS/'video-topics.md').write_text('\n\n'.join(text[:2])+'\n\n'+'\n'.join(text[2:])+'\n')

STYLE='''
:root{color-scheme:light;--ink:#152c3f;--muted:#52677a;--line:#d7e2ea;--paper:#fff;--wash:#f3f6f9;--accent:#155e75}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:5rem}body{margin:0;background:var(--wash);color:var(--ink);font:16px/1.7 system-ui,sans-serif}a{color:var(--accent);text-underline-offset:.2em}header{padding:3rem max(1.4rem,calc((100vw - 1120px)/2));background:#102d42;color:white}header p{max-width:65ch;color:#c9dde8}header small{letter-spacing:.14em;text-transform:uppercase;color:#a6d9dc}header h1{font-size:clamp(2rem,5vw,3.7rem);line-height:1.08;margin:1rem 0}nav{position:sticky;top:0;z-index:2;background:#fff;border-bottom:1px solid var(--line);padding:.8rem 1.4rem;display:flex;flex-wrap:wrap;justify-content:center;gap:1rem}nav a{font-weight:650;text-decoration:none}main{max-width:1160px;padding:2rem 1.2rem;margin:auto}article{background:var(--paper);border:1px solid var(--line);border-radius:1rem;padding:clamp(1.2rem,4vw,3rem);margin-bottom:2rem}article h1{font-size:2rem;line-height:1.25}h2{margin-top:3rem;font-size:1.45rem;border-top:1px solid var(--line);padding-top:1.5rem}h3{font-size:1.15rem}p,li{max-width:95ch}table{border-collapse:collapse;width:100%;display:block;overflow-x:auto;font-size:.94rem;margin:1rem 0 2rem}td,th{padding:.75rem 1rem;text-align:left;border-bottom:1px solid var(--line);vertical-align:top}th{background:var(--wash)}code{font-size:.88em;background:#edf2f6;padding:.15rem .3rem;border-radius:.25rem}pre{background:#142d40;color:#e1edf4;padding:1.4rem;border-radius:.5rem;overflow:auto}pre code{background:none;color:inherit;padding:0}figure{margin:1.5rem 0;padding:1rem;background:white;border:1px solid var(--line);border-radius:.75rem;text-align:center}figure img{width:auto;max-width:100%;max-height:900px}figcaption{font-size:.85rem;color:var(--muted);margin-top:.5rem}button,input{font:inherit}button{background:var(--accent);color:white;border:0;border-radius:.4rem;padding:.65rem 1rem;cursor:pointer}input[type=search]{width:100%;padding:.8rem;border:1px solid var(--line);border-radius:.4rem}input[type=checkbox]{width:1.1rem;height:1.1rem;accent-color:var(--accent)}.controls{display:flex;gap:1rem;align-items:center;flex-wrap:wrap}.hint{color:var(--muted);font-size:.9rem}footer{padding:2rem;text-align:center;color:var(--muted)}dialog{max-width:96vw;max-height:96vh;border:1px solid var(--line);border-radius:.6rem;padding:1rem}dialog::backdrop{background:#102d42d9}dialog img{display:block;max-width:none;width:auto;min-width:65vw;max-height:none}.diagram-scroll{overflow:auto;max-height:80vh}.close{position:sticky;top:0;float:right}a:focus-visible,button:focus-visible,input:focus-visible{outline:3px solid #d58b22;outline-offset:3px}@media(max-width:640px){nav{position:static;gap:.8rem;font-size:.9rem}article{padding:1rem}td,th{padding:.6rem;min-width:110px}figure{padding:.25rem}figure img{max-height:none}header{padding:2rem 1.2rem}}@media print{nav,button,.controls,.hint,dialog{display:none}body{background:white}header{background:white;color:black;padding:0}header p,header small{color:black}article{border:0;padding:0;break-before:page}figure,table{break-inside:avoid}figure img{max-height:700px}main{padding:0}}
'''
SCRIPT='''
const dialog=document.querySelector('dialog');
document.querySelectorAll('figure button').forEach(button=>button.addEventListener('click',()=>{const img=button.closest('figure').querySelector('img');dialog.querySelector('img').src=img.src;dialog.querySelector('img').alt=img.alt;dialog.showModal()}));
dialog.querySelector('button').addEventListener('click',()=>dialog.close());
const rows=[...document.querySelectorAll('#topics tbody tr')];
let saved={};try{saved=JSON.parse(localStorage.getItem('nito-learning-progress')||'{}')}catch{}
rows.forEach((row,index)=>{const cell=row.cells[0],box=document.createElement('input');box.type='checkbox';box.setAttribute('aria-label','Watched: '+row.cells[1].textContent);box.checked=!!saved[index];cell.replaceChildren(box);box.addEventListener('change',()=>{saved[index]=box.checked;try{localStorage.setItem('nito-learning-progress',JSON.stringify(saved))}catch{};count()})});
function count(){document.querySelector('#progress').textContent=rows.filter(r=>r.querySelector('input').checked).length+' / '+rows.length+' topics checked on this browser'}count();
document.querySelector('#search').addEventListener('input',event=>{const query=event.target.value.toLowerCase();rows.forEach(row=>row.hidden=!row.textContent.toLowerCase().includes(query))});
document.querySelector('#print').addEventListener('click',()=>window.print());
'''

def build_html():
    documents=[('training','kaggle-training'),('atlas','system-design'),('topics','video-topics')]
    sections=[]
    for ident,slug in documents:
        body=markdown.markdown((DOCS/f'{slug}.md').read_text(),extensions=['tables','fenced_code','toc'])
        for target_id,target_slug in documents: body=body.replace(f'href="{target_slug}.md"',f'href="#{target_id}"')
        def figure(match):
            alt,name=match.group(1),match.group(2)
            encoded=base64.b64encode((DIAGRAMS/name).read_bytes()).decode()
            return f'<figure><img src="data:image/svg+xml;base64,{encoded}" alt="{alt}"/><figcaption>{alt}</figcaption><button type="button">Enlarge diagram</button></figure>'
        # Markdown places alt before src; match and rewrite without external assets.
        body=re.sub(r'<p><img alt="([^"]*)" src="diagrams/([^"]+)"\s*/></p>',figure,body)
        if ident=='topics':
            body=body.replace('</h1>','</h1><label for="search">Filter learning topics</label><input id="search" type="search" placeholder="Try Mamba, RAG, serving, or Kafka"><p id="progress" class="hint" aria-live="polite"></p>',1)
        sections.append(f'<article id="{ident}">{body}</article>')
    page='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Nito Zenin · Training & system atlas</title><style>'+STYLE+'</style></head><body><header><small>Nito Zenin / Learning workspace</small><h1>Train it. Map it.<br>Choose what to watch.</h1><p>A Kaggle runbook, eight labeled system diagrams, and a video-first topic checklist. Existing code and proposed production extensions are explicitly labeled.</p></header><nav aria-label="Learning sections"><a href="#training">01 · Kaggle training</a><a href="#atlas">02 · System atlas</a><a href="#topics">03 · Video topics</a><button id="print" type="button">Print / save PDF</button></nav><main>'+''.join(sections)+'</main><dialog aria-label="Enlarged system diagram"><button type="button" class="close">Close</button><section class="diagram-scroll"><img alt=""></section></dialog><footer>Generated from this repository’s source · diagrams render offline · no live traffic or real-data benchmark claim.</footer><script>'+SCRIPT+'</script></body></html>'
    (DOCS/'index.html').write_text(page)

if __name__=='__main__':
    render_diagrams()
    topic_document()
    build_html()
    print('Rendered 8 diagrams, and the standalone guide in docs/learning.')
