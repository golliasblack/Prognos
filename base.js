/* Prognos · Black and White — BASE DA PLANTA LOCAL
   O usuário escolhe a pasta do arquivo técnico. O Prognos lê tudo no próprio computador e monta um MAPA:
   para cada arquivo guarda o caminho, o tipo, um resumo curto e as palavras-chave.
   Ele não copia os documentos.
   - O mapa fica no navegador (IndexedDB) e também num arquivo dentro da pasta: _prognos/indice.json.gz.
     Assim ele pode ser reaproveitado em outro computador.
   - Na hora de responder, o Prognos acha os arquivos pelo mapa e abre só os originais certos, direto da pasta,
     para tirar o trecho exato.
   - Só os eventos de manutenção (datas de falha, troca, inspeção) vão para a nuvem. Eles são pequenos e
     alimentam as previsões.
   Funciona no Chrome e no Edge do computador. Nos outros navegadores a pasta precisa ser escolhida a cada visita. */

const BASE={db:null,dir:null,pasta:"",rodando:false,parar:false,suporte:"showDirectoryPicker" in window,
  prog:{fase:"",total:0,feitos:0,lidos:0,bytes:0,eventos:0,erros:0,inicio:0},info:null,ouvintes:new Set(),cache:new Map()};
const STOPW=new Set("que com para por dos das uma uns nos nas sem mais como qual quais onde quando este esta isso esse essa meu minha the and for with from that this sao nao sim ser foi pelo pela entre sobre apos ate tem ter seu sua seus suas aos pagina page de da do em no na os as um ao se ou ja foi sera deve pode cada todo toda todos todas outro outra mesmo muito".split(" "));
const normB=s=>String(s||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"");
function termosDe(t,max){const c=new Map();for(const w of normB(t).match(/[a-z0-9](?:[a-z0-9_\-\/.]*[a-z0-9])?/g)||[]){
  if(w.length<3||w.length>40||STOPW.has(w)||/^\d{1,3}$/.test(w)||/^\d+[.,]\d+$/.test(w))continue;const p=/\d/.test(w)&&/[a-z]/.test(w)?3:1;c.set(w,(c.get(w)||0)+p)}
  const top=[...c.entries()].sort((a,b)=>b[1]-a[1]).slice(0,max).map(x=>x[0]);for(const w of top.slice()){const m=w.match(/^([a-z]{1,6})[-_.\/]0*(\d{1,6})([a-z]?)$/);if(m)top.push(m[1]+m[2]+m[3]);else if(/[-_.\/]/.test(w))for(const x of w.split(/[-_.\/]+/))if(x.length>=3&&!STOPW.has(x)&&!/^\d{1,3}$/.test(x))top.push(x)}return [...new Set(top)]}
function avisa(){for(const f of BASE.ouvintes)try{f()}catch(e){}}

/* ---------- armazenamento no navegador */
function idb(){return BASE.db||(BASE.db=new Promise((res,rej)=>{const r=indexedDB.open("prognos-base",1);
  r.onupgradeneeded=()=>{const d=r.result;const s=d.createObjectStore("docs",{keyPath:"p"});s.createIndex("t","t",{multiEntry:true});d.createObjectStore("kv")};
  r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)}))}
const reqP=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
const fimTx=t=>new Promise((res,rej)=>{t.oncomplete=()=>res();t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error)});
async function kvGet(k){const d=await idb();return reqP(d.transaction("kv").objectStore("kv").get(k))}
async function kvSet(k,v){const d=await idb();const t=d.transaction("kv","readwrite");t.objectStore("kv").put(v,k);return fimTx(t)}
async function docsPut(arr){if(!arr.length)return;const d=await idb();const t=d.transaction("docs","readwrite"),s=t.objectStore("docs");arr.forEach(x=>s.put(x));return fimTx(t)}
async function docsDel(keys){if(!keys.length)return;const d=await idb();const t=d.transaction("docs","readwrite"),s=t.objectStore("docs");keys.forEach(k=>s.delete(k));return fimTx(t)}
async function docsClear(){const d=await idb();const t=d.transaction("docs","readwrite");t.objectStore("docs").clear();return fimTx(t)}
async function docsCount(){const d=await idb();return reqP(d.transaction("docs").objectStore("docs").count())}
async function docsAll(){const d=await idb();return reqP(d.transaction("docs").objectStore("docs").getAll())}
async function docsGet(keys){const d=await idb();const s=d.transaction("docs").objectStore("docs");return Promise.all(keys.map(k=>reqP(s.get(k))))}
async function chavesPorTermo(t){const d=await idb();return reqP(d.transaction("docs").objectStore("docs").index("t").getAllKeys(t))}

/* ---------- tipos de arquivo */
const TIPO_EXT={texto:/^(pdf|docx|docm|doc|dotx|odt|ott|rtf|pptx|pptm|ppt|ppsx|pps|odp|txt|md|xml|html?|json|log|eml|msg|svg|l5x|l5k|scl|st|stl|awl|exp|iec|prg|udt|ini|cfg|conf|yaml|yml|bat|cmd|ps1|vbs|sh|py|js|sql|reg|nfo|tex|srt|vtt|xaml|plcopen|tsproj|ap\d+|s7p|acd|mer|apa)$/,
  tabela:/^(xlsx|xlsm|xlsb|xls|ods|ots|csv|tsv)$/,dxf:/^dxf$/,imagem:/^(jpe?g|png|tiff?|bmp|gif|webp|heic)$/,video:/^(mp4|avi|mov|mkv|wmv|m4v|3gp|webm|mpe?g)$/,audio:/^(mp3|wav|flac|m4a|aac|ogg|oga|opus|wma)$/,
  cad:/^(dwg|dwf|dwfx|dgn|step|stp|igs|iges|sldprt|sldasm|slddrw|ipt|iam|idw|prt|asm|catpart|catproduct|x_t|sat|stl|3dm|rvt|ifc)$/,zip:/^(zip|rar|7z|gz|tgz|tar)$/,programa:/^(exe|dll|msi|sys|ocx|com)$/};
