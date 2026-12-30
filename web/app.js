import {estimate,shift} from '/cycle.mjs';

const $ = selector => document.querySelector(selector);
const screen = $('#screen');
const editor = $('#editor');
const form = $('#log-form');
const escape = value => String(value ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const localDate = date => [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
const today = localDate(new Date());
const nice = date => new Date(date+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric'});
const blank = date => ({date,flow:'None',start:false,pain:null,mood:null,energy:null,sleep:null,notes:'',impact:[],tags:[],exclude:false});
const sample = [112,84,56,28].flatMap((offset,i)=>[
  {...blank(shift(today,-offset)),start:true,flow:i===3?'Heavy':'Medium',pain:3+i,mood:3,energy:2,impact:i===3?['Missed school/work']:[]},
  {...blank(shift(today,1-offset)),flow:'Light',pain:2,mood:4,energy:3}
]);
let entries = [];
let user = null;
let settings = {view:'steady',mode:'cycle',reminder:''};
let demo = sessionStorage.getItem('hera-workspace') !== 'personal';
let month = today.slice(0,7);
let toastTimer;
let busy = false;
let lastReminder = '';
const defaultSettings = {...settings};
const showOutlook = () => ['cycle','perimenopause'].includes(settings.mode);
const modeTips = {
  symptoms:'Track symptoms and daily impact at your own pace.',
  conceive:'Keep a record of cycle starts and observations to discuss at a visit.',
  pregnancy:'Keep a diary of sleep, energy and questions for your prenatal visits.',
  postpartum:'Make room for recovery, rest, feelings and questions for your care team.',
  pcos:'Keep symptoms, everyday patterns and questions together for your next visit.',
  perimenopause:'Record bleeding changes, sleep and symptoms such as hot flashes using tags.'
};
let visit = {from:shift(today,-120),to:today,impact:true,scores:true,notes:false,questions:''};

const active = () => demo ? sample : entries;
const views = {low:'Low energy',steady:'Steady',focused:'Focused'};
const modes = {cycle:'Period diary',symptoms:'Symptoms diary',conceive:'Trying to conceive',pregnancy:'Pregnancy diary',postpartum:'Postpartum diary',pcos:'PCOS support diary',perimenopause:'Perimenopause diary'};
const range = () => estimate(active(),today);
const page = () => location.hash.slice(1) || 'today';

function toast(message) {
  $('#toast').textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>$('#toast').textContent='',5000);
}

async function api(url, method='GET', payload) {
  const options = {method};
  if (payload !== undefined) {
    options.headers = {'Content-Type':'application/json'};
    options.body = JSON.stringify(payload);
  }
  const res = await fetch(url,options);
  const data = await res.json();
  if (!res.ok) throw Error(data.error);
  return data;
}

async function load() {
  const data = await api('/api/state');
  user = data.user;
  if (!user) demo = true;
  entries = data.entries;
  settings = {...defaultSettings,...data.settings};
}

function rangeCard() {
  if (!showOutlook()) return '';
  const value = range();
  const label = {insufficient:'Log four period starts to see a range.',irregular:'The recorded intervals vary beyond the limits of this estimate.',stale:'The previous range has passed. Review your latest logs.'};
  const summary = value.status === 'ready'
    ? '<h2>'+nice(value.earliest)+' – '+nice(value.latest)+'</h2><p>Approximate next period</p>'
    : '<h2>Range unavailable</h2><p>'+label[value.status]+'</p>';
  const explanation = value.intervals.length ? 'Recent recorded intervals: '+value.intervals.join(', ')+' days.' : 'No complete intervals recorded yet.';
  return '<section class="card"><small>PERIOD OUTLOOK</small>'+summary+
    '<details><summary>Why this range?</summary><p>'+explanation+
    (value.status==='ready'?' The median is '+value.center+' days, with a '+value.buffer+' day buffer.':'')+
    (value.excluded?' '+value.excluded+' interval(s) excluded by you.':'')+' Logged starts can be incomplete. This estimate is for planning and does not indicate fertility.</p></details></section>';
}

function todayPage() {
  const value = active().find(log=>log.date===today);
  const prompt = {low:'You can take today gently.',steady:'How are you feeling, really?',focused:'Notice the little patterns.'};
  const modeButtons = Object.entries(views).map(([key,name])=>'<button class="outline" data-view-choice="'+key+'" aria-pressed="'+(settings.view===key)+'">'+name+'</button>').join('');
  const modeOptions=Object.entries(modes).map(([id,label])=>'<option value="'+id+'" '+(id===settings.mode?'selected':'')+'>'+label+'</option>').join('');
  const primary = '<section class="journal-hero"><div class="hero-copy"><small class="eyebrow">A PRIVATE PAGE FOR YOU</small><h1>'+prompt[settings.view]+'</h1><p>'+
    (value?'Today’s page is saved. Add more whenever you like.':'Your feelings, energy, pain and changes deserve a little space. Write down what today feels like, in your own words.')+
    '</p>'+(modeTips[settings.mode]?'<p class="hero-note">'+modeTips[settings.mode]+'</p>':'')+'<div class="actions"><button class="primary-action" data-log="'+today+'">'+(value?'Edit today’s page':'Write today’s page')+'</button>'+
    (settings.view==='focused'?'<a class="soft-link" href="#insights">See my patterns</a>':'')+'</div><span class="hero-signoff">One day at a time · always your story</span></div><div class="hero-art-wrap"><img class="hero-art" src="/bloom-journal.svg" alt="An illustrated woman sitting with an open journal among leaves and flowers"></div></section>';
  const chooser = '<section class="journal-switch card"><div><small class="eyebrow">MAKE THIS SPACE YOURS</small><h2>Choose your journal lens</h2><p class="muted">Pick a life-stage diary and a view that suits today.</p></div><div class="journal-pickers"><label>My journal<select id="mode">'+modeOptions+'</select></label><div><small class="picker-label">My view</small><div class="pills">'+modeButtons+'</div></div></div></section>';
  const visitCard = '<section class="card visit-card"><div class="card-flower">✿</div><small class="eyebrow">WHEN YOU’RE READY</small><h2>Bring your story to a visit</h2><p>Choose the days and details you’d like to include in a personal summary.</p><a class="soft-link" href="#visit">Prepare my visit summary <span aria-hidden="true">↗</span></a></section>';
  if(settings.view==='low') return primary+chooser+rangeCard();
  return primary+chooser+'<div class="grid">'+(settings.view==='focused'?chart('pain','Recent pain',10):rangeCard())+visitCard+'</div>'+
    (settings.view==='focused'?'<div class="spaced">'+rangeCard()+'</div>':'');
}

function calendarPage() {
  const [y,m] = month.split('-').map(Number);
  const offset = new Date(y,m-1,1).getDay();
  const count = new Date(y,m,0).getDate();
  const rows = new Map(active().map(row=>[row.date,row]));
  const window = range();
  const days = Array.from({length:count},(_,i)=>{
    const date = month+'-'+String(i+1).padStart(2,'0');
    const logged = rows.has(date);
    const estimated = showOutlook() && window.status==='ready' && date>=window.earliest && date<=window.latest;
    const type = logged?'logged':estimated?'estimated':'unlogged';
    return '<button class="outline '+type+'" data-log="'+date+'" aria-label="'+date+', '+type+'" '+(date>today?'disabled':'')+'>'+(i+1)+(logged?' •':'')+'</button>';
  }).join('');
  const headers = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(day=>'<small>'+day+'</small>').join('');
  const starts = active().filter(log=>log.start).sort((a,b)=>b.date.localeCompare(a.date));
  return '<h1>Calendar</h1><section class="card"><div class="row"><button class="outline" data-month="-1">Previous</button><h2>'+
    new Date(y,m-1,1).toLocaleDateString(undefined,{month:'long',year:'numeric'})+
    '</h2><button class="outline" data-month="1">Next</button></div><p class="muted">Filled • logged · dashed • estimated · plain • unlogged</p><div class="calendar">'+headers+
    '<span></span>'.repeat(offset)+days+'</div></section>'+
    (showOutlook()?'<section class="card"><h2>Recorded starts</h2><p>'+ (starts.map(log=>escape(log.date)).join(' · ') || 'No starts recorded.')+'</p></section>':'');
}

function chart(field,label,max) {
  const rows = active().filter(log=>log[field]!==null).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,8).reverse();
  return '<section class="card"><h2>'+label+'</h2>'+
    (rows.map(log=>'<small>'+nice(log.date)+' · '+log[field]+'/'+max+'</small><div class="bar"><i style="width:'+(log[field]/max*100)+'%"></i></div>').join('') || '<p class="empty">No scores logged yet.</p>')+'</section>';
}

function insightsPage() {
  const counts = ['Spotting','Light','Medium','Heavy'].map(flow=>'<div>'+flow+': '+active().filter(log=>log.flow===flow).length+' recorded days</div>').join('');
  return '<h1>Insights</h1><p class="muted">These charts use recorded entries. Missing days stay blank.</p><div class="grid">'+
    chart('pain','Pain',10)+chart('mood','Mood',5)+chart('energy','Energy',5)+'<section class="card"><h2>Flow</h2>'+counts+'</section></div>';
}

function reportContent() {
  const selected = active().filter(log=>log.date>=visit.from && log.date<=visit.to).sort((a,b)=>a.date.localeCompare(b.date));
  const valid = visit.from && visit.to && visit.from<=visit.to;
  const lines = selected.map(log=>{
    const fields = [log.flow==='None'?'No flow recorded':log.flow,log.start?'Period start':''];
    if(visit.scores) fields.push(...['pain','mood','energy','sleep'].filter(key=>log[key]!==null).map(key=>key+' '+log[key]+(key==='sleep'?'h':'')));
    if(visit.impact) fields.push(...log.impact);
    if(visit.notes && log.notes) fields.push('Notes: '+log.notes);
    if(visit.notes && log.tags?.length) fields.push('Tags: '+log.tags.join(', '));
    return '<div class="report-row"><strong>'+log.date+'</strong> · '+escape(fields.filter(Boolean).join(' · '))+'</div>';
  }).join('');
  return '<h2>Visit summary</h2><p>'+escape(visit.from)+' to '+escape(visit.to)+' · '+(demo?'Sample diary':'My diary')+'</p>'+
    (valid?'<p>'+selected.length+' recorded days. Unlogged days are unknown. Entries are self-reported.</p>'+lines:'<p>Choose a valid date range.</p>')+
    (visit.questions?'<h3>Questions for my visit</h3><p style="white-space:pre-wrap">'+escape(visit.questions)+'</p>':'');
}

function visitPage() {
  return '<h1>Visit Prep</h1><p class="muted">Review what you want to share at your appointment.</p><section class="card" id="report-options"><div class="fields">'+
    '<label>From<input type="date" name="from" value="'+escape(visit.from)+'"></label><label>To<input type="date" name="to" value="'+escape(visit.to)+'"></label></div>'+
    [['impact','Include daily impact'],['scores','Include symptoms and scores'],['notes','Include private notes']].map(([key,label])=>'<label class="check spaced"><input type="checkbox" name="'+key+'" '+(visit[key]?'checked':'')+'> '+label+'</label>').join('')+
    '<label class="spaced">Questions for your doctor<textarea name="questions" maxlength="1500">'+escape(visit.questions)+'</textarea></label><button class="spaced" id="print">Print / Save as PDF</button></section>'+
    '<section id="print-report" class="card">'+reportContent()+'</section>';
}

function settingsPage() {
  const options=Object.entries(modes).map(([id,label])=>'<option value="'+id+'" '+(id===settings.mode?'selected':'')+'>'+label+'</option>').join('');
  const controls=user ? '<p>Signed in as '+escape(user.email)+'</p><div class="actions"><button class="outline" id="export">Export JSON</button><button class="outline" id="import">Import JSON</button><input id="import-file" type="file" accept=".json,application/json" hidden><button class="outline" id="clear">Clear diary</button><button class="outline" id="logout">Sign out</button><button class="outline" id="delete-account">Delete account</button></div>'
    : '<p>Create an account to save a personal diary.</p><button id="sign-in">Sign in or create account</button>';
  return '<h1>Settings</h1><section class="card"><h2>Tracking preferences</h2><label>Tracking mode<select id="mode">'+options+'</select></label><label class="spaced">Daily check-in time<input id="reminder" type="time" value="'+escape(settings.reminder)+'"></label><p class="muted">Check-in reminders appear while HERa is open.</p></section>'+
    '<section class="card"><h2>My diary data</h2>'+controls+'</section>';
}

function learnPage() {
  return '<h1>Learn</h1><div class="grid"><section class="card"><h2>Irregular periods</h2><p>A record of when changes happen can help you explain them at an appointment.</p><a href="https://www.nhs.uk/symptoms/irregular-periods/" target="_blank" rel="noreferrer">Read the NHS guide</a></section>'+
    '<section class="card"><h2>PCOS</h2><p>Learn about symptoms, assessment and care from the World Health Organization.</p><a href="https://www.who.int/news-room/fact-sheets/detail/polycystic-ovary-syndrome" target="_blank" rel="noreferrer">Read the WHO fact sheet</a></section></div>';
}

function render() {
  document.body.dataset.view = settings.view;
  $('#workspace').textContent = demo?'Sample diary':'My diary';
  $('#toggle-data').textContent = demo?'Open my diary':'Try sample diary';
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === '#'+page()) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  const pages = {today:todayPage,calendar:calendarPage,insights:insightsPage,visit:visitPage,settings:settingsPage,learn:learnPage};
  screen.innerHTML = (Object.hasOwn(pages,page()) ? pages[page()] : todayPage)();
}

