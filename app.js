
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const today=()=>{const d=new Date();d.setHours(0,0,0,0);return d};
const iso=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parse=s=>{if(!s||!/^\d{4}-\d{2}-\d{2}$/.test(s))return null;const[y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const fLong=d=>d.toLocaleDateString('es-MX',{day:'numeric',month:'long',year:'numeric'});
const fShort=d=>d.toLocaleDateString('es-MX',{day:'numeric',month:'short',year:'numeric'});
const norm=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
let ALERTA=10;
const num=v=>{if(typeof v==='number')return v;const n=parseFloat(String(v??'').replace(/[^\d.]/g,''));return isNaN(n)?0:n};
const money=n=>'$'+Math.round(n).toLocaleString('es-MX');
const money2=n=>'$'+n.toLocaleString('es-MX',{minimumFractionDigits:0,maximumFractionDigits:2});
const valorOf=p=>num(p.valor??p.monto);
/* ella pone el monto y el % lo saca la app: comisión entre el valor de la póliza (o entre lo de cada pago) */
const sacaPct=(m,v)=>m>0&&v>0?Math.round(m/v*10000)/100:0;
function pctOf(p){
  const cs=(p.comisiones||[]).filter(x=>num(x.monto)>0),n=nPagos(p),v=valorOf(p),m=num(p.comMonto??p.comision)||num(p.cuotaCom)*n;
  if(m)return sacaPct(m,v)||num(p.comPct??p.pct);
  if(cs.length)return sacaPct(n>1?num(cs[cs.length-1].monto):cs.reduce((s,x)=>s+num(x.monto),0),n>1?cuotaMonto(p):v);
  return num(p.comPct??p.pct);
}
const comOf=p=>({monto:num(p.comMonto??p.comision),pct:pctOf(p),neto:num(p.comNeto??p.neto)});
/* la comisión es de cada periodo: al renovar se captura de nuevo, no se supone */
const SIN_COM={comMonto:0,comPct:0,comNeto:0,cuotaCom:0};
/* ===== Forma de pago: contado o en partes (mensual, trimestral…) ===== */
const FORMAS={Contado:1,Semestral:2,Cuatrimestral:3,Trimestral:4,Bimestral:6,Mensual:12};
function normForma(v){
  const n=norm(v);if(!n)return '';
  if(/cuatrimes/.test(n))return 'Cuatrimestral';
  if(/semes/.test(n))return 'Semestral';
  if(/trimes/.test(n))return 'Trimestral';
  if(/bimes/.test(n))return 'Bimestral';
  if(/mensual|mes a mes|12 pagos/.test(n))return 'Mensual';
  if(/contado|anual|unic[oa]|una sola|un pago/.test(n))return 'Contado';
  return '';
}
const formaDe=p=>FORMAS[p.formaPago]?p.formaPago:'Contado';
const nPagos=p=>FORMAS[formaDe(p)];
/* cómo se le dice a cada periodicidad; "Contado" es el pago anual de una sola vez */
const PERL={Contado:'Anual'},perTxt=p=>FORMAS[p.formaPago]?PERL[p.formaPago]||p.formaPago:'Sin periodicidad';
/* cartera activa o inactiva (ya no renovó, pero puede volver) */
const viva=p=>!['Inactiva','Cancelada'].includes(p.estatus);
const clave=s=>norm(s).replace(/\s+/g,' ');
const esPlazos=p=>nPagos(p)>1&&!!parse(p.renovacion);
const cuotaMonto=p=>num(p.cuotaMonto)||valorOf(p)/nPagos(p);
const cuotaCom=p=>Math.round((num(p.cuotaCom)||comOf(p).monto/nPagos(p))*100)/100;
const mesTxt=key=>{const[y,m]=key.split('-').map(Number);return new Date(y,m-1,1).toLocaleDateString('es-MX',{month:'long',year:'numeric'})};
/* Un renglón por cada pago del año de la póliza. Se identifican por mes (AAAA-MM). */
function cuotas(p){
  if(!esPlazos(p))return [];
  const n=nPagos(p),fin=parse(p.renovacion),y0=fin.getFullYear()-1,m0=fin.getMonth(),dia=fin.getDate(),hoy=iso(today()),desde=p.comDesde||'';
  const out=Array.from({length:n},(_,k)=>{
    const m=m0+k*12/n,ult=new Date(y0,m+1,0).getDate(),d=new Date(y0,m,Math.min(dia,ult)),fecha=iso(d),key=fecha.slice(0,7);
    const pago=(p.pagos||[]).find(x=>x.cuota===key),com=(p.comisiones||[]).find(x=>x.cuota===key);
    return{key,d,fecha,pago,com,pagado:!!(pago||com),toca:fecha<=hoy,cuenta:fecha>=desde};
  });
  /* pagos hechos antes de cambiar la periodicidad o la fecha: se acomodan en el pago libre que les toca, para no perderlos */
  const ant=new Date(y0,m0-1,1),min=iso(ant).slice(0,7);
  for(const [campo,q] of [['pagos','pago'],['comisiones','com']]){
    const usados=new Set(out.map(c=>c[q]).filter(Boolean));
    for(const x of p[campo]||[]){
      if(usados.has(x))continue;const ref=x.cuota||String(x.fecha||'').slice(0,7);if(ref<min)continue;
      const c=[...out].reverse().find(c=>!c[q]&&c.key<=ref)||out.find(c=>!c[q]);if(c)c[q]=x;
    }
  }
  for(const c of out)c.pagado=!!(c.pago||c.com);
  return out;
}
const plural=(p,n)=>formaDe(p)==='Mensual'?(n===1?'mes':'meses'):(n===1?'pago':'pagos');
/* Seguro agrupado: GMM y GMM Familiar son lo mismo para filtrar */
const ramo=p=>{const n=norm(p.tipo);return /^gmm|gastos medicos/.test(n)?'GMM':String(p.tipo||'').trim()};
/* Todo lo que falta cobrar de comisión: de contado (cliente ya pagó) y cada mes de las que van en partes */
function porCobrar(){
  const out=[];
  for(const p of P){
    if(p.estatus==='Cancelada'||com(p).sin)continue;const baja=!viva(p); // de una inactiva solo se cobra lo que el cliente sí pagó
    if(esPlazos(p)){for(const c of cuotas(p))if(c.toca&&c.cuenta&&!c.com&&(!baja||c.pagado))out.push({p,key:c.key,fecha:c.fecha,monto:cuotaCom(p),pagado:c.pagado})}
    else if(pay(p).st==='paid'){const c=com(p);if(!c.dep)out.push({p,key:'',fecha:'',monto:Math.max(0,c.monto-c.recibido),pagado:true})}
  }
  return out.sort((a,b)=>a.fecha<b.fecha?-1:a.fecha>b.fecha?1:0);
}
function pay(p){
  const valor=valorOf(p);
  if(esPlazos(p)){
    const cs=cuotas(p),debe=cs.filter(c=>c.toca&&c.cuenta&&!c.pagado),ok=cs.filter(c=>c.pagado).length,pagos=[...(p.pagos||[])].sort((a,b)=>a.fecha<b.fecha?-1:1);
    return{st:debe.length?(ok?'part':'none'):'paid',label:debe.length?`Debe ${debe.length} ${plural(p,debe.length)}`:'Al corriente',valor,pagado:pagos.reduce((s,x)=>s+num(x.monto),0),pct:ok/cs.length*100,saldo:debe.length*cuotaMonto(p),pagos,plazos:true,ok,n:cs.length};
  }
  if(!('pagos' in p)){
    const pc=norm(p.estadoPago||p.pagoComision);
    if(pc==='cobrada'||pc==='pagada'||pc==='pagado')return{st:'paid',label:'Pagada',legacy:true,valor,pagado:valor,pct:100,saldo:0,pagos:[]};
    if(pc.includes('espera')||pc.includes('no ha pagado')||p.estatus==='Espera de pago')return{st:'none',label:'Sin pagar',valor,pagado:0,pct:0,saldo:valor,pagos:[]};
    return{st:'unk',label:'Sin registro',valor,pagado:0,pct:0,saldo:valor,pagos:[]};
  }
  const pagos=[...(p.pagos||[])].sort((a,b)=>a.fecha<b.fecha?-1:1);
  const pagado=pagos.reduce((s,x)=>s+num(x.monto),0);
  const pct=valor>0?Math.min(100,pagado/valor*100):0;
  const st=valor>0?(pagado>=valor-0.5?'paid':pagado>0?'part':'none'):(pagado>0?'part':'none');
  const label=st==='paid'?'Pagada':st==='part'?(valor>0?`Pagó ${Math.round(pct)}%`:'Pago parcial'):'Sin pagar';
  return{st,label,valor,pagado,pct,saldo:Math.max(0,valor-pagado),pagos};
}
function com(p){
  const c=comOf(p);
  if(esPlazos(p)){
    const sin=!(cuotaCom(p)>0),pend=sin?[]:cuotas(p).filter(x=>x.toca&&x.cuenta&&!x.com),deps=[...(p.comisiones||[])].sort((a,b)=>a.fecha<b.fecha?-1:1);
    return{...c,monto:cuotaCom(p),pend,sin,dep:!sin&&!pend.length,recibido:deps.reduce((s,x)=>s+num(x.monto),0),deps,label:sin?'Sin registrar':pend.length?`${pend.length} por cobrar`:'Al corriente',plazos:true};
  }
  if(!('comisiones' in p)){
    const dep=norm(p.pagoComision)==='cobrada'||['si','depositada'].includes(norm(p.comDep));
    const sin=!dep&&!c.monto&&!/enviad|pendient/.test(norm(p.pagoComision));return{...c,dep,sin,legacy:dep,recibido:dep?c.monto:0,deps:[],label:dep?'Depositada':sin?'Sin registrar':'Pendiente'};
  }
  const deps=[...(p.comisiones||[])].sort((a,b)=>a.fecha<b.fecha?-1:1);
  const recibido=deps.reduce((s,x)=>s+num(x.monto),0);
  const dep=deps.length>0&&(c.monto<=0||recibido>=c.monto-0.5||deps.some(x=>!num(x.monto)));
  const sin=!deps.length&&!c.monto;return{...c,dep,sin,recibido,deps,label:dep?'Depositada':recibido>0?'Depósito parcial':sin?'Sin registrar':'Pendiente'};
}
const comChip=p=>{const c=com(p);return `<span class="pc ${c.sin?'unk':c.dep?'paid':c.recibido>0?'part':'none'}">${c.sin?'Comisión sin registrar':c.plazos?(c.pend.length?`Falta${c.pend.length===1?'':'n'} ${c.pend.length} comisi${c.pend.length===1?'ón':'ones'}`:'Comisión al corriente'):c.dep?'Comisión pagada':c.recibido>0?'Comisión parcial':'Comisión pendiente'}</span>`};
const nCli=l=>new Set(l.map(p=>clave(p.nombre))).size;
const payChip=p=>{const y=pay(p);return `<span class="pc ${y.st}">${esc(y.label)}</span>`};
let P=[],cfg={},firma='',editId=null,editFiles=[],msgId=null,fichaId=null,loaded=false;
const FIL={com:'',ase:'',ram:'',seg:'',pag:'',ven:'',forma:''};let pagAse='',CAR='act';
const closedSec=new Set(['pro']);

$('#hoy').textContent='Hoy es '+today().toLocaleDateString('es-MX',{weekday:'long',day:'numeric',month:'long'});

function info(p){
  const d=parse(p.renovacion);
  if(!d)return{d:null,dias:null,cls:'sin',txt:viva(p)?'Sin fecha':p.estatus};
  const dias=Math.round((d-today())/864e5);
  if(!viva(p))return{d,dias,cls:'ok',txt:p.estatus};
  if(dias<=30&&P.some(q=>q.id!==p.id&&viva(q)&&esRen(q,p)))return{d,dias,cls:'ok',txt:'Ya renovada'};
  if(dias<0)return{d,dias,cls:'ven',txt:`Venció hace ${-dias} día${dias===-1?'':'s'}`};
  if(dias===0)return{d,dias,cls:'urg',txt:'Vence hoy'};
  if(dias<=ALERTA)return{d,dias,cls:'urg',txt:`Vence en ${dias} día${dias===1?'':'s'}`};
  if(dias<=30)return{d,dias,cls:'pro',txt:`En ${dias} días`};
  return{d,dias,cls:'ok',txt:fShort(d)};
}
/* qué datos lleva cada póliza según lo que asegura */
const claseDe=t=>{const n=norm(t);return /auto|camion|moto|vehic|pick/.test(n)?'auto':/inmueble|hogar|casa|bienes|empres|negocio|edificio|incendio/.test(n)?'inmueble':/^gmm|gastos|medic|vida|salud|accident/.test(n)?'persona':''};
const DET={auto:[['anio','Año del auto'],['serie','No. de serie'],['motor','No. de motor'],['placas','Placas'],['uso','Uso']],
  inmueble:[['direccion','Dirección del inmueble'],['construccion','Tipo de inmueble'],['suma','Suma asegurada']],
  persona:[['suma','Suma asegurada'],['deducible','Deducible'],['coaseguro','Coaseguro'],['beneficiarios','Beneficiarios']]};
const DETK=['vigDesde','anio','serie','motor','placas','uso','direccion','construccion','suma','deducible','coaseguro','beneficiarios'];
const persTxt=x=>[x.par,x.nac&&parse(x.nac)?'nació el '+fShort(parse(x.nac)):''].filter(Boolean).join(', ');
const desc=p=>[[p.datos||p.tipo,claseDe(p.tipo)==='auto'&&p.anio&&!String(p.datos||'').includes(p.anio)?p.anio:''].filter(Boolean).join(' '),p.seguro].filter(Boolean).join(' · ');

function row(p,withName,quick){
  const i=info(p);
  const l1=withName?esc(p.nombre):(p.poliza?esc(p.poliza):'<span class="miss">Sin número de póliza</span>');
  const l2=withName?(p.poliza?esc(p.poliza)+' · ':'<span class="miss">Sin no. póliza</span> · ')+esc(desc(p)):esc(desc(p)||p.tipo||'');
  const ctc=p.contactado?`<span class="l3 ctc">Contactado ${esc(fShort(parse(p.contactado)))}</span>`:'';
  return `<div class="r" data-id="${esc(p.id)}">
    <button class="main" data-a="ficha"><span class="l1">${l1}</span><span class="l2">${l2}</span>${ctc}</button>
    <div class="side"><span class="st ${i.cls}">${esc(i.txt)}</span>${!viva(p)?'':comChip(p)}${quick?`<button class="${i.cls==='urg'?'acc':'ghost'}" data-a="msg">Mensaje</button>`:''}</div>
  </div>`;
}

/* llena un <select> sin tocarlo si no cambió (para no cerrar la lista abierta) */
function opts(el,todo,list,val){
  const h=`<option value="">${esc(todo)}</option>`+list.map(([v,l])=>`<option value="${esc(v)}">${esc(l)}</option>`).join('');
  if(el._h!==h){el.innerHTML=h;el._h=h}
  el.value=val;el.classList.toggle('on',!!val);
}
function render(){
  const all=P.map(p=>({p,i:info(p)}));
  const by=c=>all.filter(x=>x.i.cls===c);
  const urg=by('urg').sort((a,b)=>a.i.dias-b.i.dias),ven=by('ven').sort((a,b)=>b.i.dias-a.i.dias),pro=by('pro').sort((a,b)=>a.i.dias-b.i.dias);
  $('#kUrg').textContent=loaded?urg.length:'–';$('#kVen').textContent=loaded?ven.length:'–';$('#kTot').textContent=loaded?nCli(P.filter(viva)):'–';
  const cob=porCobrar(),cobMes=cob.filter(x=>x.key);
  const nAv=urg.length+ven.length+cobMes.length;$('#bdg').textContent=loaded&&nAv?nAv:'';
  const fill=(id,n,arr,empty)=>{$(n).textContent=arr.length;$(id).innerHTML=!loaded?'':arr.length?arr.map(x=>row(x.p,true,true)).join(''):`<div class="empty">${empty}</div>`};
  $('#tUrg').textContent=`Vencen en ${ALERTA} días o menos`;
  fill('#lUrg','#nUrg',urg,`Nada vence en los próximos ${ALERTA} días.`);
  $('#allUrg').hidden=urg.length<2;$('#allUrg').textContent=`Mandar recordatorio a los ${urg.length}, uno por uno`;
  urgIds=urg.map(x=>x.p.id);
  const crow=x=>`<div class="r" data-id="${esc(x.p.id)}" data-c="${x.key}"><button class="main" data-a="ficha"><span class="l1">${esc(x.p.nombre)}</span><span class="l2">${x.key?esc(mesTxt(x.key))+' · ':''}${esc(desc(x.p))}</span><span class="l2">${x.p.asesor?'Asesor: '+esc(x.p.asesor):'Sin asesor'}</span></button><div class="side"><span class="money">${x.monto?money2(x.monto):'Sin monto'}</span><button class="ghost" data-a="cobre">Ya la cobré</button></div></div>`;
  $('#nComA').textContent=cobMes.length;$('#lComA').innerHTML=cobMes.map(crow).join('');
  fill('#lVen','#nVen',ven,'No hay pólizas vencidas.');
  if(loaded&&ven.length)$('#lVen').querySelectorAll('.r .side').forEach(e=>e.insertAdjacentHTML('beforeend','<button class="ghost" data-a="baja">A inactiva</button>'));
  const reps=loaded?repetidas():[];$('#nRep').textContent=reps.length;
  $('#lRep').innerHTML=reps.map(([a,b])=>`<div class="r rep"><div class="main"><span class="l1">${esc(a.nombre)}</span><span class="l2">${a.poliza?esc(a.poliza):'Sin número'} · ${esc(desc(a))}</span><span class="l2">${esRen(a,b)||esRen(b,a)?'Está la anterior y su renovación':'Está dos veces'}</span></div><div class="side"><button class="pri" data-j="${esc(a.id)}|${esc(b.id)}">Juntar</button><button class="ghost" data-nr="${esc(b.id)}">No es repetida</button></div></div>`).join('');
  fill('#lPro','#nPro',pro,'Nada en los próximos 30 días.');
  document.querySelectorAll('#v-avisos details').forEach(d=>d.open=!closedSec.has(d.dataset.k));

  /* pagos */
  const ases=[...new Set(P.map(p=>p.asesor).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  if(pagAse&&!ases.includes(pagAse))pagAse='';
  opts($('#pagAse'),'Todos los asesores',ases.map(a=>[a,a]),pagAse);$('#pagAseL').hidden=ases.length<2;
  const deAse=p=>!pagAse||p.asesor===pagAse;
  const act=P.filter(p=>viva(p)&&deAse(p));
  const debe=act.filter(p=>['none','part'].includes(pay(p).st)).sort((a,b)=>(a.renovacion||'9')<(b.renovacion||'9')?-1:1);
  const comPend=cob.filter(x=>deAse(x.p));
  const unk=act.filter(p=>pay(p).st==='unk');
  const mes=iso(today()).slice(0,7);
  const recent=[];P.filter(deAse).forEach(p=>(p.pagos||[]).forEach(x=>recent.push({p,x})));recent.sort((a,b)=>a.x.fecha<b.x.fecha?1:-1);
  if(loaded){
    $('#kSaldo').textContent=nCli(debe);
    $('#kCom').textContent=nCli(comPend.map(x=>x.p));
    $('#kMes').textContent=nCli(recent.filter(r=>(r.x.fecha||'').startsWith(mes)).map(r=>r.p));
  }
  $('#bdgPay').textContent=loaded&&debe.length?debe.length:'';
  const prow=(p,right,btn,act)=>`<div class="r" data-id="${esc(p.id)}"><button class="main" data-a="ficha"><span class="l1">${esc(p.nombre)}</span><span class="l2">${p.poliza?esc(p.poliza)+' · ':''}${esc(desc(p))}</span></button><div class="side">${right}${btn?`<button class="ghost" data-a="${act}">${btn}</button>`:''}</div></div>`;
  const pfill=(id,n,arr,html,empty)=>{$(n).textContent=arr.length;$(id).innerHTML=!loaded?'':arr.length?arr.map(html).join(''):`<div class="empty">${empty}</div>`};
  pfill('#lSaldo','#nSaldo',debe,p=>{const y=pay(p);return prow(p,`<span class="pc ${y.st}">${esc(y.label)}</span>${y.valor?`<span class="money">Debe ${money(y.saldo)}</span>`:''}`,'+ Pago','pay')},'Ningún cliente debe.');
  pfill('#lCom','#nCom',comPend,crow,'No hay comisiones pendientes.');
  const porA=new Map();comPend.forEach(x=>{const a=x.p.asesor||'';if(a){const g=porA.get(a)||{n:0,t:0};g.n++;g.t+=x.monto;porA.set(a,g)}});
  $('#pedir').innerHTML=loaded?[...porA].map(([a,g])=>`<button class="ghost" data-pedir="${esc(a)}">Pedir a ${esc(a)} · ${money2(g.t)} (${g.n})</button>`).join(''):'';
  pfill('#lUnk','#nUnk',unk,p=>prow(p,`<span class="pc unk">Sin registro</span>`,'+ Pago','pay'),'Todas tienen registro.');
  const rec=recent.slice(0,20);
  $('#nRec').textContent=recent.length;
  $('#lRec').innerHTML=!loaded?'':rec.length?rec.map(({p,x})=>`<div class="r" data-id="${esc(p.id)}"><button class="main" data-a="ficha"><span class="l1">${esc(p.nombre)}</span><span class="l2">${esc(fShort(parse(x.fecha)))} · ${esc(x.metodo||'')}${x.nota?' · '+esc(x.nota):''}</span></button><div class="side"><span class="money">${money2(num(x.monto))}</span></div></div>`).join(''):'<div class="empty">Todavía no hay pagos registrados.</div>';
  document.querySelectorAll('#v-pagos details').forEach(d=>d.open=!closedSec.has(d.dataset.k));

  /* filtros de clientes */
  const uniq=f=>[...new Map(P.map(f).filter(Boolean).map(v=>[norm(v),v])).values()].sort((a,b)=>a.localeCompare(b)).map(v=>[v,v]);
  opts($('#fCom'),'Comisión',[['no','Pendiente'],['si','Pagada'],['sin','Sin registrar']],FIL.com);
  opts($('#fAse'),'Asesor',uniq(p=>p.asesor),FIL.ase);
  opts($('#fRam'),'Tipo de seguro',uniq(ramo),FIL.ram);
  opts($('#fSeg'),'Aseguradora',uniq(p=>p.seguro),FIL.seg);
  opts($('#fForma'),'Periodicidad',[...new Set(P.map(perTxt))].sort().map(v=>[v,v]),FIL.forma);
  opts($('#fPag'),'Pago',[['debe','Deben'],['pagada','Pagadas o al corriente'],['unk','Sin registro de pago'],['sinpol','Sin no. de póliza']],FIL.pag);
  opts($('#fVen'),'Vencimiento',[['ven','Ya vencidas'],['30','Próximos 30 días'],['60','Próximos 60 días'],['90','Próximos 90 días'],['sin','Sin fecha']],FIL.ven);
  const q=norm($('#q').value);
  const match=p=>{
    if(FIL.com){const c=com(p);if((c.sin?'sin':c.dep?'si':'no')!==FIL.com)return false}
    if(FIL.ase&&norm(p.asesor)!==norm(FIL.ase))return false;
    if(FIL.ram&&norm(ramo(p))!==norm(FIL.ram))return false;
    if(FIL.seg&&norm(p.seguro)!==norm(FIL.seg))return false;
    if(FIL.forma&&perTxt(p)!==FIL.forma)return false;
    if(FIL.pag){
      const st=pay(p).st,vale=viva(p);
      if(FIL.pag==='sinpol'?p.poliza:FIL.pag==='debe'?!(vale&&['none','part'].includes(st)):FIL.pag==='unk'?st!=='unk':st!=='paid')return false;
    }
    if(FIL.ven){const i=info(p);if(FIL.ven==='sin'?i.d:FIL.ven==='ven'?i.cls!=='ven':!(i.dias!==null&&i.dias>=0&&i.dias<=+FIL.ven&&viva(p)))return false}
    return !q||norm([p.nombre,p.poliza,p.datos,p.seguro,p.empresa,p.telefono,p.tipo,p.asesor,p.placas,p.serie,p.direccion,...(p.personas||[]).map(x=>x.nombre)].join(' ')).includes(q);
  };
  const nFil=Object.values(FIL).filter(Boolean).length;
  const groups=new Map();
  let fuera=0;const nAct=P.filter(viva).length;
  $('#carAct').textContent=`Activa (${nAct})`;$('#carIna').textContent=`Inactiva (${P.length-nAct})`;
  for(const b of ['act','ina'])$(b==='act'?'#carAct':'#carIna').setAttribute('aria-pressed',CAR===b);
  for(const p of P){if(!match(p))continue;if(viva(p)!==(CAR==='act')){fuera++;continue}const k=clave(p.nombre);if(!groups.has(k))groups.set(k,{name:p.nombre,tel:p.telefono,ps:[]});const g=groups.get(k);g.ps.push(p);if(!g.tel&&p.telefono)g.tel=p.telefono}
  const gs=[...groups.entries()].sort((a,b)=>a[0].localeCompare(b[0]));
  const nPol=gs.reduce((s,[,g])=>s+g.ps.length,0);
  $('#filInfo').textContent=!loaded||!P.length?'':`${gs.length} cliente${gs.length===1?'':'s'} · ${nPol} póliza${nPol===1?'':'s'}`;
  $('#filClr').hidden=!nFil&&!q;
  let html='',letter='';
  for(const [k,g] of gs){
    const L=k[0]?.toUpperCase()||'#';if(L!==letter){letter=L;html+=`<div class="letter">${esc(L)}</div>`}
    g.ps.sort((a,b)=>(a.renovacion||'9')<(b.renovacion||'9')?-1:1);
    const next=g.ps.map(info).sort((a,b)=>{const r=x=>x.cls==='urg'?0:x.cls==='ven'?1:x.cls==='pro'?2:3;return r(a)-r(b)})[0];
    const ini=g.name.split(/\s+/).slice(0,2).map(w=>w[0]||'').join('').toUpperCase();
    const cs=g.ps.filter(viva).map(com),sinCom=cs.filter(c=>!c.sin&&!c.dep).length,todas=cs.length&&cs.every(c=>c.dep),tot=dePersona(k).length,cu=tot===g.ps.length?`${tot} póliza${tot===1?'':'s'}`:`${g.ps.length} de sus ${tot} pólizas`;
    html+=`<button class="cl" data-per="${esc(k)}"><span class="av">${esc(ini)}</span><span class="cn"><b>${esc(g.name)}</b><small>${cu}</small>${sinCom?`<small class="miss">${sinCom} comisi${sinCom===1?'ón pendiente':'ones pendientes'}</small>`:todas?'<small class="ctc">Comisión pagada</small>':''}</span>${next&&next.cls!=='ok'&&next.cls!=='sin'?`<span class="st ${next.cls}">${esc(next.txt)}</span>`:''}</button>`;
  }
  const otra=CAR==='act'?'inactiva':'activa';
  $('#clList').innerHTML=!loaded?'':(html||`<div class="empty">${q||nFil?'No hay clientes que coincidan.':CAR==='act'?'No hay pólizas activas.':'Aquí van los clientes que ya no renovaron pero pueden volver. Pásalos desde la póliza con "Pasar a cartera inactiva".'}</div>`)+((q||nFil)&&fuera?`<button class="ghost carx" data-car="${CAR==='act'?'ina':'act'}">Ver ${fuera} póliza${fuera===1?'':'s'} que coincide${fuera===1?'':'n'} en la cartera ${otra}</button>`:'');
  $('#dlAse').innerHTML=[...new Map(P.map(p=>(p.asesor||'').trim()).filter(Boolean).map(a=>[clave(a),a])).values()].sort((a,b)=>a.localeCompare(b,'es')).map(a=>`<option>${esc(a)}</option>`).join('');
  $('#dlCli').innerHTML=[...new Set(P.map(p=>p.nombre).filter(Boolean))].map(a=>`<option>${esc(a)}</option>`).join('');
  if(fichaId&&$('#ovFicha').classList.contains('on'))fillFicha();
  if(perK&&$('#ovPer').classList.contains('on'))fillPer();
  $('#welcome').hidden=!loaded||P.length>0;
  document.querySelectorAll('#v-avisos details.sec').forEach(d=>d.hidden=loaded&&(!P.length||(d.dataset.k==='coma'&&!cobMes.length)||(d.dataset.k==='rep'&&!reps.length)));
  const lb=cfg.ultimoRespaldo?Math.round((today()-parse(cfg.ultimoRespaldo))/864e5):null;
  $('#banBak').hidden=!(loaded&&P.length&&!S&&(lb===null||lb>=14));
  $('#banBakTxt').textContent=lb===null?'Tus datos solo viven en este dispositivo. Inicia sesión para guardarlos en tu cuenta.':`Tu último respaldo fue hace ${lb} días. Haz uno nuevo o inicia sesión.`;
  if(typeof syncApp==='function'&&loaded)syncApp();
  $('#bakInfo').textContent=`${P.length} póliza${P.length===1?'':'s'} guardadas. `+(cfg.ultimoRespaldo?`Último respaldo: ${fShort(parse(cfg.ultimoRespaldo))}.`:'Aún no haces ningún respaldo.');
}

/* navegación */
const VIEWS=['avisos','clientes','pagos','ajustes'];
function go(v,push=true){
  if(!VIEWS.includes(v))v='avisos';
  VIEWS.forEach(n=>$('#v-'+n).hidden=n!==v);
  document.querySelectorAll('nav.tabs button[data-go]').forEach(b=>{if(b.dataset.go===v)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
  if(push&&location.hash!=='#'+v){try{history.replaceState(null,'','#'+v)}catch{}}
  window.scrollTo(0,0);
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(b)go(b.dataset.go)});
window.addEventListener('hashchange',()=>go(location.hash.slice(1),false));
go(location.hash.slice(1),false);

const toast=(t,undo)=>{const e=$('#toast');e.textContent=t;if(undo){const b=document.createElement('button');b.textContent='Deshacer';b.onclick=()=>{e.style.display='none';undo()};e.append(b)}e.style.display='block';clearTimeout(toast.h);toast.h=setTimeout(()=>e.style.display='none',undo?6000:2400)};
const open=id=>$(id).classList.add('on'),close=id=>$(id).classList.remove('on');
/* cerrar una ventana; si hay datos sin guardar, primero pregunta */
function cierra(o){if(o.id==='ovEdit'&&sucio())preguntaGuardar(descartar);else if(o.id==='ovEdit')descartar();else o.classList.remove('on')}
const byId=id=>P.find(p=>p.id===id);
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>cierra(b.closest('.ov'))));
document.querySelectorAll('.ov').forEach(o=>o.addEventListener('click',e=>{if(e.target===o)cierra(o)}));
document.addEventListener('keydown',e=>{if(e.key==='Escape'){const t=[...document.querySelectorAll('.ov.on')].pop();if(t)cierra(t)}});

async function save(p){
  try{
    const clean=JSON.parse(JSON.stringify(p));
    // se anota de inmediato para que otro toque rápido parta de lo último y no lo pise
    const pon=()=>{const k=P.findIndex(x=>x.id===p.id);if(k>=0)P[k]=clean;else P.push(clean)};pon();
    await DB.put('polizas',clean);
    if(!P.some(x=>x.id===p.id))pon();
    askPersist();render();return true;
  }catch(e){P=await DB.all('polizas').catch(()=>P);render();toast('No se pudo guardar: '+(e&&e.message||'intenta de nuevo'));return false}
}
async function removePoliza(id){
  const p=byId(id);if(!p)return;
  for(const f of p.archivos||[])await DB.del('archivos',f.id).catch(()=>{});
  await DB.del('polizas',id);P=P.filter(x=>x.id!==id);render();
}
let cfAction=null,cfOtra=null;
function confirmBox(title,txt,yes,fn,otra){cfOtra=otra?otra[1]:null;$('#cfAlt').hidden=!otra;$('#cfNo').textContent=otra?'Seguir editando':'Cancelar';if(otra)$('#cfAlt').textContent=otra[0];if(otra&&otra[2])$('#cfNo').textContent=otra[2];$('#cfTitle').textContent=title;$('#cfTxt').textContent=txt;$('#cfYes').textContent=yes;cfAction=fn;open('#ovConf')}
$('#cfYes').addEventListener('click',async()=>{const f=cfAction;cfAction=null;close('#ovConf');if(f)await f()});
$('#cfAlt').addEventListener('click',()=>{const f=cfOtra;cfOtra=null;close('#ovConf');if(f)f()});
/* guarda en "Años anteriores" lo que se pagó del periodo que termina */
function cierraPeriodo(p){const y=pay(p),c=com(p);return[...(p.historial||[]),{periodo:p.renovacion,valor:y.valor,estado:y.label,pagado:y.pagado,pagos:y.pagos,comision:c.monto,comEstado:c.label,comisiones:c.deps}]}
async function inactivar(ids){
  const antes=ids.filter(byId).map(id=>[id,byId(id).estatus]);let n=0;
  for(const [id] of antes)if(await save({...byId(id),estAntes:byId(id).estatus,estatus:'Inactiva'}))n++;
  if(n)toast(n===1?'Pasó a la cartera inactiva':`${n} pólizas pasaron a la cartera inactiva`,async()=>{for(const [id,e] of antes)if(byId(id))await save({...byId(id),estatus:e})});
}
/* por si se pasó por error: regresa tal como estaba, sin tocar fechas ni pagos */
async function regresar(ids){
  const antes=ids.filter(id=>byId(id)&&!viva(byId(id))).map(id=>[id,byId(id).estatus]);let n=0;
  for(const [id] of antes){const p=byId(id),e=p.estatus==='Inactiva'&&p.estAntes!==undefined&&!['Inactiva','Cancelada'].includes(p.estAntes)?p.estAntes:'Vigente';if(await save({...p,estatus:e}))n++}
  if(n)toast(n===1?'Regresó a la cartera activa':`${n} pólizas regresaron a la cartera activa`,async()=>{for(const [id,e] of antes)if(byId(id))await save({...byId(id),estatus:e})});
}
function activar(id){
  const p=byId(id);if(!p)return;const d=parse(p.renovacion),solo=()=>regresar([id]);
  if(d&&d>=today()){solo();return}
  const a=today(),b=today();b.setFullYear(b.getFullYear()+1);
  confirmBox('¿Volvió a contratar?',`Empieza un periodo nuevo del ${fShort(a)} al ${fShort(b)} y lo de antes queda en "Años anteriores". Después revisas el número de póliza, las fechas y el precio.`,'Sí, volvió a contratar',async()=>{
    const q=byId(id),n={...q,estatus:'Espera de pago',contactado:'',vigDesde:iso(a),renovacion:iso(b),pagos:[],comisiones:[],...SIN_COM,historial:d?cierraPeriodo(q):q.historial||[],comDesde:esPlazos(q)?iso(a):''};
    if(await save(n)){close('#ovFicha');openEdit(id);toast('Ya está en la cartera activa. Revisa los datos')}
  },['Solo regresarla a activa',solo,'Cancelar']);
}
function renew(id){
  const p=byId(id);if(!p)return;const d=parse(p.renovacion);if(!d){toast('Primero pon la fecha de renovación');return}
  d.setFullYear(d.getFullYear()+1);
  confirmBox('¿Ya renovó?',`La próxima renovación quedará el ${fLong(d)}. Los pagos y la comisión de este año pasan a "Años anteriores" y se empiezan a registrar los del nuevo periodo.`,'Sí, ya renovó',async()=>{
    const hist=cierraPeriodo(p);
    const n={...p,renovacion:iso(d),contactado:'',estatus:'Espera de pago',pagos:[],comisiones:[],...SIN_COM,historial:hist,...(p.vigDesde?{vigDesde:p.renovacion}:{}),...(esPlazos(p)?{comDesde:p.renovacion}:{})};
    if(await save(n))toast('Renovada: próxima fecha '+fShort(d));
  });
}

/* listas */
document.addEventListener('click',e=>{
  const b=e.target.closest('.r [data-a]');if(!b)return;
  const id=b.closest('.r').dataset.id;
  const a=b.dataset.a;
  if(a==='msg')openMsg(id);else if(a==='baja')inactivar([id]);else if(a==='alta')regresar([id]);else if(a==='pay')openPay(id,'pago');else if(a==='com')openPay(id,'com');else if(a==='cobre')cobrar(id,b.closest('.r').dataset.c);else openFicha(id);
});
document.querySelectorAll('details.sec').forEach(d=>d.addEventListener('toggle',()=>{d.open?closedSec.delete(d.dataset.k):closedSec.add(d.dataset.k)}));
document.querySelectorAll('#fils select').forEach(el=>el.addEventListener('change',()=>{FIL[el.dataset.fil]=el.value;render()}));
document.addEventListener('click',e=>{const b=e.target.closest('[data-car]');if(b){CAR=b.dataset.car;render()}});
$('#filClr').addEventListener('click',()=>{for(const k in FIL)FIL[k]='';$('#q').value='';render()});
$('#pagAse').addEventListener('change',e=>{pagAse=e.target.value;render()});
$('#pedir').addEventListener('click',e=>{const b=e.target.closest('[data-pedir]');if(b)pedirComision(b.dataset.pedir)});
/* marcar cobrada la comisión de un mes */
async function cobrar(id,key){
  const p=byId(id);if(!p)return;const m=key?cuotaCom(p):0;
  if(!m){openPay(id,'com',key);return}
  const n={...p,comisiones:[...(p.comisiones||[]),{fecha:iso(today()),monto:m,nota:'',cuota:key}]};
  if(await save(n))toast(`Comisión de ${mesTxt(key)} cobrada`,()=>quitarCuota(id,key,'comisiones'));
}
async function quitarCuota(id,key,campo){const p=byId(id);if(!p)return;const c=cuotas(p).find(x=>x.key===key),q=c&&c[campo==='pagos'?'pago':'com'];if(q)await save({...p,[campo]:p[campo].filter(x=>x!==q)})}
$('#q').addEventListener('input',render);

/* ===== Pólizas repetidas ===== */
const polN=v=>norm(v).replace(/[^a-z0-9]/g,'');
const cabe=(a,b)=>{a=polN(a);b=polN(b);return !a||!b||a.includes(b)||b.includes(a)};
/* la misma póliza capturada dos veces. Mismo número con otro auto u otra persona NO es repetida (flotillas, grupos) */
function misma(a,b){
  if(clave(a.nombre)!==clave(b.nombre)||!cabe(a.serie,b.serie)||!cabe(a.placas,b.placas))return false;
  const x=polN(a.poliza),y=polN(b.poliza);
  if(x&&y)return x===y&&cabe(a.datos,b.datos);
  return !x&&!y&&norm(a.tipo)===norm(b.tipo)&&polN(a.datos)===polN(b.datos)&&(a.renovacion||'')===(b.renovacion||'');
}
/* ¿n es la renovación de p? mismo número, serie o placas con vigencia nueva; o el mismo seguro del mismo cliente que empieza cuando acaba el otro */
const DIA=864e5;
function esRen(n,p){
  const a=parse(n.renovacion),b=parse(p.renovacion);if(!a||!b||(a-b)/DIA<200)return false;
  const ig=k=>polN(n[k])&&polN(n[k])===polN(p[k]),no=k=>polN(n[k])&&polN(p[k])&&polN(n[k])!==polN(p[k]),cli=clave(n.nombre)===clave(p.nombre);
  if(ig('serie'))return true;if(no('serie'))return false;
  if(ig('poliza')&&cabe(n.datos,p.datos)&&(cli||!n.nombre))return true;
  if(!cli)return false;if(ig('placas'))return true;if(no('placas'))return false;
  if(norm(ramo(n))!==norm(ramo(p))||!cabe(n.datos,p.datos))return false;
  if(claseDe(n.tipo)==='auto'&&!(polN(n.datos)&&polN(p.datos)))return false;
  const ini=parse(n.vigDesde)||new Date(a.getFullYear()-1,a.getMonth(),a.getDate());
  return Math.abs(ini-b)/DIA<=90;
}
const anteriorDe=(n,id)=>P.filter(p=>p.id!==id&&esRen(n,p)).sort((a,b)=>a.renovacion<b.renovacion?1:-1)[0]||null;
function repetidas(){
  const g=new Map(),out=[];for(const p of P){if(p.noRep)continue;const k=clave(p.nombre);if(!g.has(k))g.set(k,[]);g.get(k).push(p)}
  for(const l of g.values())for(let i=0;i<l.length;i++)for(let j=i+1;j<l.length;j++)if(misma(l[i],l[j])||esRen(l[i],l[j])||esRen(l[j],l[i]))out.push([l[i],l[j]]);
  return out;
}
const llenos=p=>Object.values(p).filter(v=>v&&v!==0&&(!Array.isArray(v)||v.length)).length+(p.pagos||[]).length+(p.comisiones||[]).length+(p.archivos||[]).length*2;
function juntar(a,b){
  a=byId(a);b=byId(b);if(!a||!b)return;
  if(esRen(b,a))[a,b]=[b,a];
  if(esRen(a,b)){
    confirmBox('¿Juntar con su renovación?',`Queda la que vence el ${fShort(parse(a.renovacion))}. La anterior, con sus pagos y comisión, pasa a "Años anteriores".`,'Sí, juntar',async()=>{
      const n=byId(a.id),v=byId(b.id);if(!n||!v)return;const u=unir(n,{...v,...SIN_COM,pagos:[],comisiones:[],historial:[]});
      if(!(await save({...u,id:n.id,estatus:n.estatus,historial:[...cierraPeriodo(v),...(n.historial||[])]})))return;
      await DB.del('polizas',v.id);P=P.filter(x=>x.id!==v.id);render();toast('Listo, quedó renovada');
    });return;
  }
if(llenos(b)>llenos(a))[a,b]=[b,a];
  confirmBox('¿Juntar en una sola?',`Quedará una póliza ${a.poliza||'sin número'} de ${a.nombre} con los pagos, comisiones y archivos de las dos.`,'Sí, juntar',async()=>{
    if(!(await save({...unir(byId(a.id),byId(b.id)),id:a.id})))return;
    await DB.del('polizas',b.id);P=P.filter(x=>x.id!==b.id);render();toast('Listo, quedó una sola');
  });
}
$('#lRep').addEventListener('click',async e=>{
  const b=e.target.closest('[data-j]');if(b){const[x,y]=b.dataset.j.split('|');juntar(x,y);return}
  const n=e.target.closest('[data-nr]');if(n){const p=byId(n.dataset.nr);if(p&&await save({...p,noRep:true}))toast('Se quedan las dos')}
});
/* al capturar: otra póliza con el mismo número, o idéntica sin número */
function buscaRep(n,id){
  const x=polN(n.poliza);
  return P.find(p=>p.id!==id&&(x?polN(p.poliza)===x:misma(p,n)))||null;
}
function avisaRep(){
  const el=F.elements,n={nombre:el.nombre.value,poliza:el.poliza.value,tipo:el.tipo.value,datos:el.datos.value,serie:el.serie.value,placas:el.placas.value,renovacion:el.renovacion.value},q=polN(n.poliza)?buscaRep(n,editId):null;
  $('#repMsg').hidden=!q;if(q)$('#repMsg').innerHTML=`<b>Este número ya está registrado</b> con ${esc(q.nombre)}${q.datos||q.tipo?' ('+esc(q.datos||q.tipo)+')':''}. <button type="button" class="ghost" data-vrep="${esc(q.id)}">Ver la que ya está</button>`;
}
$('#repMsg').addEventListener('click',e=>{const b=e.target.closest('[data-vrep]');if(!b)return;const id=b.dataset.vrep,va=()=>{descartar();openFicha(id)};sucio()?confirmBox('¿Ver la que ya está?','Lo que escribiste aquí no se va a guardar.','Sí, verla',va):va()});

/* Listas para elegir (asesor, aseguradora, tipo, cliente, parentesco). Propias, porque las del navegador no siempre salen en el celular.
   Al tocar el campo salen todas; al escribir se van filtrando */
const Lst={inp:null,el:null,k:-1};
function listaCierra(){if(Lst.el)Lst.el.remove();if(Lst.inp)Lst.inp.setAttribute('aria-expanded','false');Lst.inp=Lst.el=null;Lst.k=-1}
function listaAbre(inp,filtra){
  const ops=[...document.getElementById(inp.dataset.lista).options].map(o=>o.value).filter(Boolean),q=norm(inp.value),l=filtra&&q?ops.filter(o=>norm(o).includes(q)):ops;
  listaCierra();if(!l.length||(filtra&&l.length===1&&norm(l[0])===q))return;
  const d=document.createElement('div');d.className='lista';d.setAttribute('role','listbox');
  d.innerHTML=l.map(o=>`<button type="button" role="option" tabindex="-1" aria-selected="${norm(o)===q}">${esc(o)}</button>`).join('');
  const pa=inp.parentElement;pa.style.position='relative';d.style.left=inp.offsetLeft+'px';d.style.top=inp.offsetTop+inp.offsetHeight+4+'px';d.style.width=inp.offsetWidth+'px';
  pa.append(d);Lst.inp=inp;Lst.el=d;inp.setAttribute('aria-expanded','true');
  d.addEventListener('mousedown',e=>e.preventDefault());
  d.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();const b=e.target.closest('button');if(b)listaPon(b.textContent)});
  const sel=d.querySelector('[aria-selected=true]');if(sel)d.scrollTop=sel.offsetTop-40;
}
function listaPon(v){const i=Lst.inp;if(!i)return;i.value=v;listaCierra();i.dispatchEvent(new Event('change',{bubbles:true}))}
document.addEventListener('focusin',e=>{const i=e.target;if(Lst.inp&&i!==Lst.inp)listaCierra()});
document.addEventListener('click',e=>{const i=e.target;if(i.dataset&&i.dataset.lista){if(Lst.inp===i)listaCierra();else listaAbre(i)}else if(Lst.el&&!Lst.el.contains(i)&&!(i.contains&&i.contains(Lst.inp)&&i.tagName==='LABEL'))listaCierra()});
document.addEventListener('input',e=>{if(e.target.dataset&&e.target.dataset.lista&&e.isTrusted)listaAbre(e.target,true)});
document.addEventListener('keydown',e=>{
  const i=e.target;if(!i.dataset||!i.dataset.lista)return;
  if(e.key==='ArrowDown'&&!Lst.el){listaAbre(i);e.preventDefault();return}
  if(!Lst.el)return;const b=[...Lst.el.children];
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){Lst.k=(Lst.k+(e.key==='ArrowDown'?1:-1)+b.length)%b.length;b.forEach((x,j)=>x.classList.toggle('on',j===Lst.k));b[Lst.k].scrollIntoView({block:'nearest'});e.preventDefault()}
  else if(e.key==='Enter'&&Lst.k>=0){listaPon(b[Lst.k].textContent);e.preventDefault()}
  else if(e.key==='Escape'){listaCierra();e.stopPropagation()}
  else if(e.key==='Tab')listaCierra();
},true);

