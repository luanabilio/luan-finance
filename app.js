const $=id=>document.getElementById(id), db=window.supabase.createClient('https://ymhnsadmdwjeillnuvbm.supabase.co','sb_publishable_JZRLGGhsNPyNPV9O5oecsQ_S86-xwL9',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storage:window.localStorage}});
const money=v=>Number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let data={},baixasMensais=null,tab='Dashboard',user,busy=false; const tabs=['Dashboard','Receitas','Despesas','Cartões','Planejamento','Configurações'], tables=['receitas','despesas','cartoes','faturas'];
function notice(s){$('notice').textContent=s} function check(r){if(r.error)throw Error(r.error.message);return r.data} function next(m,i){let [y,n]=m.split('-').map(Number),d=new Date(y,n-1+i,1);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')}
async function loadBaixas(){
  const out=[];
  for(let i=0;;i+=500){
    const q=await db.from('despesas_baixas_mensais').select('despesa_id,mes').order('despesa_id').order('mes').range(i,i+499);
    if(q.error)return null;
    out.push(...q.data);
    if(q.data.length<500)return out;
  }
}
async function load(){
  const [results,baixas]=await Promise.all([Promise.all(tables.map(t=>db.from(t).select('*'))),loadBaixas().catch(()=>null)]);
  data=Object.fromEntries(tables.map((t,i)=>[t,check(results[i])]));
  baixasMensais=baixas===null?null:new Set(baixas.map(x=>x.despesa_id+':'+x.mes));
  data.despesas_baixas_mensais=baixas;
  render();
}
async function action(fn){if(busy)return;busy=true;document.querySelectorAll('button').forEach(b=>b.disabled=true);try{await fn();await load();notice('Alterações salvas.')}catch(e){notice('Erro: '+e.message)}finally{busy=false;document.querySelectorAll('button').forEach(b=>b.disabled=false)}}
$('auth').onsubmit=async e=>{e.preventDefault();let f=new FormData(e.target);try{check(await db.auth.signInWithPassword({email:f.get('email'),password:f.get('password')}));e.target.reset();await start()}catch(e){notice(e.message)}};$('logout').onclick=async()=>{await db.auth.signOut();location.reload()};
async function start(){try{user=check(await db.auth.getUser()).user;if(!user)return;$('login').hidden=true;$('app').hidden=false;$('logout').hidden=false;await load();notice('')}catch(e){notice(e.message)}}
function rows(t,m){return data[t].filter(x=>t==='faturas'?`${x.ano}-${String(x.mes).padStart(2,'0')}`===m:((x.data_recebimento||x.vencimento).slice(0,7)===m||(x.recorrente&&(x.data_recebimento||x.vencimento).slice(0,7)<=m)))}function sum(t,m){return rows(t,m).reduce((a,x)=>a+Number(x.valor),0)}
const baixaMes=(t,x,m)=>t==='despesas'&&x.recorrente&&x.vencimento.slice(0,7)!==m;
function pagoEm(t,x,m){
  if(!baixaMes(t,x,m))return x.pago===true;
  return baixasMensais===null?null:baixasMensais.has(x.id+':'+m+'-01');
}
function controlePagamentos(m){
  const items=['despesas','faturas'].flatMap(t=>rows(t,m).map(x=>[pagoEm(t,x,m),Math.round(Number(x.valor)*100)]));
  if(items.some(([p])=>p===null))return '<section class="card pagamentos"><h2>Pagamentos do mês</h2><p>Não foi possível consultar as baixas recorrentes deste mês. Se ainda não fez a configuração no Supabase, siga o passo a passo da atualização. Caso já tenha feito, recarregue o app.</p></section>';
  const paid=items.reduce((a,[p,c])=>a+(p?c:0),0), due=items.reduce((a,[p,c])=>a+(p?0:c),0);
  return '<section class="card pagamentos"><h2>Pagamentos do mês</h2><div class="pagamento-totais"><div><small>Pago</small><strong>'+money(paid/100)+'</strong></div><div><small>Falta pagar</small><strong>'+money(due/100)+'</strong></div></div><small>Inclui despesas e faturas do mês selecionado. Marcar como pago não altera o saldo previsto.</small></section>';
}
function listaPagamentos(t,m){
  const items=rows(t,m);
  const fatura=t==='faturas';
  return '<section class="pay-list" aria-label="'+(fatura?'Faturas':'Despesas')+'">'+
    (items.length?items.map(x=>{
      const p=pagoEm(t,x,m);
      const nome=fatura?(data.cartoes.find(c=>c.id===x.cartao_id)?.nome||'Cartão'):x.descricao;
      const detalhe=fatura?'Fatura de '+m.slice(5)+'/'+m.slice(0,4):'Início: '+x.vencimento.split('-').reverse().join('/')+(x.recorrente?' · Mensal':'');
      return `<article class="card pay-row"><div><h3>${esc(nome)}</h3><small>${esc(detalhe)}</small></div><div class="pay-amount"><strong>${money(x.valor)}</strong><span class="pay-badge ${p===true?'is-paid':''}">${p===null?'Status indisponível':p?'Pago':'Em aberto'}</span></div><div class="pay-actions">${p===null?'':`<button type="button" class="${p?'':'primary'}" data-pay-table="${t}" data-pay-id="${esc(x.id)}" data-pay-month="${esc(m)}" aria-label="${p?'Desfazer baixa de':'Marcar como pago'}: ${esc(nome)}">${p?'Desfazer baixa':'Marcar como pago'}</button>`}<button type="button" onclick="edit('${t}','${x.id}')">Editar</button><button type="button" onclick="del('${t}','${x.id}')">Excluir</button></div></article>`;
    }).join(''):'<p class="card">Nenhum lançamento neste mês.</p>')+'</section>';
}
function togglePagamento(t,id,m){
  if(!['despesas','faturas'].includes(t)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(m))return;
  const x=rows(t,m).find(r=>r.id===id);if(!x)return;
  const paid=pagoEm(t,x,m);if(paid===null)return;
  return action(async()=>{
    if(baixaMes(t,x,m)){
      const mes=m+'-01';
      if(paid){
        const changed=check(await db.from('despesas_baixas_mensais').delete().eq('despesa_id',id).eq('mes',mes).select('despesa_id'));
        if(changed.length!==1)throw Error('Baixa não encontrada. Recarregue e tente novamente.');
      }else{
        check(await db.from('despesas_baixas_mensais').upsert({despesa_id:id,mes},{onConflict:'despesa_id,mes',ignoreDuplicates:true}));
      }
    }else{
      const changed=check(await db.from(t).update({pago:!paid}).eq('id',id).select('id'));
      if(changed.length!==1)throw Error('Lançamento não encontrado. Recarregue e tente novamente.');
    }
  });
}
function render(){let m=$('month').value,r=sum('receitas',m),d=sum('despesas',m),c=sum('faturas',m);$('nav').innerHTML=tabs.map(t=>`<button class="${t===tab?'active':''}" onclick="tab='${t}';render()">${t}</button>`).join('');let h='';if(tab==='Dashboard'){h='<h2>Visão mensal</h2><div class="grid">'+[['Receitas previstas',r],['Despesas',d],['Faturas',c],['Saldo previsto',r-d-c]].map(([n,v])=>`<div class="card">${n}<div class="big">${money(v)}</div></div>`).join('')+'</div><small class="dashboard-note">Saldo previsto, não saldo bancário.</small><div class="quick-actions"><button type="button" data-dashboard-tab="Receitas">+ Receita</button><button type="button" data-dashboard-tab="Despesas">+ Despesa</button></div>';h+=controlePagamentos(m);let vals=Array.from({length:5},(_,i)=>{let a=next(m,i);return [a,sum('receitas',a)-sum('despesas',a)-sum('faturas',a)]}),max=Math.max(1,...vals.map(x=>Math.abs(x[1])));h+='<div class="card projection-card"><h2>Evolução financeira</h2><small>Saldo previsto nos próximos 5 meses</small><div class="projection">'+vals.map(([a,v])=>`<div title="${money(v)}"><div class="projection-value">${money(v)}</div><div class="projection-bar"><span class="${v<0?'neg':''}" style="height:${Math.abs(v)/max*100}%"></span></div><small>${a.slice(5)}/${a.slice(2,4)}</small></div>`).join('')+'</div><small>Saldo acumulado previsto</small><div class="big">'+money(vals.reduce((s,x)=>s+x[1],0))+'</div></div>'}else if(['Receitas','Despesas'].includes(tab)){let t=tab.toLowerCase(),date=t==='receitas'?'data_recebimento':'vencimento';h=`<h2>${tab}</h2><form id="entry"><input name="descricao" placeholder="Descrição" required><input name="valor" type="number" min="0.01" step="0.01" placeholder="Valor" required><input name="date" type="date" value="${m}-01" required><label><input name="recorrente" type="checkbox"> Mensal</label><button class="primary">Adicionar</button></form>${t==='despesas'?listaPagamentos(t,m):`<div class="card scroll"><table><tr><th>Descrição</th><th>Valor</th><th>Início</th><th>Ações</th></tr>${rows(t,m).map(x=>`<tr><td>${esc(x.descricao)}${x.recorrente?' • Mensal':''}</td><td>${money(x.valor)}</td><td>${x[date]}</td><td><button onclick="edit('${t}','${x.id}')">Editar</button> <button onclick="del('${t}','${x.id}')">Excluir</button></td></tr>`).join('')}</table></div>`}`}else if(tab==='Cartões'){h=`<h2>Cartões e faturas</h2><form id="cardform"><input name="nome" placeholder="Nome do cartão" required><button>Adicionar cartão</button></form><form id="invoice"><select name="cartao_id" required>${data.cartoes.map(x=>`<option value="${x.id}">${esc(x.nome)}</option>`).join('')}</select><input name="mes" type="month" value="${m}" required><input name="valor" type="number" min="0" step="0.01" placeholder="Total da fatura" required><button class="primary">Salvar fatura</button></form>${listaPagamentos('faturas',m)}<small>Informe o total de cada fatura; salvar novamente substitui o valor do mês.</small>`}else if(tab==='Planejamento'){h='<h2>Próximos 12 meses</h2><div class="card scroll"><table><tr><th>Mês</th><th>Receitas</th><th>Despesas + cartão</th><th>Saldo</th></tr>';for(let i=0;i<12;i++){let a=next(m,i),b=sum('receitas',a),e=sum('despesas',a)+sum('faturas',a);h+=`<tr><td>${a}</td><td>${money(b)}</td><td>${money(e)}</td><td>${money(b-e)}</td></tr>`}h+='</table></div>'}else{h='<h2>Configurações</h2><div class="card"><button onclick="backup()">Exportar backup JSON</button><p>Dados sincronizados pelo Supabase.</p></div>'}$('view').innerHTML=h;
document.querySelectorAll('[data-pay-table]').forEach(b=>{
  b.onclick=()=>togglePagamento(b.dataset.payTable,b.dataset.payId,b.dataset.payMonth);
});
document.querySelectorAll('[data-dashboard-tab]').forEach(b=>{b.onclick=()=>{tab=b.dataset.dashboardTab;render();const entry=$('entry');if(entry)entry.scrollIntoView({block:'nearest'});}});
if($('entry'))$('entry').onsubmit=e=>{e.preventDefault();let f=new FormData(e.target),t=tab.toLowerCase();action(async()=>check(await db.from(t).insert({descricao:f.get('descricao'),valor:Number(f.get('valor')), [t==='receitas'?'data_recebimento':'vencimento']:f.get('date'),recorrente:f.has('recorrente')})))};if($('cardform'))$('cardform').onsubmit=e=>{e.preventDefault();let f=new FormData(e.target);action(async()=>check(await db.from('cartoes').insert({nome:f.get('nome')})))};if($('invoice'))$('invoice').onsubmit=e=>{e.preventDefault();let f=new FormData(e.target),[ano,mes]=f.get('mes').split('-').map(Number);action(async()=>check(await db.from('faturas').upsert({cartao_id:f.get('cartao_id'),ano,mes,valor:Number(f.get('valor'))},{onConflict:'cartao_id,mes,ano'})))} }
function edit(t,id){let x=data[t].find(x=>x.id===id),patch={};if(t!=='faturas'){let n=prompt('Descrição',x.descricao);if(n===null||!n.trim())return;patch.descricao=n;let k=t==='receitas'?'data_recebimento':'vencimento',date=prompt('Data (AAAA-MM-DD)',x[k]);if(!date)return;patch[k]=date;patch.recorrente=confirm('Repetir mensalmente?')}let v=prompt('Valor',x.valor);if(v===null)return;v=Number(v.replace(',','.'));if(!Number.isFinite(v)||v<0||(t!=='faturas'&&v===0))return notice('Valor inválido');patch.valor=v;action(async()=>check(await db.from(t).update(patch).eq('id',id)))}function del(t,id){if(confirm('Excluir lançamento? Recorrências serão removidas de todos os meses.'))action(async()=>check(await db.from(t).delete().eq('id',id)))}function backup(){let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));a.download='luan-finance-backup.json';a.click();URL.revokeObjectURL(a.href)}$('month').value=new Date().getFullYear()+'-'+String(new Date().getMonth()+1).padStart(2,'0');$('month').onchange=render;db.auth.getSession().then(r=>{if(r.error)notice(r.error.message);else if(r.data.session)start()}).catch(e=>notice(e.message));
