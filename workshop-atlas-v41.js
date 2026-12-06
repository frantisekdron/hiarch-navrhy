const bounds = {west:16.19, east:17.36, south:48.74, north:49.28};
const width = 600, height = 400;
const callouts = {
  Brno:[295,42], Nebovidy:[276,143], Ivančice:[100,200],
  Hustopeče:[353,246], Hodonín:[507,281]
};
const captions = {
  wurmova:'Uliční průčelí s proskleným arkýřem', selska84:'Uliční průčelí bytového domu',
  transped:'Administrativní část nad provozní halou', bystrc:'Výpravna a nástupní lávka nad vodou',
  nebovidy:'Vývojové centrum s obloukovou příjezdovou rampou',
  ivancice:'Dlouhá zahradní fasáda s balkony',
  hustopece:'Průčelí s hlavním vstupem', koupelni:'Polyfunkční dům Koupelní 2'
};
const descriptions = {
  wurmova:'Rekonstrukce a dostavba rodinného domu. Do ulice vystupuje prosklený arkýř.',
  selska84:'Novostavba bytového domu v brněnské Selské ulici.',
  transped:'Administrativní budova propojená s halou pro diagnostiku automobilů.',
  bystrc:'Výpravna lodní dopravy na Brněnské přehradě. Nástupní lávka spojuje výpravnu s vodou.',
  nebovidy:'Vývojové centrum v podnikatelském areálu. Vjezd k budově vede po obloukové rampě.',
  ivancice:'Komunitní a bytový dům. Podél zahradní fasády se řadí balkony.',
  hustopece:'Novostavba dětské skupiny s pobytovou zahradou.',
  koupelni:'Přestavba bývalé administrativní budovy na polyfunkční dům. Ve fotogalerii jsou také byty a společné schodiště.'
};
const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);

function mapPoint([lon,lat]){
  const x = (lon-bounds.west)/(bounds.east-bounds.west)*width;
  const y = (bounds.north-lat)/(bounds.north-bounds.south)*height;
  return [x,y];
}

