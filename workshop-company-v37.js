const companies={hiarch:{name:'HiARCH',role:'Architektura a povolení',copy:'V brněnském ateliéru připravujeme architektonické studie i projektovou dokumentaci. Zajišťujeme povolení a při realizaci také autorský dozor.'},hiplan:{name:'HiPLAN',role:'Vlastní developerské projekty',copy:'Realizujeme vlastní developerské projekty.'},hireal:{name:'HiREAL',role:'Realitní činnost',copy:'Věnujeme se realitní činnosti a nabývání nemovitostí.'}};

export function showCompany(id) {
 const company=companies[id];
 if (!company) return;
 const body=document.getElementById('companyDialogBody');
 const article=document.createElement('article');
 article.className='company-profile';
 for(const [tag,cls,value] of [['span','eyebrow',company.role],['h2','',company.name],['p','',company.copy]]) {
   const el=document.createElement(tag);el.className=cls;el.textContent=value;article.append(el);
 }
 const link=document.createElement('a');
 link.href='mailto:info@hiarch.cz';link.textContent=id==='hiarch'?'Napsat do ateliéru ↗':'Kontaktovat skupinu ↗';article.append(link);
 body.replaceChildren(article);
 const dialog=document.getElementById('companyDialog');
 if(!dialog.open)dialog.showModal();
}
