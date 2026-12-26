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


// Secondary film stays idle until the reader opens the experiment.
// A deep link may target a closed details element, including from task ten.
const experiment=document.querySelector('#opening');
const clip=document.querySelector('#mask-film');
const clipPlay=document.querySelector('#play-mask');
function clipState(){
  if(!experiment.open){
    clip.pause();
    return;
  }
  if(!clip.hasAttribute('poster'))clip.poster=clip.dataset.poster;
}
function openLinkedFilm(){
  if(location.hash!=='#opening')return;
  experiment.open=true;
  clipState();
  experiment.scrollIntoView({block:'start'});
}
experiment.addEventListener('toggle',clipState);
window.addEventListener('hashchange',openLinkedFilm);
for(const a of document.querySelectorAll('a[href="#opening"]')){
  a.addEventListener('click',event=>{
    if(!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey)experiment.open=true;
  });
}
clip.addEventListener('play',()=>{film.pause();clipPlay.hidden=true;});
film.addEventListener('play',()=>clip.pause());
clip.addEventListener('ended',()=>{clipPlay.hidden=false;});
clip.addEventListener('error',()=>{document.querySelector('#mask-error').hidden=false;clipPlay.hidden=true;});
if(clip.canPlayType('video/mp4')){
  clipPlay.hidden=false;
  clipPlay.addEventListener('click',()=>{
    clipPlay.hidden=true;
    clip.play().catch(()=>{if(!clip.error)clipPlay.hidden=false;});
  });
}else document.querySelector('#mask-error').hidden=false;
openLinkedFilm();

// A 45 px open caption is only about 8 CSS pixels on a small phone.
// Reuse the validated local transcript; no requests for subtitle files.
function readableCaptions(video,transcript){
  const cues=[...transcript.querySelectorAll('[data-begin]')].map(label=>({
    start:Number(label.dataset.begin),end:Number(label.dataset.end),text:label.textContent,
    row:label.closest('p')
  }));
  const current=document.createElement('div');
  current.className='mobile-caption';
  current.hidden=true;
  current.setAttribute('aria-hidden','true');
  video.closest('.film').after(current);
  let active=null;
  function update(){
    const t=video.currentTime;
    const cue=cues.find(q=>q.start<=t&&t<q.end);
    if(cue===active)return;
    if(active)active.row.classList.remove('is-spoken');
    if(cue)cue.row.classList.add('is-spoken');
    current.textContent=cue?.text??'';
    active=cue;
  }
  for(const cue of cues){
    const time=cue.row.querySelector('time');
    const jump=document.createElement('button');
    jump.type='button';
    jump.textContent=time.textContent;
    jump.setAttribute('aria-label','从 '+time.textContent+' 播放这句');
    jump.addEventListener('click',()=>{
      if(video===film)resumeAt=null;
      video.currentTime=cue.start;
      video.scrollIntoView({block:'center'});
      video.play().catch(()=>{if(!video.error)(video===film?play:clipPlay).hidden=false;});
    });
    time.replaceChildren(jump);
  }
  video.addEventListener('play',()=>{current.hidden=false;update();});
  for(const e of ['timeupdate','seeked','pause'])video.addEventListener(e,update);
  video.addEventListener('ended',()=>{current.hidden=true;});
}
readableCaptions(film,document.querySelector('#transcript'));
readableCaptions(clip,document.querySelector('.mask-script'));