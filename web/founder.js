const form=document.querySelector('#access'),stats=document.querySelector('#stats'),error=document.querySelector('#error');
form.addEventListener('submit',async event=>{
  event.preventDefault();
  const key=new FormData(form).get('key'),days=new FormData(form).get('days');
  try {
    const response=await fetch('/api/founder-stats?days='+days,{headers:{'x-founder-key':key,'Cache-Control':'no-store'}});
    const data=await response.json();if(!response.ok)throw Error(data.error);
    sessionStorage.setItem('hera-founder-key',key);error.textContent='';
    stats.innerHTML=Object.entries({"New accounts":data.signups,"Active accounts":data.activeUsers,"App opens":data.opens,"Sign-ins":data.logins,"Diary saves":data.entries,"Report print clicks":data.reports}).map(([label,value])=>'<article class="card"><small>'+label+'</small><h2>'+value+'</h2></article>').join('');
  } catch (e) {stats.replaceChildren();error.textContent=e.message;}
});
const saved=sessionStorage.getItem('hera-founder-key');if(saved){form.elements.key.value=saved;form.requestSubmit();}
