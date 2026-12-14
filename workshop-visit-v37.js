import {showCompany} from './workshop-company-v37.js?v=43.0';

const room=document.getElementById('museum');
const catalogue=document.getElementById('projectIndex');
const door=document.getElementById('openEntrance');
const poster=document.getElementById('entrancePoster');
const entranceProjects=document.getElementById('entranceProjects');
const loading=document.getElementById('galleryLoading');
const canvas=document.getElementById('museumCanvas');
const retry=document.getElementById('retryGallery');
const modelButtons=catalogue.querySelectorAll('[data-focus]');
const companyDialog=document.getElementById('companyDialog');
const preferences=new URLSearchParams(location.search);
let started=false;

// Keep the full-quality catalogue photos off the network while the visitor stays at the door.
const photoFrames = catalogue.querySelectorAll('.card-photograph');
function loadPhoto(frame) {
  const template = frame.querySelector('template');
  if (template) template.replaceWith(template.content);
}
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      loadPhoto(entry.target);
      observer.unobserve(entry.target);
    }
  }, { rootMargin: '96px 0px' });
  for (const frame of photoFrames) observer.observe(frame);
} else {
  for (const frame of photoFrames) loadPhoto(frame);
}

function useCatalogueBeforeRoom(event){
  const company=event.target.closest('button[data-company]');
  if(company){showCompany(company.dataset.company);return}
  const model=event.target.closest('button[data-focus]');
  if(!model)return;
  const url=new URL(location.href);
  url.hash='';
  url.searchParams.delete('pohled');
  url.searchParams.delete('navrat');
  url.searchParams.set('projekt',model.dataset.focus);
  location.assign(url);
}

function closeCompanyBeforeRoom(event){
  if(event.target===companyDialog||event.target.closest('[data-close]'))companyDialog.close();
}

function startRoom({fromDoor=false}={}){
  if(started)return;
  started=true;
  const wasFocused=document.activeElement===door;
  room.dataset.renderer='loading';
  canvas.setAttribute('aria-busy','true');
  if(fromDoor || location.hash==='#vstoupit'){
    room.dataset.explicitEntry='true';
    // Reserve the header space while loading, so it cannot shift the scene
    // when the visitor takes control at the threshold.
    document.body.classList.replace('gallery-at-entry','gallery-entering');
  }
  door.hidden=true;
  entranceProjects.hidden=true;
  loading.hidden=false;
  if(wasFocused)document.getElementById('galleryLoadingCenter').focus({preventScroll:true});
  for(const button of modelButtons)button.disabled=true;
  document.head.append(document.getElementById('roomPreloads').content);
  import('./museum-v10.js?v=44.0').then(()=>{
    document.removeEventListener('click',useCatalogueBeforeRoom);
    companyDialog.removeEventListener('click',closeCompanyBeforeRoom);
  }).catch(()=>{
    const hadFocus=loading.contains(document.activeElement);
    room.dataset.renderer='html';
    canvas.setAttribute('aria-busy','false');
    loading.hidden=true;
    poster.hidden=true;
    document.getElementById('museumFallback').hidden=false;
    document.body.classList.remove('gallery-at-entry','gallery-entering');
    document.body.classList.add('gallery-fallback');
    if(hadFocus)retry.focus({preventScroll:true});
  });
}

door.disabled=false;
door.addEventListener('click',()=>startRoom({fromDoor:true}));
retry.addEventListener('click',()=>{
  const url=new URL(location.href);
  if(!url.searchParams.has('projekt')&&!url.searchParams.has('misto'))url.hash='vstoupit';
  if(url.href!==location.href)history.replaceState(history.state,'',url);
  location.reload();
});
document.addEventListener('click',useCatalogueBeforeRoom);
companyDialog.addEventListener('click',closeCompanyBeforeRoom);
for(const button of modelButtons)button.disabled=false;
for(const link of catalogue.querySelectorAll('.project-card-link')){
  const url=new URL(link.href);
  for(const key of ['svetlo','material','uhel']){
    if(preferences.has(key))url.searchParams.set(key,preferences.get(key));
  }
  link.href=url;
}
if(preferences.get('projekt')||['ponk','svitidla','atlas'].includes(preferences.get('misto'))||location.hash==='#vstoupit')startRoom();
else {
  const view=document.getElementById('welcomePhoto');
  view.replaceWith(view.content);
}

async function openBook(trigger) {
  try {
    const {openGuestbook}=await import('./guestbook-v39.js');
    openGuestbook(trigger);
  } catch {
    const link=document.getElementById('openGuestbook');
    link.textContent='Znovu otevřít knihu hostů ↗';
    link.focus();
  }
}
const bookLink=document.getElementById('openGuestbook');
bookLink.addEventListener('click',event=>{event.preventDefault();openBook(bookLink)});
document.addEventListener('workshop:open-book',()=>openBook(document.getElementById('museumCanvas')));
if(location.hash==='#kniha-hostu')openBook(bookLink);
