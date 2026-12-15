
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
const comOf=p=>({monto:num(p.comMonto??p.comision),pct:num(p.comPct??p.pct),neto:num(p.comNeto??p.neto)});
function pay(p){
  const valor=valorOf(p);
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
  if(!('comisiones' in p)){
    const dep=norm(p.pagoComision)==='cobrada'||['si','depositada'].includes(norm(p.comDep));
    return{...c,dep,legacy:dep,recibido:dep?c.monto:0,deps:[],label:dep?'Depositada':'Pendiente'};
  }
  const deps=[...(p.comisiones||[])].sort((a,b)=>a.fecha<b.fecha?-1:1);
  const recibido=deps.reduce((s,x)=>s+num(x.monto),0);
  const dep=deps.length>0&&(c.monto<=0||recibido>=c.monto-0.5);
  return{...c,dep,recibido,deps,label:dep?'Depositada':recibido>0?'Depósito parcial':'Pendiente'};
}
const payChip=p=>{const y=pay(p);return `<span class="pc ${y.st}">${esc(y.label)}</span>`};
let P=[],cfg={},firma='',filtro='todos',editId=null,editFiles=[],msgId=null,fichaId=null,loaded=false;
const openCl=new Set(),closedSec=new Set(['pro']);

$('#hoy').textContent='Hoy es '+today().toLocaleDateString('es-MX',{weekday:'long',day:'numeric',month:'long'});

function info(p){
  const d=parse(p.renovacion);
  if(!d)return{d:null,dias:null,cls:'sin',txt:'Sin fecha'};
  const dias=Math.round((d-today())/864e5);
  if(p.estatus==='Cancelada')return{d,dias,cls:'ok',txt:'Cancelada'};
  if(dias<0)return{d,dias,cls:'ven',txt:`Venció hace ${-dias} día${dias===-1?'':'s'}`};
  if(dias===0)return{d,dias,cls:'urg',txt:'Vence hoy'};
  if(dias<=ALERTA)return{d,dias,cls:'urg',txt:`Vence en ${dias} día${dias===1?'':'s'}`};
  if(dias<=30)return{d,dias,cls:'pro',txt:`En ${dias} días`};
  return{d,dias,cls:'ok',txt:fShort(d)};
}
const desc=p=>[p.datos||p.tipo,p.seguro].filter(Boolean).join(' · ');

function row(p,withName,quick){
  const i=info(p);
  const l1=withName?esc(p.nombre):(p.poliza?esc(p.poliza):'<span class="miss">Sin número de póliza</span>');
  const l2=withName?(p.poliza?esc(p.poliza)+' · ':'<span class="miss">Sin no. póliza</span> · ')+esc(desc(p)):esc(desc(p)||p.tipo||'');
  const ctc=p.contactado?`<span class="l3 ctc">Contactado ${esc(fShort(parse(p.contactado)))}</span>`:'';
  return `<div class="r" data-id="${esc(p.id)}">
    <button class="main" data-a="ficha"><span class="l1">${l1}</span><span class="l2">${l2}</span>${ctc}</button>
    <div class="side"><span class="st ${i.cls}">${esc(i.txt)}</span>${p.estatus==='Cancelada'?'':payChip(p)}${quick?`<button class="${i.cls==='urg'?'acc':'ghost'}" data-a="msg">Mensaje</button>`:''}</div>
  </div>`;
}

