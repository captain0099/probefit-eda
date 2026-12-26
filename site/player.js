'use strict';
const film=document.querySelector('#film');
const play=document.querySelector('#play');
const chapters=[...document.querySelectorAll('[data-seconds]')];
const elapsed=document.querySelector('#clock');
const two=n=>String(Math.floor(n)).padStart(2,'0');
function refresh(){
  const t=film.currentTime;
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
  film.addEventListener('play',()=>{play.hidden=true;});
  film.addEventListener('ended',()=>{play.hidden=false;});
  film.addEventListener('timeupdate',refresh);
  film.addEventListener('error',()=>{document.querySelector('#play-error').hidden=false;play.hidden=true;});
  for(const item of chapters){
    item.addEventListener('click',event=>{
      if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||film.error)return;
      event.preventDefault();
      film.currentTime=Number(item.dataset.seconds);
      refresh();
      start();
    });
  }
  refresh();
}else document.querySelector('#play-error').hidden=false;
