import { lazy, Suspense, useEffect, useState } from 'react'
import { Activity, Database, Globe, Search, ShieldCheck, Layers, RefreshCw, ChevronLeft, ChevronRight, ExternalLink, Terminal, CircleDollarSign } from 'lucide-react'
import './App.css'
const Platform=lazy(()=>import('./Platform'))

type Stats = {total:number,categories:number,checked:number,pending:number,online:number,offline:number,restricted:number,unknown:number,free:number,freemium:number,paid:number,trial:number,unknownPricing:number,noAuth:number,executable:number,progression:number}
type Api = {uid:string,name:string,category:string,description:string,documentationUrl:string,auth:string,https:boolean|null,verification:{pricing:string,documentationStatus:string,checkedAt:string|null,pricingSource:string|null,freeQuota:string|null,executable:boolean}}
type Endpoint={id:string,apiName:string,name:string,url:string,active:boolean,pricing:string}
type Page={items:Api[],total:number,page:number,limit:number}
const fmt=(n:number)=>n.toLocaleString('fr-FR')
const labels:Record<string,string>={online:'En ligne',offline:'Hors ligne',restricted:'Restreint',unknown:'Inconnu',pending:'En attente',free:'Gratuit',freemium:'Freemium',paid:'Payant',trial:'Essai'}
type History = { checkedAt:string,status:string,httpStatus:number|null,latencyMs:number|null,reason:string|null }
type Operations = {
 services:{postgres:boolean,redis:boolean,mcpLatest:string|null},
 endpoints:{registered:number,discovered:number,functional:number,active:number,activeApis:number},
 queues:{kind:string,state:string,count:number,apis:number}[],
 quotas:{hostname:string,spacingMs:number,perMinute:number|null,perDay:number|null,perMonth:number|null,source:string}[],
 logs:{endpointId:string|null,name:string|null,httpStatus:number|null,latencyMs:number|null,success:boolean,executedAt:string}[]
}
const jobLabels:Record<string,string>={pricing:'Tarification',discovery:'Découverte',documentation:'Documentation',pending:'À traiter',retry:'Nouvelle tentative',review:'À examiner',done:'Traité',failed:'Échec'}
const timestamp=(value:string)=>new Date(value).toLocaleString('fr-FR')
async function get<T>(path:string,signal:AbortSignal):Promise<T>{
  const res=await fetch(path,{signal})
  if(!res.ok)throw Error('Serveur indisponible ('+res.status+')')
  return res.json()
}
function safeLink(value:string){try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)?u.href:undefined}catch{return undefined}}
function App(){
 const [stats,setStats]=useState<Stats>(),[categories,setCategories]=useState<string[]>([]),[connectionError,setConnectionError]=useState('')
 const [catalogError,setCatalogError]=useState(''),[listError,setListError]=useState('')
 const [query,setQuery]=useState(''),[category,setCategory]=useState(''),[pricing,setPricing]=useState(''),[noAuth,setNoAuth]=useState(false)
 const [page,setPage]=useState(1),[results,setResults]=useState<Page>(),[loading,setLoading]=useState(true),[view,setView]=useState<'catalogue'|'endpoints'|'operations'|'assistant'|'generator'|'projects'|'vault'|'workflows'|'models'>('catalogue')
 const [documentation,setDocumentation]=useState(''),[runnable,setRunnable]=useState(false)
 const [operations,setOperations]=useState<Operations>(),[opsError,setOpsError]=useState('')
 const [history,setHistory]=useState<{uid:string,items:History[]}|null>(null)
 const [historyError,setHistoryError]=useState<string>()
 const [endpoints,setEndpoints]=useState<Endpoint[]>([]),[selected,setSelected]=useState<Api>(),[refresh,setRefresh]=useState(0)
 useEffect(()=>{
   if(view!=='operations')return
   const controller=new AbortController()
   const refreshOperations=()=>get<Operations>('/api/operations',controller.signal)
     .then(data=>{setOperations(data);setOpsError('')})
     .catch(e=>{if(!controller.signal.aborted)setOpsError(e.message)})
   void refreshOperations()
   const timer=setInterval(refreshOperations,15000)
   return()=>{clearInterval(timer);controller.abort()}
 },[view,refresh])
 useEffect(()=>{
   if(!selected)return
   const controller=new AbortController()
   get<History[]>('/api/history/'+selected.uid,controller.signal)
     .then(items=>{setHistory({uid:selected.uid,items});setHistoryError(undefined)})
     .catch(()=>{if(!controller.signal.aborted)setHistoryError(selected.uid)})
   return()=>controller.abort()
 },[selected])
 useEffect(()=>{
   const c=new AbortController()
   const fetchStats=()=>get<Stats>('/api/stats',c.signal).then(s=>{setStats(s);setConnectionError('')}).catch(e=>{if(!c.signal.aborted)setConnectionError(e.message)})
   void fetchStats()
   get<string[]>('/api/categories',c.signal).then(value=>{setCategories(value);setCatalogError('')}).catch(e=>{if(!c.signal.aborted)setCatalogError(e.message)})
   const timer=setInterval(fetchStats,15000)
   return()=>{c.abort();clearInterval(timer)}
 },[refresh])
 useEffect(()=>{
   if(!['catalogue','endpoints'].includes(view))return
   const c=new AbortController()
   const timer=setTimeout(()=>{
     setLoading(true)
     const params=new URLSearchParams({q:query,category,pricing,auth:noAuth?'no':'',status:documentation,runnable:runnable?'yes':'',page:String(page),limit:'25'})
     const request=view==='catalogue'?get<Page>('/api/browse?'+params,c.signal).then(setResults):get<Endpoint[]>('/api/endpoints',c.signal).then(setEndpoints)
     request.then(()=>setListError('')).catch(e=>{
       if(c.signal.aborted)return
       setResults(undefined)
       setEndpoints([])
       setListError(e.message)
     }).finally(()=>{if(!c.signal.aborted)setLoading(false)})
   },200)
   return()=>{clearTimeout(timer);c.abort()}
 },[query,category,pricing,noAuth,documentation,runnable,page,view,refresh])
 const error=connectionError || (view==='operations' ? opsError : listError) || (view==='catalogue' && catalogError)
 const qualified=stats ? stats.total-stats.unknownPricing : 0
 function exportReport(){
   if(!stats||!operations)return
   const url=URL.createObjectURL(new Blob([JSON.stringify({generatedAt:new Date(),stats,operations},null,2)],{type:'application/json'}))
   const link=document.createElement('a')
   link.href=url
   link.download='apiforge-progression.json'
   link.click()
   setTimeout(()=>URL.revokeObjectURL(url),1000)
 }
 const metric=[{name:'API référencées',value:stats?.total,icon:Database},{name:'Documentations vérifiées',value:stats?.checked,icon:ShieldCheck},{name:'Sans authentification',value:stats?.noAuth,icon:Globe},{name:'API exécutables',value:stats?.executable,icon:Activity}]
 const status=(a:Api)=>a.verification.checkedAt?a.verification.documentationStatus:'pending'
 if(['assistant','generator','projects','vault','workflows','models'].includes(view)) return <div className="shell"><aside className="sidebar"><div className="brand"><div className="logo"><Layers size={24}/></div><div>APIForge<span>AI</span><small>Console de développement</small></div></div><div className="nav-label">ESPACE DE TRAVAIL</div>{[['catalogue','Catalogue'],['endpoints','Endpoints'],['operations','Exploitation'],['assistant','Assistant IA'],['generator','Générateur'],['projects','Projets'],['vault','Clés locales'],['workflows','Workflows'],['models','Modèles IA']].map(([key,title])=><button key={key} className={view===key?'nav active':'nav'} onClick={()=>setView(key as typeof view)}>{title}</button>)}</aside><main><header><div><div className="crumb">APIForge AI · local</div><h1>{view==='assistant'?'Assistant IA':view==='generator'?'Générateur de code':view==='projects'?'Projets':view==='vault'?'Coffre local':view==='workflows'?'Workflows':'Modèles IA'}</h1></div><button className="refresh" onClick={()=>setRefresh(x=>x+1)}><RefreshCw size={16}/> Actualiser</button></header><Suspense fallback={<section className="panel" aria-live="polite">Chargement…</section>}><Platform view={view as 'assistant'|'generator'|'projects'|'vault'|'workflows'|'models'}/></Suspense><footer>Les opérations externes restent limitées aux endpoints approuvés.</footer></main></div>
 return <div className="shell">
  <aside className="sidebar">
   <div className="brand"><div className="logo"><Layers size={24}/></div><div>APIForge<span>AI</span><small>Console de développement</small></div></div>
   <div className="nav-label">ESPACE DE TRAVAIL</div>
   <button className={view==='catalogue'?'nav active':'nav'} onClick={()=>setView('catalogue')}><Database size={18}/> Catalogue</button>
   <button className={view==='endpoints'?'nav active':'nav'} onClick={()=>setView('endpoints')}><Terminal size={18}/> Endpoints</button>
   <button className={view==='operations'?'nav active':'nav'} onClick={()=>setView('operations')}><Activity size={18}/> Exploitation</button>
   <button className="nav" onClick={()=>setView('assistant')}>Assistant IA</button>
   <button className="nav" onClick={()=>setView('generator')}>Générateur</button>
   <button className="nav" onClick={()=>setView('projects')}>Projets</button>
   <button className="nav" onClick={()=>setView('vault')}>Clés locales</button>
   <button className="nav" onClick={()=>setView('workflows')}>Workflows</button>
   <button className="nav" onClick={()=>setView('models')}>Modèles IA</button>
   <div className="sidebar-foot"><span className={'dot '+(error?'red':'')}/>{error?'Connexion interrompue':'Serveur local'}<small>Version 0.5 · PostgreSQL</small></div>
  </aside>
  <main>
   <header><div><div className="crumb">APIForge AI</div><h1>{view==='catalogue'?'Catalogue':view==='endpoints'?'Registre des endpoints':'Exploitation'}</h1></div><button className="refresh" onClick={()=>setRefresh(x=>x+1)}><RefreshCw size={16}/> Actualiser</button></header>
   {error&&<div role="alert" className="error">{error}. Vérifie que le backend tourne sur le port 3001.</div>}
   <section className="metrics">{metric.map(({name,value,icon:Icon})=><article key={name}><div className="metric-header">{name}<Icon size={18}/></div><strong>{value===undefined?'—':fmt(value)}</strong></article>)}</section>
   <section className="overview">
     <article><div className="section-title"><h2>Vérification des documentations</h2><strong className="accent">{stats?.progression??'—'} %</strong></div><div className="progress"><div style={{width:(stats?.progression??0)+'%'}}/></div><div className="small">{stats?fmt(stats.pending)+' restantes sur '+fmt(stats.total):'Chargement…'}</div><div className="legend">{(['online','offline','restricted','unknown'] as const).map(s=><div key={s}><i className={'dot '+s}/>{labels[s]} <b>{stats?fmt(stats[s]):'—'}</b></div>)}</div></article>
     <article><div className="section-title"><h2>Tarification</h2><CircleDollarSign size={20}/></div><p className="small">{stats?fmt(qualified)+' revues qualifiées sur '+fmt(stats.total):'Chargement…'}</p><div className="legend">{(['free','freemium','paid','trial','unknownPricing'] as const).map(s=><div key={s}><span>{labels[s]??'À vérifier'}</span><b>{stats?fmt(stats[s]):'—'}</b></div>)}</div></article>
   </section>
   {view==='operations' && <section className="panel">
    <div className="section-title"><h2>Suivi des services et des lots</h2><button className="refresh" disabled={!operations||!stats} onClick={exportReport}>Exporter le rapport</button></div>
    {!operations && !opsError && <p className="small">Chargement…</p>}
    {operations && <>
     <p>PostgreSQL {operations.services.postgres?'connecté':'indisponible'} · Redis {operations.services.redis?'connecté':'indisponible'}</p>
     <p className="small">Dernière connexion MCP locale {operations.services.mcpLatest?timestamp(operations.services.mcpLatest):'non observée'}</p>
     <p>{operations.endpoints.discovered} endpoints issus d’une spécification · {operations.endpoints.functional} testés avec succès · {operations.endpoints.active} actifs</p>
     <h3>Files de traitement</h3>
     <div className="table-scroll"><table><thead><tr><th>Lot</th><th>État</th><th>Tâches</th><th>API</th></tr></thead><tbody>
      {operations.queues.map(row=><tr key={row.kind+row.state}><td>{jobLabels[row.kind]}</td><td>{jobLabels[row.state]}</td><td>{fmt(row.count)}</td><td>{fmt(row.apis)}</td></tr>)}
     </tbody></table></div>
     <h3>Quotas fournisseurs</h3>
     <div className="table-scroll"><table><thead><tr><th>Fournisseur</th><th>Espacement</th><th>Minute</th><th>Jour</th><th>Mois</th><th>Source</th></tr></thead><tbody>
      {operations.quotas.map(row=><tr key={row.hostname}><td>{row.hostname}</td><td>{row.spacingMs/1000} s</td><td>{row.perMinute??'—'}</td><td>{row.perDay??'—'}</td><td>{row.perMonth??'—'}</td><td>{safeLink(row.source) && <a href={safeLink(row.source)} target="_blank" rel="noreferrer">Conditions</a>}</td></tr>)}
     </tbody></table></div>
     <h3>Dernières exécutions</h3>
     <div className="table-scroll"><table><thead><tr><th>Endpoint</th><th>Date</th><th>Résultat</th><th>HTTP</th><th>Durée</th></tr></thead><tbody>
      {operations.logs.map((row,index)=><tr key={row.executedAt+index}><td>{row.name??row.endpointId??'—'}</td><td>{timestamp(row.executedAt)}</td><td>{row.success?'Succès':'Échec'}</td><td>{row.httpStatus??'—'}</td><td>{row.latencyMs===null?'—':row.latencyMs+' ms'}</td></tr>)}
     </tbody></table></div>
    </>}
   </section>}
   {view==='catalogue'?<section className="panel">
    <div className="section-title"><h2>Explorer les API</h2><span className="small">{results?fmt(results.total)+(results.total===1?' résultat':' résultats'):''}</span></div>
    <div className="filters">
     <label className="search"><Search size={18}/><input aria-label="Rechercher" placeholder="Nom, description…" maxLength={200} value={query} onChange={e=>{setQuery(e.target.value);setPage(1)}}/></label>
     <select aria-label="Catégorie" value={category} onChange={e=>{setCategory(e.target.value);setPage(1)}}><option value="">Toutes les catégories</option>{categories.map(c=><option key={c}>{c}</option>)}</select>
     <select aria-label="Tarification" value={pricing} onChange={e=>{setPricing(e.target.value);setPage(1)}}><option value="">Tous les tarifs</option>{['free','freemium','paid','trial','unknown'].map(s=><option key={s} value={s}>{labels[s]}</option>)}</select>
     <select aria-label="Documentation" value={documentation} onChange={e=>{setDocumentation(e.target.value);setPage(1)}}><option value="">Tous les statuts</option>{['online','offline','restricted','unknown','pending'].map(s=><option key={s} value={s}>{labels[s]}</option>)}</select>
     <label className="check"><input type="checkbox" checked={noAuth} onChange={e=>{setNoAuth(e.target.checked);setPage(1)}}/> Sans clé</label>
     <label className="check"><input type="checkbox" checked={runnable} onChange={e=>{setRunnable(e.target.checked);setPage(1)}}/> Exécutable</label>
    </div>
    <div className="table-scroll"><table><thead><tr><th>API</th><th>Catégorie</th><th>Auth.</th><th>Documentation</th><th>Tarif</th><th/></tr></thead><tbody>
     {results?.items.map(a=><tr key={a.uid}><td><button className="api-name" onClick={()=>setSelected(a)}>{a.name}</button><small>{a.description}</small></td><td>{a.category}</td><td>{a.auth}</td><td><span className={'pill '+status(a)}>{labels[status(a)]??'En attente'}</span></td><td><span className={'pill '+a.verification.pricing}>{labels[a.verification.pricing]??'Inconnu'}</span></td><td>{safeLink(a.documentationUrl)&&<a aria-label={'Documentation '+a.name} href={safeLink(a.documentationUrl)} target="_blank" rel="noreferrer"><ExternalLink size={16}/></a>}</td></tr>)}
    </tbody></table>{loading&&<p className="empty">Chargement…</p>}{!loading&&!results?.items.length&&<p className="empty">Aucun résultat.</p>}</div>
    <div className="pagination"><button aria-label="Page précédente" disabled={page<=1||loading} onClick={()=>setPage(p=>p-1)}><ChevronLeft size={18}/></button><span>Page {page} / {Math.max(1,Math.ceil((results?.total??0)/25))}</span><button aria-label="Page suivante" disabled={loading||page*25>=(results?.total??0)} onClick={()=>setPage(p=>p+1)}><ChevronRight size={18}/></button></div>
   </section>:view==='endpoints' && <section className="panel"><div className="section-title"><h2>Endpoints enregistrés</h2><span className="small">{endpoints.length} affichés</span></div><p className="small">Approbations et tests dans le terminal local avec <code>npm.cmd run api:admin</code>.</p><div className="table-scroll"><table><thead><tr><th>API</th><th>Endpoint</th><th>Tarification</th><th>État</th></tr></thead><tbody>{endpoints.map(e=><tr key={e.id}><td>{e.apiName}</td><td><b>{e.name}</b><small>{e.url}</small></td><td>{labels[e.pricing]??'Inconnu'}</td><td><span className={'pill '+(e.active?'online':'pending')}>{e.active?'Activé':'Non actif'}</span><small>ID {e.id}</small></td></tr>)}</tbody></table>{!endpoints.length&&<p className="empty">{loading?'Chargement…':'Aucun endpoint enregistré.'}</p>}</div></section>}
   <footer>Source : public-apis/public-apis · Les statuts ne garantissent pas la disponibilité permanente.</footer>
  </main>
  {selected&&<div className="overlay" onClick={()=>setSelected(undefined)}><section role="dialog" aria-modal="true" aria-label="Fiche API" className="detail" onClick={e=>e.stopPropagation()}><button className="refresh" onClick={()=>setSelected(undefined)}>Fermer</button><h2>{selected.name}</h2><p>{selected.description}</p><dl><dt>Catégorie</dt><dd>{selected.category}</dd><dt>UID</dt><dd className="uid">{selected.uid}</dd><dt>Authentification</dt><dd>{selected.auth}</dd><dt>Tarification</dt><dd>{labels[selected.verification.pricing]} · {selected.verification.freeQuota??'Quota inconnu'}</dd></dl>{safeLink(selected.documentationUrl)&&<a href={safeLink(selected.documentationUrl)} target="_blank" rel="noreferrer">Documentation officielle <ExternalLink size={14}/></a>}{selected.verification.pricingSource&&safeLink(selected.verification.pricingSource)&&<p><a href={safeLink(selected.verification.pricingSource)} target="_blank" rel="noreferrer">Justificatif tarifaire</a></p>}
   <h3>Historique documentaire</h3>
   {historyError===selected.uid?<p role="alert">Historique indisponible.</p>:history?.uid===selected.uid?<ul>{history.items.map(item=><li key={item.checkedAt}>{timestamp(item.checkedAt)} · {labels[item.status]??item.status} {item.httpStatus??item.reason??''}</li>)}</ul>:<p className="small">Chargement…</p>}
  </section></div>}
 </div>
}
export default App