function render(){
  const all=P.map(p=>({p,i:info(p)}));
  const by=c=>all.filter(x=>x.i.cls===c);
  const urg=by('urg').sort((a,b)=>a.i.dias-b.i.dias),ven=by('ven').sort((a,b)=>b.i.dias-a.i.dias),pro=by('pro').sort((a,b)=>a.i.dias-b.i.dias);
  $('#kUrg').textContent=loaded?urg.length:'–';$('#kVen').textContent=loaded?ven.length:'–';$('#kTot').textContent=loaded?P.length:'–';
  $('#bdg').textContent=loaded&&urg.length+ven.length?urg.length+ven.length:'';
  const fill=(id,n,arr,empty)=>{$(n).textContent=arr.length;$(id).innerHTML=!loaded?'':arr.length?arr.map(x=>row(x.p,true,true)).join(''):`<div class="empty">${empty}</div>`};
  $('#tUrg').textContent=`Vencen en ${ALERTA} días o menos`;
  fill('#lUrg','#nUrg',urg,`Nada vence en los próximos ${ALERTA} días.`);
  $('#allUrg').hidden=urg.length<2;$('#allUrg').textContent=`Mandar recordatorio a los ${urg.length}, uno por uno`;
  urgIds=urg.map(x=>x.p.id);
  fill('#lVen','#nVen',ven,'No hay pólizas vencidas.');
  fill('#lPro','#nPro',pro,'Nada en los próximos 30 días.');
  document.querySelectorAll('#v-avisos details').forEach(d=>d.open=!closedSec.has(d.dataset.k));

  /* pagos */
  const act=P.filter(p=>p.estatus!=='Cancelada');
  const debe=act.filter(p=>['none','part'].includes(pay(p).st)).sort((a,b)=>(a.renovacion||'9')<(b.renovacion||'9')?-1:1);
  const comPend=act.filter(p=>pay(p).st==='paid'&&!com(p).dep);
  const unk=act.filter(p=>pay(p).st==='unk');
  const mes=iso(today()).slice(0,7);
  const recent=[];P.forEach(p=>(p.pagos||[]).forEach(x=>recent.push({p,x})));recent.sort((a,b)=>a.x.fecha<b.x.fecha?1:-1);
  if(loaded){
    $('#kSaldo').textContent=money(debe.reduce((s,p)=>s+pay(p).saldo,0));
    $('#kCom').textContent=money(comPend.reduce((s,p)=>s+Math.max(0,com(p).monto-com(p).recibido),0));
    $('#kMes').textContent=money(recent.filter(r=>(r.x.fecha||'').startsWith(mes)).reduce((s,r)=>s+num(r.x.monto),0));
  }
  $('#bdgPay').textContent=loaded&&debe.length?debe.length:'';
  const prow=(p,right,btn,act)=>`<div class="r" data-id="${esc(p.id)}"><button class="main" data-a="ficha"><span class="l1">${esc(p.nombre)}</span><span class="l2">${p.poliza?esc(p.poliza)+' · ':''}${esc(desc(p))}</span></button><div class="side">${right}${btn?`<button class="ghost" data-a="${act}">${btn}</button>`:''}</div></div>`;
  const pfill=(id,n,arr,html,empty)=>{$(n).textContent=arr.length;$(id).innerHTML=!loaded?'':arr.length?arr.map(html).join(''):`<div class="empty">${empty}</div>`};
  pfill('#lSaldo','#nSaldo',debe,p=>{const y=pay(p);return prow(p,`<span class="pc ${y.st}">${esc(y.label)}</span>${y.valor?`<span class="money">Debe ${money(y.saldo)}</span>`:''}`,'+ Pago','pay')},'Ningún cliente debe.');
  pfill('#lCom','#nCom',comPend,p=>{const c=com(p);return prow(p,`<span class="money">${c.monto?money2(c.monto):'Sin monto'}</span>`,'Depositada','com')},'No hay comisiones pendientes.');
  pfill('#lUnk','#nUnk',unk,p=>prow(p,`<span class="pc unk">Sin registro</span>`,'+ Pago','pay'),'Todas tienen registro.');
  const rec=recent.slice(0,20);
  $('#nRec').textContent=recent.length;
  $('#lRec').innerHTML=!loaded?'':rec.length?rec.map(({p,x})=>`<div class="r" data-id="${esc(p.id)}"><button class="main" data-a="ficha"><span class="l1">${esc(p.nombre)}</span><span class="l2">${esc(fShort(parse(x.fecha)))} · ${esc(x.metodo||'')}${x.nota?' · '+esc(x.nota):''}</span></button><div class="side"><span class="money">${money2(num(x.monto))}</span></div></div>`).join(''):'<div class="empty">Todavía no hay pagos registrados.</div>';
  document.querySelectorAll('#v-pagos details').forEach(d=>d.open=!closedSec.has(d.dataset.k));

  const tipos=[...new Set(P.map(p=>p.tipo).filter(Boolean))];
  const chips=[['todos','Todos'],['debe','Deben'],['compend','Comisión pendiente'],['sinpol','Sin no. de póliza'],...tipos.map(t=>['t:'+t,t])];
  $('#chips').innerHTML=chips.map(([k,l])=>`<button data-f="${esc(k)}" aria-pressed="${filtro===k}">${esc(l)}</button>`).join('');
  const q=norm($('#q').value);
  const match=p=>{
    if(filtro==='sinpol'&&p.poliza)return false;
    if(filtro==='debe'&&!(p.estatus!=='Cancelada'&&['none','part'].includes(pay(p).st)))return false;
    if(filtro==='compend'&&!(p.estatus!=='Cancelada'&&pay(p).st==='paid'&&!com(p).dep))return false;
    if(filtro.startsWith('t:')&&p.tipo!==filtro.slice(2))return false;
    return !q||norm([p.nombre,p.poliza,p.datos,p.seguro,p.empresa,p.telefono,p.tipo].join(' ')).includes(q);
  };
  const groups=new Map();
  for(const p of P){if(!match(p))continue;const k=norm(p.nombre);if(!groups.has(k))groups.set(k,{name:p.nombre,tel:p.telefono,ps:[]});const g=groups.get(k);g.ps.push(p);if(!g.tel&&p.telefono)g.tel=p.telefono}
  const gs=[...groups.entries()].sort((a,b)=>a[0].localeCompare(b[0]));
  let html='',letter='';
  for(const [k,g] of gs){
    const L=k[0]?.toUpperCase()||'#';if(L!==letter){letter=L;html+=`<div class="letter">${esc(L)}</div>`}
    g.ps.sort((a,b)=>(a.renovacion||'9')<(b.renovacion||'9')?-1:1);
    const next=g.ps.map(info).sort((a,b)=>{const r=x=>x.cls==='urg'?0:x.cls==='ven'?1:x.cls==='pro'?2:3;return r(a)-r(b)})[0];
    const ini=g.name.split(/\s+/).slice(0,2).map(w=>w[0]||'').join('').toUpperCase();
    const isOpen=openCl.has(k)||(q&&gs.length<=3);
    html+=`<details class="cl" data-k="${esc(k)}"${isOpen?' open':''}><summary><span class="av">${esc(ini)}</span><span class="cn"><b>${esc(g.name)}</b><small>${g.ps.length} póliza${g.ps.length>1?'s':''}${g.tel?' · '+esc(g.tel):''}</small></span>${next&&next.cls!=='ok'&&next.cls!=='sin'?`<span class="st ${next.cls}">${esc(next.txt)}</span>`:''}</summary><div class="rows">${g.ps.map(p=>row(p,false,false)).join('')}</div></details>`;
  }
  $('#clList').innerHTML=!loaded?'':html||'<div class="empty">No hay clientes que coincidan.</div>';
  $('#dlAse').innerHTML=[...new Set(P.map(p=>p.asesor).filter(Boolean))].map(a=>`<option>${esc(a)}</option>`).join('');
  $('#dlCli').innerHTML=[...new Set(P.map(p=>p.nombre).filter(Boolean))].map(a=>`<option>${esc(a)}</option>`).join('');
  if(fichaId&&$('#ovFicha').classList.contains('on'))fillFicha();
  $('#welcome').hidden=!loaded||P.length>0;
  document.querySelectorAll('#v-avisos details.sec').forEach(d=>d.hidden=loaded&&!P.length);
  const lb=cfg.ultimoRespaldo?Math.round((today()-parse(cfg.ultimoRespaldo))/864e5):null;
  $('#banBak').hidden=!(loaded&&P.length&&(lb===null||lb>=14));
  $('#banBakTxt').textContent=lb===null?'Tus datos solo viven en este teléfono. Haz tu primer respaldo.':`Tu último respaldo fue hace ${lb} días. Haz uno nuevo.`;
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

const toast=t=>{const e=$('#toast');e.textContent=t;e.style.display='block';clearTimeout(toast.h);toast.h=setTimeout(()=>e.style.display='none',2400)};
const open=id=>$(id).classList.add('on'),close=id=>$(id).classList.remove('on');
const byId=id=>P.find(p=>p.id===id);
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>b.closest('.ov').classList.remove('on')));
document.querySelectorAll('.ov').forEach(o=>o.addEventListener('click',e=>{if(e.target===o)o.classList.remove('on')}));
document.addEventListener('keydown',e=>{if(e.key==='Escape'){const t=[...document.querySelectorAll('.ov.on')].pop();if(t)t.classList.remove('on')}});

