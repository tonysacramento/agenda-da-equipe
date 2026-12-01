// Leitor de PDF: texto corrido paginado para o lado, imagens no texto, sumário e leitura em voz alta.
import { $, MES } from './util.js';
/* ---------- leitor de PDF ---------- */
let pdfLib=null,rDoc=null,rPage=1,rZoom=1,rBusy=false,rModo='texto',fs=19,tNext=1,tLoading=false,rFim=0;
try{fs=+localStorage.getItem('tema-fs')||19;rModo=localStorage.getItem('tema-modo')||'texto'}catch{}
function carregarScript(src){return new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=no;document.head.appendChild(s)})}
async function abrirPdf(url){
  if(!pdfLib){const b='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';await carregarScript(b+'pdf.min.js');await carregarScript(b+'pdf.worker.min.js');pdfLib=window.pdfjsLib}
  return pdfLib.getDocument({url,isEvalSupported:false}).promise}
function salvarPref(){try{localStorage.setItem('tema-fs',fs);localStorage.setItem('tema-modo',rModo)}catch{}}
function pgLabel(n){const d=temaAtual()?.desloc||0;$('rPg').textContent=n-d>=1?`pág. ${n-d}`:`${n} / ${rDoc.numPages}`}
/* página como imagem */
async function desenhar(){if(!rDoc||rBusy)return;rBusy=true;const box=$('rBox');box.classList.remove('tx','pag');box.scrollLeft=0;
  try{const pg=await rDoc.getPage(rPage);const base=pg.getViewport({scale:1});const larg=Math.min(box.clientWidth-16,900);
    const sc=larg/base.width*rZoom,dpr=Math.min(window.devicePixelRatio||1,2);const vp=pg.getViewport({scale:sc*dpr});
    const c=document.createElement('canvas');c.width=vp.width;c.height=vp.height;c.style.width=(vp.width/dpr)+'px';c.style.height=(vp.height/dpr)+'px';
    await pg.render({canvasContext:c.getContext('2d'),viewport:vp}).promise;box.replaceChildren(c);box.scrollTop=0;pgLabel(rPage)}
  catch(x){box.innerHTML='<div class="st">Não foi possível mostrar esta página.</div>'}rBusy=false}