function openEntry(date) {
  const previous = active().find(row=>row.date===date);
  const row = previous || blank(date);
  form.reset();
  for(const field of ['date','flow','pain','mood','energy','sleep','notes']) form.elements[field].value=row[field]??'';
  form.elements.start.checked = row.start;
  form.elements.tags.value=(row.tags || []).join(', ');
  form.elements.exclude.checked=!!row.exclude;
  for(const field of form.querySelectorAll('[name=impact]')) field.checked=row.impact.includes(field.value);
  form.elements.date.max=today;
  form.elements.date.min='1900-01-01';
  $('#delete-entry').hidden=!previous;
  $('#form-error').textContent='';
  $('#more').open=false;
  form.elements.tags.placeholder = {
    conceive:'e.g. temperature note, appointment',
    pregnancy:'e.g. nausea, prenatal visit',
    postpartum:'e.g. rest, recovery, care-team question',
    pcos:'e.g. symptom change, appointment question',
    perimenopause:'e.g. hot flashes, night sweats'
  }[settings.mode] || 'e.g. headache, exercise';
  editor.showModal();
}

async function saveSettings(change) {
  const next={...settings,...change};
  if(user && !demo) await api('/api/settings','PUT',next);
  settings=next;
  render();
}

async function action(fn) {
  if(busy) return;
  busy=true;
  try {await fn();} catch(error) {toast(error.message);} finally {busy=false;}
}