async function save(p){
  try{
    const clean=JSON.parse(JSON.stringify(p));
    await DB.put('polizas',clean);
    const k=P.findIndex(x=>x.id===p.id);if(k>=0)P[k]=clean;else P.push(clean);
    askPersist();render();return true;
  }catch(e){toast('No se pudo guardar: '+(e&&e.message||'intenta de nuevo'));return false}
}
async function removePoliza(id){
  const p=byId(id);if(!p)return;
  for(const f of p.archivos||[])await DB.del('archivos',f.id).catch(()=>{});
  await DB.del('polizas',id);P=P.filter(x=>x.id!==id);render();
}
let cfAction=null;
function confirmBox(title,txt,yes,fn){$('#cfTitle').textContent=title;$('#cfTxt').textContent=txt;$('#cfYes').textContent=yes;cfAction=fn;open('#ovConf')}
$('#cfYes').addEventListener('click',async()=>{const f=cfAction;cfAction=null;close('#ovConf');if(f)await f()});
function renew(id){
  const p=byId(id);if(!p)return;const d=parse(p.renovacion);if(!d){toast('Primero pon la fecha de renovación');return}
  d.setFullYear(d.getFullYear()+1);
  confirmBox('¿Ya renovó?',`La próxima renovación quedará el ${fLong(d)}. Los pagos y la comisión de este año pasan a "Años anteriores" y se empiezan a registrar los del nuevo periodo.`,'Sí, ya renovó',async()=>{
    const y=pay(p),c=com(p);
    const hist=[...(p.historial||[]),{periodo:p.renovacion,valor:y.valor,estado:y.label,pagado:y.pagado,pagos:y.pagos,comision:c.monto,comEstado:c.label,comisiones:c.deps}];
    const n={...p,renovacion:iso(d),contactado:'',estatus:'Espera de pago',pagos:[],comisiones:[],historial:hist};
    if(await save(n))toast('Renovada: próxima fecha '+fShort(d));
  });
}

/* listas */
document.addEventListener('click',e=>{
  const b=e.target.closest('.r [data-a]');if(!b)return;
  const id=b.closest('.r').dataset.id;
  const a=b.dataset.a;
  if(a==='msg')openMsg(id);else if(a==='pay')openPay(id,'pago');else if(a==='com')openPay(id,'com');else openFicha(id);
});
document.querySelectorAll('details.sec').forEach(d=>d.addEventListener('toggle',()=>{d.open?closedSec.delete(d.dataset.k):closedSec.add(d.dataset.k)}));
$('#clList').addEventListener('toggle',e=>{const d=e.target;if(d.classList&&d.classList.contains('cl')){d.open?openCl.add(d.dataset.k):openCl.delete(d.dataset.k)}},true);
$('#chips').addEventListener('click',e=>{const b=e.target.closest('button[data-f]');if(b){filtro=b.dataset.f;render()}});
$('#q').addEventListener('input',render);