/* texto corrido */
async function parasDaPagina(n){const page=await rDoc.getPage(n);const tc=await page.getTextContent();const [,PY0,,PY1]=page.view,PH=PY1-PY0;let ls=[],cur='',cy=null;
  for(const it of tc.items){if(cy==null&&it.str.trim())cy=it.transform[5];cur+=it.str;if(it.hasEOL){ls.push({s:cur,y:cy});cur='';cy=null}}ls.push({s:cur,y:cy});
  ls=ls.map(o=>({s:o.s.replace(/\u00ad/g,'').replace(/\s+/g,' ').trim(),y:o.y})).filter(o=>o.s&&!((o.y!=null&&(o.y-PY0>PH*0.9||o.y-PY0<PH*0.07))&&(!/[a-zà-ú]/.test(o.s)||/\bCM\s?\d{3}\b/.test(o.s)))&&!/^\d{0,3}\s*CM\s?\d{3}\s*\d{0,3}$/.test(o.s)&&!/^\d{1,3}$/.test(o.s)&&!/https?:\/\/|www\.|\.(org|com|br)\//i.test(o.s));
  const fn=ls.findIndex((o,i)=>i>=ls.length*0.55&&ls.length-i<=9&&/^\d{1,2}\.\s+\S/.test(o.s));if(fn>0)ls=ls.slice(0,fn);
  const max=Math.max(30,...ls.map(o=>o.s.length));const out=[];let p='',h=false,py=null;
  const fecha=()=>{const t=p.replace(/([A-Za-zÀ-ú])(\d{1,2})(?=[\s.,;:”"])/g,'$1').replace(/([.”"’])\s?\d{1,2}\s+(?=[A-ZÀ-Ú])/g,'$1 ').replace(/\s+([.,;:”’])/g,'$1').trim();if(t)out.push({t,h,y:py});p='';h=false;py=null};
  ls.forEach((o,i)=>{const l=o.s,prox=(ls[i+1]||{s:''}).s;if(!p)py=o.y;
    if(/[-‐]$/.test(p)&&/^[a-zà-ú]/.test(l))p=p.replace(/[-‐]$/,'')+l;else if(/^[.,;:)]/.test(l))p+=l;else p+=(p?' ':'')+l;
    const curto=l.length<max*0.72,fim=/[.!?:…”"’)]$/.test(l);
    if(!fim&&curto&&l.length<60&&!p.includes(' ',60)&&/^[A-ZÀ-Ú0-9“"]/.test(prox)&&!/^[.,;:]/.test(prox)){h=true;fecha()}
    else if(fim&&curto&&!/^[.,;:)]/.test(prox))fecha()});
  fecha();return out}
/* imagens da página: caixas (em coordenadas do PDF) onde o PDF pinta figuras */
async function imagensDaPagina(page,textLen){const O=pdfLib.OPS;let ops;try{ops=await page.getOperatorList()}catch{return[]}
  const mul=(m,n)=>[m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]];
  let ctm=[1,0,0,1,0,0];const st=[],cx=[];
  for(let i=0;i<ops.fnArray.length;i++){const f=ops.fnArray[i],a=ops.argsArray[i];
    if(f===O.save)st.push(ctm);else if(f===O.restore)ctm=st.pop()||ctm;else if(f===O.transform)ctm=mul(ctm,a);
    else if(f===O.paintFormXObjectBegin){st.push(ctm);if(a&&a[0])ctm=mul(ctm,a[0])}else if(f===O.paintFormXObjectEnd)ctm=st.pop()||ctm;
    else if(f===O.paintImageXObject||f===O.paintInlineImageXObject||f===O.paintImageXObjectRepeat){
      const pts=[[0,0],[1,0],[0,1],[1,1]].map(([x,y])=>[ctm[0]*x+ctm[2]*y+ctm[4],ctm[1]*x+ctm[3]*y+ctm[5]]);
      cx.push([Math.min(...pts.map(p=>p[0])),Math.min(...pts.map(p=>p[1])),Math.max(...pts.map(p=>p[0])),Math.max(...pts.map(p=>p[1]))])}}
  const [vx0,vy0,vx1,vy1]=page.view,W=vx1-vx0,H=vy1-vy0;
  let bx=cx.map(b=>[Math.max(b[0],vx0),Math.max(b[1],vy0),Math.min(b[2],vx1),Math.min(b[3],vy1)]).filter(b=>{const w=b[2]-b[0],h=b[3]-b[1];if(w<=W*0.2||h<=H*0.08)return false;if(w/h>5)return false;const borda=b[1]<vy0+H*0.16||b[3]>vy1-H*0.16;if(borda&&h<H*0.2&&w>W*0.6)return false;return true});
  for(let k=0;k<bx.length;k++)for(let j=bx.length-1;j>k;j--){const A=bx[k],B=bx[j];if(A[0]<B[2]+4&&B[0]<A[2]+4&&A[1]<B[3]+4&&B[1]<A[3]+4){bx[k]=[Math.min(A[0],B[0]),Math.min(A[1],B[1]),Math.max(A[2],B[2]),Math.max(A[3],B[3])];bx.splice(j,1);j=bx.length}}
  return bx.filter(b=>(b[2]-b[0])*(b[3]-b[1])<W*H*0.8||textLen<300)}
async function recortes(page,boxes){const larg=Math.min($('rBox').clientWidth,700),dpr=Math.min(window.devicePixelRatio||1,2);
  const base=page.getViewport({scale:1}),vp=page.getViewport({scale:larg/base.width*dpr});
  const c=document.createElement('canvas');c.width=Math.ceil(vp.width);c.height=Math.ceil(vp.height);
  await page.render({canvasContext:c.getContext('2d'),viewport:vp}).promise;
  return boxes.map(b=>{const r=vp.convertToViewportRectangle(b);const x=Math.max(0,Math.min(r[0],r[2])),y=Math.max(0,Math.min(r[1],r[3])),w=Math.min(c.width-x,Math.abs(r[2]-r[0])),h=Math.min(c.height-y,Math.abs(r[3]-r[1]));
    const o=document.createElement('canvas');o.width=Math.max(1,Math.round(w));o.height=Math.max(1,Math.round(h));o.getContext('2d').drawImage(c,x,y,w,h,0,0,o.width,o.height);o.className='fig';o.setAttribute('role','img');o.setAttribute('aria-label','Imagem da página');return o})}
function frases(t){const fr=t.match(/[^.!?…]+(?:[.!?…]+[”"’)\]]*)+\s*|[^.!?…]+$/g)||[t];const out=[];
  for(const f of fr){const x=f.trim();if(!x)continue;if(out.length&&(out[out.length-1].length<22||/\b(Pe|Sr|Sra|Dr|nº|pp|p|Cf|cf|Ibid|cap|S|Sto|Sta)\.$/.test(out[out.length-1])))out[out.length-1]+=' '+x;else out.push(x)}
  return out}
async function carregarMais(n){if(tLoading||!rDoc)return;tLoading=true;const box=$('rBox');const div=box.querySelector('.txt');
  try{for(let i=0;i<n&&tNext<=rDoc.numPages&&(!rFim||tNext<=rFim);i++){const pg=tNext++;const ps=await parasDaPagina(pg);
      const m=document.createElement('div');m.className='pm';m.dataset.pg=pg;{const np=pg-(temaAtual()?.desloc||0);m.textContent=np>=1?`página ${np}`:(pg===1?'capa':'')}div.appendChild(m);
      const indice=ps.reduce((a,p)=>a+(p.t.match(/\.{8,}/g)||[]).length,0)>=3;
      let figs=[],cheia=false;if(!indice)try{const page=await rDoc.getPage(pg);const [vx0,vy0,vx1,vy1]=page.view,AP=(vx1-vx0)*(vy1-vy0);let bx=await imagensDaPagina(page,ps.reduce((a,p)=>a+p.t.length,0));const tl=ps.reduce((a,p)=>a+p.t.length,0),ar=bx.reduce((a,b)=>a+(b[2]-b[0])*(b[3]-b[1]),0);if(tl<350&&ar>AP*0.35)bx=[page.view.slice()];if(bx.length){const cv=await recortes(page,bx);figs=bx.map((b,k)=>{const full=(b[2]-b[0])*(b[3]-b[1])>AP*0.6;if(full)cheia=true;return{y:b[3]+2,el:cv[k],full}})}}catch{}
      if(indice){m.textContent=(m.textContent?m.textContent+' · ':'')+'índice — use ☰ Sumário';continue}
      const itens=cheia?figs.filter(f=>f.full):[...ps.map(pr=>({y:pr.y??-1e9,pr})),...figs].sort((a,b)=>b.y-a.y);if(!itens.length){m.remove();continue}
      for(const it of itens){if(it.el){const f=document.createElement('figure');f.className='fg'+(it.full?' full':'');f.appendChild(it.el);div.appendChild(f);continue}
        const pr=it.pr;const el=document.createElement('p');if(pr.h)el.className='h';
        for(const f of (pr.h?[pr.t]:frases(pr.t))){const sp=document.createElement('span');sp.className='sn';sp.dataset.pg=pg;sp.textContent=f+' ';el.appendChild(sp)}div.appendChild(el)}}
    if(tNext>rDoc.numPages||(rFim&&tNext>rFim)){if(!div.querySelector('.fim')){const f=document.createElement('div');f.className='pm fim';f.textContent=rFim&&tNext<=rDoc.numPages?'— fim do capítulo · toque em › para continuar —':'— fim —';div.appendChild(f)}}}
  finally{tLoading=false}}
async function abrirTexto(pg){const box=$('rBox');box.classList.add('tx');box.innerHTML='';const d=document.createElement('div');d.className='txt';d.style.setProperty('--fs',fs+'px');if((temaAtual()?.capitulos||[]).length){const sb=document.createElement('button');sb.className='tsum';sb.textContent='☰ Sumário';sb.onclick=sumario;d.appendChild(sb)}box.appendChild(d);
  box.classList.add('pag');layoutTx();scr=0;box.scrollLeft=0;box.scrollTop=0;tNext=pg;pgLabel(pg);await carregarMais(3)}
let scr=0;
function layoutTx(){const box=$('rBox'),t=box.querySelector('.txt');if(!t||!box.classList.contains('pag'))return;const W=larg(),H=box.clientHeight,cols=W>=900?2:1;t.style.height=H+'px';t.style.setProperty('--cw',(W/cols-40)+'px');t.style.setProperty('--ch',H+'px')}
const larg=()=>$('rBox').getBoundingClientRect().width;
function totTelas(){const b=$('rBox'),W=larg(),t0=b.querySelector('.txt');let sp=b.querySelector('.spc');if(!sp){sp=document.createElement('div');sp.className='spc';sp.style.cssText='position:absolute;top:0;left:0;width:1px;height:1px;pointer-events:none';b.appendChild(sp)}
  const nat=t0?Math.max(t0.scrollWidth,t0.getBoundingClientRect().width):W;const t=Math.max(1,Math.ceil((nat-2)/W));const want=t*W-1;if(Math.abs(parseFloat(sp.style.left||0)-want)>0.5)sp.style.left=want+'px';return t}
function telaDe(el){const b=$('rBox'),r=el.getBoundingClientRect(),bb=b.getBoundingClientRect();return Math.max(0,Math.floor((b.scrollLeft+r.left-bb.left+2)/bb.width))}
const suave=()=>matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
async function irTela(n,anim=true){const b=$('rBox');if(n>=totTelas()-2)await carregarMais(2);n=Math.max(0,Math.min(n,totTelas()-1));scr=n;const alvo=n*larg();b.scrollTo({left:alvo,behavior:anim?suave():'auto'});
  setTimeout(()=>{if(scr===n&&Math.abs(b.scrollLeft-alvo)>1)b.scrollLeft=alvo;atualizaPg()},anim?420:30)}
function atualizaPg(){if(!rDoc)return;const b=$('rBox'),bb=b.getBoundingClientRect();const sp=[...b.querySelectorAll('.sn')].find(x=>{const r=x.getBoundingClientRect();return r.left>=bb.left-2&&r.left<bb.right-10});if(sp&&!aOn){rPage=+sp.dataset.pg;pgLabel(rPage)}const t=totTelas();$('rPg').title=`tela ${scr+1} de ${t}`}
window.addEventListener('resize',()=>{if(!$('rBox').classList.contains('pag'))return;const ref=aAtual&&$('rBox').contains(aAtual)?aAtual:primeiraVisivel();layoutTx();requestAnimationFrame(()=>{if(ref)irTela(telaDe(ref),false)})});
$('rBox').addEventListener('wheel',e=>{if(!$('rBox').classList.contains('pag'))return;e.preventDefault();const now=Date.now();if(now-(window.__wh||0)<450||Math.abs(e.deltaY)+Math.abs(e.deltaX)<25)return;window.__wh=now;irPg((e.deltaY||e.deltaX)>0?1:-1)},{passive:false});
let rInfo=null;
function temaAtual(){return rInfo}
function sumario(){pararVoz?.();const t=temaAtual();const box=$('rBox');box.classList.add('tx');box.classList.remove('pag');box.scrollLeft=0;box.innerHTML='';const d=document.createElement('div');d.className='txt';
  const h=document.createElement('h2');h.textContent='Sumário';h.style.cssText='font-size:30px;margin:6px 0 4px';d.appendChild(h);
  const sub=document.createElement('p');sub.textContent=t.titulo||'';sub.style.cssText='color:#8a8577;margin:0 0 6px;font-size:16px';d.appendChild(sub);
  const ul=document.createElement('ul');ul.className='sum';const m=rInfo.mesAtual||0;
  [...t.capitulos].sort((a,b)=>a.pagina-b.pagina).forEach(c=>{const li=document.createElement('li');if(c.mes===m)li.className='on';const b=document.createElement('button');
    const a1=document.createElement('span');a1.textContent=c.titulo;const a2=document.createElement('span');a2.textContent=(c.mes?MES[c.mes-1].slice(0,3)+' · ':'')+'pág. '+c.pagina;b.append(a1,a2);
    b.onclick=()=>{rPage=Math.min(rDoc.numPages,c.pagina+(t.desloc||0));rFim=t.continuo?0:fimDoCap(rPage);mostrar()};li.appendChild(b);ul.appendChild(li)});
  d.appendChild(ul);box.appendChild(d);box.scrollTop=0;$('rPg').textContent='sumário'}
function fimDoCap(pg){const t=temaAtual();if(!t)return 0;const ini=t.capitulos.map(c=>c.pagina+(t.desloc||0)).filter(x=>x>pg).sort((a,b)=>a-b);return ini.length?ini[0]-1:0}
async function mostrar(){if(rModo==='texto'){$('rMode').textContent='Pág.';await abrirTexto(rPage)}else{$('rMode').textContent='Texto';await desenhar()}}
export async function abrirLeitor(info,{pagina=0,ouvir=false}={}){rInfo=info;const t=info;
  if(ouvir)rModo='texto';
  $('reader').classList.add('on');document.body.classList.add('lendo');$('rTit').textContent=t.titulo||'Leitura';$('rBox').classList.remove('tx','pag');$('rBox').innerHTML='<div class="st">Abrindo…</div>';
  try{if(!rDoc||rDoc._src!==t.chave){const url=await t.url();rDoc=await abrirPdf(url);rDoc._src=t.chave}
    if(!pagina&&t.capitulos.length){sumario();return}
    rPage=Math.max(1,Math.min((pagina||1)+(pagina>0?t.desloc||0:0),rDoc.numPages));rFim=t.continuo?0:fimDoCap(rPage);await mostrar();if(ouvir)iniciarVoz(null)}
  catch(x){console.warn(x);$('rBox').innerHTML='<div class="st">Não consegui abrir o PDF. Verifique a conexão e tente de novo.</div>'}}
function fecharLeitor(){pararVoz();$('reader').classList.remove('on');document.body.classList.remove('lendo')}
function irPg(d){if(!rDoc)return;if(aOn)pararVoz();if(rModo==='texto'&&!$('rBox').classList.contains('pag'))return;
  if(rModo==='texto'){if(!$('rBox').classList.contains('pag'))return;
    if(d>0&&scr>=totTelas()-1){if(rFim&&tNext>rFim&&tNext<=rDoc.numPages){rFim=temaAtual()?.continuo?0:fimDoCap(tNext);$('rBox').querySelector('.fim')?.remove()}}
    irTela(scr+d);return}
  const n=rPage+d;if(n<1||n>rDoc.numPages)return;rPage=n;desenhar()}
$('rPrev').onclick=()=>irPg(-1);$('rNext').onclick=()=>irPg(1);
function zoom(d){if(rModo==='texto'){fs=Math.max(14,Math.min(32,fs+d*2));salvarPref();const t=$('rBox').querySelector('.txt');if(t){const ref=aAtual&&$('rBox').contains(aAtual)?aAtual:primeiraVisivel();t.style.setProperty('--fs',fs+'px');requestAnimationFrame(()=>{if(ref)irTela(telaDe(ref),false)})}}else{rZoom=Math.max(.5,Math.min(3,rZoom+d*.25));desenhar()}}
$('rPlus').onclick=()=>zoom(1);$('rMinus').onclick=()=>zoom(-1);
$('rMode').onclick=()=>{pararVoz();rModo=rModo==='texto'?'pagina':'texto';salvarPref();mostrar()};
$('rClose').onclick=fecharLeitor;
document.addEventListener('keydown',e=>{if(!$('reader').classList.contains('on'))return;if(e.key==='ArrowRight')irPg(1);else if(e.key==='ArrowLeft')irPg(-1);else if(e.key==='Escape')fecharLeitor()});
{let x0=null,y0=0;$('rBox').addEventListener('touchstart',e=>{const pag=$('rBox').classList.contains('pag');x0=(pag||(rModo!=='texto'&&rZoom===1))&&e.touches.length===1?e.touches[0].clientX:null;y0=e.touches[0]?.clientY||0},{passive:true});$('rBox').addEventListener('touchend',e=>{if(x0==null)return;const dx=e.changedTouches[0].clientX-x0,dy=e.changedTouches[0].clientY-y0;if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)*1.2){window.__sw=Date.now();irPg(dx<0?1:-1)}x0=null},{passive:true})}
/* ---------- leitura em voz alta ---------- */
const synth=('speechSynthesis' in window)?window.speechSynthesis:null;
let aOn=false,aPaused=false,aRate=1,aGen=0,aAtual=null;
const RATES=[1,1.2,1.5,0.8];
function vozPt(){const vs=synth.getVoices();return vs.find(v=>/pt[-_]BR/i.test(v.lang)&&v.localService)||vs.find(v=>/pt[-_]BR/i.test(v.lang))||vs.find(v=>/^pt/i.test(v.lang))||null}
function falar(txt){return new Promise((ok,no)=>{const u=new SpeechSynthesisUtterance(txt);u.lang='pt-BR';const v=vozPt();if(v)u.voice=v;u.rate=aRate;u.onend=ok;u.onerror=e=>(e.error==='interrupted'||e.error==='canceled')?no('stop'):no(e.error);synth.speak(u)})}
function aUI(msg){$('aPlay').textContent=!aOn?'▶ Ouvir':aPaused?'▶ Continuar':'❚❚ Pausar';$('aStop').hidden=!aOn;if(msg!=null)$('aSt').textContent=msg}
function marcar(sp){document.querySelectorAll('.sn.fala').forEach(x=>x.classList.remove('fala'));if(!sp)return;sp.classList.add('fala');aAtual=sp;rPage=+sp.dataset.pg;pgLabel(rPage);
  const n=telaDe(sp);if(n!==scr)irTela(n)}
async function proxima(sp){const all=[...$('rBox').querySelectorAll('.sn')];let i=all.indexOf(sp);if(i>=0&&i+1<all.length)return all[i+1];
  await carregarMais(2);const a2=[...$('rBox').querySelectorAll('.sn')];i=a2.indexOf(sp);return i>=0&&i+1<a2.length?a2[i+1]:null}
function primeiraVisivel(){const b=$('rBox'),bb=b.getBoundingClientRect();return [...b.querySelectorAll('.sn')].find(x=>{const r=x.getBoundingClientRect();return r.left>=bb.left-2&&r.left<bb.right-10})||b.querySelector('.sn')}
async function lerDe(sp){const g=++aGen;aOn=true;aPaused=false;aUI('Lendo…');
  try{let cur=sp;
    while(cur&&aOn&&g===aGen){
      marcar(cur);await falar(cur.textContent);if(g!==aGen)return;cur=await proxima(cur)}
    if(g===aGen)pararVoz(rFim&&tNext>rFim?'Fim do capítulo.':'Fim da leitura.')}
  catch(x){if(g!==aGen)return;if(x==='stop'||x?.code==='stopped'){pararVoz();return}
    pararVoz('Não foi possível ler em voz alta agora.')}}
function pararVoz(msg){const era=aOn;aOn=false;aPaused=false;aGen++;try{synth&&synth.cancel()}catch{}aUI(msg||'Toque numa frase para ouvir a partir dela.')}
async function iniciarVoz(sp){
  if(!synth){aUI('Este navegador não oferece leitura em voz alta. Abra o app pelo Chrome ou Safari.');return}
  if(!rDoc)return;if(rModo!=='texto'){rModo='texto';await mostrar()}
  lerDe(sp||(aAtual&&$('rBox').contains(aAtual)?aAtual:primeiraVisivel()))}
$('aPlay').onclick=()=>{
  if(!aOn){iniciarVoz(null);return}
  if(!aPaused){aPaused=true;synth.pause();aUI('Pausado.')}
  else{aPaused=false;synth.resume();aUI('Lendo…')}};
$('aStop').onclick=()=>pararVoz();
$('aRate').onclick=()=>{aRate=RATES[(RATES.indexOf(aRate)+1)%RATES.length];$('aRate').textContent=String(aRate).replace('.',',')+'×';
  if(aOn&&synth&&!aPaused&&aAtual){const sp=aAtual;pararVoz();setTimeout(()=>lerDe(sp),150)}};
$('rBox').addEventListener('click',e=>{if(Date.now()-(window.__sw||0)<400)return;const sp=e.target.closest('.sn');if(!sp)return;pararVoz();iniciarVoz(sp)});
if(synth){try{synth.getVoices();synth.onvoiceschanged=()=>synth.getVoices()}catch{}}


/* ---------- análise automática de um PDF (sumário e diferença de páginas) ---------- */
export async function analisarPdf(url){
  const doc=await abrirPdf(url);const n=doc.numPages;const cache={};
  const linhasDe=async i=>{if(cache[i])return cache[i];const tc=await(await doc.getPage(i)).getTextContent();const ls=[];let cur='';for(const it of tc.items){cur+=it.str;if(it.hasEOL){ls.push(cur);cur=''}}ls.push(cur);return cache[i]=ls.map(l=>l.replace(/­/g,'').replace(/\s+/g,' ').trim()).filter(Boolean)};
  const pontos=l=>/\.{3,}\s*\d{1,3}\s*$/.test(l);
  let itens=[];
  for(let i=1;i<=Math.min(n,8);i++){const ls=await linhasDe(i);if(ls.filter(pontos).length<3)continue;let pend='';
    for(let j=0;j<ls.length;j++){const l=ls[j],m=l.match(/^(.*?)\.{3,}\s*(\d{1,3})\s*$/);
      if(!m){pend=l.length<90?l:'';continue}
      let t=m[1].trim().replace(/^(sum[aá]rio|[ií]ndice)\s*/i,'');
      if(/^cap[ií]tulo\s*\d+$/i.test(t)&&ls[j+1]&&!pontos(ls[j+1])){t=t+' — '+ls[j+1];j++}
      else if(!t)t=pend;
      else if(pend&&!/^(sum[aá]rio|[ií]ndice)$/i.test(pend)&&/[a-zà-ú,]$/.test(pend)&&!/^[A-ZÀ-Ú\s\-–]+$/.test(pend))t=pend+' '+t;
      pend='';t=t.replace(/\s+/g,' ').replace(/^[.\s]+/,'').trim();if(t)itens.push({titulo:t,pagina:+m[2]})}
    if(itens.length>=3)break}
  let desloc=0;const ordem=[...itens.filter(x=>/cap[ií]tulo/i.test(x.titulo)),...itens];
  for(const it of ordem.slice(0,5)){const alvo=(it.titulo.split('—').pop()||'').toLowerCase().replace(/[^a-zà-ú0-9 ]/g,'').trim().slice(0,22);if(alvo.length<6)continue;let achou=false;
    for(let i=it.pagina;i<=Math.min(n,it.pagina+8);i++){const ls=await linhasDe(i);if(ls.filter(pontos).length>=3)continue;const txt=ls.join(' ').toLowerCase().replace(/[^a-zà-ú0-9 ]/g,'');if(txt.includes(alvo)){desloc=i-it.pagina;achou=true;break}}if(achou)break}
  return{paginas:n,sumario:itens,desloc}}