form.addEventListener('submit',event=>{
  event.preventDefault();
  if(busy) return;
  const values=new FormData(form);
  const number=field=>values.get(field)===''?null:Number(values.get(field));
  const row={date:values.get('date'),flow:values.get('flow'),start:values.has('start'),pain:number('pain'),mood:number('mood'),energy:number('energy'),sleep:number('sleep'),notes:values.get('notes'),impact:values.getAll('impact')};
  row.tags=[...new Set(values.get('tags').split(',').map(tag=>tag.trim()).filter(Boolean))];
  row.exclude=values.has('exclude');
  if(row.tags.length>8 || row.tags.some(tag=>tag.length>30)) {
    $('#form-error').textContent='Use up to eight tags of at most 30 characters each.';
    return;
  }
  if(row.start && !['Light','Medium','Heavy'].includes(row.flow)) {
    $('#form-error').textContent='Choose light, medium or heavy flow for a period start.';
    return;
  }
  action(async()=>{
    if(demo) {
      const index=sample.findIndex(log=>log.date===row.date);
      if(index<0) sample.push(row); else sample[index]=row;
    } else {
      await api('/api/entry','PUT',row);
      await load();
    }
    editor.close();
    render();
    toast(demo?'Sample day saved for this session.':'Day saved.');
  });
});