/* ficha */
function telLink(t){const n=String(t||'').replace(/\D/g,'');return n?'tel:'+n:''}
function fillFicha(){
  const p=byId(fichaId);if(!p){close('#ovFicha');return}
  const i=info(p);
  $('#fiName').textContent=p.nombre;
  $('#fiSub').textContent=[p.empresa,p.telefono].filter(Boolean).join(' · ');
  $('#fiPol').innerHTML=p.poliza?esc(p.poliza):'<span class="miss" style="font-size:20px">Sin número de póliza</span>';
  $('#fiState').className='fstate '+i.cls;
  $('#fiState').textContent=!i.d?'Sin fecha de renovación':i.cls==='ok'&&p.estatus!=='Cancelada'?`Renovación ${fShort(i.d)}`:`${i.txt} · renovación ${fShort(i.d)}`;
  const t=telLink(p.telefono);$('#fiTel').hidden=!t;if(t){$('#fiTel').href=t;$('#fiTel').textContent='Llamar '+p.telefono}
  $('#fiCopy').hidden=!p.poliza;
  const kv=[['Seguro',p.tipo],['Auto / bien',p.datos],['Aseguradora',p.seguro],['Estatus',p.estatus],['Asesor',p.asesor],['Contactado',p.contactado?fShort(parse(p.contactado)):''],['Comentarios',p.comentarios]].filter(x=>x[1]);
  $('#fiKv').innerHTML=kv.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
  const fs=p.archivos||[];
  $('#fiFiles').innerHTML=fs.length?fs.map(f=>`<li style="display:flex;gap:6px"><button class="ghost" style="flex:1;text-align:left;overflow-wrap:anywhere" data-fview="${esc(f.id)}">${esc(f.name)}</button><button class="ghost" data-fshare="${esc(f.id)}">Enviar</button></li>`).join(''):'<li class="note">Sin archivos. Súbelos desde "Editar datos".</li>';
  $('#fiCal').hidden=!i.d;if(i.d)$('#fiCal').href=calLink(p);
  /* pago */
  const y=pay(p);
  $('#fiPayChip').className='pc '+y.st;$('#fiPayChip').textContent=y.label;
  $('#fiBar').style.width=(y.st==='paid'?100:y.pct)+'%';
  $('#fiPaySum').textContent=y.legacy?`Según tu Excel: pagada${y.valor?' ('+money2(y.valor)+')':''}. No tiene fecha registrada; registra el pago para dejarlo confirmado.`
    :y.st==='unk'?`Valor de la póliza: ${y.valor?money2(y.valor):'sin capturar'}. No hay registro de si ya pagó.`
    :y.valor?`Pagado ${money2(y.pagado)} de ${money2(y.valor)} (${Math.round(y.pct)}%)${y.saldo>0?' · Debe '+money2(y.saldo):''}`
    :`Pagado ${money2(y.pagado)}. Captura el valor de la póliza en "Editar datos" para ver el porcentaje.`;
  $('#fiPagos').innerHTML=y.pagos.map((x,k)=>`<li><span><b>${money2(num(x.monto))}</b>${y.valor?` · ${Math.round(num(x.monto)/y.valor*100)}%`:''}<br><span class="note" style="margin:0">${esc(fShort(parse(x.fecha)))} · ${esc(x.metodo||'')}${x.nota?' · '+esc(x.nota):''}</span></span><button data-delpay="${k}" aria-label="Borrar pago">✕</button></li>`).join('');
  $('#fiAddPay').textContent=y.st==='paid'&&!y.legacy?'Registrar otro pago':'Registrar pago';
  /* comisión */
  const c=com(p);
  $('#fiComChip').className='pc '+(c.dep?'paid':c.recibido>0?'part':'none');$('#fiComChip').textContent=c.label;
  $('#fiComSum').textContent=(c.monto?`Comisión ${money2(c.monto)}${c.pct?' ('+c.pct+'%)':''}`:'Sin monto de comisión capturado')+(c.neto?` · neta ${money2(c.neto)}`:'')+(c.legacy?'. Según tu Excel ya se cobró, sin fecha registrada.':'');
  $('#fiComs').innerHTML=c.deps.map((x,k)=>`<li><span><b>${money2(num(x.monto))}</b><br><span class="note" style="margin:0">Depositada el ${esc(fShort(parse(x.fecha)))}${x.nota?' · '+esc(x.nota):''}</span></span><button data-delcom="${k}" aria-label="Borrar depósito">✕</button></li>`).join('');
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

/* registrar pago / comisión */
const FP=$('#fPay');let payId=null,payMode='pago';
function openPay(id,mode){
  const p=byId(id);if(!p)return;payId=id;payMode=mode;
  FP.reset();FP.elements.fecha.value=iso(today());
  const y=pay(p),c=com(p);
  $('#payTitle').textContent=mode==='pago'?'Registrar pago del cliente':'Depósito de comisión';
  $('#paySub').textContent=`${p.nombre}${p.poliza?' · '+p.poliza:''}`;
  $('#payPctL').hidden=mode!=='pago'||!y.valor;$('#payMetL').hidden=mode!=='pago';
  let qk=[];
  if(mode==='pago'){
    const real=('pagos' in p)?y.saldo:y.valor;
    if(y.valor){if(real>0)qk.push([`Todo lo que debe · ${money(real)}`,real]);qk.push(['50%',y.valor/2],['25%',y.valor/4])}
  }else{const falta=Math.max(0,c.monto-(('comisiones' in p)?c.recibido:0));if(falta)qk.push([`Comisión completa · ${money2(falta)}`,falta])}
  $('#payQk').innerHTML=qk.map(([l,v])=>`<button type="button" data-v="${v}">${esc(l)}</button>`).join('');
  $('#payQk').hidden=!qk.length;
  open('#ovPay');
}
$('#payQk').addEventListener('click',e=>{const b=e.target.closest('[data-v]');if(!b)return;const v=Math.round(+b.dataset.v*100)/100;FP.elements.monto.value=v;syncPct()});
function syncPct(){const p=byId(payId),v=p&&valorOf(p);if(v)FP.elements.pct.value=Math.round(num(FP.elements.monto.value)/v*1000)/10}
FP.elements.monto.addEventListener('input',syncPct);
FP.elements.pct.addEventListener('input',()=>{const p=byId(payId),v=p&&valorOf(p);if(v)FP.elements.monto.value=Math.round(v*num(FP.elements.pct.value))/100});
$('#paySave').addEventListener('click',async()=>{
  if(!FP.reportValidity())return;
  const m=num(FP.elements.monto.value);if(m<=0){toast('Escribe el monto');return}
  const p=byId(payId);if(!p)return;
  const reg={fecha:FP.elements.fecha.value,monto:m,nota:FP.elements.nota.value.trim()};
  let n;
  if(payMode==='pago'){
    reg.metodo=FP.elements.metodo.value;
    n={...p,pagos:[...(('pagos' in p)?p.pagos:[]),reg]};
    if(pay(n).st==='paid'&&n.estatus==='Espera de pago')n.estatus='Vigente';
  }else n={...p,comisiones:[...(('comisiones' in p)?p.comisiones:[]),reg]};
  if(await save(n)){close('#ovPay');const y=pay(n);toast(payMode==='pago'?(y.st==='paid'?'Pago registrado: póliza pagada':`Pago registrado: ${y.label}`):'Depósito de comisión registrado')}
});
function openFicha(id){fichaId=id;fillFicha();open('#ovFicha')}
$('#fiMsg').addEventListener('click',()=>openMsg(fichaId));
$('#fiEdit').addEventListener('click',()=>{close('#ovFicha');openEdit(fichaId)});
$('#fiRenew').addEventListener('click',()=>renew(fichaId));
$('#fiCopy').addEventListener('click',async()=>{const p=byId(fichaId);try{await navigator.clipboard.writeText(p.poliza);toast('Número de póliza copiado')}catch{toast('No se pudo copiar')}});

/* mensaje */
const TPL=[['ren','Renovación'],['pago','Pago pendiente'],['gracias','Gracias por tu pago'],['bien','Bienvenida']];
let tpl='ren',msgQueue=[],urgIds=[];
function mensaje(p,t){
  t=t||tpl;
  const i=info(p),fecha=i.d?fLong(i.d):'próximamente';
  const que=(p.tipo||'').toLowerCase()==='auto'?`de tu auto${p.datos?' '+p.datos:''}`:`de ${p.tipo||'seguro'}${p.datos?' ('+p.datos+')':''}`;
  const num=p.poliza?`, número ${p.poliza},`:'';
  const aseg=p.seguro?` con ${p.seguro}`:'';
  const head=`Hola ${p.nombre}, ¿cómo estás? Te saluda ${firma||'tu asesora'}${firma?', tu asesora de seguros':' de seguros'}.`;
  const y=pay(p);
  if(t==='pago')return `${head}\n\nTe escribo para recordarte el pago de tu póliza ${que}${aseg}${num}${y.valor?` por ${money2(y.valor)}`:''}.${y.pagado>0&&y.saldo>0?` Ya tengo registrado tu pago de ${money2(y.pagado)}; quedan pendientes ${money2(y.saldo)}.`:''} Es importante cubrirlo para que la póliza siga vigente.\n\n¿Me avisas cuando realices el pago para registrarlo? Gracias.`;
  if(t==='gracias')return `${head}\n\nMuchas gracias, ya quedó registrado tu pago de la póliza ${que}${aseg}${num}${i.d?` con vigencia hasta el ${fecha}`:''}. Cualquier cosa que necesites, aquí estoy.`;
  if(t==='bien')return `${head}\n\nBienvenido(a), ya quedó lista tu póliza ${que}${aseg}${num}${i.d?` con vigencia hasta el ${fecha}`:''}. Guarda este número por si necesitas reportar un siniestro o cualquier aclaración. Yo te aviso antes de la renovación.`;
  if(i.cls==='ven')return `${head}\n\nTe escribo porque tu póliza ${que}${aseg}${num} venció el ${fecha}. Me gustaría ayudarte a renovarla lo antes posible para que no te quedes sin cobertura.\n\n¿Te parece si lo revisamos hoy? Quedo al pendiente.`;
  return `${head}\n\nTe recuerdo que tu póliza ${que}${aseg}${num} vence el ${fecha}. ¿Te parece si vamos preparando la renovación para que no te quedes sin cobertura ni un solo día?\n\nQuedo al pendiente para enviarte la cotización.`;
}
function waLink(tel,txt){let n=String(tel||'').replace(/\D/g,'');if(n.length===10)n='52'+n;return n?`https://wa.me/${n}?text=${encodeURIComponent(txt)}`:`https://wa.me/?text=${encodeURIComponent(txt)}`}
function openMsg(id,t){
  const p=byId(id);if(!p)return;msgId=id;
  const y=pay(p);tpl=t||(info(p).cls==='urg'||info(p).cls==='ven'?'ren':['none','part'].includes(y.st)?'pago':'ren');
  $('#tplChips').innerHTML=TPL.map(([k,l])=>`<button data-tpl="${k}" aria-pressed="${tpl===k}">${l}</button>`).join('');
  $('#msgTxt').value=mensaje(p);upMsg();
  const qi=msgQueue.indexOf(id);
  $('#msgNext').hidden=!(qi>=0&&qi<msgQueue.length-1);
  $('#msgTitle').textContent=qi>=0?`Mensaje ${qi+1} de ${msgQueue.length}`:'Mensaje para el cliente';
  $('#msgTel').textContent=p.telefono?`Para ${p.nombre} · ${p.telefono}`:'Este cliente no tiene teléfono: WhatsApp te dejará elegir el contacto.';
  $('#msgDone').textContent=p.contactado?'Quitar marca de contactado':'Marcar como contactado';
  open('#ovMsg');
}
function upMsg(){const p=byId(msgId);if(p)$('#msgWa').href=waLink(p.telefono,$('#msgTxt').value)}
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
const FIELDS=['nombre','telefono','empresa','seguro','poliza','tipo','datos','renovacion','estatus','asesor','comentarios'];
const NUMF=['valor','comPct','comMonto','comNeto'];
const numVals=p=>{const c=comOf(p);return{valor:valorOf(p),comPct:c.pct,comMonto:c.monto,comNeto:c.neto}};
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
  editFiles=[...(p.archivos||[])];drawFiles();
  $('#edTitle').textContent=id?'Editar póliza':'Nueva póliza';
  $('#edExtra').hidden=!id;
  open('#ovEdit');
}
F.elements.nombre.addEventListener('change',()=>{if(editId)return;const m=P.find(p=>norm(p.nombre)===norm(F.elements.nombre.value));if(m){['telefono','empresa'].forEach(k=>{if(!F.elements[k].value)F.elements[k].value=m[k]||''})}});
const autoCom=()=>{const v=num(F.elements.valor.value),pc=num(F.elements.comPct.value);if(v&&pc)F.elements.comMonto.value=Math.round(v*pc)/100};
F.elements.comPct.addEventListener('input',autoCom);F.elements.valor.addEventListener('input',autoCom);
$('#fileList').addEventListener('click',e=>{const b=e.target.closest('button[data-k]');if(b){editFiles.splice(+b.dataset.k,1);drawFiles()}});
$('#fileIn').addEventListener('change',async e=>{
  for(const f of e.target.files){
    try{const id='f'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);await DB.put('archivos',{id,name:f.name,type:f.type||'application/octet-stream',blob:f});editFiles.push({id,name:f.name});drawFiles();toast('Archivo agregado — recuerda Guardar')}
    catch(err){toast('No se pudo guardar el archivo')}
  }
  e.target.value='';
});
$('#edSave').addEventListener('click',async()=>{
  if(!F.reportValidity())return;
  const base=editId?byId(editId)||{}:{contactado:''};
  const n={...base,id:editId||('p'+Date.now().toString(36)),archivos:editFiles};
  FIELDS.forEach(k=>n[k]=(F.elements[k].value||'').trim());
  NUMF.forEach(k=>n[k]=num(F.elements[k].value));
  if(!editId){n.pagos=[];n.comisiones=[]}
  const before=editId?(byId(editId)?.archivos||[]).map(f=>f.id):[];
  if(await save(n)){for(const fid of before)if(!editFiles.some(f=>f.id===fid))DB.del('archivos',fid).catch(()=>{});close('#ovEdit');toast(editId?'Cambios guardados':'Póliza agregada');openFicha(n.id)}
});
$('#edDel').addEventListener('click',()=>{const p=byId(editId);confirmBox('¿Eliminar póliza?',`Se borrará la póliza ${p.poliza||'sin número'} de ${p.nombre}, con sus pagos. No se puede deshacer.`,'Sí, eliminar',async()=>{try{await removePoliza(editId);close('#ovEdit');toast('Póliza eliminada')}catch{toast('No se pudo eliminar')}})});
$('#nueva').addEventListener('click',()=>openEdit(null));
$('#edDup').addEventListener('click',()=>{const p=byId(editId);if(!p)return;close('#ovEdit');openEdit(null);['nombre','telefono','empresa','asesor','seguro'].forEach(k=>F.elements[k].value=p[k]||'');$('#edTitle').textContent='Otra póliza de '+p.nombre;F.elements.poliza.focus()});

