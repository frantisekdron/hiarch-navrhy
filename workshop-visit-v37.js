import {showCompany} from './workshop-company-v37.js';

const room=document.getElementById('museum');
const catalogue=document.getElementById('projectIndex');
const roomPreloads=document.getElementById('roomPreloads');
let started=false;
let observer;

function startRoom(){
  if(started)return;
  started=true;
  observer?.disconnect();
  room.setAttribute('aria-busy','true');
  for(const button of catalogue.querySelectorAll('[data-focus]'))button.disabled=true;
  document.head.append(roomPreloads.content);
  const slow=setTimeout(()=>{
    if(room.getAttribute('aria-busy')==='true')document.getElementById('loadingProjects').hidden=false;
  },7000);
  import('./museum-v10.js?v=37.0').catch(()=>{
    clearTimeout(slow);
    room.dataset.renderer='html';room.setAttribute('aria-busy','false');
    document.getElementById('galleryLoading').hidden=true;
    document.getElementById('entrancePoster').hidden=true;
    document.getElementById('museumFallback').hidden=false;
    document.body.classList.replace('gallery-at-entry','gallery-fallback');
  });
}

document.getElementById('retryGallery').addEventListener('click',()=>location.reload());
if(window.catalogueEntry){
  room.setAttribute('aria-busy','false');
  for(const button of catalogue.querySelectorAll('[data-focus]'))button.disabled=false;
  const dial=document.getElementById('companyDialog');
  document.addEventListener('click',e=>{
    if(started)return;
    const company=e.target.closest('button[data-company]');
    if(company){showCompany(company.dataset.company);return}
    const model=e.target.closest('button[data-focus]');
    if(model){const to=new URL(location.href);to.hash='';to.searchParams.set('projekt',model.dataset.focus);location.assign(to)}
  });
  dial.addEventListener('click',e=>{if(!started&&(e.target===dial||e.target.closest('[data-close]')))dial.close()});
  const prefs=new URLSearchParams(location.search);
  for(const a of catalogue.querySelectorAll('.project-card-link')){
    const url=new URL(a.href);
    for(const key of ['svetlo','material','uhel','pohled'])if(prefs.has(key))url.searchParams.set(key,prefs.get(key));
    a.href=url;
  }
  function observeAfterAnchor(){requestAnimationFrame(()=>{
    observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.intersectionRatio>=.3))startRoom()},{threshold:.3});
    observer.observe(room);
  })}
  if(document.readyState==='complete')observeAfterAnchor();else window.addEventListener('load',observeAfterAnchor,{once:true});
}else startRoom();