$('#delete-entry').addEventListener('click',()=>action(async()=>{
  const date=form.elements.date.value;
  if(!confirm('Delete the entry for '+date+'?')) return;
  if(demo) {
    const index=sample.findIndex(log=>log.date===date);
    if(index>=0) sample.splice(index,1);
  } else {
    await api('/api/entry/'+date,'DELETE');
    await load();
  }
  editor.close();
  render();
  toast('Entry deleted.');
}));
$('#close-editor').addEventListener('click',()=>editor.close());
$('#quick').addEventListener('click',()=>openEntry(today));
function openAccount() {
  $('#account-error').textContent='';
  $('#account').showModal();
}
$('#cancel-account').addEventListener('click',()=>$('#account').close());
$('#account-form').addEventListener('submit',event=>{
  event.preventDefault();
  const form=event.currentTarget;
  const input=new FormData(form);
  action(async()=>{
    try {
      const method=event.submitter?.value==='register'?'register':'login';
      await api('/api/'+method,'POST',{email:input.get('email'),password:input.get('password')});
      demo=false;
      sessionStorage.setItem('hera-workspace','personal');
      await load();
      form.reset();
      $('#account').close();
      location.hash='today';
      render();
    } catch(error) {
      $('#account-error').textContent=error.message;
    }
  });
});
$('#toggle-data').addEventListener('click',()=>{
  if(demo && !user) return openAccount();
  demo=!demo;
  sessionStorage.setItem('hera-workspace',demo?'sample':'personal');
  visit.questions='';
  action(async()=>{await load();render();});
});
screen.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button) return;
  if(button.dataset.log) openEntry(button.dataset.log);
  if(button.dataset.viewChoice) action(()=>saveSettings({view:button.dataset.viewChoice}));
  if(button.dataset.month) {
    const [year,value]=month.split('-').map(Number);
    month=localDate(new Date(year,value-1+Number(button.dataset.month),1)).slice(0,7);
    render();
  }
  if(button.id==='print') {
    if(!visit.from || !visit.to || visit.from>visit.to) toast('Choose a valid date range first.');
    else {api('/api/report-opened','POST').catch(()=>{});window.print();}
  }
  if(button.id==='sign-in') openAccount();
  if(button.id==='import') $('#import-file').click();
  if(button.id==='logout' || button.id==='delete-account' && confirm('Permanently delete your account and all diary entries?')) action(async()=>{
    if(button.id==='logout') await api('/api/logout','POST');
    else await api('/api/account','DELETE');
    demo=true;
    visit.questions='';
    await load();
    render();
  });
  if(button.id==='export') {
    const url=URL.createObjectURL(new Blob([JSON.stringify({entries,settings},null,2)],{type:'application/json'}));
    const link=document.createElement('a');
    link.href=url;link.download='hera-diary.json';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  if(button.id==='clear' && confirm('Permanently delete all personal diary entries on this computer?')) action(async()=>{
    await api('/api/entries','DELETE');await load();render();toast('Personal entries deleted.');
  });
});
screen.addEventListener('change',event=>{
  if(event.target.id==='import-file') {
    const file=event.target.files[0];
    if(file && confirm('Import this backup? Matching diary dates will be replaced.')) action(async()=>{
      if(file.size>2000000) throw Error('Choose a JSON file under 2 MB.');
      const result=await api('/api/import','POST',JSON.parse(await file.text()));
      await load();
      render();
      toast(result.count+' entries imported.');
    });
  }
  if(event.target.id==='mode') action(()=>saveSettings({mode:event.target.value}));
  if(event.target.id==='reminder') action(()=>saveSettings({reminder:event.target.value}));
});
screen.addEventListener('input',event=>{
  if(!event.target.closest('#report-options') || !event.target.name) return;
  const field=event.target;
  visit[field.name]=field.type==='checkbox'?field.checked:field.value;
  $('#print-report').innerHTML=reportContent();
});
window.addEventListener('hashchange',()=>{render();screen.focus();});
$('#date-label').textContent=new Date().toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'});
load().catch(error=>toast(error.message)).finally(render);
setInterval(()=>{
  const now=new Date();
  const minute=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0');
  const day=localDate(now);
  if(!demo && user && minute===settings.reminder && lastReminder!==day && !entries.some(log=>log.date===day)) {
    lastReminder=day;
    toast('Time for your HERa check-in.');
  }
},15000);