/* firma */
$('#firma').addEventListener('change',async e=>{firma=e.target.value.trim();await setCfg({firma});toast('Firma guardada')});
$('#diasAl').addEventListener('change',async e=>{const v=Math.max(1,Math.min(60,parseInt(e.target.value)||10));e.target.value=v;ALERTA=v;await setCfg({alerta:v});render();toast(`Te avisará ${v} días antes`)});

/* calendario */
function icsText(){
  const e=s=>String(s||'').replace(/\\/g,'\\\\').replace(/[,;]/g,m=>'\\'+m).replace(/\n/g,'\\n');
  const t=today(),L=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Cartera de polizas//ES','CALSCALE:GREGORIAN'];let c=0;
  for(const p of P){
    const d=parse(p.renovacion);if(!d||p.estatus==='Cancelada')continue;
    const a=new Date(d);a.setDate(a.getDate()-ALERTA);if(a<t)continue;
    const s=`${a.getFullYear()}${pad(a.getMonth()+1)}${pad(a.getDate())}`;c++;
    L.push('BEGIN:VEVENT',`UID:${p.id}-${p.renovacion}@cartera`,`DTSTAMP:${iso(t).replace(/-/g,'')}T000000Z`,`DTSTART:${s}T100000`,`DTEND:${s}T103000`,
      `SUMMARY:${e('Renovar póliza: '+p.nombre+(p.datos?' – '+p.datos:''))}`,
      `DESCRIPTION:${e(`Vence el ${fLong(d)}.\nPóliza: ${p.poliza||'sin número'} (${p.seguro||''})\nTel: ${p.telefono||''}`)}`,
      'BEGIN:VALARM','ACTION:DISPLAY',`DESCRIPTION:${e('Renovar póliza de '+p.nombre)}`,'TRIGGER:PT0M','END:VALARM','END:VEVENT');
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
async function setCfg(patch){cfg={...cfg,...patch};await DB.put('config',cfg,'app')}
let persistAsked=false;
function askPersist(){if(persistAsked)return;persistAsked=true;try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch{}}

/* ===== App de Android ===== */
const APP=window.AndroidApp||null;
const IS_ANDROID=/android/i.test(navigator.userAgent);
const APK_URL='https://github.com/MATICHssj/cartera-polizas/releases/latest/download/cartera-polizas.apk';
const rawB64=blob=>toB64(blob).then(d=>d.slice(d.indexOf(',')+1));
window.appBack=()=>{const t=[...document.querySelectorAll('.ov.on')].pop();if(t){t.classList.remove('on');return true}if(!$('#v-avisos').hidden)return false;go('avisos');return true};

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
  const f=await DB.get('archivos',id).catch(()=>null);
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
  const arch=await DB.all('archivos');
  const archivos=[];for(const a of arch)archivos.push({id:a.id,name:a.name,type:a.type,data:await toB64(a.blob)});
  const {ultimoAviso,...conf}=cfg;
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
  if(a==='import')openImport();else if(a==='nueva')openEdit(null);else if(a==='restore')$('#restFile').click();
});
$('#restFile').addEventListener('change',async e=>{const f=e.target.files[0];e.target.value='';if(f)restoreFrom(f)});
async function restoreFrom(file){
  let data;
  try{data=JSON.parse(await file.text())}catch{toast('Ese archivo no es un respaldo válido');return}
  if(!data||data.app!=='cartera-polizas'||!Array.isArray(data.polizas)){toast('Ese archivo no es un respaldo de esta app');return}
  confirmBox('¿Restaurar respaldo?',`El respaldo tiene ${data.polizas.length} pólizas (del ${new Date(data.exportado).toLocaleDateString('es-MX')}). Se reemplazará todo lo que hay ahora en este teléfono.`,'Sí, restaurar',async()=>{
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
  ['comentarios',['comentarios','notas','observaciones','nota','comentario']]
];
const LABEL={nombre:'Nombre',telefono:'Teléfono',empresa:'Empresa',seguro:'Aseguradora',poliza:'Póliza',tipo:'Tipo',datos:'Auto / descripción',estatus:'Estatus',renovacion:'Renovación',asesor:'Asesor',pagoComision:'Pago comisión',valor:'Valor',comMonto:'Comisión',comPct:'% comisión',comNeto:'Comisión neta',comDep:'Comisión depositada',estadoPago:'Estado de pago',comentarios:'Comentarios'};
const hnorm=h=>norm(h).replace(/[.:]/g,'').replace(/\s+/g,' ').trim();
function mapHeader(h){
  const n=hnorm(h);if(!n)return null;
  for(const [f,al] of HMAP)if(al.includes(n))return f;
  if(/^\$[\d,.\s]+$/.test(String(h).trim()))return 'comNeto';
  return null;
}
const MES={ene:1,jan:1,feb:2,mar:3,abr:4,apr:4,may:5,jun:6,jul:7,ago:8,aug:8,sep:9,sept:9,set:9,oct:10,nov:11,dic:12,dec:12};
function toISODate(v){
  if(v===null||v===undefined||v==='')return '';
  if(v instanceof Date&&!isNaN(v))return iso(v);
  if(typeof v==='number'&&v>20000&&v<80000&&window.XLSX){const d=XLSX.SSF.parse_date_code(v);return `${d.y}-${pad(d.m)}-${pad(d.d)}`}
  const s=String(v).trim();let m;
  if(m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  if(m=s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/)){let y=+m[3];if(y<100)y+=2000;return `${y}-${pad(+m[2])}-${pad(+m[1])}`}
  if(m=norm(s).match(/^(\d{1,2})[\s\-\/.]*(?:de\s+)?([a-z]{3,4})[a-z]*[\s\-\/.]*(?:de\s+)?(\d{2,4})$/)){const mo=MES[m[2]]||MES[m[2].slice(0,3)];if(mo){let y=+m[3];if(y<100)y+=2000;return `${y}-${pad(mo)}-${pad(+m[1])}`}}
  return '';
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
    try{rows=await pdfRows(f)}catch(err){$('#impPrev').innerHTML='<p class="note">No se pudo leer el PDF. '+esc(err&&err.message||'')+'</p>';return}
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
  for(const r of rows.slice(hi+1)){
    const o={};map.forEach((f,k)=>{if(f&&r[k]!==''&&r[k]!==undefined)o[f]=r[k]});
    if(!String(o.nombre||'').trim()||/^(total|subtotal|suma)\b/i.test(norm(o.nombre)))continue;
    const p={nombre:String(o.nombre).trim(),telefono:String(o.telefono??'').trim(),empresa:String(o.empresa??'').trim(),seguro:String(o.seguro??'').trim(),poliza:String(o.poliza??'').trim(),tipo:String(o.tipo??'').trim(),datos:String(o.datos??'').trim().replace(/,$/,''),estatus:String(o.estatus??'').trim()||'Vigente',renovacion:toISODate(o.renovacion),asesor:String(o.asesor??'').trim(),comentarios:String(o.comentarios??'').trim(),archivos:[],contactado:''};
    ['empresa','datos'].forEach(k=>{if(['na','n/a','-'].includes(norm(p[k])))p[k]=''});
    if(o.valor!==undefined)p.valor=num(o.valor);
    if(o.comMonto!==undefined)p.comMonto=num(o.comMonto);
    if(o.comNeto!==undefined)p.comNeto=num(o.comNeto);
    if(o.comPct!==undefined){let v=typeof o.comPct==='number'?o.comPct:num(o.comPct);if(typeof o.comPct==='number'&&v<1)v=Math.round(v*10000)/100;p.comPct=v}
    if(o.pagoComision!==undefined)p.pagoComision=String(o.pagoComision).trim();
    if(o.estadoPago!==undefined)p.estadoPago=String(o.estadoPago).trim();
    if(o.comDep!==undefined)p.comDep=String(o.comDep).trim();
    if(!['Vigente','Espera de pago','Cancelada'].includes(p.estatus)){const n=norm(p.estatus);p.estatus=n.includes('cancel')?'Cancelada':n.includes('espera')||n.includes('pendiente')?'Espera de pago':'Vigente'}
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
async function pdfRows(file){
  await loadPdfJs();
  const doc=await pdfjsLib.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
  const lines=[];
  for(let n=1;n<=doc.numPages;n++){
    const page=await doc.getPage(n);const tc=await page.getTextContent();
    const items=tc.items.filter(it=>it.str&&it.str.trim()).map(it=>({s:it.str,x:it.transform[4],y:it.transform[5],w:it.width,h:Math.abs(it.transform[3])||Math.abs(it.height)||8}));
    items.sort((a,b)=>b.y-a.y||a.x-b.x);
    const pl=[];
    for(const it of items){const L=pl.find(l=>Math.abs(l.y-it.y)<=Math.max(2.5,it.h*0.35));if(L)L.items.push(it);else pl.push({y:it.y,h:it.h,items:[it],page:n})}
    pl.sort((a,b)=>b.y-a.y);
    for(const L of pl){
      L.items.sort((a,b)=>a.x-b.x);const cells=[];
      for(const it of L.items){const c=cells[cells.length-1];const gap=c?it.x-(c.x1):99;if(c&&gap<Math.max(3,it.h*0.45)){c.s+=(gap>0.8?' ':'')+it.s;c.x1=it.x+it.w}else cells.push({s:it.s,x0:it.x,x1:it.x+it.w})}
      cells.forEach(c=>c.s=c.s.replace(/\s+/g,' ').trim());
      lines.push({y:L.y,h:L.h,page:L.page,cells:cells.filter(c=>c.s)});
    }
  }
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
    throw new Error('No encontré los títulos de las columnas (Nombre, Póliza, Renovación…). Revisa que el PDF sea una tabla con encabezados.');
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
const dupKey=p=>p.poliza?'p:'+norm(p.poliza):'n:'+norm(p.nombre)+'|'+norm(p.datos)+'|'+(p.renovacion||'');
function isDup(p){const k=dupKey(p);return P.some(x=>dupKey(x)===k)}
async function doImport(replace){
  const t=Date.now().toString(36);
  let rows=impRows.map((p,i)=>({...p,id:'p'+t+i.toString(36)}));
  let skipped=0;
  if(replace){await DB.clear('polizas');await DB.clear('archivos');P=[]}
  else{const before=rows.length;rows=rows.filter(p=>!isDup(p));skipped=before-rows.length}
  await DB.putMany('polizas',rows);P=await DB.all('polizas');askPersist();
  close('#ovImp');render();go('avisos');
  toast(`${rows.length} pólizas importadas${skipped?`, ${skipped} repetidas omitidas`:''}`);
}
$('#impAdd').addEventListener('click',()=>doImport(false));
$('#impRep').addEventListener('click',()=>confirmBox('¿Reemplazar todo?',`Se borrarán las ${P.length} pólizas actuales (con sus pagos y archivos) y quedarán solo las ${impRows.length} del Excel.`,'Sí, reemplazar',()=>doImport(true)));

/* ===== Exportar a Excel ===== */
const EXP_H=['Nombre','Teléfono','Empresa','Aseguradora','Póliza','Tipo','Auto / descripción','Estatus','Renovación','Asesor','Valor de la póliza','Pagado','% pagado','Saldo','Estado de pago','Comisión','% comisión','Comisión neta','Comisión depositada','Fecha depósito comisión','Último contacto','Comentarios'];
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
    return [p.nombre,p.telefono,p.empresa,p.seguro,p.poliza,p.tipo,p.datos,p.estatus,d||'',p.asesor,y.valor||'',y.st==='unk'?'':y.pagado,y.valor&&y.st!=='unk'?Math.round(y.pct)+'%':'',y.st==='unk'?'':y.saldo,y.label,c.monto||'',c.pct?c.pct+'%':'',c.neto||'',c.dep?'Sí':'No',ld?parse(ld):'',p.contactado?parse(p.contactado):'',p.comentarios]})];
  const pagos=[['Nombre','Póliza','Fecha','Monto','Forma de pago','Nota']];
  sorted.forEach(p=>(p.pagos||[]).forEach(x=>pagos.push([p.nombre,p.poliza,parse(x.fecha)||'',num(x.monto),x.metodo||'',x.nota||''])));
  const blob=xlsBlob([['Cartera',rows,[26,14,22,12,18,12,24,12,12,16,12,10,9,10,13,10,9,10,10,12,12,30]],['Pagos',pagos,[26,18,12,10,16,30]]]);
  const f=new File([blob],`cartera-polizas-${stamp()}.xlsx`,{type:blob.type});
  if(!(await shareFile(f,'Cartera de pólizas')))downloadBlob(f,f.name);
});
$('#xlsTpl').addEventListener('click',async()=>{
  if(!window.XLSX){toast('Cargando, intenta de nuevo');return}
  const ej=new Date(today().getFullYear()+1,2,15);
  const aoa=[['Nombre','Teléfono','Empresa','Aseguradora','Póliza','Tipo','Auto / descripción','Renovación','Valor de la póliza','% comisión','Comisión','Asesor','Estado de pago','Comentarios'],
    ['Juan Pérez (ejemplo, bórralo)','55 1234 5678','','Axa','123456789','Auto','Versa 2022',ej,8500,'3.8%',323,'','Pagada','']];
  const blob=xlsBlob([['Clientes',aoa,[28,14,20,12,16,10,22,12,12,10,10,14,13,24]]]);
  const f=new File([blob],'plantilla-clientes.xlsx',{type:blob.type});
  if(!(await shareFile(f,'Plantilla de clientes')))downloadBlob(f,f.name);
});

