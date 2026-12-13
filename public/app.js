import { copy } from './dictionary.js'
import { mountAuth, authLabel } from './auth-ui.js'
const $ = s => document.querySelector(s)
const main = $('#main'), dialog = $('#dialog'), sheet = $('#sheet')
function read(key, fallback) { try { return JSON.parse(localStorage.getItem('oris.'+key)) ?? fallback } catch { return fallback } }
function save(key, value) { try { localStorage.setItem('oris.'+key, JSON.stringify(value)) } catch {} }
let lang = read('lang','kk') === 'ru' ? 'ru' : 'kk'
let slots = [], stale = false, epoch = 0, notice = '', pageSlot = null, refreshTimer = null
const filters = {grade:'', interest:'', format:''}
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const t = key => copy[lang][key] ?? key
const localized = obj => typeof obj === 'string' ? obj : obj?.[lang] ?? obj?.kk ?? ''
const text = (s, field) => esc(localized(s?.[field]))
function fmt(s, options) {
  const date = new Date(s.startsAt)
  if (!Number.isFinite(+date)) return '-'
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{
    timeZone:'Asia/Almaty',year:'numeric',month:'numeric',day:'numeric',
    hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  }).formatToParts(date).map(p=>[p.type,p.value]))
  const monthNames=lang==='kk'
    ? ['қаңтар','ақпан','наурыз','сәуір','мамыр','маусым','шілде','тамыз','қыркүйек','қазан','қараша','желтоқсан']
    : ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря']
  const day=options.day ? Number(parts.day)+' '+monthNames[Number(parts.month)-1] : ''
  const year=options.year ? ' '+parts.year : ''
  const time=options.hour ? parts.hour+':'+parts.minute : ''
  return [day+year,time].filter(Boolean).join(', ')
}
const shortDate = s => esc(fmt(s,{day:'numeric',month:'short'}))
const dateTime = s => esc(fmt(s,{year:'numeric',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}))
const button = (action, label, secondary=false) => '<button type="button" class="btn'+(secondary?' secondary':'')+'" data-action="'+action+'">'+esc(label)+'</button>'
function message(key) { notice = key; $('#notice').innerHTML = key || !navigator.onLine ? '<p class="hint">'+esc(t(key || 'offline'))+'</p>' : '' }
async function api(path, {token, body}={}) {
  let response
  try {
    const options = {method:body===undefined?'GET':'POST', cache:'no-store', headers:{}, referrerPolicy:'no-referrer'}
    if(token) options.headers.Authorization='Bearer '+token
    if(body!==undefined){options.headers['Content-Type']='application/json';options.body=JSON.stringify(body)}
    response = await fetch('/api/'+path,options)
  } catch { throw Error('server') }
  const data = await response.json().catch(()=>({error:'server'}))
  if (!response.ok || data.error) throw Error(data.error || 'server')
  return data
}
const route = () => location.hash.slice(1) || 'catalog'
function nav() {
  document.documentElement.lang = lang
  document.title = lang === 'kk' ? 'Өріс · Кәсіп күні · Түркістан' : 'Өріс · День профессии · Туркестан'
  const current = route()
  $('#nav').innerHTML = ['catalog','mine','safety','account'].map(k=>'<a href="#'+k+'" '+((current===k || (k==='mine' && (current.startsWith('booking=')||current.startsWith('my-booking='))) || (k==='account'&&current.startsWith('account?')))?'aria-current="page" class="active"':'')+'>'+esc(k==='account'?authLabel(lang):t(k))+'</a>').join('')
  $('#nav').setAttribute('aria-label', lang==='kk'?'Бөлімдер':'Разделы')
  $('#languages').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang===lang)))
  $('#safetyLink').textContent = t('safety')
  if ($('#skipLink')) $('#skipLink').textContent=t('skip')
}
function page(title,inner) {return '<section class="page"><a class="back" href="#catalog">'+t('back')+'</a><h1 class="page-title">'+esc(title)+'</h1>'+inner+'</section>'}
function field(label, inner){return '<label class="field">'+esc(label)+inner+'</label>'}
function options(keys, selected='', labels=t) {
  return keys.map(x=>'<option value="'+esc(x)+'" '+(String(x)===String(selected)?'selected':'')+'>'+esc(labels(x))+'</option>').join('')
}
function selectFilter(name, keys) {
  return '<label for="filter-'+name+'">'+esc(t(name))+'<select id="filter-'+name+'" name="'+name+'" data-filter="'+name+'"><option value="">'+t('all')+'</option>'+options(keys,filters[name],name==='grade'?String:t)+'</select></label>'
}
function timePanel(s) {
  return '<p class="muted">'+dateTime(s)+' · '+esc(s.durationHours)+' '+t('h')+'<br>'+t('timezone')+'</p>'
}
function card(s) {
  const closed = s.available<1 || (!s.demo && new Date(s.startsAt)<=new Date())
  const label=t(s.available<1?'none':closed?'closed':stale||!navigator.onLine?'noSeatOffline':'select')
  return '<article class="card" data-interest="'+esc(s.interest)+'"><div class="card-top"><span class="date">'+shortDate(s)+' · '+esc(fmt(s,{hour:'2-digit',minute:'2-digit'}))+'</span>'+(s.demo?'<span class="demo">'+t('demo')+'</span>':'')+'</div><div class="card-body"><span class="tag">'+esc(t(s.format))+'</span><h3>'+text(s,'profession')+'</h3><p class="orgname">'+text(s,'organization')+'</p><div class="facts"><span>'+esc(s.minGrade)+'–'+esc(s.maxGrade)+' '+t('grade').toLowerCase()+'</span><span>'+esc(s.durationHours)+' '+t('h')+'</span><span>'+esc(s.available)+' '+t('seats')+'</span></div><div class="salary"><small>'+t('salary')+'</small>'+text(s,'salary')+'</div><button class="btn" data-slot="'+esc(s.id)+'" aria-label="'+esc(label)+' · '+text(s,'profession')+'" '+(closed||stale||!navigator.onLine?'disabled':'')+'>'+esc(label)+'</button></div></article>'
}
function catalog() {
  const upcoming = slots.filter(s=>s.available>0 && +new Date(s.startsAt)>Date.now())
  const nearest = upcoming.find(s=>!s.demo) ?? upcoming[0]
  const hero = '<section class="hero"><div class="hero-text"><div class="overline"><span class="line"></span>'+esc(lang==='kk'?'Кәсіп күні · Түркістан':'День профессии · Туркестан')+' · '+t('audience')+'</div><h1>'+esc(t('title'))+'</h1><p>'+t('subtitle')+'</p>'+button('browse',t('browse')).replace('class="btn"','class="btn light"')+'</div><div class="scene" aria-hidden="true"><div class="sun"></div><div class="arch"></div>'+(nearest?'<div class="ticket"><small>'+t(nearest.demo?'demo':'nearest')+'</small><b>'+shortDate(nearest)+'</b><span>'+text(nearest,'profession')+'</span></div>':'')+'</div></section>'
  main.innerHTML = hero+'<section id="schedule" class="enter"><div class="section-head"><h2 tabindex="-1" id="scheduleTitle">'+t('schedule')+'</h2><small>'+t('timezone')+'</small></div><div class="toolbar" role="group" aria-label="'+t('filters')+'">'+selectFilter('grade',[9,10,11])+selectFilter('interest',[...new Set(slots.map(s=>s.interest))])+selectFilter('format',[...new Set(slots.map(s=>s.format))])+'</div>'+(slots.some(s=>s.demo)?'<p class="demo-note">'+t('pilot')+'</p>':'')+'<div id="results" aria-live="polite"></div></section>'
  showCards()
  main.insertAdjacentHTML('beforeend','<section class="employer-panel"><div><h2>'+t('employerInterview')+'</h2><span class="employer-status">'+t('employerStatus')+'</span><h3>Rixos Turkistan</h3><p>'+t('employerBody')+'</p><p class="employer-fields">'+t('employerFields')+'</p><p class="muted">'+t('employerNext')+'</p></div></section>')
}
function showCards() {
  const filtered=slots.filter(s=>(!filters.grade || (+filters.grade>=s.minGrade && +filters.grade<=s.maxGrade)) && (!filters.interest || filters.interest===s.interest) && (!filters.format || filters.format===s.format))
  $('#results').innerHTML=filtered.length?'<div class="cards">'+filtered.map(card).join('')+'</div>':'<div class="empty"><p>'+esc(t(slots.length?'empty':'noDate'))+'</p>'+(slots.length?button('reset',t('reset'),true):'')+'</div>'
}
async function fetchCatalog() {
  try {
    const data=await api('slots')
    slots=data.slots.filter(s=>s.verified).sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt))
    save('catalog',slots); stale=false
  } catch(e) {const cached=read('catalog',null); if(!Array.isArray(cached)) throw e; slots=cached;stale=true}
}
function memo() {return '<section class="panel"><h3>'+t('checklist')+'</h3><ul>'+['safe1','safe2','safe3'].map(k=>'<li>'+t(k)+'</li>').join('')+'</ul>'+button('report',t('report'),true)+'</section>'}
function showSheet(title, content) {
  sheet.innerHTML='<div class="row"><h2 id="dialogTitle">'+esc(title)+'</h2><button type="button" class="x" data-action="close" aria-label="'+t('close')+'">×</button></div>'+content
  if(!dialog.open) dialog.showModal()
}
function requestKey() {
  if (globalThis.crypto.randomUUID) return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const n=crypto.getRandomValues(new Uint8Array(1))[0]&15;return (c==='x'?n:(n&3)|8).toString(16)})
}
function signup(s) {
  pageSlot = s
  const grades=[9,10,11].filter(g=>g>=s.minGrade && g<=s.maxGrade)
  showSheet(t('details'), '<div class="spacer"><b>'+text(s,'profession')+'</b><p>'+text(s,'organization')+'</p>'+timePanel(s)+'</div><form class="grid" id="signup" data-request="'+requestKey()+'">'+field(t('nickname'),'<input name="nickname" required maxlength="40" autocomplete="off">')+field(t('grade'),'<select name="grade" required><option value="">—</option>'+options(grades,filters.grade,String)+'</select>')+field(t('contact'),'<input name="contact" required maxlength="90" autocomplete="off"><small class="help">'+t(s.demo?'demoHint':'contactHint')+'</small>')+'<p class="error" role="alert"></p><button class="btn">'+t('reserve')+'</button></form>')
}
function savedBookings(){const items=read('bookings',[]);return Array.isArray(items)?items:[]}
function remember(token, s) {
  const items=savedBookings().filter(item=>item.token!==token)
  save('bookings',[{token,profession:s.profession,startsAt:s.startsAt},...items].slice(0,15))
}
async function mine(active) {
  const items=savedBookings()
  let account=null, accountItems=[], accountError=false
  try {
    account=(await api('auth/me')).user
    if(account) accountItems=(await api('account/bookings')).bookings
  } catch { accountError=true }
  if(!active())return
  const list=(records,owned)=>records.map(item=>'<article class="panel entry">'+(owned?'<span class="status '+esc(item.status)+'">'+esc(t(item.status))+'</span>':'')+'<h3>'+text(item,'profession')+'</h3><p>'+dateTime(item)+'</p><a class="btn" href="#'+(owned?'my-booking='+esc(item.id):'booking='+esc(item.token))+'">'+t('open')+'</a></article>').join('')
  const accountSection=account?'<section><h2>'+esc(t('accountMine'))+'</h2><p class="muted">'+esc(t('accountBookingHint'))+'</p>'+(accountError?'<p class="error">'+t('server')+'</p>':accountItems.length?list(accountItems,true):'<p>'+t('emptyMine')+'</p>')+'</section>':'<section class="panel"><h3>'+esc(authLabel(lang))+'</h3><p>'+t('guestBookingHint')+'</p><a class="btn secondary" href="#account">'+esc(authLabel(lang))+'</a></section>'
  main.innerHTML=page(t('mine'),accountSection+'<section class="guest-list"><h2>'+esc(t('guest'))+'</h2><p class="muted">'+t('local')+'</p>'+(items.length?list(items,false):'<p>'+t('emptyMine')+'</p>')+(items.length?button('clearGuest',t('cancelGuest'),true):'')+'</section><a class="btn" href="#catalog">'+t('catalog')+'</a>')
}
function survey() {
  return '<section class="panel"><h3>'+t('survey')+'</h3><p>'+t('anon')+'</p><form class="grid" id="feedback">'+['learned','clear','next'].map(k=>'<fieldset><legend>'+t(k)+'</legend>'+['yes','partly','no'].map(v=>'<label class="choice"><input type="radio" name="'+k+'" value="'+v+'" required>'+t(v)+'</label>').join('')+'</fieldset>').join('')+'<p class="error" role="alert"></p><button class="btn">'+t('send')+'</button></form></section>'
}
function student(data, token) {
  const {slot:s,status,feedbackDone,demoOrgToken} = data
  pageSlot=s;if(!data.accountOwned)remember(token,s)
  const demo = s.demo && demoOrgToken ? '<a class="btn secondary" href="#org='+esc(demoOrgToken)+'">'+esc(lang==='kk'?'Демо · Ұйым ретінде ашу':'Демо · Открыть как организация')+'</a>':''
  main.innerHTML=page(t('status'),'<section class="panel"><span class="status '+esc(status)+'">'+esc(t(status))+'</span><h3>'+text(s,'profession')+'</h3><p>'+text(s,'organization')+'</p>'+timePanel(s)+'<p>'+esc(t(status+'Info'))+'</p><p class="help">'+t(data.accountOwned?'accountBookingHint':'privateLink')+'</p><div class="actions">'+button('refresh',t('refresh'),true)+(data.accountOwned?'':button('copy',t('copy'),true))+demo+'</div></section>'+((status==='confirmed'||status==='visited')?memo():'')+(status==='visited'?(feedbackDone?'<p class="hint">'+t('thanks')+'</p>':survey()):''))
}
function orgView(data) {
  const summaries = ['pending','confirmed','visited','cancelled'].map(k=>'<div><b>'+esc(data.summary[k]??0)+'</b><small>'+t(k)+'</small></div>').join('')
  const records = data.bookings.map(b=>{
    const canMark = b.slot.demo || Date.parse(b.slot.startsAt) <= Date.now()
    const actions = b.status==='pending'?['confirm','cancel']:b.status==='confirmed'?(canMark?['visit','cancel']:['cancel']):[]
    return '<article class="panel entry"><span class="status '+esc(b.status)+'">'+esc(t(b.status))+'</span><h3>'+(b.nickname?esc(b.nickname)+' · ':'')+esc(b.grade)+' '+t('grade').toLowerCase()+'</h3><p>'+text(b.slot,'profession')+' · '+dateTime(b.slot)+'</p>'+(b.contact?'<p>'+t('contact')+' · '+esc(b.contact)+'</p>':'')+'<div class="actions">'+actions.map(a=>'<button type="button" class="btn '+(a==='cancel'?'secondary':'')+'" data-org-action="'+a+'" data-id="'+esc(b.id)+'">'+t(a==='visit'?'mark':a)+'</button>').join('')+'</div></article>'
  }).join('')
  main.innerHTML=page(t('org'),'<div class="stat-grid" aria-label="'+t('summary')+'">'+summaries+'</div>'+button('refresh',t('refresh'),true)+(records||'<p class="hint spacer">'+t('orgEmpty')+'</p>'))
}
async function render({focus=false}={}) {
  const id=++epoch, current=route()
  clearTimeout(refreshTimer); if(dialog.open) dialog.close()
  pageSlot=null;nav();message('')
  main.innerHTML='<p class="page" role="status">'+t('load')+'</p>'
  try {
    if (current.startsWith('booking=')||current.startsWith('my-booking=')) {const owned=current.startsWith('my-booking='),token=current.slice(owned?11:8),data=owned?await api('account/booking?id='+encodeURIComponent(token)):await api('booking',{token}); if(id!==epoch)return; student(data,token)
      if(data.status==='pending')refreshTimer=setTimeout(()=>{if(!document.hidden && !dialog.open)render()},30000)
    } else if(current.startsWith('org=')) {const data=await api('org/list',{token:current.slice(4),body:{}}); if(id!==epoch)return;orgView(data)}
    else if(current==='mine')await mine(()=>id===epoch)
    else if(current==='account'||current.startsWith('account?'))await mountAuth(main,{lang,active:()=>id===epoch,route:current})
    else if(current==='safety') main.innerHTML=page(t('safetyTitle'),'<p>'+t('safetyText')+'</p>'+memo())
    else {await fetchCatalog();if(id!==epoch)return;catalog();if(stale)message('stale')}
  } catch(e) {if(id!==epoch)return;main.innerHTML=page(t('retry'),'<p class="error">'+esc(t(e.message))+'</p><div class="actions">'+button('refresh',t('retry'))+'</div>')}
  if(focus) {main.focus({preventScroll:true});window.scrollTo(0,0)}
}
function reportForm() {
  showSheet(t('report'),'<form class="grid" id="report">'+field(t('reportText'),'<textarea required minlength="2" maxlength="800" name="text"></textarea><small>'+t('reportHint')+'</small>')+'<p class="error" role="alert"></p><button class="btn">'+t('send')+'</button></form>')
}
async function handleAction(action) {
  switch (action) {
    case 'close':dialog.close();break
    case 'refresh':await render();break
    case 'browse':$('#scheduleTitle').focus({preventScroll:true});$('#schedule').scrollIntoView();break
    case 'reset':Object.assign(filters,{grade:'',interest:'',format:''});catalog();$('#scheduleTitle').focus();break
    case 'report':reportForm();break
    case 'copy':try{await navigator.clipboard.writeText(location.href);message('copied')}catch{message('copyManual')}break
    case 'skip':main.focus();break
    case 'clearGuest':if(confirm(t('clearGuestConfirm'))){save('bookings',[]);await render()}break
  }
}
document.addEventListener('click',async event=>{
  const b=event.target.closest('button')
  if(!b || b.disabled)return
  if(b.dataset.lang){lang=b.dataset.lang;save('lang',lang);render();return}
  if(b.dataset.slot){const s=slots.find(x=>x.id===b.dataset.slot);if(s)signup(s);return}
  if(b.dataset.action){await handleAction(b.dataset.action);return}
  if(b.dataset.orgAction){
    if(b.dataset.orgAction==='cancel'&&!confirm(t('cancelAsk')))return
    const at=route();b.disabled=true
    try{await api('org/action',{token:at.slice(4),body:{id:b.dataset.id,action:b.dataset.orgAction}});if(route()===at)await render()}catch(e){message(e.message);b.disabled=false}
  }
})
document.addEventListener('change', e=>{if(e.target.dataset.filter){filters[e.target.dataset.filter]=e.target.value;showCards()}})
document.addEventListener('submit',async event=>{
  const form=event.target
  if(!['signup','feedback','report'].includes(form.id))return
  event.preventDefault()
  const submit=form.querySelector('button[type="submit"],button:not([type])')
  if(!submit || submit.disabled)return
  const current=route(),data=Object.fromEntries(new FormData(form)), initial=submit.textContent
  submit.disabled=true;submit.textContent=t('wait');form.querySelector('.error').textContent=''
  try{
    if(form.id==='signup'){
      const s=pageSlot
      const result=await api('bookings',{body:{...data,grade:Number(data.grade),slotId:s.id,requestId:form.dataset.request}})
      if(!result.accountOwned)remember(result.token,s)
      if(route()===current && dialog.open){dialog.close();location.hash=result.accountOwned?'my-booking='+result.bookingId:'booking='+result.token}
    }else if(form.id==='feedback'){const owned=current.startsWith('my-booking=');await api('feedback',{token:owned?undefined:current.slice(8),body:owned?{...data,bookingId:current.slice(11)}:data});if(route()===current)await render()}
    else if(form.id==='report'){await api('report',{token:current.startsWith('booking=')?current.slice(8):undefined,body:{...data,...(pageSlot?{slotId:pageSlot.id}:{})}});dialog.close();message('reportOk')}
  }catch(e){form.querySelector('.error').textContent=t(e.message)}
  finally{submit.disabled=false;submit.textContent=initial}
})
window.addEventListener('hashchange',()=>render({focus:true}))
window.addEventListener('online',()=>{if(dialog.open||route().startsWith('account'))message('');else render()})
window.addEventListener('offline',()=>{message('offline');if($('#results'))showCards()})
if('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(()=>{})
render()
