var u={west:16.19,east:17.36,south:48.74,north:49.28},x=600,L=400,G={Brno:[295,42],Nebovidy:[276,143],Ivančice:[100,200],Hustopeče:[353,246],Hodonín:[507,281]},I={wurmova:"Uliční průčelí s proskleným arkýřem",selska84:"Uliční průčelí bytového domu",transped:"Administrativní část nad provozní halou",bystrc:"Výpravna a nástupní lávka nad vodou",nebovidy:"Vývojové centrum s obloukovou příjezdovou rampou",ivancice:"Dlouhá zahradní fasáda s balkony",hustopece:"Průčelí s hlavním vstupem",koupelni:"Polyfunkční dům Koupelní 2"},Q={wurmova:"Rekonstrukce a dostavba rodinného domu. Do ulice vystupuje prosklený arkýř.",selska84:"Novostavba bytového domu v brněnské Selské ulici.",transped:"Administrativní budova propojená s halou pro diagnostiku automobilů.",bystrc:"Výpravna lodní dopravy na Brněnské přehradě. Nástupní lávka spojuje výpravnu s vodou.",nebovidy:"Vývojové centrum v podnikatelském areálu. Vjezd k budově vede po obloukové rampě.",ivancice:"Komunitní a bytový dům. Podél zahradní fasády se řadí balkony.",hustopece:"Novostavba dětské skupiny s pobytovou zahradou.",koupelni:"Přestavba bývalé administrativní budovy na polyfunkční dům. Ve fotogalerii jsou také byty a společné schodiště."},d=t=>String(t??"").replace(/[&<>"']/g,n=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[n]);function T([t,n]){let l=(t-u.west)/(u.east-u.west)*x,v=(u.north-n)/(u.north-u.south)*L;return[l,v]}function N(t,n=T,l=1){return(t?.type==="FeatureCollection"?t.features:t?.type==="Feature"?[t]:[]).flatMap(({geometry:p})=>p?.type==="Polygon"?[p.coordinates]:p?.type==="MultiPolygon"?p.coordinates:[]).map(p=>p.map(g=>g.filter((r,o)=>o%l===0).map((r,o)=>{let[f,P]=n(r);return`${o?"L":"M"}${f.toFixed(1)} ${P.toFixed(1)}`}).join("")+"Z").join(""))}function tt(t){let n=([o,f])=>[(o-12)*21+2,(51.12-f)*31+2],[l,v]=n([u.west,u.north]),[p,g]=n([u.east,u.south]),r=N(t,n,5);return r.length?`<div class="atlas-locator">
    <svg viewBox="0 0 154 86" aria-hidden="true">
     ${r.map(o=>`<path class="atlas-land" fill-rule="evenodd" d="${o}"/>`).join("")}
     <rect x="${l}" y="${v}" width="${p-l}" height="${g-v}"/>
    </svg>
    <span>Výřez v rámci Česka</span>
   </div>`:""}function Z(t,n=!1){if(!(t.id in I))return t.thumbnail||t.image||"";let l=n?t.id==="bystrc"?"":"-md":"-sm";return`assets/v23/portfolio/${t.id}/01${l}.webp`}function et(t){let[n,l]=t.label;return`<button class="atlas-town" type="button" data-atlas-town="${d(t.city)}"
     style="--label-x:${n/x*100}%;--label-y:${l/L*100}%"
     aria-label="${d(t.city)}, ${t.projects.length} ${t.projects.length===1?"stavba":"stavby"}"
     aria-pressed="false"><span>${d(t.city)}</span>${t.projects.length>1?`<sup aria-hidden="true">${t.projects.length}</sup>`:""}</button>`}function at(t,n){let l=[48.8,48.9,49,49.1,49.2],v=[16.4,16.6,16.8,17,17.2],p=[...l.map(r=>{let[,o]=T([u.west,r]);return`M0 ${o}H${x}`}),...v.map(r=>{let[o]=T([r,u.north]);return`M${o} 0V${L}`})].join(""),g=x*10/(111.32*Math.cos(49*Math.PI/180)*(u.east-u.west));return`<div class="atlas-map" role="group" aria-label="Obce na jižní Moravě">
    <svg viewBox="0 0 ${x} ${L}" aria-hidden="true">
     ${N(n).map(r=>`<path class="atlas-land" fill-rule="evenodd" d="${r}"/>`).join("")}
     <image class="atlas-relief" href="assets/v41/jizni-morava-relief.webp" width="${x}" height="${L}"/>
     <path class="atlas-grid" d="${p}"/>
     <g class="atlas-compass" transform="translate(550 26)">
      <text x="0" y="0" text-anchor="middle">S</text>
      <path d="M0 9L-8 39L0 33L8 39Z"/>
      <path class="atlas-compass-light" d="M0 9V33L8 39Z"/>
     </g>
     <g class="atlas-scale" transform="translate(23 368)">
      <path d="M0 -4V0H${g}V-4"/>
      <text x="${g/2}" y="17" text-anchor="middle">10 km</text>
     </g>
     ${t.map(r=>{let[o,f]=r.anchor,[P,k]=r.label;return`<g class="atlas-map-point" data-atlas-pin="${d(r.city)}">
        <path d="M${o} ${f}L${P} ${k}"/><circle cx="${o}" cy="${f}" r="6"/>
        <circle class="atlas-pin-hit" cx="${o}" cy="${f}" r="20"/>
       </g>`}).join("")}
    </svg>
    ${t.map(et).join("")}
   </div>`}function st({layer:t,projects:n,geo:l,onModel:v,onClose:p,projectUrl:g,standalone:r=!1}){let o=new Map;for(let e of n)e.city&&(o.has(e.city)||o.set(e.city,[]),o.get(e.city).push(e));let f=[...o].flatMap(([e,a])=>{let s=a.find(b=>b.coordinates?.length===2)?.coordinates;if(!s)return[];let i=T(s);return[{city:e,projects:a,anchor:i,label:G[e]||i}]});t.classList.add("workshop-atlas"),t.setAttribute("role","region"),t.setAttribute("aria-labelledby","atlasTitle"),t.innerHTML=`
    <header class="atlas-header">
      <div>
        <p class="atlas-series">HiARCH</p>
        <h2 id="atlasTitle" tabindex="-1">Atlas míst</h2>
      </div>
      <div class="atlas-tools">
        <button type="button" data-atlas-expand aria-pressed="false">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/></svg>
          <span>Celá obrazovka</span>
        </button>
        <button type="button" data-atlas-close>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m7-7-7 7 7 7"/></svg>
          <span>${r?"Zpět na projekty":"Zpět do dílny"}</span>
        </button>
      </div>
    </header>
    <div class="atlas-spread">
      <section class="atlas-map-page" aria-labelledby="atlasRegion">
        <div class="atlas-page-heading"><h3 id="atlasRegion">Jižní Morava</h3><span>${f.length} obcí · ${n.length} staveb</span></div>
        ${at(f,l)}
        <div class="atlas-map-footer">
          <p class="atlas-map-note"><span>Body označují obce.</span><span>Reliéf: Copernicus EU-DEM / Mapzen</span></p>
          ${tt(l)}
        </div>
      </section>
      <section class="atlas-project-page" aria-label="Projekty v obci">
        <article class="atlas-feature" id="atlasProject"></article>
        <section class="atlas-catalogue" aria-labelledby="atlasCollectionTitle">
          <h3 id="atlasCollectionTitle"></h3>
          <div class="atlas-cards"></div>
        </section>
      </section>
    </div>`;let P=t.querySelector("#atlasTitle"),k=t.querySelector("#atlasProject"),O=t.querySelector("#atlasCollectionTitle"),C=t.querySelector(".atlas-cards"),y=t.querySelector("[data-atlas-expand]"),W=y.querySelector("span"),R=[...t.querySelectorAll("[data-atlas-town]")],h=null,j=null,m=null,B=!1,M=new Map;function F(){for(let e of document.body.children)e===t||!(e instanceof HTMLElement)||(M.has(e)||M.set(e,e.inert),e.inert=!0)}let H=new MutationObserver(F);function V(e){let a=g?.(e.id)||`projekty/${encodeURIComponent(e.id)}.html`,s=new URL(a,location.href);return s.searchParams.set("z",r?"atlas-lehky":"atlas"),s.href}function J(e){let a=new URL(e.href),s=new URL(location.href);s.hash="";for(let i of["projekt","pohled","z","svetlo","material","uhel"])s.searchParams.delete(i);for(let i of["svetlo","material","uhel"])a.searchParams.has(i)&&s.searchParams.set(i,a.searchParams.get(i));r?s.searchParams.delete("misto"):s.searchParams.set("misto","atlas"),s.searchParams.set("stavba",h.id),history.replaceState(history.state,"",s)}function S(e){let a=n.find(c=>c.id===e);if(!a||a===h)return;let s=h?.city,i=a.city!==s;h=a;let b=Z(a,!0),w=Q[a.id]||a.summary||"",z=I[a.id]||a.name||a.id,_=V(a);if(k.innerHTML=`
      <div class="atlas-feature-image"><img src="${d(b)}" alt="${d(z)}" decoding="async" width="1000" height="650"></div>
      <div class="atlas-feature-copy">
        <p class="atlas-location">${d(a.city)}${a.year?` <span>·</span> ${d(a.year)}`:""}</p>
        <h3 id="atlasProjectTitle" tabindex="-1">${d(a.name)}</h3>
        <p class="atlas-summary">${d(w)}</p>
        <div class="atlas-project-actions">
          <button type="button" data-atlas-model>K modelu <span aria-hidden="true">↗</span></button>
          <a data-atlas-photo href="${d(_)}">Fotografie a detail <span aria-hidden="true">↗</span></a>
        </div>
      </div>`,k.setAttribute("aria-labelledby","atlasProjectTitle"),i){O.textContent=`Stavby · ${a.city}`,C.innerHTML=(o.get(a.city)||[]).map(c=>`
        <button type="button" class="atlas-card" data-atlas-card="${d(c.id)}" aria-pressed="false" aria-controls="atlasProject">
          <img src="${d(Z(c))}" alt="" width="480" height="320" decoding="async">
          <span>${d(c.name)}</span>
        </button>`).join("");for(let c of t.querySelectorAll("[data-atlas-pin]"))c.classList.toggle("is-current",c.dataset.atlasPin===a.city);for(let c of R)c.setAttribute("aria-pressed",String(c.dataset.atlasTown===a.city))}for(let c of C.children)c.setAttribute("aria-pressed",String(c.dataset.atlasCard===a.id))}function $(){return document.fullscreenElement||document.webkitFullscreenElement}function E(){let e=$()===t||!!m;y.setAttribute("aria-pressed",String(e)),W.textContent=e?"Zmenšit atlas":"Celá obrazovka",t.setAttribute("role",e?"dialog":"region"),e?t.setAttribute("aria-modal","true"):t.removeAttribute("aria-modal")}function A(){if(m){let e=t.scrollTop;H.disconnect();for(let[a,s]of M)a.inert=s;M.clear(),document.body.classList.remove("atlas-fullscreen-active"),t.classList.remove("atlas-fullscreen-fallback"),m.replaceWith(t),m=null,t.scrollTop=e,E(),t.hidden||y.focus({preventScroll:!0})}if($()===t){let e=document.exitFullscreen||document.webkitExitFullscreen;try{Promise.resolve(e?.call(document)).catch(()=>{})}catch{}}}async function X(){if(B)return;if(m||$()===t){A(),y.focus({preventScroll:!0});return}B=!0;let e=t.requestFullscreen;try{e&&await e.call(t)}catch{}if(B=!1,t.hidden){$()===t&&A();return}if($()!==t){let a=t.scrollTop;m=document.createComment("Atlas míst"),t.before(m),document.body.append(t),t.classList.add("atlas-fullscreen-fallback"),document.body.classList.add("atlas-fullscreen-active"),F(),H.observe(document.body,{childList:!0}),t.scrollTop=a}E(),y.focus({preventScroll:!0})}function Y(e){let a=document.activeElement;a instanceof HTMLElement&&a!==document.body&&!t.contains(a)&&(j=a),(!h||e)&&S(e||n[0]?.id),h&&(k.querySelector("[data-atlas-photo]").href=V(h)),t.hidden=!1,P.focus({preventScroll:!0})}function q(){let e=t.contains(document.activeElement)||document.activeElement===document.body;t.hidden=!0,A(),t.scrollTop=0,e&&j?.isConnected&&!t.contains(j)&&j.focus({preventScroll:!0}),j=null}function U(){let e=k.querySelector("h3");if(!e)return;let a=t.getBoundingClientRect(),s=t.querySelector(".atlas-header").getBoundingClientRect(),i=k.getBoundingClientRect();e.getBoundingClientRect().bottom<=a.bottom&&i.top>=s.bottom||(t.scrollTo({top:t.scrollTop+i.top-s.bottom-9,behavior:"instant"}),e.focus({preventScroll:!0}))}function K(){q(),p?.()}t.addEventListener("click",e=>{let a=e.target.closest("[data-atlas-photo]");if(a&&h&&!e.defaultPrevented&&e.button===0&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey){J(a);return}let s=e.target.closest("button"),b=e.target.closest(".atlas-pin-hit")?.closest("[data-atlas-pin]")?.dataset.atlasPin||s?.dataset.atlasTown;if(b){S(o.get(b)[0].id),U();return}if(s){if(s.hasAttribute("data-atlas-close")){K();return}if(s.hasAttribute("data-atlas-expand")){X();return}if(s.hasAttribute("data-atlas-model")&&h){let w=h.id;q(),v?.(w);return}s.dataset.atlasCard&&(S(s.dataset.atlasCard),U())}}),t.addEventListener("keydown",e=>{if(e.key==="Escape"){e.preventDefault(),e.stopPropagation(),$()===t||m?A():y.getAttribute("aria-pressed")!=="true"&&K();return}if(e.key==="Tab"&&m){let i=[...t.querySelectorAll("button:not([disabled]),a[href]")],b=i.at(0),w=i.at(-1),z=e.shiftKey?b:w;e.target===z&&(e.preventDefault(),(e.shiftKey?w:b)?.focus()),e.stopPropagation();return}if(!/^(Arrow|Page)|^[wasd+\-= ]$/i.test(e.key))return;e.stopPropagation();let a=e.target.closest("[data-atlas-town]")?R:e.target.closest("[data-atlas-card]")?[...C.children]:null;if(!a||!["ArrowRight","ArrowDown","ArrowLeft","ArrowUp"].includes(e.key))return;e.preventDefault();let s=["ArrowDown","ArrowRight"].includes(e.key)?1:-1;a[(a.indexOf(e.target)+s+a.length)%a.length].focus()});function D(){if(t.hidden&&$()===t){A();return}!t.hidden&&y.getAttribute("aria-pressed")==="true"&&!$()&&!m&&y.focus({preventScroll:!0}),E()}return document.addEventListener("fullscreenchange",D),document.addEventListener("webkitfullscreenchange",D),{open:Y,hide:q,select:S}}export{st as createWorkshopAtlas};