/* ===== Borrar todo ===== */
$('#wipe').addEventListener('click',()=>confirmBox('¿Borrar todos los datos?',`Se borrarán las ${P.length} pólizas, sus pagos y archivos de este teléfono. Si no tienes respaldo, no se pueden recuperar.`,'Sí, borrar todo',async()=>{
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
async function notify(force){
  if(!('Notification' in window)||Notification.permission!=='granted')return;
  if(!force&&cfg.ultimoAviso===stamp())return;
  const due=dueToday();if(!due.length){if(force)toast('Notificaciones activadas. Hoy no hay pólizas por renovar.');return}
  const reg=await navigator.serviceWorker?.ready.catch(()=>null);
  const title=`${due.length} póliza${due.length>1?'s':''} por renovar`;
  const body=due.slice(0,4).map(p=>`${p.nombre}${p.datos?' – '+p.datos:''} (${info(p).txt.toLowerCase()})`).join('\n');
  try{if(reg)await reg.showNotification(title,{body,icon:'icon-192.png',badge:'icon-192.png',tag:'renovaciones'});else new Notification(title,{body,icon:'icon-192.png'})}catch{}
  await setCfg({ultimoAviso:stamp()});
}
function syncApp(){
  if(!APP)return;
  const out=[];const now=Date.now();
  for(const p of P){
    const d=parse(p.renovacion);if(!d||p.estatus==='Cancelada')continue;
    const body=`${p.poliza?'Póliza '+p.poliza+' · ':''}${p.seguro||''}. Vence el ${fLong(d)}.`;
    const a=new Date(d);a.setDate(a.getDate()-ALERTA);a.setHours(10,0,0,0);
    if(a.getTime()>now)out.push({id:p.id+'-a',title:`Renovar en ${ALERTA} días: ${p.nombre}${p.datos?' – '+p.datos:''}`,body,at:a.getTime()});
    const b=new Date(d);b.setDate(b.getDate()-1);b.setHours(10,0,0,0);
    if(b.getTime()>now)out.push({id:p.id+'-b',title:`Vence mañana: ${p.nombre}${p.datos?' – '+p.datos:''}`,body,at:b.getTime()});
  }
  const js=JSON.stringify(out);if(js===syncApp.last)return;syncApp.last=js;
  try{APP.schedule(js)}catch{}
}
function updNotif(){
  if(APP){
    const on=APP.notifEnabled();
    $('#notifBtn').textContent=on?'Probar aviso':'Activar avisos';
    $('#notifMsg').textContent=on?`Avisos activados: te llegará una notificación ${ALERTA} días antes y un día antes de cada renovación, a las 10 de la mañana, aunque la app esté cerrada.`:'Activa los avisos para recibir notificaciones de las renovaciones.';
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

/* ===== Inicio ===== */
function applyCfg(){firma=cfg.firma||'';ALERTA=cfg.alerta||10;$('#firma').value=firma;$('#diasAl').value=ALERTA}
(async()=>{
  if(!window.AndroidApp&&'serviceWorker' in navigator){navigator.serviceWorker.register('sw.js').catch(()=>{})}
  try{
    await DB.open();
    cfg=(await DB.get('config','app'))||{};applyCfg();
    P=await DB.all('polizas');loaded=true;
  }catch(e){$('#status').textContent='Este navegador no permite guardar datos (¿modo incógnito?). Abre el link en Chrome normal.';loaded=true}
  render();updInstall();updNotif();if(!APP)notify(false);syncApp();
  if(APP&&!APP.notifEnabled()&&!cfg.notifPedido){APP.requestNotif();setCfg({notifPedido:true});setTimeout(updNotif,5000)}
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){render();updNotif();if(!APP)notify(false)}});
})();