/* todas las pólizas de una persona */
let perK=null;
const dePersona=k=>P.filter(p=>clave(p.nombre)===k);
function resumenPer(ps){
  const c=new Map();ps.forEach(p=>{const t=perTxt(p);c.set(t,(c.get(t)||0)+1)});
  return [...c].map(([t,n])=>t==='Sin periodicidad'?(ps.length===n?'sin periodicidad':`${n} sin periodicidad`):`${n} ${t.toLowerCase()}${n>1?(t==='Anual'||/al$/.test(t)?'es':'s'):''}`).join(', ');
}
function fillPer(){
  const ps=dePersona(perK).sort((a,b)=>(!viva(a))-(!viva(b))||((a.renovacion||'9')<(b.renovacion||'9')?-1:1));
  if(!ps.length){close('#ovPer');return}
  const tel=ps.find(p=>p.telefono)?.telefono||'',viv=ps.filter(p=>viva(p)),ina=ps.length-viv.length,t=telLink(tel);
  $('#peName').textContent=ps[0].nombre;
  $('#peSub').textContent=[...new Set([tel,...ps.map(p=>p.empresa)].filter(Boolean))].join(' · ');
  $('#peTel').hidden=$('#peWa').hidden=!t;if(t){$('#peTel').href=t;$('#peWa').href=waLink(tel,'')}
  $('#peOtra').dataset.otra=ps[0].id;
  const anual=viv.reduce((s,p)=>s+valorOf(p),0),debe=viv.reduce((s,p)=>{const y=pay(p);return s+(y.st==='unk'?0:y.saldo)},0);
  $('#peRes').innerHTML=`<b>${ps.length} póliza${ps.length===1?'':'s'}</b> · ${esc(resumenPer(ps))}${ina?` · ${ina} inactiva${ina===1?'':'s'}`:''}<br>${!viv.length?'Está en la cartera inactiva':anual?`Paga ${money2(r2(anual))} al año`:'Sin montos capturados'}${debe>0?` · <span class="miss">Debe ${money2(r2(debe))}</span>`:''}`;
  $('#peReg').hidden=ina<2;$('#peBaja').hidden=!viv.length;$('#peBaja').textContent=viv.length>1?'Pasar todas a cartera inactiva':'Pasar a cartera inactiva';
  $('#peList').innerHTML=ps.map((p,j)=>{const tit=ina&&viv.length&&(j===0||j===viv.length)?`<b class="sep">${j?'Inactivas':'Activas'}</b>`:'';
    const i=info(p),c=com(p),n=nPagos(p),sig=esPlazos(p)?cuotas(p).find(x=>x.cuenta&&!x.pagado):null,v=valorOf(p);
    const paga=n>1?`${perTxt(p)}${cuotaMonto(p)?' · '+money2(r2(cuotaMonto(p)))+(formaDe(p)==='Mensual'?' cada mes':' cada pago'):''}`:`${perTxt(p)}${v?' · '+money2(v):''}`;
    return tit+`<div class="r pol1${viva(p)?'':' baja'}" data-id="${esc(p.id)}"><button class="main" data-a="ficha"><span class="l1">${esc([p.tipo,p.datos].filter(Boolean).join(' · ')||'Póliza')}</span><span class="l2">${esc(p.seguro||'Sin aseguradora')} · ${p.poliza?esc(p.poliza):'<span class="miss">Sin no. de póliza</span>'}</span><span class="paga">${esc(paga)}</span>${sig?`<span class="l2">${sig.toca?'Debe el pago del':'Siguiente pago:'} ${esc(fShort(sig.d))}</span>`:''}<span class="l2">${i.d?'Vence el '+esc(fShort(i.d)):'Sin fecha de vencimiento'}${viva(p)?' · Cliente: '+esc(pay(p).label.toLowerCase()):''}</span></button><div class="side">${i.cls==='ok'&&viva(p)||i.cls==='sin'?'':`<span class="st ${i.cls}">${esc(i.txt)}</span>`}${!viva(p)?'<button class="ghost" data-a="alta">Regresar a activa</button>':comChip(p)}</div></div>`}).join('');
  const aj=P.filter(p=>clave(p.nombre)!==perK&&(p.personas||[]).some(x=>clave(x.nombre)===perK));
  $('#peAj').innerHTML=aj.length?`<b>También está asegurado en</b><div class="rows">${aj.map(p=>row(p,true,false)).join('')}</div>`:'';
}
function openPer(k){perK=k;fillPer();open('#ovPer');$('#ovPer .sheet').scrollTop=0}
$('#clList').addEventListener('click',e=>{const b=e.target.closest('[data-per]');if(b)openPer(b.dataset.per)});
$('#peReg').addEventListener('click',()=>regresar(dePersona(perK).filter(p=>!viva(p)).map(p=>p.id)));
$('#peBaja').addEventListener('click',()=>inactivar(dePersona(perK).filter(viva).map(p=>p.id)));
$('#peOtra').addEventListener('click',e=>otraPara(e.currentTarget.dataset.otra));
$('#fiPer').addEventListener('click',()=>{const p=byId(fichaId);close('#ovFicha');if(p)openPer(clave(p.nombre))});