const tipoDe=ext=>Object.keys(TIPO_EXT).find(k=>TIPO_EXT[k].test(ext))||"outro";
const textoUTF16=ab=>{const t=new TextDecoder("utf-16le").decode(ab.byteLength%2?ab.slice(0,ab.byteLength-1):ab);return (t.match(/[A-Za-zÀ-ÿ0-9][A-Za-zÀ-ÿ0-9 ,.;:()\/%°ºª\-_#=+]{4,}/g)||[]).filter(s=>/[A-Za-z]{3}/.test(s)&&/[aeiouAEIOU]/.test(s)).join(" ")};
const pareceTexto=ab=>{const u=new Uint8Array(ab,0,Math.min(ab.byteLength,4096));let ruim=0;for(const b of u)if(b===0||(b<9)||(b>13&&b<32))ruim++;return ruim/Math.max(u.length,1)<.02};
const textoBinario=ab=>{const t=new TextDecoder("latin1").decode(ab);const vistos=new Set();return (t.match(/[A-Za-z0-9][A-Za-zÀ-ÿ0-9 ,.;:()\/%°ºª\-_#=+]{4,}/g)||[]).map(s=>s.trim()).filter(s=>{if(s.length<5||vistos.has(s))return false;const ac=(s.match(/[À-ÿ]/g)||[]).length,le=(s.match(/[A-Za-z]/g)||[]).length;const ok=/[A-Za-z]{3}/.test(s)&&/[aeiouAEIOU]/.test(s)&&ac/s.length<.15&&le/s.replace(/ /g,"").length>.45;if(ok)vistos.add(s);return ok}).join(" ")};

async function extrairTexto(file,ext){
  if(ext==="dwg"&&typeof lerDWG==="function"&&file.size<150e6){const x=await lerDWG(file);return {pg:0,linhas:null,pf:1,...x}}
  if(/^dwfx?$/.test(ext)&&typeof lerDWF==="function"&&file.size<150e6){try{const x=await lerDWF(file);return {pg:0,linhas:null,pf:1,...x}}catch(e){}}
  const tipo=tipoDe(ext),out={k:tipo,texto:"",pg:0,linhas:null};
  if(["imagem","video","audio","cad"].includes(tipo))return out;
  if(tipo==="programa"){const parte=file.size>8e6?new Blob([file.slice(0,4e6),file.slice(file.size-4e6)]):file;const ab=await parte.arrayBuffer();
    const t16=textoUTF16(ab),info=[...t16.matchAll(/(CompanyName|FileDescription|ProductName|ProductVersion|FileVersion|OriginalFilename|LegalCopyright)\s+([^|]{2,80}?)(?=\s+[A-Z][a-z]+[A-Z]|\s*$)/g)].map(m=>m[1]+": "+m[2].trim());
    out.texto=(info.length?"Programa · "+[...new Set(info)].join(" · ")+"\n":"")+t16.slice(0,4000);return out}
  if(tipo==="outro"){if(file.size>20e6)return out;const ab=await file.arrayBuffer();out.texto=pareceTexto(ab)?decodeText(ab):(textoBinario(ab)+" "+textoUTF16(ab)).slice(0,60000);if(out.texto.trim().length>40)out.k="texto";return out}
  const cap=ext==="pdf"?120e6:60e6;if(file.size>cap){out.nota="grande demais para ler; indexado pelo nome";return out}
  const ab=await file.arrayBuffer();
  if(ext==="pdf"){await need("pdf");const pdf=await pdfjsLib.getDocument({data:ab,isEvalSupported:false}).promise;out.pg=pdf.numPages;const n=Math.min(pdf.numPages,400);let t="";
    for(let p=1;p<=n;p++){const pg=await pdf.getPage(p),tc=await pg.getTextContent();t+=`\n[p.${p}] `+tc.items.map(it=>it.str+(it.hasEOL?"\n":" ")).join("");pg.cleanup()}
    await pdf.destroy();out.texto=t;if(t.replace(/\s|\[p\.\d+\]/g,"").length<60*Math.min(n,3)){out.k="digitalizado";out.texto=""}return out}
  if(ext==="docx"){await need("docx");out.texto=(await mammoth.extractRawText({arrayBuffer:ab})).value;return out}
  if(ext==="pptx"){await need("zip");const z=await JSZip.loadAsync(ab);const fs=Object.keys(z.files).filter(f=>/ppt\/slides\/slide\d+\.xml$/.test(f)).sort((x,y)=>+x.match(/(\d+)\.xml/)[1]-+y.match(/(\d+)\.xml/)[1]);
    for(const f of fs){const x=await z.file(f).async("string");out.texto+=`\n[slide ${f.match(/(\d+)\.xml/)[1]}] `+(x.match(/<a:t>[^<]*<\/a:t>/g)||[]).map(s=>s.replace(/<\/?a:t>/g,"")).join(" ")}return out}
  if(tipo==="tabela"){const linhas=[];if(/^(csv|tsv)$/.test(ext))linhas.push(...splitCSV(decodeText(ab)));
    else{await need("xlsx");const wb=XLSX.read(ab,{type:"array",cellDates:true});for(const nm of wb.SheetNames.slice(0,12)){const r=XLSX.utils.sheet_to_json(wb.Sheets[nm],{header:1,raw:true,defval:""});out.texto+=`\n[aba ${nm}]\n`;linhas.push(...r);if(linhas.length>200000)break}}
    out.linhas=linhas;out.texto+=linhas.slice(0,3000).map(r=>r.map(c=>c instanceof Date?iso(c):String(c??"")).join(" | ")).join("\n");return out}
  if(ext==="dxf"){out.k="desenho";out.texto=dxfResumo(decodeText(ab));return out}
  if(ext==="zip"){await need("zip");const z=await JSZip.loadAsync(ab);const nomes=Object.keys(z.files).filter(n=>!z.files[n].dir);out.texto="Conteúdo do ZIP: "+nomes.slice(0,500).join(" ");
    let lidos=0;for(const n of nomes){if(lidos>=40||out.texto.length>300000)break;const e=n.split(".").pop().toLowerCase(),tp=tipoDe(e);if(!["texto","tabela","dxf"].includes(tp)||e==="zip")continue;
      try{const b=await z.file(n).async("blob");if(b.size>20e6)continue;const x=await extrairTexto(new File([b],n.split("/").pop()),e);if(x.texto){out.texto+=`\n[${n}] `+x.texto.slice(0,40000);lidos++}}catch(err){}}return out}
  if(tipo==="zip"){const parte=file.size>4e6?await file.slice(0,4e6).arrayBuffer():ab;out.texto="Conteúdo do pacote: "+(textoBinario(parte)+" "+textoUTF16(parte)).split(" ").filter(w=>/\.[a-z0-9]{2,5}$/i.test(w)||w.length>5).slice(0,800).join(" ");return out}
  if(/^(odt|ott|odp)$/.test(ext)){await need("zip");const z=await JSZip.loadAsync(ab);const x=await z.file("content.xml")?.async("string")||"";out.texto=x.replace(/<text:(p|h|line-break|tab)[^>]*\/?>/g,"\n").replace(/<[^>]+>/g," ").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&amp;/g,"&").replace(/[ \t]+/g," ");return out}
  if(/^(docm|dotx)$/.test(ext)){await need("docx");out.texto=(await mammoth.extractRawText({arrayBuffer:ab})).value;return out}
  if(/^(pptm|ppsx)$/.test(ext)){await need("zip");const z=await JSZip.loadAsync(ab);for(const f of Object.keys(z.files).filter(f=>/ppt\/slides\/slide\d+\.xml$/.test(f))){const x=await z.file(f).async("string");out.texto+=" "+(x.match(/<a:t>[^<]*<\/a:t>/g)||[]).map(s=>s.replace(/<\/?a:t>/g,"")).join(" ")}return out}
  if(/^(doc|ppt|pps|msg)$/.test(ext)){out.texto=(textoBinario(ab)+" "+textoUTF16(ab)).slice(0,400000);return out}
  if(!pareceTexto(ab)&&!/^(html?|xml|svg|json)$/.test(ext)){out.texto=(textoBinario(ab)+" "+textoUTF16(ab)).slice(0,200000);return out}
  let t=decodeText(ab);if(/^(html?|xml|eml|svg|xaml)$/.test(ext))t=t.replace(/<(script|style)[\s\S]*?<\/\1>/gi," ").replace(/<[^>]+>/g," ");
  if(ext==="rtf")t=t.replace(/\\[a-z]+-?\d* ?|[{}]/g," ");out.texto=t;return out}

/* ---------- exportações SAP e históricos em planilha viram eventos */
const TIPO_EVENTO=[["troca_preventiva",/preventiv/i],["troca_corretiva",/troc|substitu/i],["falha",/quebr|falh|travad|romp|queim|desarm|curto|parad[ao] n|emerg/i],
  ["inspecao",/inspe|rota|verifica/i],["medicao",/medi[cç]|mm\/s|termograf|an[aá]lise de [oó]leo/i],["reparo",/repar|solda|recupera|ajust/i]];
const celB=v=>v instanceof Date?iso(v):String(v??"").trim();
function eventosDeTabela(linhas,nome){if(!linhas||linhas.length<2)return [];const hi=headerRow(linhas),cab=(linhas[hi]||[]).map(c=>normB(celB(c)));
  const col=(...ps)=>{for(const p of ps)for(let j=0;j<cab.length;j++)if(p.test(cab[j]))return j;return -1};
  const cd=col(/data|date|inicio|criad|fim|conclus/),cn=col(/^nota|n.?\s*nota|notifica/),co=col(/^ordem|n.?\s*ordem|\bom\b|order/),ce=col(/equipament|equip|local de inst|loc\.? ?inst|tag|ativo|func.*loc/);
  const ctx=cab.map((h,j)=>/descri|texto|text|observ|sintoma|problema|causa|acao|servico|relato|breve/.test(h)?j:-1).filter(j=>j>=0),ctp=col(/tipo de nota|tipo de ordem|^tipo|tp\.? ?nota|tp\.? ?ordem|categoria/);
  if(cd<0||(cn<0&&co<0&&ce<0)||!ctx.length)return [];
  const evs=[];for(const r of linhas.slice(hi+1)){const d=parseDate(r[cd]);if(!d)continue;const txt=ctx.map(j=>celB(r[j])).filter(Boolean).join(" / ").slice(0,500);if(!txt)continue;
    const base=(ctp>=0?celB(r[ctp])+" ":"")+txt,tipo=(TIPO_EVENTO.find(([,p])=>p.test(base))||["outro"])[0],nota=cn>=0?celB(r[cn]):"",ordem=co>=0?celB(r[co]):"",eq=ce>=0?celB(r[ce]):"";
    evs.push({data:iso(d),tipo_evento:tipo,equipamento:eq.slice(0,200)||null,texto:txt,fonte:"SAP: "+nome,nota_sap:nota||null,ordem_sap:ordem||null,chave:`sap|${nota||ordem}|${iso(d)}|${txt.slice(0,40)}`.toLowerCase()})}
  return evs}
async function enviarEventos(evs){for(let i=0;i<evs.length;i+=300)await sb("eventos?on_conflict=unidade,chave",{method:"POST",body:evs.slice(i,i+300),headers:{Prefer:"resolution=ignore-duplicates,return=minimal"}})}

/* ---------- pasta */
async function* andarPasta(dir,pre=""){for await(const [nome,h] of dir.entries()){if(/^(\.|~\$|_prognos$|\$recycle|system volume|thumbs\.db$|desktop\.ini$)/i.test(nome))continue;
  const p=pre?pre+"/"+nome:nome;if(h.kind==="directory")yield* andarPasta(h,p);else yield [p,h]}}
async function permissao(dir,pedir){const o={mode:"readwrite"};if(await dir.queryPermission(o)==="granted")return true;if(!pedir)return false;return (await dir.requestPermission(o))==="granted"}
/* o caminho no mapa começa pelo nome da pasta raiz: "1 - Arquivo Tecnico/Laminador/manual.pdf" */
const raizDe=p=>p.split("/")[0];
async function abrirArquivo(caminho){if(!BASE.dir||raizDe(caminho)!==BASE.pasta)throw new Error("pasta não conectada neste computador");
  let d=BASE.dir;const ps=caminho.split("/").slice(1);for(const p of ps.slice(0,-1))d=await d.getDirectoryHandle(p);return (await d.getFileHandle(ps.at(-1))).getFile()}
const slugB=s=>normB(s).replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,60)||"pasta";

/* ---------- raízes (pastas) que compõem a base da unidade */
async function raizes(){return (await kvGet("raizes"))||{}}
async function gravaRaiz(nome,dados){const r=await raizes();r[nome]={...(r[nome]||{}),...dados};await kvSet("raizes",r);BASE.info=resumoRaizes(r);return r}
function resumoRaizes(r){const v=Object.values(r);if(!v.length)return null;return {arquivos:v.reduce((s,x)=>s+(x.arquivos||0),0),bytes:v.reduce((s,x)=>s+(x.bytes||0),0),atualizado:Math.max(...v.map(x=>x.atualizado||0)),pastas:Object.keys(r),semPasta:v.every(x=>x.semPasta)}}

async function baseIniciar(){try{BASE.info=resumoRaizes(await raizes());const dir=await kvGet("pasta");if(dir){BASE.pasta=dir.name;if(await permissao(dir,false))BASE.dir=dir}}catch(e){}avisa();
  await baseSincronizar().catch(e=>console.warn("mapa da unidade:",e));
  if(BASE.dir){const r=(await raizes())[BASE.pasta]||{};if(!r.verificado||Date.now()-r.verificado>12*3600e3)setTimeout(()=>baseAtualizar({silencioso:true,modo:"rapido"}),8000)}}
async function baseTrocouUnidade(){BASE.parar=true;await docsClear();await kvSet("raizes",{});BASE.info=null;BASE.cache.clear();avisa()}
async function baseEscolherPasta(){
  if(!BASE.suporte){const inp=document.createElement("input");inp.type="file";inp.webkitdirectory=true;inp.multiple=true;inp.onchange=()=>baseIndexarLista([...inp.files]);inp.click();return}
  let dir;try{dir=await window.showDirectoryPicker({id:"prognos-base",mode:"readwrite"})}catch(e){return}
  BASE.dir=dir;BASE.pasta=dir.name;await kvSet("pasta",dir);
  const r=await raizes();if(!r[dir.name])await importarIndice();
  baseAtualizar()}
async function baseReconectar(){const dir=await kvGet("pasta");if(!dir)return baseEscolherPasta();if(await permissao(dir,true)){BASE.dir=dir;BASE.pasta=dir.name;avisa();baseAtualizar()}}
function basePausar(){BASE.parar=true}
async function docsDaRaiz(raiz){const d=await idb();return reqP(d.transaction("docs").objectStore("docs").getAll(IDBKeyRange.bound(raiz+"/",raiz+"/\uffff")))}

/* ---------- arquivo de índice dentro da pasta */
async function salvarIndice(){if(!BASE.dir)return;try{const docs=await docsDaRaiz(BASE.pasta);const json=JSON.stringify({versao:2,pasta:BASE.pasta,gerado:new Date().toISOString(),docs});
  const dp=await BASE.dir.getDirectoryHandle("_prognos",{create:true}),fh=await dp.getFileHandle("indice.json.gz",{create:true}),w=await fh.createWritable();
  await new Blob([json]).stream().pipeThrough(new CompressionStream("gzip")).pipeTo(w)}catch(e){console.warn("índice na pasta:",e)}}
async function importarIndice(){try{const dp=await BASE.dir.getDirectoryHandle("_prognos"),f=await (await dp.getFileHandle("indice.json.gz")).getFile();
  const txt=await new Response(f.stream().pipeThrough(new DecompressionStream("gzip"))).text(),j=JSON.parse(txt);
  const docs=j.versao>=2?j.docs:j.docs.map(d=>({...d,p:BASE.pasta+"/"+d.p}));
  for(let i=0;i<docs.length;i+=2000)await docsPut(docs.slice(i,i+2000));return true}catch(e){return false}}

/* ---------- mapa da unidade na nuvem: quem conecta a pasta publica; os colegas recebem pronto */
const PARTE=4000;
async function stg(metodo,caminho,corpo,tipo){const t=await token();const r=await fetch(`${SB_URL}/storage/v1/object/${caminho}`,{method:metodo,headers:{apikey:SB_KEY,Authorization:"Bearer "+t,...(tipo?{"Content-Type":tipo,"x-upsert":"true"}:{})},body:corpo});if(!r.ok)throw new Error(`armazenamento ${r.status}`);return r}
const gz=async txt=>new Response(new Blob([txt]).stream().pipeThrough(new CompressionStream("gzip"))).blob();
const ungz=async blob=>new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).text();
async function publicarMapa(raiz){if(typeof PERFIL==="undefined"||!PERFIL?.unidade)return;const docs=await docsDaRaiz(raiz),pre=`mapas/${PERFIL.unidade}/${slugB(raiz)}`;
  const partes=Math.ceil(docs.length/PARTE);for(let i=0;i<partes;i++)await stg("POST",`${pre}/parte-${String(i).padStart(4,"0")}.json.gz`,await gz(JSON.stringify(docs.slice(i*PARTE,(i+1)*PARTE))),"application/gzip");
  const r=(await raizes())[raiz]||{};const man={pasta:raiz,arquivos:docs.length,bytes:r.bytes||0,atualizado:Date.now(),partes,por:PERFIL.nome||SESS?.user?.email||""};
  await stg("POST",`${pre}/manifesto.json`,JSON.stringify(man),"application/json");await gravaRaiz(raiz,{atualizado:man.atualizado,publicado:man.atualizado})}
async function baseSincronizar(){if(typeof PERFIL==="undefined"||!PERFIL?.unidade)return;const t=await token();
  const r=await fetch(`${SB_URL}/storage/v1/object/list/mapas`,{method:"POST",headers:{apikey:SB_KEY,Authorization:"Bearer "+t,"Content-Type":"application/json"},body:JSON.stringify({prefix:`${PERFIL.unidade}/`,limit:200})});
  if(!r.ok)return;const pastas=(await r.json()).filter(x=>!x.id).map(x=>x.name);const loc=await raizes();
  for(const sl of pastas){let man;try{man=await (await stg("GET",`authenticated/mapas/${PERFIL.unidade}/${sl}/manifesto.json`)).json()}catch(e){continue}
    const meu=loc[man.pasta];if(meu&&(meu.atualizado||0)>=man.atualizado)continue;if(BASE.rodando&&man.pasta===BASE.pasta)continue;
    BASE.prog.fase="Recebendo o mapa da unidade";avisa();const novos=[];
    for(let i=0;i<man.partes;i++){const b=await (await stg("GET",`authenticated/mapas/${PERFIL.unidade}/${sl}/parte-${String(i).padStart(4,"0")}.json.gz`)).blob();novos.push(...JSON.parse(await ungz(b)))}
    const velhos=(await docsDaRaiz(man.pasta)).map(d=>d.p),manter=new Set(novos.map(d=>d.p));await docsDel(velhos.filter(p=>!manter.has(p)));
    for(let i=0;i<novos.length;i+=2000)await docsPut(novos.slice(i,i+2000));
    await gravaRaiz(man.pasta,{arquivos:man.arquivos,bytes:man.bytes,atualizado:man.atualizado,por:man.por,remoto:true})}
  BASE.prog.fase="";avisa()}

/* ---------- indexação incremental */

/* ---------- FICHA DE CADA DOCUMENTO (conhecimento profundo)
   Além das palavras-chave, guarda de cada arquivo: tipo do documento (manual, datasheet, procedimento, desenho, relatório, ordem, proposta),
   tags de equipamento achadas no texto, e o cabeçalho + rodapé. Assim o Prognos acha o documento mesmo sem o nome ou a tag exata. */
const DT_REGRAS=[["manual",/manual|manuten[cç]|opera[cç]|instru[cç][aã]o de (uso|instal)|o&m|catalog|brochure|\bomm\b/],["datasheet",/data ?sheet|folha de dados|ficha t[eé]cnica|especifica[cç]|memorial|\bet[-_ ]\d|\bmd[-_ ]\d/],
  ["procedimento",/procedimento|\bpop\b|\bpt[-_ ]\d|padr[aã]o|instru[cç][aã]o de trabalho|\bit[-_ ]\d|checklist|\bnr[-_ ]?\d|\bnbr\b|norma/],["desenho",/diagrama|esquema|unifilar|multifilar|planta|layout|as.?built|desenho|detalhe|fluxograma|p&id|\bde[-_ ]i?\d|isom[eé]tric/],
  ["relatorio",/relat[oó]rio|laudo|inspe[cç][aã]o|termograf|an[aá]lise|parecer|estudo|\brca\b|\bata\b|auditoria/],["ordem",/\bom\b|ordem de|\bos\b|apontamento|nota de manuten|hist[oó]rico|parada|\bnm\b/],["proposta",/proposta|or[cç]amento|contrato|escopo|pedido|nota fiscal|cota[cç][aã]o/]];
function classificaDoc(nome,head,ext,k){const n=normB(nome);for(const [t,r] of DT_REGRAS)if(r.test(n))return t;if(k==="cad"||k==="desenho"||ext==="dwg"||ext==="dxf")return "desenho";if(k==="imagem")return "foto";if(k==="video")return "video";
  const h=normB(String(head).slice(0,500));for(const [t,r] of DT_REGRAS)if(r.test(h))return t;return k==="tabela"?"planilha":"outro"}
const TAG_NEG=/^(ISO|IEC|NBR|NR|ASTM|DIN|ABNT|IP|RS|CAT|API|AWS|AISI|SAE|UL|EN|ANSI|IEEE|PDF|DWG|REV|FOLHA|FL|PAG|PAGE|ITEM|TIPO|LOTE|NCM|CNPJ|CPF|CEP|RG|TEL|FAX|ASME|BS|JIS|NEMA|AC|DC|PN|DN|SCH|CLASS|GRAU|ART|EPI|NFE|NF|OC|PO|PC)[-_ ]?\d/i;
function extraiTags(texto){const c=new Map(),re=/\b[A-Z]{2,5}(?:[-_ ]?\d{2,5}[A-Z]?(?:[-_]\d{1,4}[A-Z]?)?)\b/g;let m,n=0;while((m=re.exec(texto))&&n++<4000){const t=m[0].replace(/[ _]/g,"-");if(TAG_NEG.test(t)||/^[A-Z]{2,5}-?\d{4}$/.test(t)&&+t.match(/\d+/)[0]>1900&&+t.match(/\d+/)[0]<2100)continue;c.set(t,(c.get(t)||0)+1)}
  return [...c.entries()].sort((a,b)=>b[1]-a[1]).slice(0,25).map(x=>x[0])}
function aplicaFicha(reg,limpo,{preservaFc}={}){const head=limpo.slice(0,700),foot=limpo.length>1400?limpo.slice(-450):"";reg.dt=classificaDoc(reg.n||reg.p,head,reg.e,reg.k);reg.tg=extraiTags(limpo.slice(0,200000)+" "+reg.n);
  if(!(preservaFc&&reg.fc))reg.fc=(`[${reg.dt}] `+head+(foot?" … "+foot:"")).slice(0,1300);reg.v=2;
  const tt=[];for(const t of reg.tg)for(const v of variantesTermo(normB(t)))tt.push(v);return tt}
/* sinônimos e termos próximos da manutenção industrial: o usuário descreve, o Prognos entende */
const SINONIMOS=["bomba pump bombeamento recalque","motor mot eletrico inducao","disjuntor breaker dj mccb acb nw","ponte rolante talha crane guindaste viga rolamento","redutor reducao gearbox engrenagem caixa","rolamento mancal bearing rolete","correia transportador esteira belt tambor","compressor ar comprimido kaeser pneumatico","valvula valve registro solenoide","transformador trafo transformer subestacao","cabo condutor cable fiacao eletroduto","painel quadro cubiculo ccm cdc armario","inversor drive vfd conversor frequencia soft starter","clp plc controlador automacao logix siemens step","sensor transmissor instrumento detector sonda","ventilador exaustor fan soprador","lubrificacao graxa oleo lubrificante","aquecimento temperatura superaquecimento termico termografia","vibracao ruido barulho folga desalinhamento","vazamento fuga gotejamento","parada falha quebra defeito pane avaria","tubulacao tubo duto linha flange","trocador resfriador torre refrigeracao chiller","laminador cadeira mesa laminacao","aciaria forno panela lingotamento fea","trefilaria trefila fieira","utilidades gmu agua vapor gas nitrogenio oxigenio","aterramento spda malha terra","protecao rele sobrecorrente seletividade","acoplamento luva eixo cardan"];
function expandeConsulta(ts){const out=new Map();for(const t of ts){if(t.length<4)continue;for(const g of SINONIMOS){const ws=g.split(" ");if(ws.some(w=>w.length>=4&&(w.startsWith(t)||t.startsWith(w))||w===t))for(const w of ws)if(w!==t&&!ts.includes(w))out.set(w,.5)}}return [...out.entries()].slice(0,16).map(([t,w])=>({t,w}))}
const INTENCAO_DT=[["manual",/manual|manuten[cç]|trocar|lubrific|como (fazer|montar|desmontar)|cat[aá]logo/],["desenho",/desenho|diagrama|esquema|planta|unifilar|layout|projeto/],["datasheet",/folha de dados|datasheet|especifica|ficha/],["procedimento",/procedimento|padr[aã]o|norma|checklist/],["relatorio",/relat[oó]rio|laudo|inspe|termograf/],["ordem",/ordem|hist[oó]rico|parada|apontamento/]];
async function indexarUm(p,file,ext){const reg={p,n:file.name,e:ext,s:file.size,m:file.lastModified,k:tipoDe(ext),t:[],r:"",pg:0,ev:0};
  const nomeT=termosDe(p.replace(/[\/_]/g," "),24);
  try{const x=await extrairTexto(file,ext);reg.k=x.k;reg.pg=x.pg;if(x.nota)reg.x=x.nota;if(x.pf)reg.pf=1;
    const limpo=x.texto.replace(/\[p\.\d+\]|\[slide \d+\]|\[aba [^\]]*\]/g," ").replace(/\s+/g," ").trim();
    reg.r=limpo.slice(0,420);const tt=aplicaFicha(reg,limpo);reg.t=[...new Set([...nomeT,...tt,...termosDe(limpo.slice(0,900),60),...termosDe(limpo,Math.min(320,60+Math.round(limpo.length/2000)))])];
    if(x.linhas){const evs=eventosDeTabela(x.linhas,file.name);if(evs.length){await enviarEventos(evs);reg.ev=evs.length;BASE.prog.eventos+=evs.length}}
    BASE.prog.lidos+=limpo?1:0}
  catch(e){reg.t=nomeT;reg.x="não consegui ler: "+String(e.message||e).slice(0,80);BASE.prog.erros++}
  if(!reg.t.length)reg.t=nomeT;return reg}

/* Atualização incremental. O que já está no mapa nunca é relido.
   - rápida (automática ao abrir, no máximo 1 vez a cada 12 h): só lista os nomes; lê apenas arquivos novos e tira os que sumiram.
   - completa (botão Atualizar): confere também tamanho e data de cada arquivo para achar os que foram alterados. */
async function docsMeta(raiz){const d=await idb();return new Promise((res,rej)=>{const m=new Map(),r=d.transaction("docs").objectStore("docs").openCursor(IDBKeyRange.bound(raiz+"/",raiz+"/\uffff"));
  r.onsuccess=()=>{const c=r.result;if(!c)return res(m);const v=c.value;m.set(v.p,{s:v.s,m:v.m});c.continue()};r.onerror=()=>rej(r.error)})}
async function baseAtualizar({silencioso,modo="completo"}={}){if(BASE.rodando||!BASE.dir)return;if(!(await permissao(BASE.dir,!silencioso))){BASE.dir=null;avisa();return}
  BASE.rodando=true;BASE.parar=false;const P=BASE.prog,raiz=BASE.pasta;const conhecidos=await docsMeta(raiz).catch(()=>new Map());
  Object.assign(P,{fase:conhecidos.size?"Conferindo alterações":"Mapeando a pasta",modo,total:0,feitos:0,conferidos:0,conhecidos:conhecidos.size,lidos:0,bytes:0,eventos:0,erros:0,inicio:Date.now()});avisa();
  let mudou=false;
  try{const fila=[],vistos=new Set();let tot=0,bytes=0;const rap=modo==="rapido"&&conhecidos.size>0;
    for await(const [rel,h] of andarPasta(BASE.dir)){if(BASE.parar)break;const p=raiz+"/"+rel;vistos.add(p);tot++;const k=conhecidos.get(p);
      if(rap&&k){bytes+=k.s||0}else{const f=await h.getFile();bytes+=f.size;if(!k||k.s!==f.size||k.m!==f.lastModified)fila.push([p,h])}
      P.conferidos=tot;if(tot%1000===0){P.total=tot;P.bytes=bytes;avisa();await new Promise(r=>setTimeout(r,0))}}
    if(!BASE.parar){const sumiram=[...conhecidos.keys()].filter(p=>!vistos.has(p));if(sumiram.length){mudou=true;await docsDel(sumiram)}}
    P.total=fila.length;P.bytes=bytes;P.fase=fila.length?"Lendo os arquivos":"Base em dia";avisa();
    const lote=[];let ult=Date.now();if(fila.length)mudou=true;
    for(const [p,h] of fila){if(BASE.parar)break;const f=await h.getFile(),ext=(f.name.split(".").pop()||"").toLowerCase();
      lote.push(await indexarUm(p,f,ext));P.feitos++;
      if(lote.length>=40||Date.now()-ult>4000){await docsPut(lote.splice(0));ult=Date.now();avisa()}
      if(P.feitos%800===0)await salvarIndice()}
    await docsPut(lote);const ant=(await raizes())[raiz]||{};
    await gravaRaiz(raiz,{arquivos:mudou?(await docsMeta(raiz)).size:(ant.arquivos||conhecidos.size),bytes,atualizado:mudou?Date.now():(ant.atualizado||Date.now()),verificado:BASE.parar?ant.verificado:Date.now(),completo:!BASE.parar,remoto:false});
    if((mudou||!ant.publicado)&&(typeof PAPEL==="undefined"||PAPEL?.atualiza_base!==false)){await salvarIndice();P.fase="Compartilhando o mapa com a unidade";avisa();await publicarMapa(raiz).catch(e=>console.warn("publicar mapa:",e))}
    else if(mudou)await salvarIndice();
    P.fase=BASE.parar?"Pausado":"Base em dia"}
  catch(e){P.fase="Erro: "+(e.message||e);console.error(e)}
  const pausou=BASE.parar;BASE.rodando=false;BASE.parar=false;avisa();if(!pausou&&typeof baseProfunda==="function"&&(typeof PAPEL==="undefined"||PAPEL?.atualiza_base!==false))setTimeout(()=>baseProfunda({auto:true}),2500)}

/* navegadores sem acesso a pasta: lê a lista escolhida (não reabre os originais depois) */
async function baseIndexarLista(files){if(BASE.rodando||!files.length)return;BASE.rodando=true;BASE.parar=false;const raiz=(files[0].webkitRelativePath||"").split("/")[0]||"pasta";
  const P=BASE.prog;Object.assign(P,{fase:"Lendo os arquivos",total:files.length,feitos:0,lidos:0,bytes:files.reduce((s,f)=>s+f.size,0),eventos:0,erros:0,inicio:Date.now()});avisa();
  const lote=[];for(const f of files){if(BASE.parar)break;const p=f.webkitRelativePath||raiz+"/"+f.name;lote.push(await indexarUm(p,f,(f.name.split(".").pop()||"").toLowerCase()));P.feitos++;if(lote.length>=40){await docsPut(lote.splice(0));avisa()}}
  await docsPut(lote);await gravaRaiz(raiz,{arquivos:(await docsDaRaiz(raiz)).length,bytes:P.bytes,atualizado:Date.now(),completo:!BASE.parar,semPasta:true});
  await publicarMapa(raiz).catch(e=>console.warn("publicar mapa:",e));P.fase="Base em dia";BASE.rodando=false;avisa()}

/* ---------- busca pelo mapa + leitura dos originais */
async function textoDoArquivo(p){if(BASE.cache.has(p))return BASE.cache.get(p);if(!BASE.dir||raizDe(p)!==BASE.pasta)return null;
  const f=await abrirArquivo(p),x=await extrairTexto(f,(f.name.split(".").pop()||"").toLowerCase());BASE.cache.set(p,x.texto);if(BASE.cache.size>8)BASE.cache.delete(BASE.cache.keys().next().value);return x.texto}
function trechosCom(texto,ts,n=3,larg=700){const low=normB(texto),hits=[];for(const t of ts){let i=low.indexOf(t),c=0;while(i>=0&&c<40){hits.push(i);i=low.indexOf(t,i+t.length);c++}}
  hits.sort((a,b)=>a-b);const jan=[];for(const h of hits){const ini=Math.max(0,h-larg/3);if(jan.length&&ini<jan.at(-1).fim)continue;const pedaco=low.slice(ini,ini+larg);jan.push({ini,h,fim:ini+larg,score:ts.filter(t=>pedaco.includes(t)).length})}
  return jan.sort((a,b)=>b.score-a.score).slice(0,n).map(j=>{const k=texto.lastIndexOf("[p.",j.h),pg=k>=0?parseInt(texto.slice(k+3,k+9)):NaN;return {pagina:isNaN(pg)?null:pg,texto:texto.slice(j.ini,j.fim).replace(/\s+/g," ").trim()}})}
const TAG_RE=/^([a-z]{1,6})[-_.\/ ]?0*(\d{1,6})([a-z]?)$/;
function variantesTermo(t){const out=new Set([t]);const m=t.match(TAG_RE);if(m){const [,a,n,x]=m;for(const sep of ["","-","_","."])for(const num of [n,n.padStart(2,"0"),n.padStart(3,"0")])out.add(a+sep+num+x)}
  else if(t.length>4){if(t.endsWith("es"))out.add(t.slice(0,-2));if(t.endsWith("s"))out.add(t.slice(0,-1));else out.add(t+"s");if(t.endsWith("oes"))out.add(t.slice(0,-3)+"ao");if(t.endsWith("ao"))out.add(t.slice(0,-2)+"oes")}return [...out]}
const compacto=s=>normB(s).replace(/[^a-z0-9]/g,"");
async function todasChaves(){const n=await docsCount();if(BASE._chaves&&BASE._chaves.n===n)return BASE._chaves.l;const d=await idb();const l=await reqP(d.transaction("docs").objectStore("docs").getAllKeys());BASE._chaves={n,l,c:l.map(compacto)};return l}
async function baseBuscar(consulta,limite=8){if(!(await docsCount().catch(()=>0)))return [];
  const q=String(consulta).replace(/\b([A-Za-z]{1,6})[\s\-_.]+(\d{1,5})\b/g,"$1-$2");
  const ts=[...new Set(termosDe(q,12))];if(!ts.length)return [];const pont=new Map();
  for(const t of ts){const vis=new Set();for(const v of variantesTermo(t)){for(const k of await chavesPorTermo(v))if(!vis.has(k)){vis.add(k);pont.set(k,(pont.get(k)||0)+1)}}
    const m=t.match(TAG_RE);if(m){await todasChaves();const alvos=[...new Set([m[1]+m[2]+m[3],m[1]+m[2].padStart(2,"0")+m[3]])];BASE._chaves.c.forEach((c,i)=>{if(alvos.some(a=>new RegExp(a+"(?![0-9])").test(c))){const k=BASE._chaves.l[i];if(!vis.has(k)){vis.add(k);pont.set(k,(pont.get(k)||0)+1.5)}}})}
    else if(vis.size<5&&t.length>=4){await todasChaves();const a=compacto(t);if(a.length>=4)BASE._chaves.c.forEach((c,i)=>{if(c.includes(a)){const k=BASE._chaves.l[i];if(!vis.has(k)){vis.add(k);pont.set(k,(pont.get(k)||0)+1.2)}}})}}
  for(const {t,w} of expandeConsulta(ts)){const vis=new Set();for(const v of variantesTermo(t))for(const k of await chavesPorTermo(v))if(!vis.has(k)){vis.add(k);pont.set(k,(pont.get(k)||0)+w)}}
  if(pont.size<12){const d=await idb();for(const t of ts)if(t.length>=5){const ks=await reqP(d.transaction("docs").objectStore("docs").index("t").getAllKeys(IDBKeyRange.bound(t,t+"\uffff"),300));for(const k of new Set(ks))pont.set(k,(pont.get(k)||0)+.8)}}
  const qn=normB(consulta),dtq=INTENCAO_DT.filter(([,r])=>r.test(qn)).map(x=>x[0]);
  const cand=[...pont.entries()].sort((a,b)=>b[1]-a[1]).slice(0,80);const docs=(await docsGet(cand.map(c=>c[0]))).filter(Boolean);
  for(const d of docs){const nm=compacto(d.p);d._s=pont.get(d.p)*2+ts.filter(t=>variantesTermo(t).some(v=>nm.includes(compacto(v)))).length*3+(d.k==="digitalizado"||d.k==="cad"?0:.5)+(d.fc?1:0)+(dtq.includes(d.dt)?3:0)+(d.tg||[]).filter(g=>ts.some(t=>compacto(g).includes(compacto(t))&&compacto(t).length>=3)).length*2}
  docs.sort((a,b)=>b._s-a._s);const out=[];
  for(const d of docs.slice(0,limite)){let tre=[];if(BASE.dir&&raizDe(d.p)===BASE.pasta&&!["imagem","video","audio","cad","outro","digitalizado","programa","zip","desenho"].includes(d.k)){try{const tx=await textoDoArquivo(d.p);if(tx)tre=trechosCom(tx,ts,2)}catch(e){}}
    if(tre.length)tre.forEach(x=>out.push({origem:"arquivo",caminho:d.p,nome:d.n,pagina:x.pagina,texto:x.texto,tipo:d.k,tipo_doc:d.dt,tags:(d.tg||[]).slice(0,6)}));
    else out.push({origem:"arquivo",caminho:d.p,nome:d.n,pagina:null,texto:d.fc?d.fc.slice(0,900):d.r||`(${d.k}: só pelo nome)`,tipo:d.k,tipo_doc:d.dt,tags:(d.tg||[]).slice(0,6)})}
  return out}
async function baseLerArquivo(caminho,{procurar,inicio=0,tamanho=12000}={}){const tx=await textoDoArquivo(caminho);if(tx==null){const [d]=await docsGet([caminho]);return {erro:"O original está na pasta da unidade, que não está conectada neste computador. Use o resumo do mapa ou peça ao usuário para conectar a pasta.",resumo:d?.r||null}}
  if(procurar){const tr=trechosCom(tx,termosDe(procurar,8),5,1500);return {caminho,total:tx.length,trechos:tr}}
  return {caminho,total:tx.length,inicio,texto:tx.slice(inicio,inicio+tamanho),continua:inicio+tamanho<tx.length}}

;// Assinatura digital do autor (Black and White)
(function () {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  var P = "eyJhIjoiQmxhY2sgYW5kIFdoaXRlIiwidCI6IlRlY2hub2xvZ3kgQWhlYWQgb2YgVGltZSIsImQiOiJnb2xsaWFzYmxhY2siLCJwIjoiUHJvZ25vcyIsInkiOiIyMDI2LTEyLTI2In0=", S = "yPB8pGu/zqsDgSuC3lbaqAYM4N8hlBQEA2YFojPN7V3QDEnxsy7cLI8KnZKKENhhoKnbUUBe2Q8345P8lB/kdw==", K = "BGHayNc/o0/VdtKqvZW8k8EPckh5+CA9VNa6XqROgSuL0/qq0QUMFUGwNmYzm3McEprYTzxwBPMD1o6AHIp0Zd0=", F = "DF2513918ADE", TAG = "x-df2513";
  var host = null, box = null, ok = null, timer = 0, open = false;
  function bytes(b) { var s = atob(b), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
  var info = JSON.parse(new TextDecoder().decode(bytes(P)));
  function text() {
    if (ok === false) return "assinatura adulterada \u2022 " + F;
    if (!open) return info.a;
    return "\u00a9 " + info.y.slice(0, 4) + " " + info.a + " \u2022 " + info.t + " \u2022 " + info.p + " \u2022 autor: " + info.d + " \u2022 " + (ok ? "assinatura v\u00e1lida " : "") + F;
  }
  function paint() { if (box) { box.textContent = text(); box.style.opacity = open || ok === false ? "0.95" : "0.4"; box.style.background = open ? "rgba(0,0,0,.8)" : "none"; box.style.color = open ? "#fff" : "#888"; } }
  function visible(e) {
    var c = getComputedStyle(e);
    return e.isConnected && c.display !== "none" && c.visibility === "visible" && +c.opacity > 0.9 && c.position === "fixed" && e.getBoundingClientRect().width > 10;
  }
  function put(e, k, v) { e.style.setProperty(k, v, "important"); }
  function keep() {
    if (matchMedia("print").matches || document.hidden) return;
    var e = document.querySelector(TAG);
    if (e && visible(e)) return;
    if (e) e.remove();
    host = document.createElement(TAG);
    host.setAttribute("aria-hidden", "true");
    var s = { all: "initial", position: "fixed", right: "5px", bottom: "2px", "z-index": "2147483647", "pointer-events": "none", display: "block", visibility: "visible", opacity: "1" };
    for (var k in s) put(host, k, s[k]);
    var r = host.attachShadow({ mode: "closed" });
    box = document.createElement("span");
    var b = { font: "8px/1.3 system-ui,sans-serif", letterSpacing: ".4px", padding: "1px 3px", borderRadius: "3px", whiteSpace: "nowrap", display: "block" };
    for (var j in b) box.style[j] = b[j];
    r.appendChild(box); paint();
    document.documentElement.appendChild(host);
  }
  addEventListener("mousemove", function (m) {
    var near = m.clientX > innerWidth - 70 && m.clientY > innerHeight - 16 - 2;
    if (near && !timer && !open) timer = setTimeout(function () { open = true; paint(); }, 1200);
    if (!near) { clearTimeout(timer); timer = 0; if (open) { open = false; paint(); } }
  }, { passive: true });
  addEventListener("beforeprint", function () { if (host) put(host, "display", "none"); });
  addEventListener("afterprint", function () { if (host) put(host, "display", "block"); });
  function start() { keep(); setInterval(keep, 3000); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  if (window.crypto && crypto.subtle) crypto.subtle.importKey("raw", bytes(K), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"])
    .then(function (k) { return crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, k, bytes(S), bytes(P)); })
    .then(function (v) { ok = v; paint(); }, function () { ok = false; paint(); });
})();
