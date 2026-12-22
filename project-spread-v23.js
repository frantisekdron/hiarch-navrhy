(() => {
  // Reserve the existing plate boxes, but do not compete with the hero for bandwidth.
  const plates = document.querySelectorAll('template.below-fold');
  function mountPlate(plate) {
    plate.replaceWith(plate.content);
  }
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) {
        if (!isIntersecting) continue;
        observer.unobserve(target);
        const plate = target.querySelector('template.below-fold');
        if (plate) mountPlate(plate);
      }
    }, {rootMargin:'140px 0px'});
    plates.forEach(plate => observer.observe(plate.parentElement));
  } else plates.forEach(mountPlate);

  const photos = JSON.parse(document.getElementById('photo-data').textContent);
  const name = document.querySelector('h1').textContent;
  const feature = document.getElementById('feature');
  const strip = document.querySelector('.filmstrip');
  const frames = Array.from(strip.querySelectorAll('[data-index]'));
  const modal = document.getElementById('lightbox');
  const large = document.getElementById('large-image');
  const labels = { photo: 'Fotografie', plan: 'Výkres', render: 'Vizualizace' };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let visible = photos.map((_, i) => i);
  let current = 0;
  let returnFocus;

  const query = new URLSearchParams(location.search);
  const preferences = new URLSearchParams();
  const light = query.get('svetlo');
  if (['den','noc','neon'].includes(light)) preferences.set('svetlo', light);
  if (query.get('material') === 'puvodni') preferences.set('material','puvodni');
  const angle = Number(query.get('uhel'));
  if (angle && Number.isInteger(angle) && Math.abs(angle)<=75) preferences.set('uhel', String(angle));
  const source = query.get('z');
  const fromAtlas = source==='atlas' || source==='atlas-lehky';
  const project = document.body.dataset.project;
  // Only restore the previous angle on the original project in this tab.
  const back = document.querySelector('.back-link');
  const model = document.querySelector('[data-model-link]');
  if (fromAtlas) {
    const url = new URL(source === 'atlas-lehky' ? '../atlas.html' : '../',location.href);
    if (source==='atlas') url.searchParams.set('misto','atlas');
    url.searchParams.set('stavba', project);
    back.href = url;
    back.querySelector('span').textContent = 'Zpět do Atlasu míst';
  } else if (source==='dilna') {
    back.href = model.href;
    back.querySelector('span').textContent = 'Zpět k modelu';
  }
  document.querySelectorAll('[data-model-link],[data-detail-link],.back-link,.neighbours a,.atelier').forEach(link=>{
    const url = new URL(link.href);
    for(const [key,value] of preferences) url.searchParams.set(key,value);
    if (link.closest('.neighbours') && fromAtlas) url.searchParams.set('z',source);
    if (link===back && source==='dilna') {
      if (query.get('pohled')==='detail') url.searchParams.set('pohled','detail');
      url.searchParams.set('navrat','1');
    }
    link.href=url;
  });
  // A normal click can reuse the previous page, including its WebGL context,
  // when it is this exact table. A pasted or shared link works independently.
  back.addEventListener('click', event=>{
    if (source!=='dilna' || event.button!==0 || event.ctrlKey || event.metaKey ||
        event.altKey || event.shiftKey || history.length<2 || !document.referrer) return;
    const previous=new URL(document.referrer);
    if (previous.origin!==location.origin || previous.pathname!==new URL('../',location.href).pathname ||
        previous.searchParams.get('projekt')!==project || previous.searchParams.get('navrat')!=='1' ||
        performance.getEntriesByType('navigation')[0]?.type!=='navigate')return;
    event.preventDefault();
    history.back();
  });
  const magnify = document.getElementById('magnify');
  const viewer = large.parentElement;
  function zoom(active, x=.5, y=.5) {
    viewer.classList.toggle('zoom',active);
    magnify.setAttribute('aria-pressed',String(active));
    magnify.setAttribute('aria-label',active?'Zobrazit celý snímek':'Přiblížit snímek');
    large.style.width=large.style.height='';
    if(!active)return;
    const photo=photos[current];
    const scale=Math.min(viewer.clientWidth/photo.width,viewer.clientHeight/photo.height);
    const amount=photo.kind==='plan'?3.2:2.1;
    large.style.width=Math.max(viewer.clientWidth,Math.round(photo.width*scale*amount))+'px';
    large.style.height=Math.max(viewer.clientHeight,Math.round(photo.height*scale*amount))+'px';
    viewer.scrollLeft=viewer.scrollWidth*x-viewer.clientWidth/2;
    viewer.scrollTop=viewer.scrollHeight*y-viewer.clientHeight/2;
  }
  magnify.addEventListener('click',()=>zoom(!viewer.classList.contains('zoom')));
  large.addEventListener('click',e=>{
    if(performance.now()<noZoomUntil)return;
    const rect=viewer.getBoundingClientRect();
    zoom(!viewer.classList.contains('zoom'),(e.clientX-rect.x)/rect.width,(e.clientY-rect.y)/rect.height);
  });
  let messageTimer, noZoomUntil=0;
  let pan;
  viewer.addEventListener('pointerdown',e=>{
    if(!viewer.classList.contains('zoom')||e.pointerType!=='mouse'||e.button!==0)return;
    pan={x:e.clientX,y:e.clientY,left:viewer.scrollLeft,top:viewer.scrollTop};
  });
  viewer.addEventListener('pointermove',e=>{
    if(!pan || !(e.buttons&1))return;
    const dx=e.clientX-pan.x,dy=e.clientY-pan.y;
    if(Math.abs(dx)+Math.abs(dy)<4)return;
    viewer.setPointerCapture(e.pointerId);
    viewer.classList.add('dragging');
    viewer.scrollLeft=pan.left-dx;
    viewer.scrollTop=pan.top-dy;
    noZoomUntil=performance.now()+240;
  });
  function stopPan(){pan=null;viewer.classList.remove('dragging')}
  for(const name of ['pointerup','pointercancel','lostpointercapture'])viewer.addEventListener(name,stopPan);
  viewer.addEventListener('dragstart',e=>e.preventDefault());
  const message=document.getElementById('share-status');
  document.querySelector('[data-share]').addEventListener('click',async ()=>{
    const address = new URL(location.pathname,location.origin);
    address.searchParams.set('snimek',current+1);
    let ok=true;
    try{ await navigator.clipboard.writeText(address.href) } catch { ok=false }
    message.textContent=ok?'Odkaz na snímek zkopírován':address.href;
    message.hidden=false;
    clearTimeout(messageTimer);
    messageTimer=setTimeout(()=>message.hidden=true,ok?2600:15000);
  });
  const pad = n => String(n).padStart(2, '0');

  // Use only sizes of this frame and only after a failed transfer. An open
  // lightbox can normally reuse the medium image already shown on the page.
  function clearRecovery(img) {
    img.onerror=null;
    if (img===large) magnify.disabled=false;
    img.classList.remove('photo-unavailable');
    img.parentElement.querySelector('.retry-picture')?.remove();
  }
  function loadFrame(img,photo) {
    clearRecovery(img);
    img.onerror=()=>{
      if (!img.complete || img.naturalWidth || photos[current]!==photo || (img===large && !modal.open)) return;
      const sizes=photo.srcset.split(',').map(s=>new URL(s.trim().split(' ')[0],document.baseURI).href);
      const failed=sizes.indexOf(img.currentSrc || img.src);
      if (failed<0) return;
      const next=sizes[failed-1];
      let button=img.parentElement.querySelector('.retry-picture');
      if (!button) {
        button=document.createElement('button');
        button.type='button';
        button.className='retry-picture';
        button.onclick=()=>{
          if (img===large) magnify.focus({preventScroll:true});
          else document.querySelector('[data-enlarge]').focus({preventScroll:true});
          img.removeAttribute('src');
          loadFrame(img,photo);
        };
        img.parentElement.append(button);
      }
      button.textContent=next?'Načíst vyšší rozlišení':'Načíst snímek znovu';
      if (next) {
        img.src=next;
        img.removeAttribute('srcset');
      } else {
        if (img===large) { zoom(false); magnify.disabled=true; }
        img.classList.add('photo-unavailable');
      }
    };
    if (img===feature) img.srcset=photo.srcset;
    img.src=photo.src;
  }

  // A manual retry in the viewer can also restore a failed frame underneath.
  large.addEventListener('load',()=>{
    if (!modal.open || !feature.classList.contains('photo-unavailable') || !large.naturalWidth) return;
    clearRecovery(feature);
    feature.src=large.currentSrc;
  });

  function showLarge() {
    const image = photos[current];
    zoom(false);
    large.alt = name + ' – ' + image.caption;
    loadFrame(large,image);
    large.parentElement.dataset.kind = image.kind;
  }
  function display(index, announce = true) {
    if (!visible.includes(index)) return;
    current = index;
    message.hidden=true;
    document.querySelector('[data-detail-link]').classList.toggle('has-match',index===Number(document.body.dataset.detailFrame)-1);
    const address=new URL(location.href);
    if(index || address.searchParams.has('snimek')) address.searchParams.set('snimek',index+1);
    if(address.href!==location.href) history.replaceState(history.state,'',address);
    const image = photos[index];
    feature.alt = name + ' – ' + image.caption;
    feature.width = image.width;
    feature.height = image.height;
    // A very small crop is safe on photographs only. Preserve the full sheet for drawings.
    feature.dataset.fit = image.kind==='photo' && Math.abs(image.width/image.height-1.345)<.065 ? 'fill':'contain';
    loadFrame(feature,image);
    feature.parentElement.dataset.kind = image.kind;
    if (modal.open) showLarge();
    const position = visible.indexOf(index) + 1;
    document.querySelectorAll('[data-caption]').forEach(el => { el.textContent = image.caption; });
    document.querySelectorAll('[data-counter]').forEach(el => { el.textContent = pad(position) + ' / ' + pad(visible.length); });
    document.querySelectorAll('[data-kind-label]').forEach(el => { el.textContent = labels[image.kind]; });
    document.querySelectorAll('[data-step]').forEach(el => { el.disabled = visible.length < 2; });
    frames.forEach((frame, i) => {
      if (i === index) frame.setAttribute('aria-current', 'true');
      else frame.removeAttribute('aria-current');
    });
    const frame = frames[index];
    const offset = frame.getBoundingClientRect().left - strip.getBoundingClientRect().left;
    if (offset < 0 || offset + frame.offsetWidth > strip.clientWidth) {
      strip.scrollBy({ left: offset - (strip.clientWidth - frame.offsetWidth) / 2, behavior: reduced.matches ? 'instant' : 'smooth' });
    }
    if (announce) document.getElementById('readout').textContent = position + ' z ' + visible.length + '. ' + image.caption;
  }
  function step(delta) {
    const next = (visible.indexOf(current) + delta + visible.length) % visible.length;
    display(visible[next]);
  }
  function enlarge(origin = document.querySelector('[data-enlarge]')) {
    returnFocus = origin;
    showLarge();
    modal.showModal();
  }
  strip.addEventListener('click', event => {
    const frame = event.target.closest('[data-index]');
    if (!frame || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    display(Number(frame.dataset.index));
  });
  document.querySelectorAll('[data-step]').forEach(button => button.addEventListener('click', () => step(Number(button.dataset.step))));
  document.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => {
    const filter = button.dataset.filter;
    visible = photos.flatMap((photo, i) => filter === 'all' || photo.kind === filter ? [i] : []);
    frames.forEach((frame, i) => { frame.hidden = !visible.includes(i); });
    document.querySelectorAll('[data-filter]').forEach(el => el.setAttribute('aria-pressed', String(el === button)));
    display(visible.includes(current) ? current : visible[0]);
  }));
  document.querySelector('[data-enlarge]').addEventListener('click', event => enlarge(event.currentTarget));
  document.querySelectorAll('[data-plate]').forEach(link => link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (!visible.includes(Number(link.dataset.plate))) document.querySelector('[data-filter="all"]')?.click();
    display(Number(link.dataset.plate));
    enlarge(link);
  }));
  document.querySelector('[data-dismiss]').addEventListener('click', () => modal.close());
  modal.addEventListener('close', () => {
    if(modal.open)return;
    clearRecovery(large);
    large.removeAttribute('src');zoom(false);
    returnFocus?.focus({ preventScroll: true });
  });
  document.addEventListener('keydown', event => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (!modal.open && document.activeElement !== document.body && !document.activeElement.closest('.photo-section')) return;
    event.preventDefault();
    step(event.key === 'ArrowRight' ? 1 : -1);
  });
  document.querySelectorAll('[data-gesture]').forEach(surface => {
    let start, suppressClickUntil = 0;
    surface.addEventListener('pointerdown', event => {
      if (surface.classList.contains('zoom') || !event.isPrimary) { start = null; return; }
      if (event.button !== 0 || event.target.closest('button')) return;
      start = { id: event.pointerId, x: event.clientX, y: event.clientY };
    });
    surface.addEventListener('pointercancel', () => { start = null; });
    surface.addEventListener('pointerup', event => {
      if (!start || start.id !== event.pointerId) return;
      const dx = event.clientX - start.x, dy = event.clientY - start.y;
      start = null;
      if (Math.abs(dx) > 42 && Math.abs(dx) > 1.35 * Math.abs(dy)) {
        suppressClickUntil = performance.now() + 450;
        noZoomUntil=suppressClickUntil;
        step(dx < 0 ? 1 : -1);
      }
    });
    surface.addEventListener('click', event => {
      if (event.target === feature && performance.now() > suppressClickUntil) enlarge();
    });
  });
  const firstFrame=Number(query.get('snimek'))-1;
  display(visible.includes(firstFrame)?firstFrame:0, false);
})();