/* ficha */
function telLink(t){const n=String(t||'').replace(/\D/g,'');return n?'tel:'+n:''}
function fillFicha(){
  const p=byId(fichaId);if(!p){close('#ovFicha');return}
  const i=info(p);
  $('#fiName').textContent=p.nombre;
  $('#fiSub').textContent=[p.empresa,p.telefono].filter(Boolean).join(' · ');
  $('#fiPol').innerHTML=p.poliza?esc(p.poliza):'<span class="miss" style="font-size:20px">Sin número de póliza</span>';
  $('#fiState').className='fstate '+i.cls;
  $('#fiState').textContent=!i.d?'Sin fecha de renovación':i.cls==='ok'&&viva(p)?`Renovación ${fShort(i.d)}`:`${i.txt} · ${viva(p)?'renovación':i.dias<0?'venció el':'vence el'} ${fShort(i.d)}`;
  const t=telLink(p.telefono);$('#fiTel').hidden=!t;if(t){$('#fiTel').href=t;$('#fiTel').textContent='Llamar '+p.telefono}
  $('#fiCopy').hidden=!p.poliza;
  const vv=viva(p);$('#fiRenew').hidden=$('#fiCal').hidden=!vv;$('#fiBaja').hidden=!vv;$('#fiReg').hidden=vv;$('#fiAlta').hidden=vv||!!(i.d&&i.dias>=0);$('#fiMsg').textContent=vv?'Enviar recordatorio':'Invitarlo a volver';
  const nP=dePersona(clave(p.nombre)).length;$('#fiPer').hidden=nP<2;$('#fiPer').textContent=`Ver sus ${nP} pólizas`;
  const cl=claseDe(p.tipo);
  const kv=[['Seguro',p.tipo],['Vigencia',i.d?`${fShort(parse(p.vigDesde)||new Date(i.d.getFullYear()-1,i.d.getMonth(),i.d.getDate()))} al ${fShort(i.d)}`:''],['Valor',valorOf(p)?money2(valorOf(p)):''],[cl==='auto'?'Auto':'Descripción',p.datos],...(DET[cl]||[]).map(([k,l])=>[l,k==='suma'&&num(p[k])?money2(num(p[k])):p[k]]),...(cl==='persona'?(p.personas||[]).map((x,k)=>[k?'':'Asegurados',x.nombre+(persTxt(x)?` (${persTxt(x)})`:'')]):[]),['Aseguradora',p.seguro],['Estatus',p.estatus],['Asesor',p.asesor],['Periodicidad',p.formaPago==='Contado'?'Anual (un solo pago)':perTxt(p)],['Contactado',p.contactado?fShort(parse(p.contactado)):''],['Comentarios',p.comentarios]].filter(x=>x[1]);
  $('#fiKv').innerHTML=kv.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
  const fs=p.archivos||[];
  $('#fiFiles').innerHTML=fs.length?fs.map(f=>`<li style="display:flex;gap:6px"><button class="ghost" style="flex:1;text-align:left;overflow-wrap:anywhere" data-fview="${esc(f.id)}">${esc(f.name)}</button><button class="ghost" data-fshare="${esc(f.id)}">Enviar</button></li>`).join(''):'<li class="note">Sin archivos. Súbelos desde "Editar datos".</li>';
  $('#fiCal').hidden=!i.d||!viva(p);if(i.d)$('#fiCal').href=calLink(p);
  /* pago */
  const y=pay(p);
  $('#fiPayChip').className='pc '+y.st;$('#fiPayChip').textContent=y.label;
  $('#fiBar').style.width=(y.st==='paid'?100:y.pct)+'%';
  $('#fiPaySum').textContent=y.plazos?`${formaDe(p)}: ${money2(Math.round(cuotaMonto(p)*100)/100)} cada pago. Van ${y.ok} de ${y.n}${y.saldo>0?' · Debe '+money2(Math.round(y.saldo*100)/100):''}.`
    :y.legacy?`Según tu Excel: pagada${y.valor?' ('+money2(y.valor)+')':''}. No tiene fecha registrada; registra el pago para dejarlo confirmado.`
    :y.st==='unk'?`Valor de la póliza: ${y.valor?money2(y.valor):'sin capturar'}. No hay registro de si ya pagó.`
    :y.valor?`Pagado ${money2(y.pagado)} de ${money2(y.valor)} (${Math.round(y.pct)}%)${y.saldo>0?' · Debe '+money2(y.saldo):''}`
    :`Pagado ${money2(y.pagado)}. Captura el valor de la póliza en "Editar datos" para ver el porcentaje.`;
  $('#fiCuotas').hidden=!y.plazos;
  $('#fiCuotas').innerHTML=y.plazos?cuotas(p).map(c=>`<li class="${c.toca&&c.cuenta?'':'dim'}"><span><b>${esc(mesTxt(c.key))}</b><br><span class="note" style="margin:0">${esc(fShort(c.d))}${!c.cuenta&&!c.pagado?' · anterior':''}</span></span><span class="tg"><button data-cu="${c.key}" data-q="pagos" aria-pressed="${c.pagado}">${c.pagado?'✓ Pagó':'Pagó'}</button><button data-cu="${c.key}" data-q="comisiones" aria-pressed="${!!c.com}">${c.com?'✓ Comisión':'Comisión'}</button></span></li>`).join(''):'';
  $('#fiPagos').hidden=$('#fiComs').hidden=$('#fiAddCom').hidden=!!y.plazos;
  $('#fiPagos').innerHTML=y.pagos.map((x,k)=>`<li><span><b>${money2(num(x.monto))}</b>${y.valor?` · ${Math.round(num(x.monto)/y.valor*100)}%`:''}<br><span class="note" style="margin:0">${esc(fShort(parse(x.fecha)))} · ${esc(x.metodo||'')}${x.nota?' · '+esc(x.nota):''}</span></span><button data-delpay="${k}" aria-label="Borrar pago">✕</button></li>`).join('');
  $('#fiAddPay').textContent=y.st==='paid'&&!y.legacy?'Registrar otro pago':'Registrar pago';
  /* comisión */
  const c=com(p);
  $('#fiComChip').className='pc '+(c.sin?'unk':c.dep?'paid':c.recibido>0?'part':'none');$('#fiComChip').textContent=c.label;
  $('#fiAddCom').textContent=c.dep?'Registrar otra comisión':'Ya me pagaron la comisión';$('#fiAddCom').className=c.dep?'ghost':'pri';
  $('#fiComSum').textContent=c.plazos?`${c.monto?money2(c.monto)+' cada pago'+(c.pct?' ('+c.pct+'%)':'')+'. ':''}Cobrado este periodo: ${money2(c.recibido)}${!c.monto&&c.recibido&&c.pct?' ('+c.pct+'%)':''}.${c.pend.length?' Falta: '+c.pend.map(x=>mesTxt(x.key)).join(', ')+'.':''}`
    :(c.monto?`Comisión ${money2(c.monto)}${c.pct?' ('+c.pct+'%)':''}`:c.recibido>0?`Te pagaron ${money2(c.recibido)}${c.pct?' ('+c.pct+'%)':''}`:'Sin monto de comisión capturado')+((c.monto||c.recibido)&&!valorOf(p)?'. Pon el valor de la póliza para sacar el porcentaje':'')+(c.neto?` · neta ${money2(c.neto)}`:'')+(c.legacy?'. Según tu Excel ya se cobró, sin fecha registrada.':'');
  $('#fiComs').innerHTML=c.deps.map((x,k)=>`<li><span><b>${num(x.monto)?money2(num(x.monto))+(sacaPct(num(x.monto),valorOf(p))?` · ${sacaPct(num(x.monto),valorOf(p))}%`:''):'Cobrada, sin monto'}</b><br><span class="note" style="margin:0">Depositada el ${esc(fShort(parse(x.fecha)))}${x.nota?' · '+esc(x.nota):''}</span></span><button data-delcom="${k}" aria-label="Borrar depósito">✕</button></li>`).join('');
  /* historial */
  const h=p.historial||[];$('#fiHistBox').hidden=!h.length;
  $('#fiHist').innerHTML=[...h].reverse().map(x=>`<li><span><b>Periodo que venció ${esc(x.periodo?fShort(parse(x.periodo)):'')}</b><br><span class="note" style="margin:0">${esc(x.estado)}${x.valor?' · '+money2(x.valor):''}${(x.pagos||[]).length?' · '+(x.pagos||[]).map(q=>money2(num(q.monto))+' el '+fShort(parse(q.fecha))).join(', '):''} · Comisión: ${esc(x.comEstado||'')}</span></span></li>`).join('');
}
$('#fiPagos').addEventListener('click',e=>{const b=e.target.closest('[data-delpay]');if(!b)return;const p=byId(fichaId),k=+b.dataset.delpay,x=pay(p).pagos[k];
  confirmBox('¿Borrar pago?',`Se borrará el pago de ${money2(num(x.monto))} del ${fShort(parse(x.fecha))}.`,'Sí, borrar',async()=>{const ps=pay(p).pagos.filter((_,j)=>j!==k);await save({...p,pagos:ps});toast('Pago borrado')})});
$('#fiComs').addEventListener('click',e=>{const b=e.target.closest('[data-delcom]');if(!b)return;const p=byId(fichaId),k=+b.dataset.delcom;
  confirmBox('¿Borrar depósito?','Se borrará este depósito de comisión.','Sí, borrar',async()=>{const cs=com(p).deps.filter((_,j)=>j!==k);await save({...p,comisiones:cs});toast('Depósito borrado')})});
$('#fiAddPay').addEventListener('click',()=>openPay(fichaId,'pago'));
$('#fiAddCom').addEventListener('click',()=>openPay(fichaId,'com'));

/* tocar "Pagó" o "Comisión" en un mes lo marca; tocarlo otra vez lo quita */
$('#fiCuotas').addEventListener('click',async e=>{
  const b=e.target.closest('[data-cu]');if(!b)return;const p=byId(fichaId),key=b.dataset.cu,q=b.dataset.q,c=cuotas(p).find(x=>x.key===key),quien=q==='pagos'?'el pago':'la comisión';
  const reg=q==='pagos'?c.pago:c.com;
  if(!reg&&q==='pagos'&&c.com){toast('Ya está pagado: cobraste la comisión de ese mes');return}
  if(reg){confirmBox(`¿Quitar ${quien}?`,`Se quitará ${quien} de ${mesTxt(key)} (${money2(num(reg.monto))}, registrado el ${fShort(parse(reg.fecha))}).`,'Sí, quitar',()=>quitarCuota(p.id,key,q));return}
  if(q==='comisiones')cobrar(p.id,key);else openPay(p.id,'pago',key);
});

/* registrar pago / comisión */
const FP=$('#fPay');let payId=null,payMode='pago',pagando=false;
function openPay(id,mode,cuota){
  const p=byId(id);if(!p)return;payId=id;payMode=mode;
  FP.reset();FP.elements.fecha.value=iso(today());
  const y=pay(p),c=com(p);
  const cs=cuotas(p),libres=cs.filter(x=>mode==='pago'?!x.pago:!x.com);
  $('#payCuL').hidden=!cs.length;
  FP.elements.cuota.innerHTML=libres.map(x=>`<option value="${x.key}">${esc(mesTxt(x.key))}</option>`).join('');
  if(cs.length){
    FP.elements.cuota.value=cuota||(libres.find(x=>x.cuenta)||libres[0]||{key:''}).key;
    const m=mode==='pago'?cuotaMonto(p):cuotaCom(p);if(m)FP.elements.monto.value=Math.round(m*100)/100;
  }
  $('#payTitle').textContent=mode==='pago'?'Registrar pago del cliente':'Registrar comisión cobrada';
  $('#paySub').textContent=`${p.nombre}${p.poliza?' · '+p.poliza:''}`;
  $('#payPctL').hidden=mode==='pago'&&(!baseP(p)||!!cs.length);$('#payPctT').textContent=mode==='pago'?'% del valor de la póliza':'Porcentaje (lo saca la app)';FP.elements.pct.readOnly=mode==='com';FP.elements.pct.placeholder=mode==='com'&&!baseP(p)?'Falta el valor de la póliza':'';$('#payMontoT').textContent=mode==='pago'?'Monto ($) *':'Cuánto te pagaron ($)';$('#payMetL').hidden=mode!=='pago';
  let qk=[];
  if(cs.length){/* en partes: el monto ya viene puesto */}
  else if(mode==='pago'){
    const real=('pagos' in p)?y.saldo:y.valor;
    if(y.valor){if(real>0)qk.push([`Todo lo que debe · ${money(real)}`,real]);qk.push(['50%',y.valor/2],['25%',y.valor/4])}
  }else{const falta=r2(Math.max(0,c.monto-(('comisiones' in p)?c.recibido:0)));if(falta)FP.elements.monto.value=falta}
  $('#payQk').innerHTML=qk.map(([l,v])=>`<button type="button" data-v="${v}">${esc(l)}</button>`).join('');
  $('#payQk').hidden=!qk.length;syncPct();
  open('#ovPay');
}
$('#payQk').addEventListener('click',e=>{const b=e.target.closest('[data-v]');if(!b)return;const v=Math.round(+b.dataset.v*100)/100;FP.elements.monto.value=v;syncPct()});
/* sobre qué se calcula el %: el valor de la póliza o, en la comisión por partes, lo de cada pago */
const baseP=p=>!p?0:payMode==='com'&&esPlazos(p)?cuotaMonto(p):valorOf(p);
function syncPct(){const v=baseP(byId(payId)),m=num(FP.elements.monto.value);FP.elements.pct.value=payMode==='com'?(sacaPct(m,v)?sacaPct(m,v)+'%':''):v&&m?Math.round(m/v*1000)/10:''}
FP.elements.monto.addEventListener('input',syncPct);
FP.elements.pct.addEventListener('input',()=>{if(payMode==='com')return;const v=baseP(byId(payId));if(v)FP.elements.monto.value=Math.round(v*num(FP.elements.pct.value))/100||''});
$('#paySave').addEventListener('click',async()=>{
  if(pagando)return;
  const m=num(FP.elements.monto.value);if(!FP.elements.fecha.value){falta(FP.elements.fecha,'Escribe la fecha');return}if(m<=0&&payMode==='pago'){falta(FP.elements.monto,'Escribe cuánto pagó');return}
  const p=byId(payId);if(!p)return;
  const reg={fecha:FP.elements.fecha.value,monto:m,nota:FP.elements.nota.value.trim()};
  if(esPlazos(p)){if(!FP.elements.cuota.value){toast('Ya están registrados todos los pagos de este periodo');return}reg.cuota=FP.elements.cuota.value}
  let n;
  if(payMode==='pago'){
    reg.metodo=FP.elements.metodo.value;
    n={...p,pagos:[...(('pagos' in p)?p.pagos:[]),reg]};
    if(pay(n).st==='paid'&&n.estatus==='Espera de pago')n.estatus='Vigente';
  }else{
    n={...p,comisiones:[...(('comisiones' in p)?p.comisiones:[]),reg]};
  }
  pagando=true;const bien=await save(n);pagando=false;
  if(bien){close('#ovPay');const y=pay(n);toast(payMode==='pago'?(y.st==='paid'&&!y.plazos?'Pago registrado: póliza pagada':`Pago registrado: ${y.label}`):'Comisión registrada')}
});
function openFicha(id){fichaId=id;fillFicha();open('#ovFicha')}
$('#fiMsg').addEventListener('click',()=>openMsg(fichaId));
$('#fiEdit').addEventListener('click',()=>{close('#ovFicha');openEdit(fichaId)});
$('#fiRenew').addEventListener('click',()=>renew(fichaId));
$('#fiBaja').addEventListener('click',()=>inactivar([fichaId]));$('#fiReg').addEventListener('click',()=>regresar([fichaId]));$('#fiAlta').addEventListener('click',()=>activar(fichaId));
$('#fiCopy').addEventListener('click',async()=>{const p=byId(fichaId);try{await navigator.clipboard.writeText(p.poliza);toast('Número de póliza copiado')}catch{toast('No se pudo copiar')}});

