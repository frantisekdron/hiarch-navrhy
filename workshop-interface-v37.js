(() => {
 const room=document.getElementById('museum');
 const tools=room?.querySelector('.gallery-tools');
 const light=room?.querySelector('.lighting-control');
 if(!tools||!light)return;
 const narrow=matchMedia('(max-width:650px)');
 const options=document.createElement('button');
 options.type='button';options.id='workshopOptions';options.className='tool-button workshop-options-toggle';
 options.textContent='···';options.setAttribute('aria-label','Další možnosti dílny');
 options.setAttribute('aria-expanded','false');options.setAttribute('aria-controls','workshopExtraTools');
 const extra=document.createElement('div');extra.id='workshopExtraTools';extra.className='workshop-extra-tools';
 const title=document.createElement('span');title.className='workshop-extra-title';title.textContent='Možnosti dílny';extra.append(title);
 for(const id of ['helpGallery','expandGallery']){const button=document.getElementById(id);if(button)extra.append(button)}
 tools.append(options,extra);
 const summary=light.querySelector('summary');summary.setAttribute('aria-controls','workshopLightingPanel');
 const panel=light.querySelector('.lighting-panel');panel.id='workshopLightingPanel';
 const close=document.createElement('button');close.type='button';close.className='workshop-panel-close';close.textContent='Zavřít osvětlení ×';panel.append(close);
 function closeOptions(restore=false){options.setAttribute('aria-expanded','false');extra.classList.remove('is-open');if(restore)options.focus({preventScroll:true})}
 function closeLight(restore=false){light.open=false;if(restore)summary.focus({preventScroll:true})}
 options.addEventListener('click',()=>{const open=options.getAttribute('aria-expanded')!=='true';closeOptions();if(open){closeLight();options.setAttribute('aria-expanded','true');extra.classList.add('is-open')}});
 close.addEventListener('click',()=>closeLight(true));
 light.addEventListener('toggle',()=>{summary.setAttribute('aria-expanded',String(light.open));if(light.open)closeOptions()});
 document.addEventListener('click',event=>{
  const target=event.target;
  if(!extra.contains(target)&&!options.contains(target))closeOptions();
  if(!light.contains(target))closeLight();
  if(target.closest('#helpGallery,#expandGallery'))closeOptions();
  if(narrow.matches&&target.closest('#expandGallery'))options.focus({preventScroll:true});
 });
 document.addEventListener('keydown',event=>{
  if(event.key!=='Escape')return;
  if(light.open){event.preventDefault();event.stopPropagation();closeLight(true)}
  if(options.getAttribute('aria-expanded')==='true'){event.preventDefault();event.stopPropagation();closeOptions(true)}
 },true);
 document.addEventListener('focusin',event=>{
  if(!light.contains(event.target)&&light.open)closeLight();
  if(!extra.contains(event.target)&&!options.contains(event.target))closeOptions();
 });
 document.getElementById('navigationHelp')?.addEventListener('close',()=>{if(narrow.matches)options.focus({preventScroll:true})});
 const seenModes=new Set();let hintTimer;let previousMode;
 function contextualHint(){
  const mode=room.dataset.mode;
  if(mode===previousMode)return;
  previousMode=mode;clearTimeout(hintTimer);
  room.classList.remove('workshop-guidance-on');room.classList.add('workshop-guidance-quiet');
  if(!['walk','orbit','seated'].includes(mode)||room.dataset.entryComplete==='false'||seenModes.has(mode))return;
  seenModes.add(mode);room.classList.replace('workshop-guidance-quiet','workshop-guidance-on');
  hintTimer=setTimeout(()=>{room.classList.replace('workshop-guidance-on','workshop-guidance-quiet')},7000);
 }
 const hintObserver=new MutationObserver(()=>{if(room.dataset.entryComplete==='true'&&previousMode===room.dataset.mode&&!seenModes.has(room.dataset.mode))previousMode=null;contextualHint()});
 hintObserver.observe(room,{attributes:true,attributeFilter:['data-mode','data-entry-complete']});contextualHint();
 narrow.addEventListener('change',()=>closeOptions());
})();
