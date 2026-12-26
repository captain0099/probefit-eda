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