/* mensaje */
const TPL=[['ren','Renovación'],['pago','Pago pendiente'],['gracias','Gracias por tu pago'],['bien','Bienvenida'],['vuelve','Invitar a volver']];
let tpl='ren',msgQueue=[],urgIds=[];
function mensaje(p,t){
  t=t||tpl;
  const i=info(p),fecha=i.d?fLong(i.d):'próximamente';
  const que=(p.tipo||'').toLowerCase()==='auto'?`de tu auto${p.datos?' '+p.datos:''}`:`de ${p.tipo||'seguro'}${p.datos?' ('+p.datos+')':''}`;
  const num=p.poliza?`, número ${p.poliza},`:'';
  const aseg=p.seguro?` con ${p.seguro}`:'';
  const head=`Hola ${p.nombre}, ¿cómo estás? Te saluda ${firma||'tu asesora'}${firma?', tu asesora de seguros':' de seguros'}.`;
  const y=pay(p);
  if(t==='pago'&&y.plazos)return `${head}\n\nTe escribo para recordarte el pago ${formaDe(p).toLowerCase()} de tu póliza ${que}${aseg}${num}${cuotaMonto(p)?` por ${money2(Math.round((y.saldo||cuotaMonto(p))*100)/100)}`:''}. Es importante cubrirlo para que la póliza siga vigente.\n\n¿Me avisas cuando realices el pago para registrarlo? Gracias.`;
  if(t==='pago')return `${head}\n\nTe escribo para recordarte el pago de tu póliza ${que}${aseg}${num}${y.valor?` por ${money2(y.valor)}`:''}.${y.pagado>0&&y.saldo>0?` Ya tengo registrado tu pago de ${money2(y.pagado)}; quedan pendientes ${money2(y.saldo)}.`:''} Es importante cubrirlo para que la póliza siga vigente.\n\n¿Me avisas cuando realices el pago para registrarlo? Gracias.`;
  if(t==='vuelve')return `${head}\n\nHace tiempo llevé tu póliza ${que}${aseg}${i.d&&i.dias<0?`, que venció el ${fecha}`:''}. Me daría mucho gusto volver a ayudarte: puedo revisar las opciones y precios de este año para que estés protegido(a).\n\n¿Te gustaría que te mande una cotización sin compromiso?`;
  if(t==='gracias')return `${head}\n\nMuchas gracias, ya quedó registrado tu pago de la póliza ${que}${aseg}${num}${i.d?` con vigencia hasta el ${fecha}`:''}. Cualquier cosa que necesites, aquí estoy.`;
  if(t==='bien')return `${head}\n\nBienvenido(a), ya quedó lista tu póliza ${que}${aseg}${num}${i.d?` con vigencia hasta el ${fecha}`:''}. Guarda este número por si necesitas reportar un siniestro o cualquier aclaración. Yo te aviso antes de la renovación.`;
  if(i.cls==='ven')return `${head}\n\nTe escribo porque tu póliza ${que}${aseg}${num} venció el ${fecha}. Me gustaría ayudarte a renovarla lo antes posible para que no te quedes sin cobertura.\n\n¿Te parece si lo revisamos hoy? Quedo al pendiente.`;
  return `${head}\n\nTe recuerdo que tu póliza ${que}${aseg}${num} vence el ${fecha}. ¿Te parece si vamos preparando la renovación para que no te quedes sin cobertura ni un solo día?\n\nQuedo al pendiente para enviarte la cotización.`;
}
function waLink(tel,txt){let n=String(tel||'').replace(/\D/g,'');if(n.length===10)n='52'+n;return n?`https://wa.me/${n}?text=${encodeURIComponent(txt)}`:`https://wa.me/?text=${encodeURIComponent(txt)}`}
function openMsg(id,t){
  const p=byId(id);if(!p)return;msgId=id;
  const y=pay(p);tpl=t||(!viva(p)?'vuelve':info(p).cls==='urg'||info(p).cls==='ven'?'ren':['none','part'].includes(y.st)?'pago':'ren');
  $('#tplChips').hidden=$('#msgDone').hidden=false;
  $('#tplChips').innerHTML=TPL.map(([k,l])=>`<button data-tpl="${k}" aria-pressed="${tpl===k}">${l}</button>`).join('');
  $('#msgTxt').value=mensaje(p);upMsg();
  const qi=msgQueue.indexOf(id);
  $('#msgNext').hidden=!(qi>=0&&qi<msgQueue.length-1);
  $('#msgTitle').textContent=qi>=0?`Mensaje ${qi+1} de ${msgQueue.length}`:'Mensaje para el cliente';
  $('#msgTel').textContent=p.telefono?`Para ${p.nombre} · ${p.telefono}`:'Este cliente no tiene teléfono: WhatsApp te dejará elegir el contacto.';
  $('#msgDone').textContent=p.contactado?'Quitar marca de contactado':'Marcar como contactado';
  open('#ovMsg');
}
function upMsg(){const p=msgId&&byId(msgId);$('#msgWa').href=waLink(p?p.telefono:'',$('#msgTxt').value)}
/* mensaje para pedirle a un asesor sus comisiones pendientes */
function pedirComision(ase){
  const xs=porCobrar().filter(x=>x.p.asesor===ase);if(!xs.length)return;
  const t=xs.reduce((s,x)=>s+x.monto,0),sin=xs.some(x=>!x.monto);
  msgId=null;msgQueue=[];$('#tplChips').hidden=$('#msgDone').hidden=$('#msgNext').hidden=true;
  $('#msgTitle').textContent='Pedir comisiones';$('#msgTel').textContent=`Para ${ase}. WhatsApp te dejará elegir el contacto.`;
  $('#msgTxt').value=`Hola ${ase.includes('/')?ase:ase.split(' ')[0]}, ¿cómo estás?${firma?` Te saluda ${firma}.`:''}\n\nMe ayudas por favor con ${xs.length===1?'esta comisión pendiente':'estas comisiones pendientes'}:\n\n${xs.map(x=>`• ${x.p.nombre}${x.p.datos?' – '+x.p.datos:''}${x.p.poliza?', póliza '+x.p.poliza:''}${x.key?', '+mesTxt(x.key):''}${x.monto?': '+money2(x.monto):''}`).join('\n')}\n\n${sin||xs.length===1?'':`Total: ${money2(Math.round(t*100)/100)}\n\n`}¡Gracias!`;
  upMsg();open('#ovMsg');
}
$('#msgTxt').addEventListener('input',upMsg);
$('#tplChips').addEventListener('click',e=>{const b=e.target.closest('[data-tpl]');if(!b)return;openMsg(msgId,b.dataset.tpl)});
$('#msgNext').addEventListener('click',()=>{const qi=msgQueue.indexOf(msgId);if(qi>=0&&qi<msgQueue.length-1)openMsg(msgQueue[qi+1],'ren')});
$('#allUrg').addEventListener('click',()=>{msgQueue=[...urgIds];if(msgQueue.length)openMsg(msgQueue[0],'ren')});
document.querySelectorAll('#ovMsg [data-close]').forEach(b=>b.addEventListener('click',()=>{msgQueue=[]}));
$('#msgCopy').addEventListener('click',async()=>{try{await navigator.clipboard.writeText($('#msgTxt').value);toast('Mensaje copiado')}catch{$('#msgTxt').select();toast('Selecciona y copia el texto')}});
$('#msgWa').addEventListener('click',()=>{const p=byId(msgId);if(p&&!p.contactado)save({...p,contactado:iso(today())})});
$('#msgDone').addEventListener('click',async()=>{const p=byId(msgId);if(!p)return;await save({...p,contactado:p.contactado?'':iso(today())});const qi=msgQueue.indexOf(msgId);if(qi>=0&&qi<msgQueue.length-1)openMsg(msgQueue[qi+1],'ren');else{msgQueue=[];close('#ovMsg')}});

