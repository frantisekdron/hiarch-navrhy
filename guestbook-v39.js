const endpoint = 'https://hiarch-kniha-hostu-fd.netlify.app/kniha';
const dateFormat = new Intl.DateTimeFormat('cs-CZ',{day:'numeric',month:'long',year:'numeric'});
let dialog, opener, reading = 0, pending, listCursor, readable = false, submitting = false;

function makeBook() {
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL('./guestbook-v39.css',import.meta.url);
  document.head.append(style);
  dialog = document.createElement('dialog');
  dialog.id = 'guestbook';
  dialog.setAttribute('aria-labelledby','bookTitle');
  dialog.innerHTML = `<div class="book-cover"><header class="book-head"><h2 id="bookTitle">Kniha hostů</h2><button type="button" class="book-close" aria-label="Zavřít knihu">×</button></header>
    <div class="book-leaves"><section class="book-read" aria-labelledby="bookNotes"><h3 id="bookNotes">Vzkazy z dílny</h3><div id="bookRows"></div><p id="bookReadState" role="status"></p><button type="button" id="bookMore" hidden></button></section>
    <form class="book-sign"><h3>Přidat vzkaz</h3><label for="bookText">Jak na vás dílna působila?</label><textarea id="bookText" rows="4" maxlength="600" required></textarea><label for="bookName">Podpis <small>(nepovinný)</small></label><input id="bookName" autocomplete="nickname" maxlength="60"><label class="book-trap" aria-hidden="true">Web<input name="website" tabindex="-1" autocomplete="off"></label>
    <p class="book-visibility">Váš zápis si mohou přečíst ostatní návštěvníci.</p><button class="book-submit" type="submit" disabled>Zapsat do knihy</button><p id="bookWriteState" role="status"></p></form></div></div>`;
  document.body.append(dialog);
  dialog.querySelector('.book-close').onclick=()=>dialog.close();
  dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
  dialog.addEventListener('close',()=>{opener?.focus({preventScroll:true});});
  dialog.querySelector('#bookMore').onclick=()=>readEntries(listCursor);
  dialog.querySelector('form').addEventListener('submit',postEntry);
}

function showEntries(entries) {
  const fragment = document.createDocumentFragment();
  for (const entry of entries) {
    const row=document.createElement('article');
    const text=document.createElement('p'), meta=document.createElement('footer');
    text.textContent=entry.text;
    const time=document.createElement('time'), name=document.createElement('b');
    time.dateTime=entry.date;
    time.textContent=dateFormat.format(new Date(entry.date));
    name.textContent=entry.name;
    meta.append(name,time); row.append(text,meta); fragment.append(row);
  }
  dialog.querySelector('#bookRows').append(fragment);
}
async function readEntries(cursor = null) {
  const revision=++reading;
  const rows=dialog.querySelector('#bookRows'), state=dialog.querySelector('#bookReadState');
  const more=dialog.querySelector('#bookMore');
  more.hidden=true;
  state.textContent='Načítám vzkazy…';
  try {
    const url=new URL(endpoint);
    if(cursor)url.searchParams.set('before',cursor);
    const response=await fetch(url,{signal:AbortSignal.timeout(14000)});
    if(!response.ok)throw Error();
    const page=await response.json();
    if(revision!==reading)return;
    if(!cursor)rows.replaceChildren();
    showEntries(page.entries);
    listCursor=page.next;
    readable=true;
    state.textContent=rows.children.length?'':'První list je zatím prázdný.';
    more.textContent='Starší vzkazy';more.hidden=!page.next;
  } catch {
    if(revision!==reading)return;
    if(!cursor)readable=false;
    listCursor=cursor;state.textContent=cursor?'Starší vzkazy se nepodařilo načíst.':'Kniha je nyní nedostupná. Zkuste se znovu připojit.';
    more.textContent='Zkusit znovu';more.hidden=false;
  } finally {
    if(revision===reading)dialog.querySelector('.book-submit').disabled=!readable || submitting;
  }
}
async function postEntry(event) {
  event.preventDefault();
  if(submitting || !readable)return;
  const form=event.currentTarget, button=form.querySelector('button');
  const text=form.querySelector('#bookText').value.trim(),name=form.querySelector('#bookName').value.trim();
  const status=form.querySelector('#bookWriteState');
  if(!text){status.textContent='Napište prosím svůj vzkaz.';form.querySelector('textarea').focus();return;}
  if (!pending || pending.text!==text || pending.name!==name)
    pending={text,name,website:form.elements.website.value,key:Date.now()+'-'+crypto.randomUUID()};
  button.disabled=submitting=true;status.textContent='Zapisuji…';
  try {
    const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(pending),signal:AbortSignal.timeout(15000)});
    if(!response.ok) {
      if(response.status===400)pending=null;
      throw new Error(response.status===429?'Před dalším zápisem prosím chvíli počkejte.':'Vzkaz se nepodařilo zapsat. Můžete to zkusit znovu.');
    }
    await response.json();
    pending=null;form.reset();status.textContent='Děkujeme. Váš vzkaz je v knize.';
    await readEntries();
  } catch(e) {
    const serverMessage = e.message?.startsWith('Vzkaz') || e.message?.startsWith('Před dalším');
    status.textContent=serverMessage ? e.message : 'Spojení se přerušilo. Zkuste zápis znovu.';
  } finally {submitting=false;button.disabled=!readable;}
}
export function openGuestbook(trigger) {
  if(!dialog)makeBook();
  opener=trigger||document.activeElement;
  if(!dialog.open)dialog.showModal();
  dialog.querySelector('.book-close').focus({preventScroll:true});
  readEntries();
}
