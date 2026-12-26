'use strict';
const film=document.querySelector('#film');
const play=document.querySelector('#play');
const chapters=[...document.querySelectorAll('[data-seconds]')];
const quality=document.querySelector('#quality');
let resumeAt=null;
const elapsed=document.querySelector('#clock');
const two=n=>String(Math.floor(n)).padStart(2,'0');
function refresh(){
  const t=resumeAt??film.currentTime;
  const active=chapters.filter(a=>Number(a.dataset.seconds)<=t).at(-1);
  for(const a of chapters){
    if(a===active)a.setAttribute('aria-current','true');
    else a.removeAttribute('aria-current');
  }
  elapsed.textContent=two(t/60)+':'+two(t%60)+' / 02:28';
}
function start(){
  play.hidden=true;
  film.play().catch(()=>{
    play.hidden=false;
    if(film.error)document.querySelector('#play-error').hidden=false;
  });
}
if(film.canPlayType('video/mp4')){
  play.hidden=false;
  play.addEventListener('click',start);
  document.querySelector('#switcher').hidden=false;
  const seek=t=>{
    if(film.readyState<1)resumeAt=t;
    else film.currentTime=t;
    refresh();
  };
  film.addEventListener('loadedmetadata',()=>{
    if(resumeAt!==null)film.currentTime=resumeAt;
    resumeAt=null;
  });
  quality.addEventListener('change',()=>{
    const playing=!film.paused;
    resumeAt=film.ended?0:resumeAt??film.currentTime;
    film.src=quality.value;
    film.load();
    if(playing)start();
    else play.hidden=false;
  });
  film.addEventListener('play',()=>{play.hidden=true;});
  film.addEventListener('ended',()=>{play.hidden=false;});
  film.addEventListener('timeupdate',refresh);
  film.addEventListener('error',()=>{document.querySelector('#play-error').hidden=false;play.hidden=true;});
  for(const item of chapters){
    item.addEventListener('click',event=>{
      if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||film.error)return;
      event.preventDefault();
      seek(Number(item.dataset.seconds));
      start();
    });
  }
  refresh();
}else document.querySelector('#play-error').hidden=false;

// Only replay the static, locally measured records embedded at build time.
const picks=[...document.querySelectorAll('[data-pick]')];
const responses=[...document.querySelectorAll('[data-response]')];
for(const button of picks){
  button.addEventListener('click',()=>{
    for(const item of picks)item.setAttribute('aria-pressed',String(item===button));
    for(const row of responses)row.hidden=row.dataset.response!==button.dataset.pick;
  });
}

// All answers below come from the same archived runs. No user input leaves
// this document and a new phrase always starts with the answers concealed.
{
  const byId=id=>document.getElementById(id);
  const list=byId('word-select'),log=byId('word-log'),answer=byId('word-answer');
  const buttons=[...document.querySelectorAll('[data-guess]')];
  const phrases={A:'不调整',B:'两种都测',C:'只测新版',D:'其他','?':'运行异常'};
  const current=()=>list.options[list.selectedIndex];
  const clear=()=>{
    answer.replaceChildren();
    log.hidden=true;
    byId('word-question').textContent=current().textContent;
    for(const button of buttons)button.setAttribute('aria-pressed','false');
  };
  list.addEventListener('change',clear);
  for(const [id,delta] of [['word-prev',-1],['word-next',1]]){
    byId(id).onclick=()=>{
      list.selectedIndex=(list.selectedIndex+list.length+delta)%list.length;
      clear();
    };
  }
  for(const button of buttons)button.onclick=()=>{
    const {mode,clue}=current().dataset;
    for(const item of buttons)item.setAttribute('aria-pressed',String(item===button));
    const title=document.createElement('b');
    const right=mode===button.dataset.guess;
    title.textContent=(right?'与预期一致':'本题预期')+'　'+phrases[mode];
    title.className=right?'as-expected':'check-again';
    answer.replaceChildren(title,document.createTextNode(clue));
    for(const row of log.tBodies[0].rows){
      for(const [i,key] of ['before','after'].entries()){
        const choice=row.dataset[key][list.selectedIndex],cell=row.cells[i+1];
        cell.textContent=phrases[choice];
        cell.className=choice===mode?'as-expected':'check-again';
        cell.setAttribute('aria-label',phrases[choice]+(choice===mode?'，符合':'，不符'));
      }
    }
    log.hidden=false;
  };
  clear();
  byId('phrasing').hidden=false;
}