/* editar */
const F=$('#fEdit');
const FIELDS=['nombre','telefono','empresa','seguro','poliza','tipo','datos','renovacion','estatus','asesor','comentarios','formaPago','comDesde',...DETK];
const NUMF=['valor','comPct','comMonto','comNeto','cuotaMonto','cuotaCom'];
const numVals=p=>{const c=comOf(p);return{valor:valorOf(p),comPct:c.pct,comMonto:c.monto,comNeto:c.neto,cuotaMonto:nPagos(p)>1?r2(cuotaMonto(p)):0,cuotaCom:nPagos(p)>1?cuotaCom(p):0}};
const r2=n=>Math.round(n*100)/100;
function calLink(p){
  const d=parse(p.renovacion);if(!d)return '#';
  const a=new Date(d);a.setDate(a.getDate()-ALERTA);
  const s=`${a.getFullYear()}${pad(a.getMonth()+1)}${pad(a.getDate())}`;
  const t=`Renovar póliza: ${p.nombre}${p.datos?' – '+p.datos:''}`;
  const det=`Vence el ${fLong(d)}.\nPóliza: ${p.poliza||'sin número'} (${p.seguro||''})\nTel: ${p.telefono||''}`;
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(t)}&dates=${s}T100000/${s}T103000&details=${encodeURIComponent(det)}`;
}
function drawFiles(){
  $('#fileList').innerHTML=editFiles.map((f,k)=>`<li><span style="overflow-wrap:anywhere;font-weight:600">${esc(f.name)}</span><button type="button" data-k="${k}">Quitar</button></li>`).join('')||'<li class="note">Sin archivos todavía.</li>';
}
function openEdit(id){
  editId=id;const p=id?byId(id):{estatus:'Vigente',tipo:'Auto'};
  F.reset();FIELDS.forEach(k=>{if(F.elements[k])F.elements[k].value=p[k]??''});
  const nv=numVals(p);NUMF.forEach(k=>F.elements[k].value=nv[k]?nv[k]:'');
  F.elements.formaPago.value=FORMAS[p.formaPago]?p.formaPago:'';verPlazos();dibPers(p.personas||[]);verClase();$('#autoRef').textContent='';
  F.querySelectorAll('.auto').forEach(x=>x.classList.remove('auto'));$('#autoMsg').textContent='';autoPend=null;
  editFiles=[...(p.archivos||[])];drawFiles();
  $('#edTitle').textContent=id?'Editar póliza':'Nueva póliza';
  $('#edExtra').hidden=!id;nuevos=[];renueva=false;$('#repMsg').hidden=true;verCom();
  $('#masDatos').open=!!(p.empresa||p.comentarios||num(p.comNeto)||(p.estatus&&p.estatus!=='Vigente'));
  open('#ovEdit');$('#ovEdit .sheet').scrollTop=0;ponFoto();
}
/* "¿ya te pagaron la comisión?" solo cuando es un solo pago y no se ha registrado */
function verCom(){const p=editId?byId(editId):null;$('#comPagL').hidden=nF()>1||!!(p&&com(p).dep&&!renueva)}
/* lo que se está capturando se guarda como borrador: si Android cierra la app o se sale por error, no se pierde */
let renueva=false,foto='',nuevos=[],borT=0,guardando=false;
const captura=()=>({v:Object.fromEntries([...F.elements].filter(x=>x.name).map(x=>[x.name,x.value])),per:leePers(),arch:editFiles.map(f=>({id:f.id,name:f.name}))});
const ponFoto=()=>{foto=JSON.stringify(captura())};
const sucio=()=>$('#ovEdit').classList.contains('on')&&JSON.stringify(captura())!==foto;
function borrador(){clearTimeout(borT);borT=setTimeout(()=>{if(sucio())DB.put('config',{id:editId,nuevos,renueva,...captura()},'borrador').catch(()=>{})},300)}
const quitaBorrador=()=>{clearTimeout(borT);return DB.del('config','borrador').catch(()=>{})};
function descartar(){for(const f of nuevos)DB.del('archivos',f).catch(()=>{});nuevos=[];quitaBorrador();close('#ovEdit')}
function preguntaGuardar(luego){confirmBox('¿Guardar los cambios?','Tienes datos sin guardar en esta póliza.','Guardar',()=>guardaPoliza(),['Salir sin guardar',luego])}
async function recuperaBorrador(){
  const b=await DB.get('config','borrador').catch(()=>null);if(!b||!b.v)return;
  if(b.id&&!byId(b.id)){quitaBorrador();return}
  openEdit(b.id||null);for(const k in b.v)if(F.elements[k])F.elements[k].value=b.v[k];
  editFiles=b.arch||[];nuevos=b.nuevos||[];renueva=!!b.renueva;drawFiles();dibPers(b.per||[]);verPlazos();verClase();verCom();avisaRep();
  $('#autoMsg').innerHTML='<b>Recuperé lo que estabas capturando.</b> Toca Guardar para que quede.';
}
F.addEventListener('input',borrador);F.addEventListener('input',e=>{if(e.target.name==='poliza')avisaRep()});F.addEventListener('change',borrador);
F.elements.nombre.addEventListener('change',()=>{if(editId)return;const m=P.find(p=>clave(p.nombre)===clave(F.elements.nombre.value)&&p.telefono)||P.find(p=>clave(p.nombre)===clave(F.elements.nombre.value));if(m){['telefono','empresa'].forEach(k=>{if(!F.elements[k].value)F.elements[k].value=m[k]||''})}});
/* total del año <-> lo de cada pago: el último que escribes manda */
const E=F.elements,nF=()=>FORMAS[E.formaPago.value]||1;
const autoPct=()=>{E.comPct.value=sacaPct(num(E.comMonto.value),num(E.valor.value))||''};
const aCuotas=()=>{const n=nF();if(n>1){const v=num(E.valor.value),c=num(E.comMonto.value);if(v)E.cuotaMonto.value=r2(v/n);if(c)E.cuotaCom.value=r2(c/n)}};
for(const k of ['valor','comMonto'])E[k].addEventListener('input',()=>{autoPct();aCuotas()});
E.cuotaMonto.addEventListener('input',()=>{E.valor.value=r2(num(E.cuotaMonto.value)*nF())||'';autoPct()});
E.cuotaCom.addEventListener('input',()=>{E.comMonto.value=r2(num(E.cuotaCom.value)*nF())||'';autoPct()});
function verPlazos(){
  const n=nF();$('#plazosBox').hidden=n<2;if(n<2)return;
  const u=E.formaPago.value==='Mensual'?'mes':'pago';$('#cuMontoT').textContent=`Pago de cada ${u} ($)`;$('#cuComT').textContent=`Comisión de cada ${u} ($)`;
  if(!E.comDesde.value){const v=parse(E.vigDesde.value),mes=iso(today()).slice(0,8)+'01';E.comDesde.value=v&&(today()-v)/864e5<=60&&E.vigDesde.value<mes?E.vigDesde.value:mes}
}
E.formaPago.addEventListener('change',()=>{verPlazos();aCuotas();verCom()});
$('#fileList').addEventListener('click',e=>{const b=e.target.closest('button[data-k]');if(b){editFiles.splice(+b.dataset.k,1);drawFiles();borrador()}});
$('#fileIn').addEventListener('change',async e=>{
  for(const f of e.target.files){
    try{await guardaArchivo(f);toast('Archivo agregado — recuerda Guardar')}
    catch(err){toast('No se pudo guardar el archivo')}
  }
  e.target.value='';
});
async function guardaArchivo(f){const id='f'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);await DB.put('archivos',{id,name:f.name,type:f.type||'application/octet-stream',blob:f});editFiles.push({id,name:f.name});nuevos.push(id);drawFiles();borrador()}
/* avisa qué falta y lleva al dato (en la app de Android el aviso del navegador no siempre se ve) */
function falta(el,t){toast(t);el.scrollIntoView({block:'center'});el.focus()}
async function guardaPoliza(seguro){
  if(guardando)return;
  const el=F.elements;
  if(!el.nombre.value.trim()){falta(el.nombre,'Escribe el nombre del cliente');return}
  const mala=[...F.querySelectorAll('input[type=date]')].find(x=>x.validity.badInput);if(mala){falta(mala,'Esta fecha está incompleta');return}
  const ya=editId&&byId(editId),dt=Object.fromEntries(['nombre','poliza','tipo','datos','serie','placas','renovacion','vigDesde'].map(k=>[k,el[k].value.trim()]));
  if(seguro!==true&&!renueva){
    if(ya&&parse(ya.renovacion)&&parse(dt.renovacion)&&(parse(dt.renovacion)-parse(ya.renovacion))/DIA>=200){
      confirmBox('¿Ya renovó?',`Cambiaste el vencimiento del ${fShort(parse(ya.renovacion))} al ${fShort(parse(dt.renovacion))}. Si renovó, los pagos y la comisión de antes pasan a "Años anteriores" y se empieza de nuevo.`,'Sí, ya renovó',()=>{renueva=true;guardaPoliza(true)},['Solo corregí la fecha',()=>guardaPoliza(true)]);return}
    const ant=!ya&&anteriorDe(dt,null);
    if(ant){confirmBox('¿Es la renovación?',`${ant.nombre} ya tiene ${ant.poliza?`la póliza ${ant.poliza}`:'esta póliza'}${ant.datos?' ('+ant.datos+')':''}, con vencimiento el ${fShort(parse(ant.renovacion))}. Si es su renovación, se actualiza y deja de salir vencida.`,'Sí, es su renovación',()=>{aRenovar(ant);guardaPoliza(true)},['No, es otra póliza',()=>guardaPoliza(true)]);return}
  }
  const q=seguro===true||renueva||(ya&&polN(ya.poliza)===polN(el.poliza.value))?null:buscaRep(dt,editId);
  if(q){const ver=()=>{descartar();openFicha(q.id)};confirmBox('Esta póliza ya está registrada',`${q.poliza?`El número ${q.poliza}`:'Una igual, sin número,'} ya está con ${q.nombre}${q.datos?' ('+q.datos+')':''}. Si es la misma, no la guardes otra vez.`,'Ver la que ya está',ver,['Guardar de todos modos',()=>guardaPoliza(true)]);return}
  guardando=true;$('#edSave').disabled=true;
  try{
    if(!el.renovacion.value&&el.vigDesde.value){const d=parse(el.vigDesde.value);d.setFullYear(d.getFullYear()+1);el.renovacion.value=iso(d)}
    const id=editId,base=id?byId(id)||{}:{contactado:''};
    const n={...base,id:id||('p'+Date.now().toString(36)+Math.random().toString(36).slice(2,5)),archivos:editFiles};
    FIELDS.forEach(k=>n[k]=(el[k].value||'').trim());
    NUMF.forEach(k=>n[k]=num(el[k].value));
    n.nombre=n.nombre.replace(/\s+/g,' ');
    n.personas=leePers().filter(x=>x.nombre);
    if(!(FORMAS[n.formaPago]>1)){n.cuotaMonto=n.cuotaCom=0;n.comDesde=''}
    if(!id){n.pagos=[];n.comisiones=[]}
    if(renueva&&id){
      if(Object.keys(SIN_COM).every(k=>num(el[k].value)===num(numVals(base)[k])))Object.assign(n,SIN_COM);
      n.historial=cierraPeriodo(base);n.pagos=[];n.comisiones=[];n.contactado='';n.noRep=false;
      n.estatus='Espera de pago';if(FORMAS[n.formaPago]>1)n.comDesde=n.vigDesde&&n.vigDesde>=base.renovacion?n.vigDesde:base.renovacion||n.vigDesde;
      if(n.vigDesde&&n.vigDesde===base.vigDesde)n.vigDesde=base.renovacion;
    }
    if(!$('#comPagL').hidden&&el.comPag.value==='si')n.comisiones=[...(n.comisiones||[]),{fecha:iso(today()),monto:Math.max(0,r2(comOf(n).monto-(base.nombre&&!renueva?com(base).recibido:0))),nota:''}];
    const before=(base.archivos||[]).map(f=>f.id);
    if(!(await save(n)))return;
    for(const fid of new Set([...before,...nuevos]))if(!editFiles.some(f=>f.id===fid))DB.del('archivos',fid).catch(()=>{});
    nuevos=[];await quitaBorrador();close('#ovEdit');
    // el teléfono es de la persona: se pone igual en sus otras pólizas
    const viejo=clave(base.nombre||n.nombre),otras=P.filter(x=>x.id!==n.id&&clave(x.nombre)===viejo);
    const telA=JSON.parse(foto).v.telefono.trim();if(n.telefono&&n.telefono!==base.telefono)for(const x of otras)if(!x.telefono||x.telefono===telA)await save({...x,telefono:n.telefono});
    toast(!n.renovacion?'Guardada sin fecha de vencimiento: no podré avisarte':renueva&&id?'Renovada: vence el '+fShort(parse(n.renovacion)):id?'Cambios guardados':'Póliza agregada');renueva=false;openFicha(n.id);
    if(id&&base.nombre&&n.nombre!==base.nombre&&otras.length){
      if(perK===viejo)close('#ovPer');
      confirmBox('¿Cambiar el nombre en todas?',`${base.nombre} tiene ${otras.length} póliza${otras.length===1?'':'s'} más. ¿También les pongo "${n.nombre}"?`,'Sí, en todas',async()=>{for(const x of otras){const y=byId(x.id);if(y)await save({...y,nombre:n.nombre})}toast('Nombre cambiado en todas')});
    }
  }finally{guardando=false;$('#edSave').disabled=false}
}
$('#edSave').addEventListener('click',()=>guardaPoliza());
$('#edDel').addEventListener('click',()=>{const p=byId(editId);confirmBox('¿Eliminar póliza?',`Se borrará la póliza ${p.poliza||'sin número'} de ${p.nombre}, con sus pagos. No se puede deshacer.`,'Sí, eliminar',async()=>{try{await removePoliza(editId);descartar();toast('Póliza eliminada')}catch{toast('No se pudo eliminar')}})});
$('#nueva').addEventListener('click',()=>openEdit(null));
$('#edDup').addEventListener('click',()=>{const id=editId,va=()=>{descartar();otraPara(id)};sucio()?preguntaGuardar(va):va()});
$('#fiOtra').addEventListener('click',()=>{close('#ovFicha');otraPara(fichaId)});
/* póliza nueva para un cliente que ya está: solo falta subir el archivo o llenar lo de la póliza */
function otraPara(id){
  const p=byId(id);if(!p)return;const tel=p.telefono||P.find(x=>norm(x.nombre)===norm(p.nombre)&&x.telefono)?.telefono||'';
  close('#ovEdit');openEdit(null);F.elements.nombre.value=p.nombre;F.elements.telefono.value=tel;F.elements.empresa.value=p.empresa||'';
  $('#edTitle').textContent='Otra póliza de '+p.nombre;$('#autoRef').textContent='Se guardará junto con sus otras pólizas.';ponFoto();
}
/* muestra solo los datos que tocan: auto, inmueble o personas aseguradas */
function verClase(){
  const c=claseDe(F.elements.tipo.value);
  document.querySelectorAll('#fEdit [data-cl]').forEach(el=>el.hidden=!el.dataset.cl.split(' ').includes(c));
  $('#datosT').textContent=c==='auto'?'Auto (marca y modelo)':'Descripción';
}
F.elements.tipo.addEventListener('input',verClase);
F.elements.vigDesde.addEventListener('change',e=>{const d=parse(e.target.value);if(d&&!F.elements.renovacion.value){d.setFullYear(d.getFullYear()+1);F.elements.renovacion.value=iso(d)}});
function dibPers(l){
  $('#persList').innerHTML=l.map(x=>`<div class="pers"><div class="pn"><input data-p="nombre" aria-label="Nombre del asegurado" placeholder="Nombre completo" value="${esc(x.nombre)}"><button type="button" data-delp aria-label="Quitar asegurado">✕</button></div><label>Fecha de nacimiento<input data-p="nac" type="date" value="${esc(x.nac)}"></label><label>Parentesco<input data-p="par" data-lista="dlPar" role="combobox" aria-expanded="false" value="${esc(x.par)}"></label></div>`).join('');
}
const leePers=()=>[...document.querySelectorAll('#persList .pers')].map(d=>Object.fromEntries([...d.querySelectorAll('[data-p]')].map(i=>[i.dataset.p,i.value.trim()])));
$('#persAdd').addEventListener('click',()=>{const l=leePers();dibPers([...l,{nombre:l.length?'':F.elements.nombre.value.trim(),nac:'',par:l.length?'':'Titular'}]);borrador()});
$('#persList').addEventListener('click',e=>{const b=e.target.closest('[data-delp]');if(b){b.closest('.pers').remove();borrador()}});

/* firma */
$('#firma').addEventListener('change',async e=>{firma=e.target.value.trim();await setCfg({firma});toast('Firma guardada')});
$('#diasAl').addEventListener('change',async e=>{const v=Math.max(1,Math.min(60,parseInt(e.target.value)||10));e.target.value=v;ALERTA=v;await setCfg({alerta:v});render();toast(`Te avisará ${v} días antes`)});

/* comisiones de meses que vienen, para programar avisos */
function cobrosFuturos(){
  const hoy=iso(today()),out=[];
  for(const p of P)if(viva(p)&&!com(p).sin)for(const c of cuotas(p))if(c.fecha>hoy&&c.cuenta&&!c.com)out.push({p,key:c.key,fecha:c.fecha,titulo:`Cobrar comisión: ${p.nombre}${p.datos?' – '+p.datos:''}`,cuerpo:`${mesTxt(c.key)}${cuotaCom(p)?' · '+money2(cuotaCom(p)):''}${p.asesor?' · '+p.asesor:''}${p.poliza?' · Póliza '+p.poliza:''}`});
  return out;
}
/* calendario */
function icsText(){
  const e=s=>String(s||'').replace(/\\/g,'\\\\').replace(/[,;]/g,m=>'\\'+m).replace(/\n/g,'\\n');
  const t=today(),L=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Cartera de polizas//ES','CALSCALE:GREGORIAN'];let c=0;
  for(const p of P){
    const d=parse(p.renovacion);if(!d||!viva(p))continue;
    const a=new Date(d);a.setDate(a.getDate()-ALERTA);if(a<t)continue;
    const s=`${a.getFullYear()}${pad(a.getMonth()+1)}${pad(a.getDate())}`;c++;
    L.push('BEGIN:VEVENT',`UID:${p.id}-${p.renovacion}@cartera`,`DTSTAMP:${iso(t).replace(/-/g,'')}T000000Z`,`DTSTART:${s}T100000`,`DTEND:${s}T103000`,
      `SUMMARY:${e('Renovar póliza: '+p.nombre+(p.datos?' – '+p.datos:''))}`,
      `DESCRIPTION:${e(`Vence el ${fLong(d)}.\nPóliza: ${p.poliza||'sin número'} (${p.seguro||''})\nTel: ${p.telefono||''}`)}`,
      'BEGIN:VALARM','ACTION:DISPLAY',`DESCRIPTION:${e('Renovar póliza de '+p.nombre)}`,'TRIGGER:PT0M','END:VALARM','END:VEVENT');
  }
  for(const x of cobrosFuturos()){const s=x.fecha.replace(/-/g,'');c++;
    L.push('BEGIN:VEVENT',`UID:${x.p.id}-com-${x.key}@cartera`,`DTSTAMP:${iso(t).replace(/-/g,'')}T000000Z`,`DTSTART:${s}T100000`,`DTEND:${s}T103000`,`SUMMARY:${e(x.titulo)}`,`DESCRIPTION:${e(x.cuerpo)}`,'BEGIN:VALARM','ACTION:DISPLAY',`DESCRIPTION:${e(x.titulo)}`,'TRIGGER:PT0M','END:VALARM','END:VEVENT');
  }
  L.push('END:VCALENDAR');return{txt:L.join('\r\n'),c};
}
$('#ics').addEventListener('click',async()=>{
  const {txt,c}=icsText();
  if(!c){$('#icsMsg').textContent='No hay renovaciones futuras para agendar.';return}
  const file=new File([txt],'alertas-renovacion.ics',{type:'text/calendar'});
  if(!(await shareFile(file,'Alertas de renovación')))downloadBlob(file,file.name);
  $('#icsMsg').textContent=`${c} recordatorios listos. Abre el archivo y elige Google Calendar o Calendario para agregarlos.`;
});


/* ===== Almacenamiento en el teléfono (IndexedDB) ===== */
const DB={
  db:null,
  open(){return new Promise((res,rej)=>{const r=indexedDB.open('cartera',1);r.onupgradeneeded=()=>{const d=r.result;d.createObjectStore('polizas',{keyPath:'id'});d.createObjectStore('archivos',{keyPath:'id'});d.createObjectStore('config')};r.onsuccess=()=>{this.db=r.result;res()};r.onerror=()=>rej(r.error)})},
  st(s,m='readonly'){return this.db.transaction(s,m).objectStore(s)},
  rq(r){return new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})},
  all(s){return this.rq(this.st(s).getAll())},
  get(s,k){return this.rq(this.st(s).get(k))},
  put(s,v,k){const o=this.st(s,'readwrite');return this.rq(k===undefined?o.put(v):o.put(v,k))},
  del(s,k){return this.rq(this.st(s,'readwrite').delete(k))},
  clear(s){return this.rq(this.st(s,'readwrite').clear())},
  putMany(s,arr){return new Promise((res,rej)=>{const t=this.db.transaction(s,'readwrite');const o=t.objectStore(s);arr.forEach(v=>o.put(v));t.oncomplete=()=>res();t.onerror=()=>rej(t.error)})}
};
let setCfg=async patch=>{cfg={...cfg,...patch};await DB.put('config',cfg,'app')};
let persistAsked=false;
function askPersist(){if(persistAsked)return;persistAsked=true;try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch{}}

/* ===== App de Android ===== */
const APP=window.AndroidApp||null;
const IS_ANDROID=/android/i.test(navigator.userAgent);
const APK_URL='https://github.com/MATICHssj/cartera-polizas/releases/latest/download/cartera-polizas.apk';
const rawB64=blob=>toB64(blob).then(d=>d.slice(d.indexOf(',')+1));
window.appBack=()=>{const t=[...document.querySelectorAll('.ov.on')].pop();if(t){cierra(t);return true}if(!$('#v-avisos').hidden)return false;go('avisos');return true};

/* ===== Descargar / compartir archivos ===== */
function downloadBlob(blob,name){
  if(APP){rawB64(blob).then(b=>{const r=APP.saveFile(name,blob.type||'application/octet-stream',b,false);if(String(r).startsWith('error'))toast('No se pudo guardar: '+r)});return}
  const url=URL.createObjectURL(blob);const a=document.createElement('a');
  a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
async function shareFile(file,title){
  if(APP){const r=APP.saveFile(file.name,file.type||'application/octet-stream',await rawB64(file),true);if(String(r).startsWith('error')){toast('No se pudo guardar: '+r);return true}return true}
  try{
    if(navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file],title});return true}
  }catch(e){if(e&&e.name==='AbortError')return true}
  return false;
}
const stamp=()=>iso(today());

/* archivos de la póliza: ver y enviar */
document.addEventListener('click',async e=>{
  const v=e.target.closest('[data-fview]'),sh=e.target.closest('[data-fshare]');
  if(!v&&!sh)return;
  const id=(v||sh).dataset[v?'fview':'fshare'];
  let f=await DB.get('archivos',id).catch(()=>null);
  if(!f&&S){toast('Bajando el archivo de tu cuenta…');f=await bajaArchivo(id).catch(()=>null);if(!f){toast('No se pudo bajar. Revisa tu internet; si se subió desde otro dispositivo, ábrelo ahí para que termine de subir.');return}}
  if(!f){toast('No se encontró el archivo en este teléfono');return}
  const file=new File([f.blob],f.name,{type:f.type||f.blob.type});
  if(sh){if(!(await shareFile(file,f.name))){downloadBlob(file,f.name);toast('Se descargó el archivo')}return}
  if(APP){APP.openFile(file.name,file.type||'application/octet-stream',await rawB64(file));return}
  const url=URL.createObjectURL(file);
  const w=window.open(url,'_blank');if(!w)downloadBlob(file,f.name);
  setTimeout(()=>URL.revokeObjectURL(url),120000);
});

/* ===== Respaldo completo (.json) ===== */
const toB64=blob=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=()=>rej(r.error);r.readAsDataURL(blob)});
async function makeBackup(){
  if(S)for(const p of P)for(const f of p.archivos||[])if(!(await DB.get('archivos',f.id)))await bajaArchivo(f.id).catch(()=>{});
  const arch=await DB.all('archivos');
  const archivos=[];for(const a of arch)archivos.push({id:a.id,name:a.name,type:a.type,data:await toB64(a.blob)});
  const {ultimoAviso,comAvisos,...conf}=cfg;
  const data={app:'cartera-polizas',version:1,exportado:new Date().toISOString(),config:conf,polizas:P,archivos};
  return new File([JSON.stringify(data)],`respaldo-polizas-${stamp()}.json`,{type:'application/json'});
}
$('#bakShare').addEventListener('click',async()=>{
  toast('Preparando respaldo…');
  const f=await makeBackup();
  const ok=await shareFile(f,'Respaldo de pólizas');
  if(!ok)downloadBlob(f,f.name);
  await setCfg({ultimoRespaldo:stamp()});render();toast(ok?'Respaldo listo':'Respaldo descargado');
});
$('#bakDown').addEventListener('click',async()=>{
  const f=await makeBackup();downloadBlob(f,f.name);await setCfg({ultimoRespaldo:stamp()});render();toast('Respaldo descargado');
});
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-act]');if(!b)return;
  const a=b.dataset.act;
  if(a==='cuenta'){go('ajustes');(S&&S.token?$('#ctaSync'):$('#ctaGo')).focus()}
  if(a==='import')openImport();else if(a==='nueva')openEdit(null);else if(a==='restore')$('#restFile').click();
});
$('#restFile').addEventListener('change',async e=>{const f=e.target.files[0];e.target.value='';if(f)restoreFrom(f)});
async function restoreFrom(file){
  let data;
  try{data=JSON.parse(await file.text())}catch{toast('Ese archivo no es un respaldo válido');return}
  if(!data||data.app!=='cartera-polizas'||!Array.isArray(data.polizas)){toast('Ese archivo no es un respaldo de esta app');return}
  confirmBox('¿Restaurar respaldo?',`El respaldo tiene ${data.polizas.length} pólizas (del ${new Date(data.exportado).toLocaleDateString('es-MX')}). Se reemplazará todo lo que hay ahora ${S?'en tu cuenta':'en este dispositivo'}.`,'Sí, restaurar',async()=>{
    await DB.clear('polizas');await DB.clear('archivos');
    const files=[];for(const a of data.archivos||[]){try{const blob=await (await fetch(a.data)).blob();files.push({id:a.id,name:a.name,type:a.type,blob})}catch{}}
    if(files.length)await DB.putMany('archivos',files);
    await DB.putMany('polizas',data.polizas);
    await setCfg({...(data.config||{}),ultimoRespaldo:stamp()});
    applyCfg();P=await DB.all('polizas');render();close('#ovImp');go('avisos');toast('Respaldo restaurado: '+P.length+' pólizas');
  });
}

/* ===== Importar Excel / CSV ===== */
const HMAP=[
  ['nombre',['nombre','cliente','asegurado','nombre del cliente','contratante','nombre completo']],
  ['telefono',['telefono','tel','celular','cel','whatsapp','movil','telefono celular']],
  ['empresa',['empresa','razon social']],
  ['seguro',['seguro','aseguradora','compania','cia','compania de seguros']],
  ['poliza',['poliza','no poliza','no de poliza','numero de poliza','num poliza','n poliza','# poliza','folio']],
  ['tipo',['tipo','ramo','tipo de seguro','producto']],
  ['datos',['datos','auto','vehiculo','descripcion','auto / descripcion','auto descripcion','unidad','modelo','bien asegurado']],
  ['estatus',['estatus','status']],
  ['renovacion',['renovacion','vencimiento','fecha de renovacion','fin de vigencia','vigencia','fecha de vencimiento','fecha vencimiento','vence']],
  ['asesor',['asesor','agente','vendedor']],
  ['pagoComision',['pago comision','pago de comision']],
  ['valor',['monto poliza','monto','prima','valor','valor de la poliza','prima total','costo','monto de la poliza']],
  ['comMonto',['comision','monto comision','comision ($)']],
  ['comPct',['%','% comision','% de comision','porcentaje comision']],
  ['comNeto',['comision neta','neto','comision neta ($)']],
  ['comDep',['comision depositada']],
  ['estadoPago',['estado de pago','pagada','pago del cliente']],
  ['vigDesde',['inicio de vigencia','vigencia desde','desde']],
  ['anio',['ano del auto','ano']],
  ['serie',['no de serie','numero de serie','serie','niv']],
  ['motor',['no de motor','motor']],
  ['placas',['placas','placa']],
  ['uso',['uso']],
  ['direccion',['direccion del inmueble','ubicacion del riesgo']],
  ['construccion',['tipo de inmueble']],
  ['suma',['suma asegurada']],
  ['deducible',['deducible']],
  ['coaseguro',['coaseguro']],
  ['beneficiarios',['beneficiarios','beneficiario']],
  ['personas',['personas aseguradas','asegurados']],
  ['formaPago',['forma de pago','forma pago','periodicidad','frecuencia de pago']],
  ['cuotaMonto',['pago de cada periodo']],
  ['cuotaCom',['comision de cada periodo']],
  ['comentarios',['comentarios','notas','observaciones','nota','comentario']]
];
const LABEL={nombre:'Nombre',telefono:'Teléfono',empresa:'Empresa',seguro:'Aseguradora',poliza:'Póliza',tipo:'Tipo',datos:'Auto / descripción',estatus:'Estatus',renovacion:'Renovación',asesor:'Asesor',pagoComision:'Pago comisión',valor:'Valor',comMonto:'Comisión',comPct:'% comisión',comNeto:'Comisión neta',comDep:'Comisión depositada',estadoPago:'Estado de pago',formaPago:'Periodicidad',vigDesde:'Inicio de vigencia',anio:'Año',serie:'Serie',motor:'Motor',placas:'Placas',uso:'Uso',direccion:'Dirección',construccion:'Tipo de inmueble',suma:'Suma asegurada',deducible:'Deducible',coaseguro:'Coaseguro',beneficiarios:'Beneficiarios',personas:'Personas aseguradas',cuotaMonto:'Pago de cada periodo',cuotaCom:'Comisión de cada periodo',comentarios:'Comentarios'};
const hnorm=h=>norm(h).replace(/[.:]/g,'').replace(/\s+/g,' ').trim();
function mapHeader(h){
  const n=hnorm(h);if(!n)return null;
  for(const [f,al] of HMAP)if(al.includes(n))return f;
  if(/^\$[\d,.\s]+$/.test(String(h).trim()))return 'comNeto';
  return null;
}
const MES={ene:1,jan:1,feb:2,mar:3,abr:4,apr:4,may:5,jun:6,jul:7,ago:8,aug:8,sep:9,sept:9,set:9,oct:10,nov:11,dic:12,dec:12};
function toISODate(v,mdy){
  if(v===null||v===undefined||v==='')return '';
  if(v instanceof Date&&!isNaN(v))return iso(v);
  if(typeof v==='number'&&v>20000&&v<80000&&window.XLSX){const d=XLSX.SSF.parse_date_code(v);return `${d.y}-${pad(d.m)}-${pad(d.d)}`}
  const s=String(v).trim().replace(/[T\s]+\d{1,2}:\d{2}(:\d{2})?(\.\d+)?\s*([ap]\.?\s?m\.?|z)?$/i,'');let m;
  if(m=s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  if(m=s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/)){let y=+m[3],d=+m[1],mo=+m[2];if(y<100)y+=2000;if((mdy&&mo<=31&&d<=12)||(mo>12&&d<=12))[d,mo]=[mo,d];return mo>=1&&mo<=12&&d>=1&&d<=31?`${y}-${pad(mo)}-${pad(d)}`:''}
  if(m=norm(s).match(/^(\d{1,2})[\s\-\/.]*(?:de\s+)?([a-z]{3,4})[a-z]*[\s\-\/.]*(?:de\s+)?(\d{2,4})$/)){const mo=MES[m[2]]||MES[m[2].slice(0,3)];if(mo){let y=+m[3];if(y<100)y+=2000;return `${y}-${pad(mo)}-${pad(+m[1])}`}}
  return fechasEn(s)[0]?.f||'';
}
let impRows=[],impCols=[];
function openImport(){
  $('#impFile').value='';$('#impPrev').innerHTML='';$('#impActs').hidden=true;impRows=[];
  open('#ovImp');
}
$('#impFile').addEventListener('change',async e=>{
  const f=e.target.files[0];if(!f)return;
  if(/\.json$/i.test(f.name)){close('#ovImp');restoreFrom(f);return}
  let rows;
  if(/\.pdf$/i.test(f.name)||f.type==='application/pdf'){
    $('#impPrev').innerHTML='<p class="note">Leyendo el PDF…</p>';
    try{rows=await pdfRows(f)}catch(err){
      /* no es una lista: quizá es la póliza de un cliente */
      const una=err&&err.lines&&leerPoliza(err.lines).o;if(una&&una.poliza&&(una.nombre||una.renovacion)){close('#ovImp');openEdit(null);autoLlenar(f);return}
      $('#impPrev').innerHTML='<p class="note">No se pudo leer el PDF. '+esc(err&&err.message||'')+'</p>';return}
    if(!rows.length){$('#impPrev').innerHTML='<p class="note">Este PDF no tiene texto que se pueda leer (parece una imagen escaneada). Si tienes la cartera en Excel, impórtala desde ahí; si no, agrega los clientes con "+ Nueva".</p>';return}
  }else{
  if(!window.XLSX){toast('Cargando lector de Excel, intenta de nuevo');return}
  try{
    const buf=await f.arrayBuffer();let wb;
    if(/\.(csv|txt)$/i.test(f.name)||/csv|text/.test(f.type)){
      let txt;try{txt=new TextDecoder('utf-8',{fatal:true}).decode(buf)}catch{txt=new TextDecoder('windows-1252').decode(buf)}
      wb=XLSX.read(txt.replace(/^\uFEFF/,''),{type:'string',raw:true,cellDates:false});
    }else wb=XLSX.read(buf,{type:'array',cellDates:false});
    const ws=wb.Sheets[wb.SheetNames[0]];
    rows=XLSX.utils.sheet_to_json(ws,{header:1,raw:true,defval:''});
  }catch{ $('#impPrev').innerHTML='<p class="note">No se pudo leer el archivo. Guárdalo como .xlsx, .csv o .pdf e intenta de nuevo.</p>';return}
  }
  let hi=-1,map=[];
  for(let i=0;i<Math.min(10,rows.length);i++){const m=rows[i].map(mapHeader);if(m.filter(Boolean).length>=2&&m.includes('nombre')){hi=i;map=m;break}}
  if(hi<0){$('#impPrev').innerHTML='<p class="note">No encontré la columna de Nombre del cliente. Revisa que la primera fila tenga los títulos (puedes descargar la plantilla en Ajustes).</p>';return}
  impCols=[...new Set(map.filter(Boolean))];
  const ignored=rows[hi].filter((h,k)=>String(h).trim()&&!map[k]);
  impRows=[];
  /* ¿la columna viene como mes/día/año? se sabe si algún renglón trae más de 12 en medio y ninguno al principio */
  const cf=map.indexOf('renovacion'),pz=rows.slice(hi+1).map(r=>String(r[cf]??'').trim().match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.]\d{2,4}/)).filter(Boolean),mdy=pz.some(x=>+x[2]>12)&&!pz.some(x=>+x[1]>12);
  for(const r of rows.slice(hi+1)){
    const o={};map.forEach((f,k)=>{if(f&&r[k]!==''&&r[k]!==undefined)o[f]=r[k]});
    if(!String(o.nombre||'').trim()||/^(total|subtotal|suma)\b/i.test(norm(o.nombre)))continue;
    const p={nombre:String(o.nombre).trim(),telefono:String(o.telefono??'').trim(),empresa:String(o.empresa??'').trim(),seguro:String(o.seguro??'').trim(),poliza:String(o.poliza??'').trim(),tipo:String(o.tipo??'').trim(),datos:String(o.datos??'').trim().replace(/,$/,''),estatus:String(o.estatus??'').trim()||'Vigente',renovacion:toISODate(o.renovacion,mdy),asesor:String(o.asesor??'').trim(),comentarios:String(o.comentarios??'').trim(),archivos:[],contactado:''};
    ['empresa','datos'].forEach(k=>{if(['na','n/a','-'].includes(norm(p[k])))p[k]=''});
    if(o.valor!==undefined)p.valor=num(o.valor);
    if(o.comMonto!==undefined)p.comMonto=num(o.comMonto);
    if(o.comNeto!==undefined)p.comNeto=num(o.comNeto);
    if(o.comPct!==undefined){let v=typeof o.comPct==='number'?o.comPct:num(o.comPct);if(typeof o.comPct==='number'&&v<1)v=Math.round(v*10000)/100;p.comPct=v}
    if(o.pagoComision!==undefined)p.pagoComision=String(o.pagoComision).trim();
    if(o.estadoPago!==undefined)p.estadoPago=String(o.estadoPago).trim();
    for(const k of DETK)if(o[k]!==undefined)p[k]=k==='vigDesde'?toISODate(o[k],mdy):String(o[k]).trim();
    if(o.personas)p.personas=String(o.personas).split(';').map(x=>{const m=x.trim().match(/^([^(]+?)\s*(?:\(([^|)]*)\|?([^)]*)\))?$/);return m?{nombre:m[1],par:(m[2]||'').trim(),nac:toISODate((m[3]||'').trim())}:null}).filter(Boolean);
    const fo=normForma(o.formaPago);if(fo){p.formaPago=fo;if(FORMAS[fo]>1){p.comDesde=iso(today()).slice(0,8)+'01';if(o.cuotaMonto)p.cuotaMonto=num(o.cuotaMonto);if(o.cuotaCom)p.cuotaCom=num(o.cuotaCom)}}
    if(o.comDep!==undefined)p.comDep=String(o.comDep).trim();
    if(!['Vigente','Espera de pago','Inactiva','Cancelada'].includes(p.estatus)){const n=norm(p.estatus);p.estatus=n.includes('inactiv')?'Inactiva':n.includes('cancel')?'Cancelada':n.includes('espera')||n.includes('pendiente')?'Espera de pago':'Vigente'}
    impRows.push(p);
  }
  const sinFecha=impRows.filter(p=>!p.renovacion).length;
  const dup=impRows.filter(isDup).length;
  $('#impPrev').innerHTML=`<p style="margin:12px 0 4px"><b>${impRows.length} pólizas encontradas</b> en "${esc(f.name)}".</p>
    <p class="note">Columnas reconocidas: ${impCols.map(c=>esc(LABEL[c])).join(', ')}.${ignored.length?` No se usan: ${ignored.map(esc).join(', ')}.`:''}${sinFecha?` ${sinFecha} sin fecha de renovación.`:''}${dup&&P.length?` ${dup} ya están en tu cartera y no se duplicarán.`:''}</p>
    <div class="scroll"><table class="imptbl"><tr><th>Cliente</th><th>Póliza</th><th>Renueva</th></tr>${impRows.slice(0,8).map(p=>`<tr><td>${esc(p.nombre)}<br><span class="note" style="margin:0">${esc(p.datos||p.tipo)}</span></td><td>${esc(p.poliza||'—')}</td><td>${p.renovacion?esc(fShort(parse(p.renovacion))):'<span class="miss">Sin fecha</span>'}</td></tr>`).join('')}</table></div>
    ${impRows.length>8?`<p class="note">… y ${impRows.length-8} más.</p>`:''}`;
  $('#impActs').hidden=!impRows.length;
  $('#impAdd').textContent=P.length?`Agregar a mi cartera`:`Importar ${impRows.length} pólizas`;
  $('#impRep').hidden=!P.length;
});
/* ----- Lectura de PDF (tablas con texto) ----- */
const WEB_BASE='https://matichssj.github.io/cartera-polizas/';
function loadScript(src){return new Promise((res,rej)=>{const s=document.createElement('script');s.src=src;s.onload=res;s.onerror=()=>{s.remove();rej(new Error('no cargó '+src))};document.head.appendChild(s)})}
async function loadPdfJs(){
  if(!window.pdfjsLib){try{await loadScript('pdf.min.js')}catch{await loadScript(WEB_BASE+'pdf.min.js')}}
  if(!window.pdfjsLib)throw new Error('No se pudo cargar el lector de PDF (revisa tu internet).');
  if(!loadPdfJs.port){
    let r=await fetch('pdf.worker.min.js').catch(()=>null);
    if(!r||!r.ok)r=await fetch(WEB_BASE+'pdf.worker.min.js');
    const url=URL.createObjectURL(new Blob([await r.text()],{type:'text/javascript'}));
    loadPdfJs.port=new Worker(url);pdfjsLib.GlobalWorkerOptions.workerPort=loadPdfJs.port;
  }
}
/* junta los pedazos de texto en renglones y celdas según su posición */
function armaLineas(items,n){
  items.sort((a,b)=>b.y-a.y||a.x-b.x);
  const pl=[],lines=[];
  for(const it of items){const L=pl.find(l=>Math.abs(l.y-it.y)<=Math.max(2.5,it.h*0.35));if(L)L.items.push(it);else pl.push({y:it.y,h:it.h,items:[it]})}
  pl.sort((a,b)=>b.y-a.y);
  for(const L of pl){
    L.items.sort((a,b)=>a.x-b.x);const cells=[];
    for(const it of L.items){const c=cells[cells.length-1];const gap=c?it.x-(c.x1):99;if(c&&gap<Math.max(3,it.h*0.45)){c.s+=(gap>0.8?' ':'')+it.s;c.x1=it.x+it.w}else cells.push({s:it.s,x0:it.x,x1:it.x+it.w})}
    cells.forEach(c=>c.s=c.s.replace(/\s+/g,' ').trim());
    lines.push({y:L.y,h:L.h,page:n,cells:cells.filter(c=>c.s)});
  }
  return lines;
}
async function pdfLineas(file,max){
  await loadPdfJs();
  const doc=await pdfjsLib.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
  const lines=[];
  for(let n=1;n<=Math.min(doc.numPages,max||1e9);n++){
    const page=await doc.getPage(n);const tc=await page.getTextContent();
    lines.push(...armaLineas(tc.items.filter(it=>it.str&&it.str.trim()).map(it=>({s:it.str,x:it.transform[4],y:it.transform[5],w:it.width,h:Math.abs(it.transform[3])||Math.abs(it.height)||8})),n));
  }
  return{doc,lines};
}
async function pdfRows(file){
  const {lines}=await pdfLineas(file);
  // Cada página puede traer su propio encabezado. Si la hoja era ancha, unas páginas traen las
  // primeras columnas y otras el resto, con las filas a la misma altura: se unen por posición.
  const isHead=cells=>{const m=cells.map(c=>mapHeader(c.s));const n=m.filter(Boolean).length;if(cells.some((c,k)=>!m[k]&&/\d{3,}/.test(c.s)))return false;return m.includes('nombre')?n>=2:n>=3};
  const groups=[];let cur=null,prev=null;
  for(const L of lines){
    if(isHead(L.cells)){
      const head=L.cells.map(c=>({s:c.s,cx:(c.x0+c.x1)/2}));const key=head.map(h=>norm(h.s)).join('|');
      cur=groups.find(g=>g.key===key);if(!cur){cur={key,head,rows:[],pages:[]};groups.push(cur)}else cur.head=head;
      cur.hasName=head.some(h=>mapHeader(h.s)==='nombre');prev=null;continue;
    }
    if(!cur)continue;
    const head=cur.head,row=head.map(()=>'');
    for(const c of L.cells){const cx=(c.x0+c.x1)/2;let k=0,bd=1e9;head.forEach((h,j)=>{const d=Math.abs(h.cx-cx);if(d<bd){bd=d;k=j}});row[k]=row[k]?row[k]+' '+c.s:c.s}
    const filled=row.filter(Boolean).length;if(!filled)continue;
    if(!cur.pages.includes(L.page))cur.pages.push(L.page);
    if(cur.hasName){
      const nameCol=head.findIndex(h=>mapHeader(h.s)==='nombre');
      const near=prev&&prev.page===L.page&&Math.abs(prev.y-L.y)<L.h*1.9;
      if(!row[nameCol]&&near&&filled<=2){row.forEach((v,k)=>{if(v)prev.row[k]=prev.row[k]?prev.row[k]+' '+v:v});prev.y=L.y;continue}
      if(!row[nameCol]&&filled<2)continue;
      const r={row,page:L.page,y:L.y,ext:{}};cur.rows.push(r);prev={row,y:L.y,page:L.page};
    }else cur.rows.push({row,page:L.page,y:L.y});
  }
  const base=groups.find(g=>g.hasName);
  if(!base){
    if(!lines.length)return [];
    throw Object.assign(new Error('No encontré los títulos de las columnas (Nombre, Póliza, Renovación…). Revisa que el PDF sea una tabla con encabezados.'),{lines});
  }
  const extra=groups.filter(g=>g!==base);
  for(const g of extra){
    for(const r of g.rows){
      const bp=base.pages[g.pages.indexOf(r.page)];if(bp===undefined)continue;
      let best=null,bd=1e9;
      for(const br of base.rows){if(br.page!==bp)continue;const d=br.y-r.y;if(d>=-3&&d<bd){bd=d;best=br}}
      if(!best)continue;
      const e=best.ext[g.key]||(best.ext[g.key]=g.head.map(()=>''));
      r.row.forEach((v,k)=>{if(v)e[k]=e[k]?e[k]+' '+v:v});
    }
  }
  const out=[[...base.head.map(h=>h.s),...extra.flatMap(g=>g.head.map(h=>h.s))]];
  for(const r of base.rows)out.push([...r.row,...extra.flatMap(g=>r.ext[g.key]||g.head.map(()=>''))]);
  return out;
}
/* ===== Llenar los datos leyendo la póliza (PDF o foto) ===== */
const OCR_DIR='ocr/';
async function ocrLineas(canvas,avisa){
  const base=APP?WEB_BASE:new URL('.',location.href).href;
  if(!window.Tesseract)await loadScript(base+OCR_DIR+'tesseract.min.js').catch(()=>{throw new Error('Para leer fotos se necesita internet.')});
  const w=await Tesseract.createWorker('spa',1,{workerPath:base+OCR_DIR+'worker.min.js',corePath:base+OCR_DIR+'tesseract-core-lstm.wasm.js',langPath:base+OCR_DIR.slice(0,-1),gzip:true,
    logger:m=>{if(m.status==='recognizing text')avisa(`Leyendo la imagen… ${Math.round(m.progress*100)}%`)},errorHandler:()=>{}});
  try{
    const {data}=await w.recognize(canvas);
    const items=[];
    for(const l of data.lines||[]){const y=-(l.bbox.y0+l.bbox.y1)/2;for(const t of l.words)if(t.text.trim()&&t.confidence>25)items.push({s:t.text,x:t.bbox.x0,y,w:t.bbox.x1-t.bbox.x0,h:(l.bbox.y1-l.bbox.y0)*1.1})}
    return armaLineas(items,1);
  }finally{w.terminate()}
}
async function lineasDeArchivo(file,avisa){
  if(/\.pdf$/i.test(file.name)||file.type==='application/pdf'){
    avisa('Leyendo la póliza…');
    const {doc,lines}=await pdfLineas(file,5);
    if(lines.reduce((s,l)=>s+l.cells.reduce((a,c)=>a+c.s.length,0),0)>=60)return lines;
    avisa('Es un PDF escaneado, lo leo como imagen…');
    const page=await doc.getPage(1),v0=page.getViewport({scale:1}),v=page.getViewport({scale:Math.min(3,2400/Math.max(v0.width,v0.height))});
    const cv=document.createElement('canvas');cv.width=v.width;cv.height=v.height;
    await page.render({canvasContext:cv.getContext('2d'),viewport:v}).promise;
    return ocrLineas(cv,avisa);
  }
  avisa('Preparando la foto…');
  const bmp=await createImageBitmap(file,{imageOrientation:'from-image'}),k=Math.min(2,2400/Math.max(bmp.width,bmp.height));
  const cv=document.createElement('canvas');cv.width=Math.round(bmp.width*k);cv.height=Math.round(bmp.height*k);
  cv.getContext('2d').drawImage(bmp,0,0,cv.width,cv.height);
  return ocrLineas(cv,avisa);
}
const ASEGS=[['Axa',/\baxa\b/g],['Qualitas',/\bqualitas\b/g],['HDI',/\bhdi\b/g],['GNP',/\bgnp\b|grupo nacional provincial/g],['Banorte',/\bbanorte\b/g],['Afirme',/\bafirme\b/g],['Latino',/latino ?seguros|seguros latino/g],['Chubb',/\bchubb\b/g],['Mapfre',/\bmapfre\b/g],['Zurich',/\bzurich\b/g],['Allianz',/\ballianz\b/g],['MetLife',/\bmet ?life\b/g],['Inbursa',/\binbursa\b/g],['Seguros Atlas',/seguros atlas/g],['ANA Seguros',/\bana (?:compania de )?seguros\b/g],['Seguros Monterrey',/seguros monterrey|new york life/g],['Bupa',/\bbupa\b/g],['El Potosí',/\bel potosi\b/g],['Primero Seguros',/primero seguros/g],['BBVA',/\bbbva\b/g],['General de Seguros',/general de seguros/g],['Plan Seguro',/\bplan seguro\b/g]];
const NO_NOMBRE=/\b(domicilio|poliza|vigencia|datos|informacion|r\.?f\.?c|nombre|seguros?|coberturas?|prima|direccion|calle|colonia|fecha|codigo|asegurado|contratante|vehiculo|agente|asesor|intermediario|clave|importante|pagina|razon social|denominacion|telefono|moneda|endoso|inciso|descripcion|serie|motor|placas|modelo|marca|uso|servicio|municipio|estado|propietario|beneficiario|forma de pago|desde|hasta)\b/;
const TIT_MIN=new Set(['de','del','la','las','los','y','e']),TIT_MAY=/^(S\.?A\.?|C\.?V\.?|S\.?C\.?|A\.?C\.?|R\.?L\.?|SAPI|SAS|S\.A\.P\.I\.)$/i;
function titulo(s){s=s.replace(/\s+/g,' ').trim();if(s!==s.toUpperCase())return s;return s.split(' ').map((w,i)=>TIT_MAY.test(w)?w:i&&TIT_MIN.has(w.toLowerCase())?w.toLowerCase():w.charAt(0)+w.slice(1).toLowerCase()).join(' ')}
const tokens=s=>norm(s).split(/[^a-zñ]+/).filter(w=>w.length>1&&!TIT_MIN.has(w));
/* ¿todas las palabras de "corto" aparecen en "largo"? (sirve aunque venga APELLIDOS NOMBRE) */
const contiene=(largo,corto)=>{const L=new Set(tokens(largo)),c=tokens(corto);return c.length>=2&&c.every(w=>L.has(w))};
const MESES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre','january','february','march','april','may','june','july','august','september','october','november','december'];
const mesDe=w=>w==='set'||w==='sept'||w==='setiembre'?9:(MESES.findIndex(x=>x.startsWith(w))%12)+1;
/* La vigencia de la póliza: se juntan todas las fechas del documento y se elige el par de un año que esté junto a "vigencia", "desde", "hasta"…
   y no junto a emisión, nacimiento, antigüedad, pagos o recibos */
function vigenciaDe(lines){
  const F=[],NO=/emision|emitid|expedi|elabora|impres|limite|recibo|antiguedad|anterior|registro|cnsf|condusef|a partir del dia|oficio|siniestro|firma|cotiza/,
    VI=/vigencia/,DE=/\bdesde\b|\binicia\b|\binicio\b|\bdel?\b|comienz/,HA=/\bhasta\b|\bfin\b|final|termin|vence|vencim|\bal?\b/;
  lines.forEach((l,i)=>{
    // el renglón completo, porque en fotos la fecha puede venir partida en varias casillas
    let t='';const pos=[];for(const c of l.cells){if(t)t+='  ';pos.push({a:t.length,c});t+=norm(c.s)}
    const xEn=k=>{let q=pos[0];for(const z of pos)if(z.a<=k)q=z;const n=norm(q.c.s).length||1;return q.c.x0+(q.c.x1-q.c.x0)*Math.min(1,(k-q.a)/n)};
    const todo=t,ante=i&&lines[i-1].page===l.page?norm(lines[i-1].cells.map(z=>z.s).join(' ')):'';let fin0=0,arr0=null;
    for(const f of fechasEn(t)){
      const entre=t.slice(fin0,f.i),junto=entre.trim().slice(-60),x0=xEn(f.i),x1=xEn(f.i+f.l);let arr=[];
      if(arr0&&/^\s*(?:al?|-|–|hasta(?: el)?)\s*$/.test(entre)&&entre.trim())arr=arr0;
      else for(let k=i-1;k>=0&&k>=i-3&&lines[k].page===l.page;k--)for(const z of lines[k].cells)if(z.x1>=x0-6&&z.x0<=x1+6&&!fechasEn(z.s).length)arr.push(norm(z.s));
      fin0=f.i+f.l;arr0=arr;
      let b=0;
      if(VI.test(junto))b+=6;else if(VI.test(todo))b+=4;else if(arr.some(z=>VI.test(z)))b+=5;else if(VI.test(ante))b+=3;
      if(NO.test(junto)||(!/[a-z]/.test(junto)&&arr.length&&NO.test(arr[0])))b-=9;else if(NO.test(todo)&&!VI.test(todo))b-=4;
      if(/nacimiento|\bnac\b|\bedad\b/.test(junto+' '+(arr[0]||'')+' '+todo))b-=12;
      if(/\bpag(?:o|ar|ue)\b/.test(junto))b-=8;
      const et=/[a-z]/.test(junto)?junto:arr[0]||'',fin=et.slice(-28),ult=Math.max(et.lastIndexOf('desde'),et.lastIndexOf('inici'),et.lastIndexOf('comienz')),uf=Math.max(...['hasta','fin ','termin','vence','vencim'].map(w=>et.lastIndexOf(w)));
      F.push({f:f.f,b,ini:ult>uf?5:uf<0&&DE.test(fin)?1:0,fin:uf>ult?5:ult<0&&HA.test(fin)?1:0,i,n:F.length});
    }
  });
  const dd=(a,b)=>Math.round((parse(b)-parse(a))/864e5);let mejor=null;
  for(const a of F)for(const b of F){
    const n=dd(a.f,b.f);if(a===b||n<360||n>370&&!(n>=725&&n<=1830&&a.b>=3&&b.b>=3&&a.ini+b.fin>=5))continue;
    const v=a.b+b.b+a.ini-a.fin+b.fin-b.ini+(a.i===b.i?3:b.i>a.i&&b.i-a.i<=3?2:-1)+(b.n>a.n?1:-2)-(n>370?4:0);
    if(!mejor||v>mejor.v)mejor={ini:a.f,fin:b.f,v};
  }
  const mas=(f,k)=>{const d=parse(f);d.setFullYear(d.getFullYear()+k);return iso(d)};
  if(mejor&&mejor.v>-4)return{ini:mejor.ini,fin:mejor.fin,duda:mejor.v<6};
  const I=F.filter(x=>x.b+x.ini>=5&&x.ini>=x.fin).sort((a,b)=>b.b+b.ini-a.b-a.ini)[0],Z=F.filter(x=>x.b+x.fin>=5&&x.fin>x.ini).sort((a,b)=>b.b+b.fin-a.b-a.fin)[0];
  if(I)return{ini:I.f,fin:mas(I.f,1),duda:true};
  if(Z)return{ini:mas(Z.f,-1),fin:Z.f,duda:true};
  return{};
}
function fechasEn(s,nac){
  const hoyY=today().getFullYear();const out=[],t=norm(s);let m;const add=(y,mo,d,i)=>{if(y<100)y+=nac&&y>hoyY%100?1900:2000;const f=new Date(y,mo-1,d);if(mo>=1&&mo<=12&&f.getDate()===d&&y>=(nac?1915:2015)&&y<=(nac?hoyY:2045))out.push({f:iso(f),i,l:m[0].length})};
  
  const a=/\b(\d{1,2})\s?[\/\-.]\s?(\d{1,2})\s?[\/\-.]\s?(\d{4}|\d{2})(?!\d)/g;while(m=a.exec(t)){if(+m[2]>12&&+m[1]<=12)add(+m[3],+m[1],+m[2],m.index);else add(+m[3],+m[2],+m[1],m.index)}
  const e=/\b(\d{1,2})\s+(\d{1,2})\s+(20\d{2}|19\d{2})\b/g;while(m=e.exec(t))add(+m[3],+m[2],+m[1],m.index);
  const b=/\b(\d{1,2})(?:\s?[\/\-.]\s?|\s+(?:dias? )?del? (?:mes de )?|\s*)([a-z]{3,10})\.?(?:\s?[\/\-.,]\s?|\s+del? (?:ano )?|\s*)(\d{4}|\d{2})(?!\d)/g;while(m=b.exec(t)){const mo=mesDe(m[2]);if(mo)add(+m[3],mo,+m[1],m.index)}
  const g=/\b([a-z]{3,10})\.?\s+(\d{1,2}),?\s+(?:del? )?(\d{4})\b/g;while(m=g.exec(t)){const mo=mesDe(m[1]);if(mo&&!/\d\s*(?:de\s+)?$/.test(t.slice(0,m.index)))add(+m[3],mo,+m[2],m.index)}
  const c=/\b((?:19|20)\d{2})[\/\-.](\d{1,2})[\/\-.](\d{1,2})\b/g;while(m=c.exec(t))add(+m[1],+m[2],+m[3],m.index);
  return out.sort((x,y)=>x.i-y.i);
}
/* Busca un dato por su etiqueta: junto a ella, a la derecha o debajo */
function campo(lines,labels,ok){
  for(const pase of [0,1])for(const lb of labels){
    const re=new RegExp(pase?`(?:^|[\\s/])(?:${lb})\\s*:`:`^(?:${lb})(?![a-z])`);
    for(let i=0;i<lines.length;i++){
      const cs=lines[i].cells;
      for(let j=0;j<cs.length;j++){
        const c=cs[j],m=c.s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().match(re);if(!m)continue;
        const cand=[c.s.normalize('NFC').slice(m.index+m[0].length).replace(/^[\s:#.\-–º°]+/,'')];
        for(let k=j+1;k<Math.min(cs.length,j+3);k++){if(/:$/.test(cs[k].s))break;cand.push(cs[k].s)}
        const cx=(c.x0+c.x1)/2;
        for(let k=i+1;k<Math.min(lines.length,i+4)&&lines[k].page===lines[i].page;k++){
          const pad=lines[i].h*2;
          lines[k].cells.filter(z=>z.x1>=c.x0-pad&&z.x0<=c.x1+pad).sort((a,b)=>Math.abs((a.x0+a.x1)/2-cx)-Math.abs((b.x0+b.x1)/2-cx)).forEach(z=>cand.push(z.s));
        }
        for(const v of cand){if(!v)continue;const r=ok(v);if(r)return r}
      }
    }
  }
  return null;
}
const okPoliza=s=>{
  const t=s.toUpperCase().replace(/\s*([-\/])\s*/g,'$1').trim().split(/\s+/)[0]||'';
  if(!/^[A-Z]{0,5}-?\d[\dA-Z]*(?:[-\/][\dA-Z]+)*$/.test(t)||t.replace(/\D/g,'').length<5||t.length>24)return null;
  if(fechasEn(t).length)return null;
  const r=t.match(/^[A-ZÑ&]{3,4}\d{2}(\d{2})(\d{2})[A-Z\d]{3}$/);if(r&&+r[1]>=1&&+r[1]<=12&&+r[2]>=1&&+r[2]<=31)return null; // RFC
  if(t.length===17&&/[A-Z]/.test(t))return null; // número de serie
  return t;
};
const okNombre=s=>{
  s=s.replace(/^[\d\s.\-:]+/,'').split(/\s{2,}|\b(?:R\.?\s?F\.?\s?C|Domicilio|C\.P|Tel[eé]?f?|P[oó]liza|Clave|Direcci[oó]n)\b/i)[0].replace(/[\s,;:.\-]+$/,m=>m.includes('.')?'.':'').trim();
  const n=norm(s);
  if(s.length<6||s.length>80||NO_NOMBRE.test(n)||!/^[\p{L}\d.,&'’\- ]+$/u.test(s)||tokens(s).length<2||/\d{4,}/.test(s))return null;
  return titulo(s);
};
const okDinero=s=>{for(const m of s.matchAll(/(\$?)\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?(?![\d\/\-])/g)){const v=parseFloat(m[2].replace(/,/g,'')+(m[3]||''));if(v>=100&&(m[1]||m[3]||m[2].includes(',')))return v}return null};
const okAuto=s=>{s=s.replace(/^\(?\d{3,}\)?[\s\-]*/,'').trim();if(s.length<3||s.length>90||!/[a-z]{3}/i.test(s)||NO_NOMBRE.test(norm(s))||/:$/.test(s))return null;if(s.length>44)s=s.slice(0,45).replace(/\s+\S*$/,'');return titulo(s)};
function leerPoliza(lines){
  const o={},sug=[],txtL=lines.map(l=>l.cells.map(c=>c.s).join('  ')),txt=norm(txtL.join('\n'));
  // aseguradora: la que más se menciona
  let mejor=0;for(const [n,re] of ASEGS){const k=(txt.match(re)||[]).length;if(k>mejor){mejor=k;o.seguro=n}}
  const pz=campo(lines,['(?:no|num|numero|n)\\.?\\s?[°º]?\\.?\\s?(?:de )?(?:la )?poliza','poliza(?: no\\.?| numero| num\\.?| n[°º]\\.?)?(?! anterior| a renovar| de seguro)'],okPoliza);if(pz)o.poliza=pz;
  // cliente
  const nom=campo(lines,['nombre (?:completo )?del? (?:contratante|asegurado|titular)','contratante','(?:datos|informacion) del (?:contratante|asegurado)','asegurado(?: titular| principal)?','nombre(?: o (?:razon|denominacion) social| completo)?','propietario','titular'],okNombre);
  if(nom){const ya=[...new Set(P.map(p=>p.nombre))].filter(n=>contiene(nom,n)||contiene(n,nom)).sort((a,b)=>b.length-a.length)[0];o.nombre=ya||nom;if(ya&&norm(ya)!==norm(nom))o.junto=nom}
  // vigencia
  const vg=vigenciaDe(lines);if(vg.fin){o.renovacion=vg.fin;o.vigDesde=vg.ini;o.dudaFecha=vg.duda}
  // dinero y forma de pago
  const v=campo(lines,['prima total(?: anual)?(?: a pagar)?','importe total(?: a pagar| actualizado)?','importe por pagar','(?:monto )?total a pagar','(?:precio|costo|monto) total','prima anual total','total'],okDinero);if(v)o.valor=v;
  const fp=campo(lines,['forma de pago(?: de (?:la )?primas?)?','periodicidad(?: del?)?(?: pago)?','frecuencia(?: del?)?(?: pago)?','plan de pagos?','tipo de pago'],s=>normForma(s)||null);if(fp)o.formaPago=fp;
  if(fp&&fp!=='Contado'){const cm=campo(lines,['(?:pagos?|recibos?)(?:\\(s\\))? subsecuentes?','parcialidad(?:es)?','importe (?:del|de cada) recibo'],okDinero);if(cm&&(!v||cm<v))o.cuotaMonto=cm}
  // tipo y descripción
  if(/gastos medicos/.test(txt)&&!/vehiculo asegurado|descripcion del vehiculo|numero de serie|placas/.test(txt))o.tipo='GMM';
  else if(/automovil|vehiculo|placas|numero de serie|\bautos?\b/.test(txt))o.tipo='Auto';
  else if(/casa habitacion|hogar|inmueble/.test(txt))o.tipo='Inmueble';
  else if(/empresa|negocio|incendio/.test(txt))o.tipo='Bienes empresariales';
  else if(/seguro de vida|\bvida\b/.test(txt))o.tipo='Vida';
  if(o.tipo==='Auto'){
    let a=campo(lines,['descripcion(?: del)? vehiculo','vehiculo(?: asegurado)?','descripcion','marca(?:\\s?[/y]\\s?(?:sub)?tipo)?','tipo'],okAuto);
    const yr=campo(lines,['modelo','ano(?: modelo)?'],s=>(s.match(/\b(19[89]\d|20[0-4]\d)\b/)||[])[0]||null);
    if(a)o.datos=a;if(yr)o.anio=yr;
  }
  const clase=claseDe(o.tipo),pone=(k,v)=>{if(v)o[k]=v},prim=(re)=>s=>{const t=s.toUpperCase().trim().split(/\s+/)[0]||'';return re.test(t)&&/\d/.test(t)?t:null};
  if(clase==='auto'){
    pone('serie',campo(lines,['(?:no\\.?|num\\.?|numero)(?: de)? serie','serie(?: ?/ ?niv)?','(?:niv|vin)'],prim(/^[A-Z\d]{8,17}$/))||(txtL.join(' ').toUpperCase().match(/\b(?=[A-Z\d]*\d)(?=\d*[A-Z])[A-HJ-NPR-Z\d]{17}\b/)||[])[0]);
    pone('motor',campo(lines,['(?:no\\.?|num\\.?|numero)(?: de)? motor','motor'],s=>/^hecho en|^sin/i.test(s.trim())?s.trim().split(/\s{2,}|\s+Placas/i)[0].slice(0,30):prim(/^[A-Z\d\-*]{5,20}$/)(s)));
    pone('placas',campo(lines,['(?:no\\.? de )?placas?'],s=>{const t=s.toUpperCase().trim().split(/\s+/)[0]||'';return /^[A-Z\d\-]{5,10}$/.test(t)&&/\d/.test(t)&&/[A-Z]/.test(t)?t:null}));
    pone('uso',campo(lines,['uso(?: del vehiculo)?'],s=>titulo((s.toUpperCase().match(/^(PARTICULAR|P[UÚ]BLICO|COMERCIAL|CARGA|TAXI|PLATAFORMA|EMERGENCIA|PERSONAL)/)||[])[0]||'')||null));
  }
  if(clase==='inmueble'){
    const okDir=s=>s.trim().length>=12&&/[a-z]{3}/i.test(s)&&!/:$/.test(s.trim())&&!/^(domicilio|datos|cobertura|suma|vigencia|r\.?f\.?c)/.test(norm(s))?s.trim():null;
    let d=campo(lines,['(?:ubicacion|domicilio|direccion)(?: del?)?(?: la)? (?:riesgo|inmueble|bien(?:es)?|predio|ubicacion)(?: asegurad[oa]s?)?','ubicacion','(?:bien|inmueble) asegurado','domicilio','direccion'],okDir);
    if(d){ // la dirección suele seguir en el renglón de abajo
      const k=lines.findIndex(l=>l.cells.some(c=>c.s.endsWith(d))),c=k>=0&&lines[k].cells.find(c=>c.s.endsWith(d)),z=c&&lines[k+1]&&lines[k+1].page===lines[k].page&&lines[k].y-lines[k+1].y<lines[k].h*2&&lines[k+1].cells.find(z=>z.x0<c.x1&&z.x1>c.x0);
      if(z&&!/:/.test(z.s)&&/[a-z]{3}/i.test(z.s)&&/\b(col|cp|c\.p|mexico|cdmx|alcaldia|municipio|edo|\d{5})\b/.test(norm(z.s)))d+=', '+z.s;
      o.direccion=d;
    }
    pone('construccion',campo(lines,['tipo de (?:inmueble|vivienda|construccion)','giro(?: del negocio)?','uso del inmueble'],s=>s.trim().length>2&&s.trim().length<50&&!/[:$]/.test(s)?titulo(s.trim()):null));
  }
  if(clase==='inmueble'||clase==='persona')pone('suma',campo(lines,['suma asegurada(?: total| basica| contratada)?','suma asegurada','fallecimiento','edificio'],okDinero));
  if(clase==='persona'){
    const okParte=s=>(s.match(/^\$?\s?\d[\d,]*(?:\.\d+)?\s?%?(?:\s?(?:UMAM?|USD|M\.?N\.?))?/i)||[])[0]?.trim()||null;
    pone('deducible',campo(lines,['deducible(?: contratado)?'],okParte));
    pone('coaseguro',campo(lines,['coaseguro(?: contratado)?'],s=>{const m=s.match(/\d{1,2}(?:\.\d+)?\s?%/);return m?m[0]:null}));
    if(o.tipo==='Vida'||/beneficiari/.test(txt))pone('beneficiarios',campo(lines,['beneficiarios?(?:\\(s\\))?(?: designados?)?','nombre del beneficiario'],okNombre));
    const PAR=/\b(titular|conyuge|espos[oa]|hij[oa]|padre|madre|concubin[oa]|dependiente|herman[oa])\b/;
    const pers=[];
    for(const l of lines){
      const t=l.cells.map(c=>c.s).join('  '),n=norm(t);
      if(/vigencia|emision|desde|hasta|benefici|agente/.test(n))continue;
      const nac=fechasEn(t,true)[0]?.f||'',par=(n.replace(/asegurado titular/,'').match(PAR)||[])[0]||'';
      if(!nac&&!par)continue;
      // el nombre es la celda que queda al quitar fecha, parentesco y sexo
      let nm=null;for(const c of l.cells){
        const x=c.s.replace(/\b(titular|c[oó]nyuge|espos[oa]|hij[oa]|padre|madre|concubin[oa]|dependiente|herman[oa]|masculino|femenino|hombre|mujer)\b/gi,'  ').replace(/\d+[\/\-.](?:\d+|[a-z]+)[\/\-.]\d+.*$/i,'  ').replace(/^\s*\d+\s+/,'').replace(/^\s*:?\s+/,'');
        nm=okNombre(x);if(nm)break}
      if(nm&&!pers.some(x=>norm(x.nombre)===norm(nm)))pers.push({nombre:nm,nac,par:par?par[0].toUpperCase()+par.slice(1).replace('onyuge','ónyuge'):''});
    }
    if(!pers.length){
      const a=campo(lines,['nombre del asegurado','asegurado(?: titular| principal)?','(?:datos|informacion) del asegurado'],okNombre)||nom,nac=campo(lines,['fecha de nacimiento','nacimiento'],s=>fechasEn(s,true)[0]?.f||null);
      if(a)pers.push({nombre:a,nac:nac||'',par:'Titular'});
    }
    if(pers.length)o.personas=pers;
  }
  if(nom)o.enPoliza=nom;
  // asesor: primero uno que ya conoces, luego el que diga la póliza, luego el de esa aseguradora
  const ases=[...new Set(P.map(p=>p.asesor).filter(Boolean))];
  const con=ases.find(a=>a.split('/').some(x=>txtL.some(t=>contiene(t,x))));
  if(con)o.asesor=con;
  else{
    const ag=campo(lines,['nombre del? (?:agente|intermediario|asesor)','agente(?: de seguros)?','intermediario(?: ?/ ?agente)?','asesor','clave del? agente'],okNombre);
    if(ag)o.asesor=ag;
    else if(o.seguro){const c={};P.forEach(p=>{if(p.asesor&&norm(p.seguro)===norm(o.seguro))c[p.asesor]=(c[p.asesor]||0)+1});const t=Object.entries(c).sort((a,b)=>b[1]-a[1])[0];if(t){o.asesor=t[0];sug.push('asesor')}}
  }
  return{o,sug};
}
const AUTO_N={nombre:'cliente',poliza:'número de póliza',seguro:'aseguradora',valor:'precio',renovacion:'fin de vigencia',asesor:'asesor',formaPago:'periodicidad',vigDesde:'inicio de vigencia',anio:'año',serie:'número de serie',motor:'motor',placas:'placas',uso:'uso',direccion:'dirección del inmueble',construccion:'tipo de inmueble',suma:'suma asegurada',deducible:'deducible',coaseguro:'coaseguro',beneficiarios:'beneficiarios',tipo:'tipo de seguro',datos:'descripción',cuotaMonto:'pago de cada periodo'};
let autoPend=null,autoArch=null;
const vis=(k,v)=>k==='renovacion'||k==='vigDesde'?fShort(parse(v)):k==='valor'||k==='cuotaMonto'?money2(v):k==='formaPago'?PERL[v]||v:v;
function ponerAuto(o,ks){
  // el total antes que el pago de cada periodo, para que no se recalcule encima
  for(const k of ['nombre','poliza','seguro','asesor','renovacion','tipo','datos',...DETK,'formaPago','valor','cuotaMonto'])if(ks.includes(k)){const el=F.elements[k];el.value=o[k];el.classList.add('auto');if(k==='formaPago')el.dispatchEvent(new Event('change'));if(k==='valor')el.dispatchEvent(new Event('input'))}
  verClase();
  if(ks.includes('nombre'))F.elements.nombre.dispatchEvent(new Event('change'));
}
/* lo capturado en "Nueva" pasa a la póliza que ya existía, como su renovación */
function aRenovar(p){
  editId=p.id;renueva=true;editFiles=[...(p.archivos||[]),...editFiles.filter(f=>!(p.archivos||[]).some(x=>x.id===f.id))];drawFiles();
  const nv=numVals(p);Object.assign(nv,SIN_COM);
  for(const k of [...FIELDS,...NUMF]){const e=E[k];if(!e||k==='estatus'||k==='comDesde')continue;if(!e.value.trim()||e.value==='0')e.value=NUMF.includes(k)?nv[k]||'':p[k]??''}
  if(!leePers().some(x=>x.nombre))dibPers(p.personas||[]);verPlazos();verClase();verCom();
  $('#edTitle').textContent='Renovar póliza';$('#edExtra').hidden=true;$('#repMsg').hidden=true;
}
async function autoLlenar(file,otra){
  const msg=$('#autoMsg'),avisa=t=>{msg.textContent=t};autoPend=null;$('#autoBtn').disabled=true;
  const cual=editId;
  try{
    const {o,sug}=leerPoliza(await lineasDeArchivo(file,avisa));
    if(!$('#ovEdit').classList.contains('on')||editId!==cual)return;
    const ks=Object.keys(AUTO_N).filter(k=>o[k]);
    if(!editFiles.some(f=>f.name===file.name))await guardaArchivo(file);
    /* ¿es la renovación de una que ya tienes? */
    const act=cual?byId(cual):null,nomb=o.nombre||F.elements.nombre.value.trim(),cand={...o,nombre:nomb};
    const ant=otra===true||renueva?null:act?(parse(act.renovacion)&&parse(o.renovacion)&&(parse(o.renovacion)-parse(act.renovacion))/DIA>=200?act:null):anteriorDe(cand,null);
    if(ant){
      if(!act){const fs=editFiles,nu=nuevos;openEdit(ant.id);editFiles=[...editFiles,...fs];nuevos=nu;drawFiles()}
      renueva=true;
      for(const k in SIN_COM)E[k].value='';
      ponerAuto(o,ks.filter(k=>k!=='nombre'&&!(k==='datos'&&E.datos.value)&&!(k==='asesor'&&E.asesor.value)));if(o.personas)dibPers(o.personas);
      if(!o.vigDesde)E.vigDesde.value=ant.renovacion;
      verCom();$('#repMsg').hidden=true;$('#edTitle').textContent='Renovar póliza';$('#edExtra').hidden=true;
      const sinV=!o.valor?'<br><span class="miss">No encontré el precio nuevo: revisa el valor.</span>':'';
      msg.innerHTML=`<b>Es la renovación de ${esc(ant.nombre)}${ant.datos?' ('+esc(ant.datos)+')':''}.</b> Al guardar quedará vigente del ${esc(fShort(parse(E.vigDesde.value)))} al ${esc(fShort(parse(o.renovacion)))} y dejará de salir vencida. La comisión de este año se captura aparte. Lo anterior pasa a "Años anteriores".${o.dudaFecha?'<br><span class="miss">Revisa las fechas, no venían muy claras.</span>':''}${sinV}${act?'':'<br><button type="button" class="ghost" id="noRen">No, es otra póliza</button>'}`;
      autoArch=file;borrador();return;
    }
    if(ks.filter(k=>k!=='tipo'&&k!=='seguro').length<1){msg.innerHTML='No pude reconocer los datos en este archivo. <b>Quedó adjunto</b>; captúralos a mano.';return}
    const vacio=k=>{const x=F.elements[k].value.trim();return !x||x==='0'||(!editId&&(k==='tipo'||k==='formaPago'))};
    const pon=ks.filter(vacio).filter(k=>o[k]),dif=ks.filter(k=>!vacio(k)&&(k==='valor'||k==='cuotaMonto'?Math.abs(num(F.elements[k].value)-o[k])>1:norm(F.elements[k].value)!==norm(o[k]))&&!['nombre','datos','tipo','uso','construccion','beneficiarios'].includes(k)&&!(k==='suma'&&num(F.elements.suma.value)===o.suma));
    const previo=Object.fromEntries(dif.map(k=>[k,F.elements[k].value]));ponerAuto(o,[...pon,...dif]);
    const np=o.personas&&!leePers().some(x=>x.nombre)?o.personas.length:0;if(np)dibPers(o.personas);
    const cl=claseDe(F.elements.tipo.value),falta=['nombre','poliza','seguro','valor','renovacion','asesor',...(cl==='auto'?['datos','anio','serie','placas']:cl==='inmueble'?['direccion','suma']:cl==='persona'?['suma']:[])].filter(k=>!F.elements[k].value.trim());
    if(!o.formaPago&&!cual)falta.push('formaPago');
    if(cl==='persona'&&!leePers().length)AUTO_N.pers='personas aseguradas',falta.push('pers');
    let h=pon.length?`<b>Llené ${pon.length} datos.</b> Revísalos antes de guardar.${np?` También ${np===1?'la persona asegurada':`las ${np} personas aseguradas`}.`:''}`:'<b>La póliza ya tenía sus datos.</b>';
    if(falta.length)h+=`<br><span class="miss">No encontré: ${falta.map(k=>AUTO_N[k]).join(', ')}.</span>`;
    if(sug.some(k=>pon.includes(k)))h+=`<br>El asesor no venía en la póliza; puse ${esc(o.asesor)} porque es quien llevas con ${esc(o.seguro)}.`;
    if(o.junto&&pon.includes('nombre'))h+=`<br>En la póliza dice "${esc(o.junto)}"; lo puse como tu cliente ${esc(o.nombre)}.`;
    if(!pon.includes('nombre')&&o.enPoliza&&!contiene(o.enPoliza,F.elements.nombre.value)&&!contiene(F.elements.nombre.value,o.enPoliza))h+=`<br><span class="miss">Ojo: la póliza está a nombre de ${esc(o.enPoliza)}.</span>`;
    if(dif.length){autoPend={o:previo,dif};h+=`<br><b>Cambié lo que no coincidía:</b> ${dif.map(k=>`${AUTO_N[k]}: ${esc(vis(k,o[k]))}`).join(', ')}. <button type="button" class="ghost" id="autoUsar">Dejar como estaba</button>`}
    if(o.renovacion)h=`<b>Vigencia: del ${esc(fShort(parse(o.vigDesde)))} al ${esc(fShort(parse(o.renovacion)))}.</b>${o.dudaFecha?' <span class="miss">Revísala, no venía muy clara.</span>':''}<br>`+h;
    msg.innerHTML=h;borrador();avisaRep();
  }catch(e){msg.textContent=e&&e.name==='PasswordException'?'Este PDF tiene contraseña. Ábrelo, guárdalo sin contraseña y súbelo otra vez.':'No se pudo leer el archivo. '+(e&&e.message||'')}
  finally{$('#autoBtn').disabled=false}
}
$('#autoBtn').addEventListener('click',()=>$('#autoIn').click());
$('#autoIn').addEventListener('change',e=>{const f=e.target.files[0];e.target.value='';if(f)autoLlenar(f)});
$('#autoMsg').addEventListener('click',e=>{if(e.target.id==='noRen'&&autoArch){const f=autoArch;descartar();openEdit(null);autoLlenar(f,true);return}if(e.target.id==='autoUsar'&&autoPend){ponerAuto(autoPend.o,autoPend.dif);autoPend=null;borrador();$('#autoMsg').innerHTML='<b>Listo, dejé lo que tenías.</b>'}});
F.addEventListener('input',e=>{if(e.isTrusted)e.target.classList.remove('auto')});
function isDup(p){return P.some(x=>misma(x,p))}
async function doImport(replace){
  const t=Date.now().toString(36);
  let rows=impRows.map((p,i)=>({...p,id:'p'+t+i.toString(36)}));
  let skipped=0,renov=0;
  if(replace){await DB.clear('polizas');await DB.clear('archivos');P=[]}
  else{
    const quedan=[],hechas=new Set();
    for(const p of rows){
      const a=P.filter(x=>!hechas.has(x.id)&&esRen(p,x)).sort((x,y)=>x.renovacion<y.renovacion?1:-1)[0];
      if(P.some(x=>misma(x,p)&&!esRen(p,x))){skipped++;continue}
      if(!a){quedan.push(p);continue}
      const nv=Object.fromEntries(Object.entries(p).filter(([k,v])=>!['id','archivos','contactado'].includes(k)&&v!==''&&v!==0&&v!==undefined));
      const n={...a,...SIN_COM,...nv,id:a.id,contactado:'',historial:cierraPeriodo(a),vigDesde:p.vigDesde||a.renovacion,pagos:[],comisiones:[]};
      for(const k of ['estadoPago','pagoComision','comDep'])if(!(k in nv))delete n[k];
      if('estadoPago' in nv||'pagoComision' in nv){delete n.pagos;delete n.comisiones}
      if(await save(n)){hechas.add(a.id);renov++}
    }
    rows=quedan;
  }
  await DB.putMany('polizas',rows);P=await DB.all('polizas');askPersist();
  close('#ovImp');render();go('avisos');
  toast(`${rows.length} pólizas importadas${renov?`, ${renov} renovada${renov===1?'':'s'}`:''}${skipped?`, ${skipped} repetidas omitidas`:''}`);
}
$('#impAdd').addEventListener('click',()=>doImport(false));
$('#impRep').addEventListener('click',()=>confirmBox('¿Reemplazar todo?',`Se borrarán las ${P.length} pólizas actuales (con sus pagos y archivos) y quedarán solo las ${impRows.length} del Excel.`,'Sí, reemplazar',()=>doImport(true)));

/* ===== Exportar a Excel ===== */
const EXP_H=['Nombre','Teléfono','Empresa','Aseguradora','Póliza','Tipo','Auto / descripción','Estatus','Renovación','Asesor','Valor de la póliza','Pagado','% pagado','Saldo','Estado de pago','Comisión','% comisión','Comisión neta','Comisión depositada','Fecha depósito comisión','Último contacto','Comentarios','Forma de pago','Pago de cada periodo','Comisión de cada periodo','Inicio de vigencia','Año del auto','No. de serie','No. de motor','Placas','Uso','Dirección del inmueble','Tipo de inmueble','Suma asegurada','Deducible','Coaseguro','Beneficiarios','Personas aseguradas'];
function xlsBlob(sheets){
  const wb=XLSX.utils.book_new();
  const ser=d=>(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())-Date.UTC(1899,11,30))/864e5;
  for(const [name,aoa0,widths] of sheets){const aoa=aoa0.map(r=>r.map(v=>v instanceof Date?{t:'n',v:ser(v),z:'dd/mm/yyyy'}:v));const ws=XLSX.utils.aoa_to_sheet(aoa);if(widths)ws['!cols']=widths.map(w=>({wch:w}));XLSX.utils.book_append_sheet(wb,ws,name)}
  const out=XLSX.write(wb,{bookType:'xlsx',type:'array'});
  return new Blob([out],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
$('#xlsOut').addEventListener('click',async()=>{
  if(!window.XLSX){toast('Cargando, intenta de nuevo');return}
  if(!P.length){toast('No hay pólizas para exportar');return}
  const sorted=[...P].sort((a,b)=>norm(a.nombre).localeCompare(norm(b.nombre)));
  const rows=[EXP_H,...sorted.map(p=>{const y=pay(p),c=com(p),d=parse(p.renovacion),ld=c.deps.length?c.deps[c.deps.length-1].fecha:'';
    return [p.nombre,p.telefono,p.empresa,p.seguro,p.poliza,p.tipo,p.datos,p.estatus,d||'',p.asesor,y.valor||'',y.st==='unk'?'':y.pagado,y.valor&&y.st!=='unk'?Math.round(y.pct)+'%':'',y.st==='unk'?'':y.saldo,y.label,c.monto||'',c.pct?c.pct+'%':'',c.neto||'',c.dep?'Sí':'No',ld?parse(ld):'',p.contactado?parse(p.contactado):'',p.comentarios,FORMAS[p.formaPago]?perTxt(p):'',esPlazos(p)?r2(cuotaMonto(p)):'',esPlazos(p)?cuotaCom(p):'',...DETK.map(k=>k==='vigDesde'?parse(p[k])||'':k==='suma'?num(p[k])||'':p[k]||''),(p.personas||[]).map(x=>x.nombre+(x.par||x.nac?` (${x.par||''}|${x.nac||''})`:'')).join('; ')]})];
  const pagos=[['Nombre','Póliza','Fecha','Monto','Forma de pago','Nota']];
  sorted.forEach(p=>(p.pagos||[]).forEach(x=>pagos.push([p.nombre,p.poliza,parse(x.fecha)||'',num(x.monto),x.metodo||'',x.nota||''])));
  const coms=[['Nombre','Póliza','Asesor','Mes','Fecha en que se cobró','Monto','Nota']];
  sorted.forEach(p=>(p.comisiones||[]).forEach(x=>coms.push([p.nombre,p.poliza,p.asesor||'',x.cuota?mesTxt(x.cuota):'',parse(x.fecha)||'',num(x.monto),x.nota||''])));
  porCobrar().forEach(x=>coms.push([x.p.nombre,x.p.poliza,x.p.asesor||'',x.key?mesTxt(x.key):'','Por cobrar',x.monto||'','']));
  const blob=xlsBlob([['Cartera',rows,[26,14,22,12,18,12,24,12,12,16,12,10,9,10,13,10,9,10,10,12,12,30,14,12,12]],['Pagos',pagos,[26,18,12,10,16,30]],['Comisiones',coms,[26,18,18,16,18,10,30]]]);
  const f=new File([blob],`cartera-polizas-${stamp()}.xlsx`,{type:blob.type});
  if(!(await shareFile(f,'Cartera de pólizas')))downloadBlob(f,f.name);
});
$('#xlsTpl').addEventListener('click',async()=>{
  if(!window.XLSX){toast('Cargando, intenta de nuevo');return}
  const ej=new Date(today().getFullYear()+1,2,15);
  const aoa=[['Nombre','Teléfono','Empresa','Aseguradora','Póliza','Tipo','Auto / descripción','Renovación','Valor de la póliza','% comisión','Comisión','Asesor','Estado de pago','Forma de pago','Comentarios'],
    ['Juan Pérez (ejemplo, bórralo)','55 1234 5678','','Axa','123456789','Auto','Versa 2022',ej,8500,'3.8%',323,'','Pagada','Anual','']];
  const blob=xlsBlob([['Clientes',aoa,[28,14,20,12,16,10,22,12,12,10,10,14,13,24]]]);
  const f=new File([blob],'plantilla-clientes.xlsx',{type:blob.type});
  if(!(await shareFile(f,'Plantilla de clientes')))downloadBlob(f,f.name);
});

/* ===== Borrar todo ===== */
$('#wipe').addEventListener('click',()=>confirmBox('¿Borrar todos los datos?',`Se borrarán las ${P.length} pólizas, sus pagos y archivos ${S?'de tu cuenta y de todos tus dispositivos':'de este dispositivo'}. Si no tienes respaldo, no se pueden recuperar.`,'Sí, borrar todo',async()=>{
  await DB.clear('polizas');await DB.clear('archivos');const {firma:f,alerta}=cfg;cfg={};await setCfg({firma:f||'',alerta:alerta||10});P=[];render();go('avisos');toast('La app quedó en ceros');
}));

/* ===== Instalar ===== */
let installEvt=null;
const isStandalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const isIOS=/iphone|ipad|ipod/i.test(navigator.userAgent);
function updInstall(){
  const st=isStandalone();
  $('#apkBtn').href=APK_URL;$('#banApk').href=APK_URL;
  if(APP){$('#boxInst').hidden=true;$('#banInst').hidden=true;return}
  $('#boxInst').hidden=st;
  if(IS_ANDROID&&!st){
    $('#apkBtn').hidden=false;$('#banApk').hidden=false;$('#banInstBtn').hidden=true;
    $('#banInst').hidden=cfg.instOculto===true;
    $('#instTxt').textContent='Descarga la app para Android y ábrela para instalarla. Queda con su propio ícono, no necesita Chrome y te manda avisos aunque esté cerrada. Si el teléfono pregunta, permite instalar apps de este origen.';
    $('#instBtn').hidden=!installEvt;$('#instBtn').textContent='O instalar desde Chrome';
    return;
  }
  $('#apkBtn').hidden=true;$('#banApk').hidden=true;$('#banInstBtn').hidden=false;
  $('#banInst').hidden=st||!installEvt||cfg.instOculto===true;
  if(isIOS){$('#instTxt').textContent='En el iPhone: abre este link en Safari, toca el botón Compartir (el cuadrito con flecha) y elige "Agregar a pantalla de inicio".';$('#instBtn').hidden=true}
  else if(!installEvt){$('#instTxt').textContent='En Chrome: toca el menú ⋮ (arriba a la derecha) y elige "Instalar app" o "Agregar a la pantalla principal". Queda con su propio ícono y funciona sin internet.';$('#instBtn').hidden=true}
  else{$('#instBtn').hidden=false}
}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvt=e;updInstall()});
window.addEventListener('appinstalled',()=>{installEvt=null;updInstall();toast('App instalada')});
async function doInstall(){if(!installEvt)return;installEvt.prompt();const r=await installEvt.userChoice.catch(()=>null);installEvt=null;updInstall();if(r&&r.outcome==='dismissed')setCfg({instOculto:true}).then(updInstall)}
$('#instBtn').addEventListener('click',doInstall);$('#banInstBtn').addEventListener('click',doInstall);

/* ===== Notificaciones ===== */
const dueToday=()=>P.filter(p=>{const i=info(p);return i.cls==='urg'});
const cobMensual=()=>porCobrar().filter(x=>x.key);
async function notify(force){
  if(!('Notification' in window)||Notification.permission!=='granted')return;
  if(!force&&cfg.ultimoAviso===stamp())return;
  const due=dueToday(),cb=cobMensual();if(!due.length&&!cb.length){if(force)toast('Notificaciones activadas. Hoy no hay pendientes.');return}
  const reg=await navigator.serviceWorker?.ready.catch(()=>null);
  const title=[due.length?`${due.length} póliza${due.length>1?'s':''} por renovar`:'',cb.length?`${cb.length} comisi${cb.length>1?'ones':'ón'} por cobrar`:''].filter(Boolean).join(' y ');
  const body=[...due.slice(0,4).map(p=>`${p.nombre}${p.datos?' – '+p.datos:''} (${info(p).txt.toLowerCase()})`),...cb.slice(0,3).map(x=>`Comisión: ${x.p.nombre}, ${mesTxt(x.key)}`)].join('\n');
  try{if(reg)await reg.showNotification(title,{body,icon:'icon-192.png',badge:'icon-192.png',tag:'renovaciones'});else new Notification(title,{body,icon:'icon-192.png'})}catch{}
  await setCfg({ultimoAviso:stamp()});
}
function syncApp(){
  // la revisión diaria en segundo plano (sw.js) lee de aquí las comisiones que ya tocan
  const ca=[...cobMensual().map(x=>({f:x.fecha,n:x.p.nombre})),...cobrosFuturos().map(x=>({f:x.fecha,n:x.p.nombre}))];
  if(DB.db&&JSON.stringify(ca)!==JSON.stringify(cfg.comAvisos||[]))setCfg({comAvisos:ca}).catch(()=>{});
  if(!APP)return;
  const out=[];const now=Date.now();
  for(const p of P){
    const d=parse(p.renovacion);if(!d||!viva(p))continue;
    const body=`${p.poliza?'Póliza '+p.poliza+' · ':''}${p.seguro||''}. Vence el ${fLong(d)}.`;
    const a=new Date(d);a.setDate(a.getDate()-ALERTA);a.setHours(10,0,0,0);
    if(a.getTime()>now)out.push({id:p.id+'-a',title:`Renovar en ${ALERTA} días: ${p.nombre}${p.datos?' – '+p.datos:''}`,body,at:a.getTime()});
    const b=new Date(d);b.setDate(b.getDate()-1);b.setHours(10,0,0,0);
    if(b.getTime()>now)out.push({id:p.id+'-b',title:`Vence mañana: ${p.nombre}${p.datos?' – '+p.datos:''}`,body,at:b.getTime()});
  }
  // comisiones: el día que toca y otra vez una semana después si no la has marcado
  const a10=(f,mas)=>{const d=parse(f);d.setDate(d.getDate()+mas);d.setHours(10,30,0,0);return d.getTime()};
  for(const x of [...cobMensual().map(x=>({...x,titulo:`Falta cobrar comisión: ${x.p.nombre}`,cuerpo:`${mesTxt(x.key)}${x.monto?' · '+money2(x.monto):''}${x.p.asesor?' · '+x.p.asesor:''}`})),...cobrosFuturos()])
    for(const mas of [0,7,14]){const at=a10(x.fecha,mas);if(at>now)out.push({id:`${x.p.id}-c${mas}-${x.key}`,title:x.titulo,body:x.cuerpo,at})}
  out.sort((a,b)=>a.at-b.at);
  const js=JSON.stringify(out);if(js===syncApp.last)return;syncApp.last=js;
  try{APP.schedule(js)}catch{}
}
function updNotif(){
  if(APP){
    const on=APP.notifEnabled();
    $('#notifBtn').textContent=on?'Probar aviso':'Activar avisos';
    $('#notifMsg').textContent=on?`Avisos activados: te llegará una notificación ${ALERTA} días antes y un día antes de cada renovación, a las 10 de la mañana, aunque la app esté cerrada. También el día que toque cobrar la comisión de una póliza en pagos.`:'Activa los avisos para recibir notificaciones de las renovaciones.';
    return;
  }
  if(!('Notification' in window)){$('#notifBtn').hidden=true;$('#notifMsg').textContent='Este navegador no permite notificaciones; usa las alertas de calendario.';return}
  const g=Notification.permission;
  $('#notifBtn').textContent=g==='granted'?'Probar notificación':'Activar notificaciones';
  $('#notifMsg').textContent=g==='granted'?'Notificaciones activadas.':g==='denied'?'Las notificaciones están bloqueadas. Actívalas en los ajustes de Chrome para este sitio.':'';
}
$('#notifBtn').addEventListener('click',async()=>{
  if(APP){
    if(APP.notifEnabled()){const due=dueToday();APP.testNotif(due.length?`${due.length} póliza${due.length>1?'s':''} por renovar`:'Avisos funcionando',due.length?due.slice(0,4).map(p=>p.nombre+(p.datos?' – '+p.datos:'')).join('\n'):'Así te llegarán los avisos de renovación.')}
    else{APP.requestNotif();setTimeout(updNotif,4000)}
    return;
  }
  const r=await Notification.requestPermission();updNotif();
  if(r!=='granted')return;
  try{const reg=await navigator.serviceWorker.ready;if('periodicSync' in reg){await reg.periodicSync.register('revisar-renovaciones',{minInterval:12*3600*1000})}}catch{}
  notify(true);
});

/* ===== Cuenta y nube: la misma cartera en celular y computadora =====
   Se entra con Google. La cartera viaja y se guarda cifrada con una llave propia de cada cuenta, que custodia el servidor.
   La app sigue trabajando con lo guardado en el dispositivo; la nube se pone al día cuando hay internet. */
const NUBE_URL='https://polizor.floot.app/_api/nube';
const TROZO=2000000,MAX_ARCH=15000000;
let S=null; // {token,usuario,dk,rev,revs:{id:versión},pend:{id:n}}
let nubeMsg='',nubeOcupada=false,nubeOtra=false,nubeT=0,nubeN=1;
const crudo={put:DB.put.bind(DB),del:DB.del.bind(DB),clear:DB.clear.bind(DB),putMany:DB.putMany.bind(DB)};
const guardaS=()=>crudo.put('config',S,'nube');
/* cada escritura local queda anotada como pendiente de subir */
async function marca(ids){if(!S||!ids.length)return;for(const id of ids)S.pend[id]=nubeN++;await guardaS();pronto()}
const PRE={polizas:'p:',archivos:'m:'};
/* una escritura a la vez: así lo que baja de la nube nunca pisa lo que se está guardando */
let cola=Promise.resolve();const enCola=f=>{const r=cola.then(f);cola=r.catch(()=>{});return r};
DB.put=(s,v,k)=>PRE[s]?enCola(async()=>{await marca([PRE[s]+v.id]);return crudo.put(s,v,k)}):crudo.put(s,v,k);
DB.del=(s,k)=>PRE[s]?enCola(async()=>{await marca([PRE[s]+k]);return crudo.del(s,k)}):crudo.del(s,k);
DB.putMany=(s,a)=>enCola(async()=>{if(PRE[s])await marca(a.map(v=>PRE[s]+v.id));return crudo.putMany(s,a)});
DB.clear=s=>enCola(async()=>{if(PRE[s]&&S){const l=await DB.all(s);await marca([...l.map(v=>PRE[s]+v.id),...(s==='polizas'?l.flatMap(p=>(p.archivos||[]).map(f=>'m:'+f.id)):[])])}return crudo.clear(s)});
/* cifrado */
const b64=u=>{let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s)};
const deB64=t=>Uint8Array.from(atob(t),c=>c.charCodeAt(0));
const hex=u=>[...u].map(x=>x.toString(16).padStart(2,'0')).join('');
const txt8=s=>new TextEncoder().encode(s);
const llaveDe=raw=>crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
async function cifra(k,bytes,id){const iv=crypto.getRandomValues(new Uint8Array(12)),c=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:txt8(id)},k,bytes)),o=new Uint8Array(12+c.length);o.set(iv);o.set(c,12);return b64(o)}
async function descifra(k,t,id){const u=deB64(t);return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:u.subarray(0,12),additionalData:txt8(id)},k,u.subarray(12)))}
class NubeError extends Error{constructor(m,st){super(m);this.st=st}}
async function api(o){
  let r;try{r=await fetch(NUBE_URL,{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify(o)})}catch{throw new NubeError('Sin conexión.',0)}
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw new NubeError(j.error||'El servicio no respondió. Intenta más tarde.',r.status);
  return j;
}
const limpia=o=>JSON.parse(JSON.stringify(o));
/* une dos versiones de la misma póliza sin perder pagos, comisiones ni archivos de ninguna */
function unir(gana,otra){
  const n={...otra,...gana};
  for(const k in otra)if((n[k]===''||n[k]===undefined||n[k]===0)&&otra[k])n[k]=otra[k];
  for(const k of ['pagos','comisiones','archivos','historial']){
    const a=gana[k]||[],b=otra[k]||[];
    if(b.length){const ya=new Set(a.map(x=>k==='archivos'?x.id:JSON.stringify(x)));n[k]=[...a,...b.filter(x=>!ya.has(k==='archivos'?x.id:JSON.stringify(x)))]}
    else if(k in gana)n[k]=gana[k];else delete n[k];
  }
  return n;
}
const appCfg=()=>({firma:cfg.firma||'',alerta:cfg.alerta||10});
const setCfg0=setCfg;
setCfg=async patch=>{const a=JSON.stringify(appCfg());await setCfg0(patch);if(S&&JSON.stringify(appCfg())!==a)await marca(['c:app'])};
const leeDoc=async(k,d)=>JSON.parse(new TextDecoder().decode(await descifra(k,d.data,d.id)));
/* aplica en el dispositivo un cambio que viene de la nube */
async function aplica(k,d){
  if(S.revs[d.id]===d.rev)return false;
  const t=d.id.slice(0,2),id=d.id.slice(2),nub=t==='p:'&&d.data!==null?await leeDoc(k,d):null;
  return enCola(async()=>{
  if(!S)return false;const mio=d.id in S.pend;
  if(t==='p:'){
    const loc=await DB.get('polizas',id);
    if(d.data===null){if(!mio||!loc)await crudo.del('polizas',id)}
    else{if(!mio)await crudo.put('polizas',nub);else if(loc)await crudo.put('polizas',unir(loc,nub))}
  }else if(t==='m:'){if(d.data===null&&!mio)await crudo.del('archivos',id)}
  else if(d.id==='c:app'&&d.data!==null&&!mio){await setCfg0(await leeDoc(k,d));applyCfg()}
  S.revs[d.id]=d.rev;return true;
  });
}
async function subeUno(k,id){
  const t=id.slice(0,2),x=id.slice(2);
  if(t==='p:'){const p=await DB.get('polizas',x);return p?cifra(k,txt8(JSON.stringify(p)),id):null}
  if(t==='c:')return cifra(k,txt8(JSON.stringify(appCfg())),id);
  const a=await DB.get('archivos',x);if(!a)return null;
  if(a.blob.size>MAX_ARCH){toast(`"${a.name}" pesa más de 15 MB: se queda solo en este dispositivo`);return undefined}
  const n=Math.max(1,Math.ceil(a.blob.size/TROZO));
  for(let i=0;i<n;i++){const f=`f:${x}:${i}`;await api({op:'subir',token:S.token,docs:[{id:f,data:await cifra(k,new Uint8Array(await a.blob.slice(i*TROZO,(i+1)*TROZO).arrayBuffer()),f),base:0}]})}
  return cifra(k,txt8(JSON.stringify({name:a.name,type:a.type,n})),id);
}
function pronto(){clearTimeout(nubeT);nubeT=setTimeout(sincroniza,1200);pintaNube()}
async function sincroniza(){
  if(!S||!S.token)return;if(nubeOcupada){nubeOtra=true;return}
  nubeOcupada=true;nubeMsg='Sincronizando…';pintaNube();
  try{
    const k=await llaveDe(deB64(S.dk));
    for(let v=0;v<5;v++){
      let r;
      do{let cambio=false;r=await api({op:'traer',token:S.token,desde:S.rev});for(const d of r.docs)cambio=await aplica(k,d)||cambio;S.rev=r.rev;await guardaS();if(cambio){await enCola(async()=>{P=await DB.all('polizas')});render()}}while(r.mas);
      const ids=Object.keys(S.pend).sort((a,b)=>(a[0]==='m')-(b[0]==='m'));if(!ids.length)break;
      let lote=[],peso=0,choque=false;
      const manda=async()=>{
        if(!lote.length)return;const l=lote;lote=[];peso=0;
        const x=await api({op:'subir',token:S.token,docs:l.map(({id,data})=>({id,data,base:S.revs[id]||0}))});
        for(const g of x.guardados){S.revs[g.id]=g.rev;if(S.pend[g.id]===l.find(y=>y.id===g.id).n)delete S.pend[g.id]}
        if(x.choques.length)choque=true;await guardaS();
      };
      for(const id of ids){
        let n;const data=await (id[0]==='p'?enCola(()=>{n=S.pend[id];return subeUno(k,id)}):(n=S.pend[id],subeUno(k,id)));if(n===undefined)continue;
        if(data===undefined){delete S.pend[id];await guardaS();continue}
        lote.push({id,data,n});peso+=(data||'').length;if(lote.length>=100||peso>1500000)await manda();
      }
      await manda();
      if(!choque&&!Object.keys(S.pend).length)break;
    }
    nubeMsg='';
  }catch(e){
    if(!S)return;
    if(e.st===401){S.token='';await guardaS();nubeMsg='Tu sesión terminó. Vuelve a entrar.'}
    else nubeMsg=e.st===0?'Sin internet. Los cambios se suben cuando vuelva.':e instanceof NubeError?e.message:'No se pudo sincronizar.';
  }finally{nubeOcupada=false;pintaNube();if(nubeOtra){nubeOtra=false;pronto()}}
}
/* archivo que está en la cuenta pero no en este dispositivo */
async function bajaArchivo(id){
  if(!S||!S.token)return null;
  const k=await llaveDe(deB64(S.dk)),m=await api({op:'archivo',token:S.token,id:'m:'+id});if(!m.data)return null;
  const {name,type,n}=await leeDoc(k,{id:'m:'+id,data:m.data}),parts=[];
  for(let i=0;i<n;i++){const f=`f:${id}:${i}`,r=await api({op:'archivo',token:S.token,id:f});if(!r.data)return null;parts.push(await descifra(k,r.data,f))}
  const a={id,name,type,blob:new Blob(parts,{type})};await crudo.put('archivos',a);return a;
}
async function entrarCuenta(r){
  const usuario=r.usuario,dk=deB64(r.llave);
  if(S&&S.dk!==r.llave){api({op:'salir',token:r.token}).catch(()=>{});throw new NubeError(`En este dispositivo hay una cartera de ${S.usuario}. Entra con esa cuenta de Google.`,403)}
  if(S){S.token=r.token;S.usuario=usuario;await guardaS();nubeMsg='';return 0}
  // primera vez en este dispositivo: junta lo que ya tenía con lo de la cuenta
  const N={token:r.token,usuario,dk:b64(dk),rev:0,revs:{},pend:{}},k=await llaveDe(dk),nube=[],enM=new Set();let conf=null,t;
  do{t=await api({op:'traer',token:r.token,desde:N.rev});for(const d of t.docs){N.revs[d.id]=d.rev;if(d.data===null)continue;if(d.id[0]==='p')nube.push(await leeDoc(k,d));else if(d.id[0]==='m')enM.add(d.id);else if(d.id==='c:app')conf=await leeDoc(k,d)}N.rev=t.rev}while(t.mas);
  const loc=await DB.all('polizas'),arch=await DB.all('archivos'),sobran=[];let juntas=0;
  for(const p of loc){
    const i=nube.findIndex(x=>x.id===p.id||misma(x,p));
    if(i<0){nube.push(p);N.pend['p:'+p.id]=nubeN++;continue}
    const u=limpia({...unir(nube[i],p),id:nube[i].id});if(JSON.stringify(u)!==JSON.stringify(nube[i])){nube[i]=u;N.pend['p:'+u.id]=nubeN++}
    if(p.id!==nube[i].id)sobran.push(p.id);juntas++;
  }
  for(const a of arch)if(!enM.has('m:'+a.id))N.pend['m:'+a.id]=nubeN++;
  await crudo.putMany('polizas',nube);for(const id of sobran)await crudo.del('polizas',id);
  if(conf)await setCfg0(conf);else N.pend['c:app']=nubeN++;
  S=N;await guardaS();applyCfg();P=await DB.all('polizas');nubeMsg='';render();return juntas;
}
async function salirCuenta(){
  await sincroniza();
  const falta=S?Object.keys(S.pend).length:0;
  confirmBox('¿Cerrar sesión?',falta?`OJO: hay ${falta} cambio${falta===1?'':'s'} que no se ha${falta===1?'':'n'} subido a tu cuenta y se perderá${falta===1?'':'n'}. Conéctate a internet y sincroniza antes de salir.`:'Tu cartera se quita de este dispositivo y sigue guardada en tu cuenta. Al volver a entrar la recuperas.',falta?'Salir y perderlos':'Cerrar sesión',async()=>{
    const tk=S.token;S=null;clearTimeout(nubeT);await crudo.del('config','nube');await quitaBorrador();await crudo.clear('polizas');await crudo.clear('archivos');
    const {instOculto,notifPedido}=cfg;cfg={instOculto,notifPedido};await setCfg0({});applyCfg();P=[];nubeMsg='';render();pintaNube();
    if(tk)api({op:'salir',token:tk}).catch(()=>{});toast('Sesión cerrada');
  });
}
function pintaNube(){
  const on=!!(S&&S.token),n=S?Object.keys(S.pend).length:0;
  $('#ctaIn').hidden=on;$('#ctaOn').hidden=!on;
  if(on)$('#ctaQuien').textContent=S.usuario;
  const e=nubeMsg||(n?`${n} cambio${n===1?'':'s'} por subir.`:'Todo está al día en tu cuenta.');
  $('#ctaEst').textContent=on?e:nubeMsg;
  $('#nubeEst').textContent=on?(nubeOcupada?'Sincronizando…':nubeMsg?'Sin sincronizar':n?'Por subir':'Sincronizado'):S?'Vuelve a entrar':'Iniciar sesión';
  $('#banSes').hidden=!(S&&!S.token);
}
/* entrar con Google: se abre una página aparte (Google no deja entrar dentro de otra app) y aquí se espera la autorización */
const ENTRAR_URL='https://polizor.floot.app/entrar',ESPERA=10*60000;
let reto=null,retoT=0,canjeando=false; // {prueba,reto,t}: t = cuándo se tocó el botón
async function nuevoReto(){
  const prueba=hex(crypto.getRandomValues(new Uint8Array(32)));
  reto={prueba,reto:hex(new Uint8Array(await crypto.subtle.digest('SHA-256',txt8(prueba)))),t:0};pintaReto();
}
function pintaReto(){
  const w=!!(reto&&reto.t);$('#ctaGo').href=reto?ENTRAR_URL+'#c='+reto.reto:'#';
  $('#ctaEsp').hidden=!w;$('#ctaGoT').textContent=w?'Abrir Google otra vez':'Continuar con Google';
  if(w)$('#ctaNum').textContent=parseInt(reto.reto.slice(0,8),16)%90+10;
}
async function finReto(){clearTimeout(retoT);await crudo.del('config','reto');await nuevoReto()}
$('#ctaGo').addEventListener('click',e=>{
  if(!reto){e.preventDefault();return}
  reto.t=Date.now();$('#ctaErr').textContent='';crudo.put('config',reto,'reto');setTimeout(pintaReto,300);clearTimeout(retoT);retoT=setTimeout(canjea,2500);
});
$('#ctaNo').addEventListener('click',finReto);
async function canjea(){
  clearTimeout(retoT);if(canjeando||!reto||!reto.t)return;
  if(Date.now()-reto.t>ESPERA){await finReto();$('#ctaErr').textContent='Pasó mucho tiempo. Toca el botón para intentar otra vez.';return}
  canjeando=true;const mio=reto;let r=null;
  try{r=await api({op:'canjear',prueba:mio.prueba})}catch{}
  if(r&&r.token&&reto!==mio){api({op:'salir',token:r.token}).catch(()=>{});r=null}
  if(r&&r.token){
    try{const j=await entrarCuenta(r);$('#ctaErr').textContent='';toast(`Listo, ya entraste${j?`. Junté ${j} póliza${j===1?'':'s'} que ya estaba${j===1?'':'n'} en los dos lados`:''}`);sincroniza()}
    catch(x){$('#ctaErr').textContent=x instanceof NubeError&&x.st?x.message:'No se pudo abrir la cuenta. Intenta otra vez.'}
    await finReto();pintaNube();
  }
  canjeando=false;if(reto&&reto.t){clearTimeout(retoT);retoT=setTimeout(canjea,2500)}
}
$('#ctaSync').addEventListener('click',sincroniza);$('#ctaOut').addEventListener('click',salirCuenta);
window.addEventListener('online',()=>sincroniza());window.addEventListener('focus',()=>{canjea();if(Date.now()-(sincroniza.t||0)>20000){sincroniza.t=Date.now();sincroniza()}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){canjea();sincroniza()}else if(S&&Object.keys(S.pend).length){clearTimeout(nubeT);sincroniza()}});
/* con la app abierta, cada minuto trae lo que se cambió en el otro dispositivo */
setInterval(()=>{if(S&&S.token&&!document.hidden)sincroniza()},60000);
async function abreNube(){S=(await DB.get('config','nube'))||null;if(S)nubeN=Math.max(0,...Object.values(S.pend))+1;pintaNube();const g=await DB.get('config','reto');if(g&&g.t&&Date.now()-g.t<ESPERA){reto=g;pintaReto();canjea()}else await nuevoReto();if(S)sincroniza()}

/* ===== Inicio ===== */
function applyCfg(){firma=cfg.firma||'';ALERTA=cfg.alerta||10;$('#firma').value=firma;$('#diasAl').value=ALERTA}
(async()=>{
  if(!window.AndroidApp&&'serviceWorker' in navigator){navigator.serviceWorker.register('sw.js').catch(()=>{})}
  try{
    await DB.open();
    cfg=(await DB.get('config','app'))||{};applyCfg();
    P=await DB.all('polizas');loaded=true;await abreNube();await recuperaBorrador();
  }catch(e){$('#status').textContent='Este navegador no permite guardar datos (¿modo incógnito?). Abre el link en Chrome normal.';loaded=true}
  render();updInstall();updNotif();if(!APP)notify(false);syncApp();
  if(APP&&!APP.notifEnabled()&&!cfg.notifPedido){APP.requestNotif();setCfg({notifPedido:true});setTimeout(updNotif,5000)}
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){render();updNotif();if(!APP)notify(false)}});
})();