function landPaths(geo,project=mapPoint,step=1){
  const features = geo?.type === 'FeatureCollection' ? geo.features : geo?.type === 'Feature' ? [geo] : [];
  return features.flatMap(({geometry})=>{
    if(geometry?.type==='Polygon')return [geometry.coordinates];
    if(geometry?.type==='MultiPolygon')return geometry.coordinates;
    return [];
  }).map(polygon=>polygon.map(ring=>ring.filter((_,index)=>index%step===0).map((point,index)=>{
    const [x,y]=project(point);
    return `${index?'L':'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join('')+'Z').join(''));
}

function nationalInset(geo){
  const project=([lon,lat])=>[(lon-12)*21+2,(51.12-lat)*31+2];
  const [x,y]=project([bounds.west,bounds.north]);
  const [right,bottom]=project([bounds.east,bounds.south]);
  const outlines=landPaths(geo,project,5);
  if(!outlines.length)return '';
  return `<div class="atlas-locator">
    <svg viewBox="0 0 154 86" aria-hidden="true">
     ${outlines.map(path=>`<path class="atlas-land" fill-rule="evenodd" d="${path}"/>`).join('')}
     <rect x="${x}" y="${y}" width="${right-x}" height="${bottom-y}"/>
    </svg>
    <span>Výřez v rámci Česka</span>
   </div>`;
}

function photo(project,large=false){
  if(!(project.id in captions))return project.thumbnail || project.image || '';
  const size=large?(project.id==='bystrc'?'':'-md'):'-sm';
  return `assets/v23/portfolio/${project.id}/01${size}.webp`;
}

function townMarker(town){
  const [labelX,labelY] = town.label;
  return `<button class="atlas-town" type="button" data-atlas-town="${escape(town.city)}"
     style="--label-x:${labelX/width*100}%;--label-y:${labelY/height*100}%"
     aria-label="${escape(town.city)}, ${town.projects.length} ${town.projects.length===1?'stavba':'stavby'}"
     aria-pressed="false"><span>${escape(town.city)}</span>${town.projects.length>1?`<sup aria-hidden="true">${town.projects.length}</sup>`:''}</button>`;
}

function drawMap(towns,geo){
  const latitudes=[48.8,48.9,49,49.1,49.2];
  const longitudes=[16.4,16.6,16.8,17,17.2];
  const grid=[...latitudes.map(lat=>{
    const [,y]=mapPoint([bounds.west,lat]);
    return `M0 ${y}H${width}`;
  }),...longitudes.map(lon=>{
    const [x]=mapPoint([lon,bounds.north]);
    return `M${x} 0V${height}`;
  })].join('');
  const tenKilometres=width*10/(111.32*Math.cos(49*Math.PI/180)*(bounds.east-bounds.west));
  return `<div class="atlas-map" role="group" aria-label="Obce na jižní Moravě">
    <svg viewBox="0 0 ${width} ${height}" aria-hidden="true">
     ${landPaths(geo).map(path=>`<path class="atlas-land" fill-rule="evenodd" d="${path}"/>`).join('')}
     <image class="atlas-relief" href="assets/v41/jizni-morava-relief.webp" width="${width}" height="${height}"/>
     <path class="atlas-grid" d="${grid}"/>
     <g class="atlas-compass" transform="translate(550 26)">
      <text x="0" y="0" text-anchor="middle">S</text>
      <path d="M0 9L-8 39L0 33L8 39Z"/>
      <path class="atlas-compass-light" d="M0 9V33L8 39Z"/>
     </g>
     <g class="atlas-scale" transform="translate(23 368)">
      <path d="M0 -4V0H${tenKilometres}V-4"/>
      <text x="${tenKilometres/2}" y="17" text-anchor="middle">10 km</text>
     </g>
     ${towns.map(town=>{
       const [x,y]=town.anchor,[lx,ly]=town.label;
       return `<g class="atlas-map-point" data-atlas-pin="${escape(town.city)}">
        <path d="M${x} ${y}L${lx} ${ly}"/><circle cx="${x}" cy="${y}" r="6"/>
        <circle class="atlas-pin-hit" cx="${x}" cy="${y}" r="20"/>
       </g>`;
     }).join('')}
    </svg>
    ${towns.map(townMarker).join('')}
   </div>`;
}

export function createWorkshopAtlas({layer,projects,geo,onModel,onClose,projectUrl,standalone=false}){
  const groups = new Map();
  for(const project of projects){
    if(!project.city)continue;
    if(!groups.has(project.city))groups.set(project.city,[]);
    groups.get(project.city).push(project);
  }
  const towns = [...groups].flatMap(([city,items])=>{
    const location=items.find(project=>project.coordinates?.length===2)?.coordinates;
    if(!location)return [];
    const anchor=mapPoint(location);
    return [{city,projects:items,anchor,label:callouts[city]||anchor}];
  });

  layer.classList.add('workshop-atlas');
  layer.setAttribute('role','region');
  layer.setAttribute('aria-labelledby','atlasTitle');
  layer.innerHTML=`
    <header class="atlas-header">
      <div>
        <p class="atlas-series">HiARCH · HiPLAN · HiREAL</p>
        <h2 id="atlasTitle" tabindex="-1">Atlas míst</h2>
      </div>
      <div class="atlas-tools">
        <button type="button" data-atlas-expand aria-pressed="false">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/></svg>
          <span>Celá obrazovka</span>
        </button>
        <button type="button" data-atlas-close>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m7-7-7 7 7 7"/></svg>
          <span>Zpět do dílny</span>
        </button>
      </div>
    </header>
    <div class="atlas-spread">
      <section class="atlas-map-page" aria-labelledby="atlasRegion">
        <div class="atlas-page-heading"><h3 id="atlasRegion">Jižní Morava</h3><span>${towns.length} obcí · ${projects.length} staveb</span></div>
        ${drawMap(towns,geo)}
        <div class="atlas-map-footer">
          <p class="atlas-map-note"><span>Body označují obce.</span><span>Reliéf: Copernicus EU-DEM / Mapzen</span></p>
          ${nationalInset(geo)}
        </div>
      </section>
      <section class="atlas-project-page" aria-label="Projekty v obci">
        <article class="atlas-feature" id="atlasProject"></article>
        <section class="atlas-catalogue" aria-labelledby="atlasCollectionTitle">
          <h3 id="atlasCollectionTitle"></h3>
          <div class="atlas-cards"></div>
        </section>
      </section>
    </div>`;

  const title=layer.querySelector('#atlasTitle');
  const current=layer.querySelector('#atlasProject');
  const collectionTitle=layer.querySelector('#atlasCollectionTitle');
  const cards=layer.querySelector('.atlas-cards');
  const fullscreenButton=layer.querySelector('[data-atlas-expand]');
  const fullscreenLabel=fullscreenButton.querySelector('span');
  const markers=[...layer.querySelectorAll('[data-atlas-town]')];
  let selected=null,focusBefore=null,placeholder=null,fullscreenPending=false;
  const backgroundInert=new Map();
  function lockBackground(){
    for(const element of document.body.children){
      if(element===layer||!(element instanceof HTMLElement))continue;
      if(!backgroundInert.has(element))backgroundInert.set(element,element.inert);
      element.inert=true;
    }
  }
  const lockNewBackground=new MutationObserver(lockBackground);

  function selectedProjectUrl(project){
    const path=projectUrl?.(project.id)||`projekty/${encodeURIComponent(project.id)}.html`;
    const url=new URL(path,location.href);
    url.searchParams.set('z',standalone?'atlas-lehky':'atlas');
    return url.href;
  }

  function rememberAtlasSelection(photoLink){
    const photoUrl=new URL(photoLink.href);
    const previousUrl=new URL(location.href);
    previousUrl.hash='';
    for(const key of ['projekt','pohled','z','svetlo','material','uhel']){
      previousUrl.searchParams.delete(key);
    }
    for(const key of ['svetlo','material','uhel']){
      if(photoUrl.searchParams.has(key))previousUrl.searchParams.set(key,photoUrl.searchParams.get(key));
    }
    if(standalone)previousUrl.searchParams.delete('misto');
    else previousUrl.searchParams.set('misto','atlas');
    previousUrl.searchParams.set('stavba',selected.id);
    history.replaceState(history.state,'',previousUrl);
  }

  function select(projectId){
    const project=projects.find(item=>item.id===projectId);
    if(!project||project===selected)return;
    const previousTown=selected?.city;
    const changedTown=project.city!==previousTown;
    selected=project;
    const image=photo(project,true);
    const description=descriptions[project.id]||project.summary||'';
    const alt=captions[project.id]||project.name||project.id;
    const url=selectedProjectUrl(project);

    current.innerHTML=`
      <div class="atlas-feature-image"><img src="${escape(image)}" alt="${escape(alt)}" decoding="async" width="1000" height="650"></div>
      <div class="atlas-feature-copy">
        <p class="atlas-location">${escape(project.city)}${project.year?` <span>·</span> ${escape(project.year)}`:''}</p>
        <h3 id="atlasProjectTitle" tabindex="-1">${escape(project.name)}</h3>
        <p class="atlas-summary">${escape(description)}</p>
        <div class="atlas-project-actions">
          <button type="button" data-atlas-model>K modelu <span aria-hidden="true">↗</span></button>
          <a data-atlas-photo href="${escape(url)}">Fotografie a detail <span aria-hidden="true">↗</span></a>
        </div>
      </div>`;
    current.setAttribute('aria-labelledby','atlasProjectTitle');

    if(changedTown){
      collectionTitle.textContent=`Stavby · ${project.city}`;
      cards.innerHTML=(groups.get(project.city)||[]).map(item=>`
        <button type="button" class="atlas-card" data-atlas-card="${escape(item.id)}" aria-pressed="false" aria-controls="atlasProject">
          <img src="${escape(photo(item))}" alt="" width="480" height="320" decoding="async">
          <span>${escape(item.name)}</span>
        </button>`).join('');
      for(const pin of layer.querySelectorAll('[data-atlas-pin]')){
        pin.classList.toggle('is-current',pin.dataset.atlasPin===project.city);
      }
      for(const marker of markers){
        marker.setAttribute('aria-pressed',String(marker.dataset.atlasTown===project.city));
      }
    }
    for(const card of cards.children)card.setAttribute('aria-pressed',String(card.dataset.atlasCard===project.id));
  }

  function nativeElement(){
    return document.fullscreenElement || document.webkitFullscreenElement;
  }

  function syncFullscreen(){
    const active=nativeElement()===layer || Boolean(placeholder);
    fullscreenButton.setAttribute('aria-pressed',String(active));
    fullscreenLabel.textContent=active?'Zmenšit atlas':'Celá obrazovka';
    layer.setAttribute('role',active?'dialog':'region');
    if(active)layer.setAttribute('aria-modal','true');
    else layer.removeAttribute('aria-modal');
  }

  function exitFullscreen(){
    if(placeholder){
      const scroll=layer.scrollTop;
      lockNewBackground.disconnect();
      for(const [element,wasInert] of backgroundInert)element.inert=wasInert;
      backgroundInert.clear();
      document.body.classList.remove('atlas-fullscreen-active');
      layer.classList.remove('atlas-fullscreen-fallback');
      placeholder.replaceWith(layer);
      placeholder=null;
      layer.scrollTop=scroll;
      syncFullscreen();
      if(!layer.hidden)fullscreenButton.focus({preventScroll:true});
    }
    if(nativeElement()===layer){
      const exit=document.exitFullscreen || document.webkitExitFullscreen;
      try{Promise.resolve(exit?.call(document)).catch(()=>{})}catch{}
    }
  }

  async function toggleFullscreen(){
    if(fullscreenPending)return;
    if(placeholder||nativeElement()===layer){
      exitFullscreen();
      fullscreenButton.focus({preventScroll:true});
      return;
    }
    fullscreenPending=true;
    const request=layer.requestFullscreen;
    try{if(request)await request.call(layer)}catch{}
    fullscreenPending=false;
    if(layer.hidden){
      if(nativeElement()===layer)exitFullscreen();
      return;
    }
    if(nativeElement()!==layer){
      const scroll=layer.scrollTop;
      placeholder=document.createComment('Atlas míst');
      layer.before(placeholder);
      document.body.append(layer);
      layer.classList.add('atlas-fullscreen-fallback');
      document.body.classList.add('atlas-fullscreen-active');
      lockBackground();
      lockNewBackground.observe(document.body,{childList:true});
      layer.scrollTop=scroll;
    }
    syncFullscreen();
    fullscreenButton.focus({preventScroll:true});
  }

  function open(projectId){
    const active=document.activeElement;
    if(active instanceof HTMLElement && active!==document.body && !layer.contains(active))focusBefore=active;
    if(!selected||projectId)select(projectId || projects[0]?.id);
    if(selected)current.querySelector('[data-atlas-photo]').href=selectedProjectUrl(selected);
    layer.hidden=false;
    title.focus({preventScroll:true});
  }

  function hide(){
    const restoreFocus=layer.contains(document.activeElement)||document.activeElement===document.body;
    layer.hidden=true;
    exitFullscreen();
    layer.scrollTop=0;
    if(restoreFocus && focusBefore?.isConnected && !layer.contains(focusBefore))focusBefore.focus({preventScroll:true});
    focusBefore=null;
  }

  function revealProject(){
    const heading=current.querySelector('h3');
    if(!heading)return;
    const board=layer.getBoundingClientRect();
    const header=layer.querySelector('.atlas-header').getBoundingClientRect();
    const feature=current.getBoundingClientRect();
    const copy=heading.getBoundingClientRect();
    if(copy.bottom<=board.bottom && feature.top>=header.bottom)return;
    layer.scrollTo({top:layer.scrollTop+feature.top-header.bottom-9,behavior:'instant'});
    heading.focus({preventScroll:true});
  }

  function close(){
    hide();
    onClose?.();
  }

  layer.addEventListener('click',event=>{
    const photoLink=event.target.closest('[data-atlas-photo]');
    if(photoLink && selected && !event.defaultPrevented && event.button===0 &&
       !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey){
      rememberAtlasSelection(photoLink);
      return;
    }
    const button=event.target.closest('button');
    const pin=event.target.closest('.atlas-pin-hit')?.closest('[data-atlas-pin]');
    const city=pin?.dataset.atlasPin||button?.dataset.atlasTown;
    if(city){
      select(groups.get(city)[0].id);
      revealProject();
      return;
    }
    if(!button)return;
    if(button.hasAttribute('data-atlas-close')){close();return}
    if(button.hasAttribute('data-atlas-expand')){void toggleFullscreen();return}
    if(button.hasAttribute('data-atlas-model')&&selected){
      const id=selected.id;
      hide();
      onModel?.(id);
      return;
    }
    if(button.dataset.atlasCard){select(button.dataset.atlasCard);revealProject()}
  });

  layer.addEventListener('keydown',event=>{
    if(event.key==='Escape'){
      event.preventDefault();
      event.stopPropagation();
      if(nativeElement()===layer || placeholder)exitFullscreen();
      else if(fullscreenButton.getAttribute('aria-pressed')!=='true')close();
      return;
    }
    if(event.key==='Tab' && placeholder){
      const focusable=[...layer.querySelectorAll('button:not([disabled]),a[href]')];
      const first=focusable.at(0),last=focusable.at(-1);
      const boundary=event.shiftKey?first:last;
      if(event.target===boundary){
        event.preventDefault();
        (event.shiftKey?last:first)?.focus();
      }
      event.stopPropagation();
      return;
    }
    // Gallery movement shortcuts must never drive the camera while the atlas has focus.
    if(!/^(Arrow|Page)|^[wasd+\-= ]$/i.test(event.key))return;
    event.stopPropagation();
    const group=event.target.closest('[data-atlas-town]')?markers:
      event.target.closest('[data-atlas-card]')?[...cards.children]:null;
    if(!group || !['ArrowRight','ArrowDown','ArrowLeft','ArrowUp'].includes(event.key))return;
    event.preventDefault();
    const step=['ArrowDown','ArrowRight'].includes(event.key)?1:-1;
    group[(group.indexOf(event.target)+step+group.length)%group.length].focus();
  });

  function onFullscreenChange(){
    if(layer.hidden && nativeElement()===layer){exitFullscreen();return}
    if(!layer.hidden && fullscreenButton.getAttribute('aria-pressed')==='true' && !nativeElement() && !placeholder){
      fullscreenButton.focus({preventScroll:true});
    }
    syncFullscreen();
  }
  document.addEventListener('fullscreenchange',onFullscreenChange);
  document.addEventListener('webkitfullscreenchange',onFullscreenChange);
  return {open,hide,select};
}
