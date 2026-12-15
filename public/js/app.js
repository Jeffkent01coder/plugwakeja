const PAL = document.documentElement.classList.contains("pal-coast") ? { c: "#1D4FD0", f: "#C9D8F7" } : { c: "#1E6B49", f: "#CFE3D6" };
// Plug wa Keja: small enhancements. Everything still works without JavaScript.
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];

  // Confirm destructive buttons
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-confirm]");
    if (b && !confirm(b.dataset.confirm)) e.preventDefault();
  });

  // ---- Saved homes: hearts on cards and listings, without leaving the page ----
  const markSaved = (root = document) => {
    if (!$("[data-save]", root)) return;
    (markSaved.p = markSaved.p || fetch("/saved.json").then((r) => r.json()).catch(() => ({ ids: [] }))).then((d) => {
      markSaved.ids = markSaved.ids || new Set(d.ids);
      $$("[data-save]", root).forEach((b) => setSaved(b, markSaved.ids.has(+b.dataset.save)));
    });
  };
  const setSaved = (b, on) => { b.setAttribute("aria-pressed", on ? "true" : "false"); const t = $("span", b); if (t) t.textContent = on ? "Saved" : "Save home"; else b.setAttribute("aria-label", on ? "Remove from saved homes" : "Save this home"); };
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-save]");
    if (!b) return;
    e.preventDefault();
    const fd = new FormData(); fd.append("listing", b.dataset.save);
    fetch("/favourite", { method: "POST", body: fd, headers: { "x-fetch": "1" } }).then((r) => {
      if (r.status === 401) { location.href = "/login?next=" + encodeURIComponent(location.pathname + location.search); return; }
      return r.json().then((d) => { if (markSaved.ids) markSaved.ids[d.saved ? "add" : "delete"](+b.dataset.save); $$('[data-save="' + b.dataset.save + '"]').forEach((x) => setSaved(x, d.saved)); });
    }).catch(() => b.closest("form") && b.closest("form").submit());
  });

  // ---- Budget from the planner: mark homes that fit ----
  const budget = () => { try { return +localStorage.getItem("pk_budget") || 0; } catch { return 0; } };
  const markBudget = (root = document) => {
    const b = budget(); if (!b) return;
    $$(".card[data-deal=rent]", root).forEach((c) => { if (+c.dataset.price <= b && !$(".fit", c)) { const t = document.createElement("span"); t.className = "fit"; t.textContent = "Within your budget"; $(".card-b", c).append(t); } });
    const fit = $("#cost-fit");
    if (fit) { const tot = +fit.closest(".cost").dataset.total, d = b - tot; fit.hidden = false; fit.classList.toggle("over", d < 0);
      fit.textContent = d >= 0 ? "KES " + d.toLocaleString("en-KE") + " under the rent limit from your budget planner." : "KES " + (-d).toLocaleString("en-KE") + " over the rent limit from your budget planner."; }
    const max = $(".hp-search [name=max]"); if (max && !max.value) max.placeholder = "Your limit: " + b.toLocaleString("en-KE");
  };
  const refresh = (root) => { markSaved(root); markBudget(root); };
  refresh();

  // ---- Home feed: more homes load as you scroll ----
  const feed = $("#feed");
  if (feed && feed.dataset.more === "1" && "IntersectionObserver" in window) {
    let pg = 2, busy = false; const end = $("#feed-end"), mark = document.createElement("div"); feed.after(mark);
    const io = new IntersectionObserver((es) => {
      if (!es[0].isIntersecting || busy) return; busy = true;
      fetch("/feed?page=" + pg).then((r) => r.text().then((h) => {
        const t = document.createElement("template"); t.innerHTML = h; const n = t.content.children.length; feed.append(t.content); refresh(feed); pg++; busy = false;
        if (r.headers.get("x-more") !== "1" || !n) { io.disconnect(); mark.remove(); if (end) end.hidden = false; }
      })).catch(() => { busy = false; });
    }, { rootMargin: "600px" });
    io.observe(mark);
  }

  // ---- Search: filters update the results without a full reload ----
  const ff = $("#filters");
  if (ff && window.fetch && window.DOMParser && history.pushState) {
    let timer = 0, seq = 0;
    const go = (url, push = true) => {
      const me = ++seq, box = $("#results"); box.classList.add("loading");
      fetch(url).then((r) => r.text().then((h) => {
        if (me !== seq) return;
        const d = new DOMParser().parseFromString(h, "text/html"), nb = $("#results", d);
        if (!nb) { location.href = url; return; }
        box.innerHTML = nb.innerHTML; box.classList.remove("loading"); document.title = d.title;
        const crumbs = $(".crumbs", d), cur = $(".crumbs"); if (crumbs && cur) cur.innerHTML = crumbs.innerHTML;
        if (push) history.pushState({ pk: 1 }, "", r.url);
        refresh(box); initMap();
      })).catch(() => { location.href = url; });
    };
    const submit = () => go("/search?" + new URLSearchParams(new FormData(ff)).toString());
    ff.addEventListener("change", (e) => { if (!e.target.matches("[name=min],[name=max]")) submit(); });
    ff.addEventListener("input", (e) => { if (e.target.matches("[name=min],[name=max]")) { clearTimeout(timer); timer = setTimeout(submit, 600); } });
    ff.addEventListener("submit", (e) => { e.preventDefault(); clearTimeout(timer); submit(); ff.classList.remove("open"); });
    document.addEventListener("click", (e) => { const a = e.target.closest("#results .sort a, #results .pager a"); if (a) { e.preventDefault(); const f = ff.elements.sort, u = new URL(a.href); if (f) f.value = u.searchParams.get("sort") || "new"; go(a.href); if (a.closest(".pager")) $("#results").scrollIntoView(); } });
    addEventListener("popstate", () => location.reload());
  }

  // ---- Search: map of the results (loads only when opened) ----
  let leaf = null;
  const loadLeaflet = () => leaf || (leaf = new Promise((res, rej) => {
    if (window.L) return res();
    const c = document.createElement("link"); c.rel = "stylesheet"; c.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"; document.head.append(c);
    const j = document.createElement("script"); j.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"; j.onload = res; j.onerror = rej; document.head.append(j);
  }));
  function initMap() {
    const btn = $("#map-btn"), box = $("#rmap"), data = $("#pts");
    if (!btn || !box || !data || btn._on) return; btn._on = 1;
    btn.addEventListener("click", () => {
      const open = box.hidden; box.hidden = !open; btn.setAttribute("aria-expanded", open);
      if (!open || box._m) { if (box._m) box._m.invalidateSize(); return; }
      loadLeaflet().then(() => {
        const pts = JSON.parse(data.textContent), m = box._m = L.map(box, { scrollWheelZoom: false });
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; OpenStreetMap" }).addTo(m);
        const marks = pts.map((p) => { const el = document.createElement("a"); el.href = p.u; el.textContent = p.p + " · " + p.t; el.style.fontWeight = "700";
          return (p.x ? L.marker([p.lat, p.lng]) : L.circle([p.lat, p.lng], { radius: 400, color: PAL.c, fillColor: PAL.f, fillOpacity: 0.35, weight: 2 })).addTo(m).bindPopup(el); });
        m.fitBounds(L.featureGroup(marks).getBounds().pad(0.2), { maxZoom: 15 });
      }).catch(() => { box.textContent = "The map could not load. Check your connection."; });
    });
  }
  initMap();

  // Accessible full-screen property gallery with swipe navigation.
  const gal = $("#gallery");
  if (gal && $("img", gal)) {
    const imgs = $$("img", gal); let i = 0, lb = null, opener = null, start = null;
    const show = n => { i = (n + imgs.length) % imgs.length; const photo = $("img", lb); photo.src = imgs[i].src; photo.alt = imgs[i].alt; $(".lb-n", lb).textContent = (i+1)+" of "+imgs.length; };
    const close = () => { lb.close(); };
    const open = t => {
      if(lb) return;
      opener=t; lb=document.createElement("dialog"); lb.className="lb"; lb.setAttribute("aria-label","Property photos");
      lb.innerHTML='<button type="button" class="lb-x" aria-label="Close photos">×</button><button type="button" class="lb-p" aria-label="Previous photo">‹</button><img alt=""><button type="button" class="lb-q" aria-label="Next photo">›</button><span class="lb-n" aria-live="polite"></span>';
      if(imgs.length<2){ $(".lb-p",lb).hidden=true; $(".lb-q",lb).hidden=true; $(".lb-p",lb).style.display=$(".lb-q",lb).style.display="none"; } // nothing to move to with one photo
      document.body.append(lb); lb.showModal(); show(imgs.indexOf(t));
      $(".lb-x",lb).onclick=close; $(".lb-p",lb).onclick=()=>show(i-1); $(".lb-q",lb).onclick=()=>show(i+1);
      lb.addEventListener("close",()=>{lb.remove();lb=null;opener.focus();});
      lb.addEventListener("keydown",e=>{if(e.key==="ArrowRight")show(i+1);if(e.key==="ArrowLeft")show(i-1);});
      lb.addEventListener("click",e=>{if(e.target===lb)close();});
      lb.addEventListener("touchstart",e=>{start=e.touches[0].clientX;},{passive:true});
      lb.addEventListener("touchend",e=>{if(start===null)return;const dx=e.changedTouches[0].clientX-start;start=null;if(Math.abs(dx)>50)show(i+(dx<0?1:-1));},{passive:true});
      $(".lb-x",lb).focus();
    };
    imgs.forEach(t=>{t.tabIndex=0;t.setAttribute("role","button");t.addEventListener("click",()=>open(t));t.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();open(t);}});});
  }

  // Map tiles (OpenStreetMap). Swap for Google Maps once an API key is added.
  const tiles = (m) => L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; OpenStreetMap" }).addTo(m);

  const show = $("#map");
  if (show && window.L) {
    const p = [+show.dataset.lat, +show.dataset.lng], exact = show.dataset.exact === "1";
    const m = L.map(show, { scrollWheelZoom: false }).setView(p, exact ? 16 : 15);
    tiles(m);
    if (exact) L.marker(p).addTo(m);
    else L.circle(p, { radius: 400, color: PAL.c, fillColor: PAL.f, fillOpacity: 0.25, weight: 2 }).addTo(m);
  }


  // Mobile tab bar: mark the current section
  $$(".tabbar a").forEach((a) => {
    const href = a.getAttribute("href"), path = href.split(/[?#]/)[0], p = location.pathname, wantsSaved = /saved/.test(href), onSaved = location.hash === "#saved";
    const on = path === "/" ? p === "/" : path === "/login" ? p === "/login" && !wantsSaved : path === "/account" ? p === "/account" && wantsSaved === onSaved : p.startsWith(path);
    if (on) a.setAttribute("aria-current", "page");
  });

  // Agent job offers: live countdown
  const clocks = $$(".job-clock[data-exp]");
  if (clocks.length) {
    const tick = () => clocks.forEach((el) => { const s = Math.max(0, Math.round((+el.dataset.exp - Date.now()) / 1000));
      el.textContent = s ? Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0") + " left" : "Time is up"; if (!s) el.closest(".job").classList.add("job-over"); });
    tick(); setInterval(tick, 1000);
  }

  // Keeps styles and photos on the phone, and shows a friendly page when offline
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("/sw.js").catch(() => {});
  // "Get the app" bar: Android browsers only, never inside the app, and it stays closed once dismissed
  const top = $("#apptop");
  top && $("#apptop-x").addEventListener("click", () => { top.hidden = true; try { localStorage.setItem("pk_apptop", Date.now()); } catch {} });

  // Homepage: rotating word in the headline
  const rot = $(".rot");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (rot && !still) {
    const words = rot.dataset.words.split("|"); let i = words.length - 1;
    setInterval(() => { i = (i + 1) % words.length; rot.textContent = words[i]; rot.classList.remove("swap"); void rot.offsetWidth; rot.classList.add("swap"); }, 2200);
  }
  // Homepage: sections slide in as you scroll, numbers count up
  if ("IntersectionObserver" in window && !still) {
    const els = $$(".hp-sec, .hp-steps-w, .hp-stats, .showcase, .hp-help, .hp-cta");
    els.forEach((e) => e.classList.add("reveal-up"));
    const io = new IntersectionObserver((es) => es.forEach((en) => {
      if (!en.isIntersecting) return;
      en.target.classList.add("in"); io.unobserve(en.target);
      $$("[data-count]", en.target).forEach((b) => { const n = +b.dataset.count, t0 = performance.now();
        const tick = (t) => { const k = Math.min(1, (t - t0) / 1200); b.textContent = Math.round(n * (1 - Math.pow(1 - k, 3))).toLocaleString("en-KE"); if (k < 1) requestAnimationFrame(tick); };
        requestAnimationFrame(tick); });
    }), { threshold: 0.12 });
    els.forEach((e) => io.observe(e));
  }

  // Inside the Android app: hardware back goes back a page, or closes the app on the home page.
  const cap = window.Capacitor;
  if (cap && cap.isNativePlatform && cap.isNativePlatform()) {
    document.documentElement.classList.add("in-app");
    const App = cap.Plugins && cap.Plugins.App;
    App && App.addListener("backButton", ({ canGoBack }) => (canGoBack && location.pathname !== "/" ? history.back() : App.exitApp()));
  }

  const form = $("#postform");
  if (!form) return;

  // Show fields for the chosen lister type
  const sync = () => {
    const v = (form.querySelector("[name=lister]:checked") || {}).value;
    $$("[data-show]", form).forEach((el) => el.classList.toggle("on", el.dataset.show === v));
    $$("[data-hide]", form).forEach((el) => { el.hidden = el.dataset.hide === v; });
    // Short-stay fields only for short stays; monthly charges and deposit only for rentals.
    const d = (form.querySelector("[name=deal]:checked") || {}).value;
    $$("[data-deal]", form).forEach((el) => { el.hidden = el.dataset.deal !== d; });
    const dep = form.querySelector("[name=deposit]"); if (dep) dep.closest(".f").hidden = d !== "rent";
  };
  form.addEventListener("change", (e) => { if (e.target.name === "lister" || e.target.name === "deal") sync(); });
  sync();

  // Pin picker
  const pick = $("#pickmap"), sel = $("#locsel"), lat = form.lat, lng = form.lng;
  if (pick && window.L) {
    const start = lat.value ? [+lat.value, +lng.value] : [-1.2864, 36.8172];
    const m = L.map(pick).setView(start, lat.value ? 16 : 12);
    form._map = m;
    tiles(m);
    let mk = lat.value ? L.marker(start).addTo(m) : null;
    m.on("click", (e) => {
      lat.value = e.latlng.lat.toFixed(6); lng.value = e.latlng.lng.toFixed(6);
      mk ? mk.setLatLng(e.latlng) : (mk = L.marker(e.latlng).addTo(m));
    });
    sel.addEventListener("change", () => {
      const o = sel.selectedOptions[0];
      if (o && o.dataset.lat) { m.setView([+o.dataset.lat, +o.dataset.lng], 15); if (mk) { m.removeLayer(mk); mk = null; lat.value = lng.value = ""; } }
    });
  }

  // New listings: show the form one step at a time (photos, basics, details, check and submit).
  if (form.dataset.steps) {
    const total = +form.dataset.steps, head = $(".st-head", form), nav = $(".st-nav", form), back = $("#st-back"), next = $("#st-next"), sum = $("#st-sum");
    const parts = $$("[data-step]", form);
    let step = 1;
    const val = (n) => { const e = form.elements[n]; return e ? (e.selectedOptions ? e.selectedOptions[0].textContent.trim() : e.value) : ""; };
    const summary = () => {
      const price = +String(form.price.value).replace(/\D/g, "") || 0, rent = form.deal.value === "rent";
      const rows = [["Photos", ($("#photoin")?.files.length || 0) + " added"], ["Listed by", form.querySelector("[name=lister]:checked").nextElementSibling.textContent],
        ["Home", val("type") + (rent ? " for rent" : " for sale")], ["Price", "KES " + price.toLocaleString("en-KE") + (rent ? " a month" : "")],
        ...(rent ? [["Deposit", val("deposit")]] : []), ["Area", val("location_id")], ["Title", form.title.value], ["Features", $$("[name=amen]:checked", form).length + " selected"]];
      sum.innerHTML = "<b>Check your listing</b>";
      rows.forEach(([k, v]) => { const d = document.createElement("div"), a = document.createElement("span"), b = document.createElement("span"); a.textContent = k; b.textContent = v; d.append(a, b); sum.append(d); });
      sum.hidden = false;
    };
    const show = (n) => {
      step = n;
      parts.forEach((p) => { p.hidden = +p.dataset.step !== n; });
      $("#st-name").textContent = parts.find((p) => +p.dataset.step === n && p.dataset.name).dataset.name;
      $("#st-count").textContent = "Step " + n + " of " + total;
      $("#st-fill").style.width = (n / total) * 100 + "%";
      back.hidden = n === 1; next.hidden = n === total;
      if (n === total) summary();
      if (form._map) setTimeout(() => form._map.invalidateSize(), 50);
      head.scrollIntoView({ block: "start" });
    };
    const ok = () => parts.filter((p) => +p.dataset.step === step).every((p) => $$("input,select,textarea", p).every((el) => el.closest("[data-show]:not(.on)") || el.reportValidity()));
    head.hidden = nav.hidden = false;
    next.addEventListener("click", () => { if (ok()) show(step + 1); });
    back.addEventListener("click", () => show(step - 1));
    parts.forEach((p) => { p.hidden = +p.dataset.step !== 1; });
    back.hidden = true; $("#st-fill").style.width = 100 / total + "%";
  }

  // Photos are previewed and shrunk by the shared uploader (data-up) below; this only sends the form with a progress label.
  const input = $("#photoin");
  form.addEventListener("submit", async (e) => {
    if (!input || !input.files.length || !form.checkValidity()) return;
    e.preventDefault();
    const btn = $("#postbtn"); btn.disabled = true; btn.textContent = "Uploading…";
    const fd = new FormData(form);
    try {
      const r = await fetch(form.action, { method: "POST", body: fd });
      if (r.redirected) location.href = r.url;
      else { document.open(); document.write(await r.text()); document.close(); }
    } catch {
      btn.disabled = false; btn.textContent = "Try again"; alert("Upload failed. Check your connection and try again.");
    }
  });
})();

// Budget planner: income allocation and move-in cash
(function(){var r=document.getElementById('kb-inc');if(!r)return;
var P=30,D=1;
function k(n){return 'KES '+Math.round(n).toLocaleString('en-KE')}
function upd(){var inc=+r.value,rent=Math.floor(inc*P/100/500)*500,cash=rent*(1+D);
r.style.setProperty('--f',((inc-r.min)/(r.max-r.min)*100)+'%');
var iv=document.getElementById('kb-incv');iv.textContent=k(inc);iv.classList.add('pop');clearTimeout(iv._t);iv._t=setTimeout(function(){iv.classList.remove('pop')},150);
document.getElementById('kb-rent').textContent=k(rent);document.getElementById('kb-cash').textContent=k(cash);
document.getElementById('kb-cashi').textContent='1st month + '+D+' month'+(D>1?'s':'')+' deposit';
document.getElementById('kb-gov').textContent=k(rent);document.getElementById('kb-go').href='/search?deal=rent&max='+rent;
var share=Math.round(rent/inc*100);
document.getElementById('kb-share').textContent=share+'%';
document.getElementById('kb-rest-share').textContent=(100-share)+'%';
document.getElementById('kb-meter-fill').style.width=(rent/inc*100)+'%';
document.getElementById('kb-balance').textContent=k(inc-rent)}
var touched=false,xs=document.querySelectorAll('.kb-x'),left=document.getElementById('kb-left');
function keep(){touched=true;upd();var rent=Math.floor(+r.value*P/100/500)*500;try{localStorage.setItem('pk_budget',rent);localStorage.setItem('pk_income',r.value)}catch(e){}
if(left){var sum=0;xs.forEach(function(x){sum+=+String(x.value).replace(/\D/g,'')||0});var rest=+r.value-rent-sum;left.hidden=!sum;left.className='kb-left'+(rest<0?' over':'');
left.textContent=rest>=0?'After rent and these costs you keep '+k(rest)+' a month.':'These costs and rent are '+k(-rest)+' more than your pay. Try a lower rent share.'}}
try{var inc0=+localStorage.getItem('pk_income');if(inc0>=+r.min&&inc0<=+r.max)r.value=inc0}catch(e){}
xs.forEach(function(x){x.addEventListener('input',keep)});
r.addEventListener('input',keep);
document.querySelectorAll('.kb-seg button').forEach(function(b){b.addEventListener('click',function(){
b.parentNode.querySelectorAll('button').forEach(function(x){x.classList.remove('on')});b.classList.add('on');
if(b.dataset.p)P=+b.dataset.p;if(b.dataset.d)D=+b.dataset.d;keep()})});
upd()})();

/* Homepage search responds to the visitor's intent without changing search routes. */
(function(){
 var form=document.querySelector('.hp-search'),label=document.getElementById('home-search-label');
 if(!form||!label)return;
 function sync(){var deal=form.querySelector('input[name="deal"]:checked');var sale=deal&&deal.value==='sale';label.textContent=sale?'Find my next property':'Find my next keja';var budget=form.querySelector('input[name="max"]');if(budget)budget.placeholder=sale?'Price (KES)':'Rent (KES)';}
 form.addEventListener('change',sync);sync();
})();


/* Local property shortlist: no account or server writes required. */
(function(){
 var key='pwk_compare_v1',items=[];
 try{var saved=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(saved))items=saved.filter(function(x){return x&&typeof x.url==='string'&&/^\/listing\/\d+-[a-z0-9-]*$/.test(x.url)&&typeof x.title==='string';}).slice(0,3);}catch(e){}
 function buttons(){return Array.from(document.querySelectorAll('.compare-add'));}
 if(!buttons().length&&!items.length&&!document.getElementById('feed'))return;
 function el(tag,txt,cls){var n=document.createElement(tag);if(txt)n.textContent=txt;if(cls)n.className=cls;return n;}
 var bar=el('aside','','compare-bar'),status=el('span'),open=el('button','Compare homes'),clear=el('button','Clear'),notice=el('span','','compare-notice');
 status.setAttribute('aria-live','polite');notice.setAttribute('role','status');open.type=clear.type='button';bar.append(status,open,clear,notice);document.body.append(bar);
 var dialog=el('dialog','','compare-dialog'),head=el('div','','compare-head'),title=el('h2','Compare your homes'),close=el('button','Close'),body=el('div','','compare-body');
 close.type='button';head.append(title,close);dialog.append(head,body);dialog.setAttribute('aria-label','Compare your homes');document.body.append(dialog);
 function get(btn){var c=btn.closest('.card'),a=c.querySelector('a[href]');return {url:a.getAttribute('href'),title:c.querySelector('h3').textContent,price:c.querySelector('.price').textContent,details:c.querySelector('.muted').textContent,fee:c.querySelector('.vfee').textContent,deal:c.dataset.deal};}
 function render(){try{localStorage.setItem(key,JSON.stringify(items));}catch(e){}bar.hidden=!items.length;status.textContent=items.length+' of 3 homes selected';open.disabled=items.length<2;buttons().forEach(function(btn){var yes=items.some(function(x){return x.url===get(btn).url;});btn.hidden=false;btn.textContent=yes?'Remove from comparison':'Compare';btn.setAttribute('aria-pressed',String(yes));});}
 document.addEventListener('click',function(event){var btn=event.target.closest('.compare-add');if(!btn)return;var item=get(btn),i=items.findIndex(function(x){return x.url===item.url;});notice.textContent='';if(i>=0)items.splice(i,1);else if(items.length<3)items.push(item);else{notice.textContent='Remove a home before adding another.';return;}render();});
 clear.onclick=function(){items=[];notice.textContent='';render();};
 close.onclick=function(){dialog.close();};
 open.onclick=function(){body.replaceChildren();var table=el('table'),caption=el('caption','Listing details at the time you selected each home. Open a listing to confirm current availability.');table.append(caption);var tr=el('tr');tr.append(el('th','Property'));items.forEach(function(x){var th=el('th'),a=el('a',x.title);a.href=x.url;th.append(a);tr.append(th);});var thead=el('thead');thead.append(tr);table.append(thead);var tbody=el('tbody');[['Price','price'],['Type & location','details'],['Viewing fee','fee']].forEach(function(row){var tr=el('tr'),th=el('th',row[0]);th.scope='row';tr.append(th);items.forEach(function(x){tr.append(el('td',x[row[1]]||'Not specified'));});tbody.append(tr);});table.append(tbody);body.append(table);dialog.showModal();};
 var feed=document.getElementById('feed');if(feed&&typeof MutationObserver!=='undefined')new MutationObserver(render).observe(feed,{childList:true});
 render();
})();

/* Recently viewed: public listing snapshots, stored only on this device. */
(function(){
 var key='pwk_recent_v1',items=[],source=document.getElementById('recent-property'),section=document.getElementById('recent-homes');
 if(!source&&!section)return;
 function valid(x){return x&&typeof x.url==='string'&&/^\/listing\/\d+-[a-z0-9-]*$/.test(x.url)&&typeof x.title==='string'&&Number.isFinite(x.seen)&&Date.now()-x.seen<30*86400000;}
 try{var raw=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(raw))items=raw.filter(valid).slice(0,6);}catch(e){}
 function save(){try{localStorage.setItem(key,JSON.stringify(items));}catch(e){}}
 if(source){var d=source.dataset,x={url:d.url,title:d.title,price:d.price,location:d.location,photo:d.photo,seen:Date.now()};if(valid(x)){items=[x].concat(items.filter(function(y){return y.url!==x.url;})).slice(0,6);save();}}
 if(!section)return;
 var grid=document.getElementById('recent-grid');
 function node(tag,txt,cls){var n=document.createElement(tag);if(txt)n.textContent=txt;if(cls)n.className=cls;return n;}
 function render(){grid.replaceChildren();section.hidden=!items.length;items.forEach(function(x){var a=node('a','','recent-card');a.href=x.url;if(typeof x.photo==='string'&&/^\/photo\/[a-zA-Z0-9_-]+$/.test(x.photo)){var img=node('img');img.src=x.photo;img.alt='';img.loading='lazy';a.append(img);}var content=node('div','','recent-content');content.append(node('strong',x.price),node('h3',x.title),node('p',x.location,'muted'));a.append(content);grid.append(a);});}
 document.getElementById('recent-clear').addEventListener('click',function(){items=[];save();render();});
 save();render();
})();

(function(){var q=document.getElementById('explorer-search'),mode=document.getElementById('explorer-mode');if(!q||!mode)return;var towns=Array.from(document.querySelectorAll('.explorer-town')),status=document.getElementById('explorer-status');function filter(){var term=q.value.trim().toLowerCase(),m=mode.value,n=0;function eligible(el){return m==='all'||Number(el.dataset[m])>0;}towns.forEach(function(t){var townMatch=t.dataset.town.toLowerCase().includes(term),matched=false;t.querySelectorAll('.explorer-estate').forEach(function(e){var show=eligible(e)&&(townMatch||e.dataset.name.toLowerCase().includes(term));e.hidden=!show;if(show)matched=true;});var show=eligible(t)&&(townMatch||matched);t.hidden=!show;if(show)n++;});status.textContent=n?n+' matching towns':'No matching locations. Try another search or show all locations.';}q.addEventListener('input',filter);mode.addEventListener('change',filter);filter();})();

(function(){var f=document.getElementById('move-cost-form'),out=document.getElementById('move-cost-total');if(!f||!out)return;var inputs=Array.from(f.querySelectorAll('input[type=number]'));function update(){var sum=inputs.reduce(function(s,i){return s+(i.validity.valid&&Number.isFinite(i.valueAsNumber)?i.valueAsNumber:0);},0);out.textContent='KSh '+sum.toLocaleString('en-KE');}f.addEventListener('input',update);f.addEventListener('reset',function(){requestAnimationFrame(update);});f.addEventListener('submit',function(e){e.preventDefault();update();});update();})();

(function(){var list=document.getElementById('safety-items');if(!list)return;var boxes=Array.from(list.querySelectorAll('input[type=checkbox]')),progress=document.getElementById('safety-progress'),count=document.getElementById('safety-count'),key='pwk_safety_v1';try{var saved=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(saved))boxes.forEach(function(b){b.checked=saved.includes(b.value);});}catch(e){}function update(){var done=boxes.filter(function(b){return b.checked;}).map(function(b){return b.value;});progress.value=done.length;count.textContent=done.length+' of '+boxes.length+' checked';try{localStorage.setItem(key,JSON.stringify(done));}catch(e){}}list.addEventListener('change',update);document.getElementById('safety-reset').addEventListener('click',function(){boxes.forEach(function(b){b.checked=false;});update();});update();})();

;(()=>{const openTool=()=>{const el=document.getElementById("smart-finder");if(location.hash==="#smart-finder"&&el instanceof HTMLDetailsElement)el.open=true;};document.addEventListener("click",e=>{const a=e.target.closest("[data-open-tool]");if(a){const el=document.getElementById(a.dataset.openTool);if(el instanceof HTMLDetailsElement)el.open=true;}});window.addEventListener("hashchange",openTool);openTool();})();

// Inbox chat: send without reloading and show new messages as they arrive.
;(() => {
  const box = document.getElementById("msgs"), form = document.getElementById("replyform");
  if (!box || !form) return;
  const id = box.dataset.thread, me = +box.dataset.me;
  const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
  const last = () => { const b = box.querySelectorAll(".bub"); return b.length ? +b[b.length - 1].dataset.id : 0; };
  const add = (list) => {
    if (!list || !list.length) return;
    box.querySelector("p.muted") && box.querySelector("p.muted").remove();
    for (const m of list) {
      if (box.querySelector(`.bub[data-id="${m.id}"]`)) continue;
      const d = document.createElement("div");
      d.className = "bub " + (m.mine ? "me" : "them"); d.dataset.id = m.id;
      d.innerHTML = `<div>${esc(m.body).replace(/\n/g, "<br>")}</div><time>just now</time>`;
      box.append(d);
    }
    box.scrollTop = box.scrollHeight; window.scrollTo(0, document.body.scrollHeight);
  };
  box.scrollTop = box.scrollHeight;
  if (location.search.includes("sent=1")) window.scrollTo(0, document.body.scrollHeight);
  const poll = async () => {
    if (document.hidden) return;
    try { const r = await fetch(`/inbox/${id}/poll?after=${last()}`, { headers: { accept: "application/json" } }); if (r.ok) add((await r.json()).messages); } catch {}
  };
  setInterval(poll, 6000);
  document.addEventListener("visibilitychange", poll);
  const ta = form.querySelector("textarea");
  ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) form.requestSubmit(); });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const body = ta.value.trim(); if (!body) return;
    const btn = form.querySelector("button"); btn.disabled = true;
    try {
      const r = await fetch(`/inbox/${id}?after=${last()}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Could not send");
      ta.value = ""; add(d.messages);
    } catch (err) { alert(err.message || "Could not send. Check your connection."); }
    btn.disabled = false; ta.focus();
  });
})();

// Forms with a required tick box (terms, "this listing is real", "my story is true"): keep the
// submit button off until every such box is ticked. Step buttons (type="button") are left alone.
document.querySelectorAll("form").forEach((f) => {
  const boxes = [...f.querySelectorAll('input[type="checkbox"][required]')];
  if (!boxes.length) return;
  const btns = [...f.querySelectorAll('button:not([type="button"]), input[type="submit"]')];
  const sync = () => { const ok = boxes.every((b) => b.checked); btns.forEach((b) => { b.disabled = !ok; }); };
  f.addEventListener("change", sync);
  sync();
});

// Saved homes: filter by kind, sort by real cost, and remove with an undo.
(() => {
  const sec = document.querySelector(".sv-sec");
  if (!sec) return;
  const grid = sec.querySelector(".sv-grid");
  const cards = () => [...sec.querySelectorAll(".sv")];
  sec.querySelectorAll(".sv-filt button").forEach((b) => b.addEventListener("click", () => {
    sec.querySelectorAll(".sv-filt button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    cards().forEach((c) => { c.hidden = !!b.dataset.f && c.dataset.deal !== b.dataset.f; });
  }));
  const sort = sec.querySelector(".sv-sort select");
  if (sort && grid) sort.addEventListener("change", () => {
    const k = sort.value, by = (c) => (k ? +c.dataset.cost : +c.dataset.i);
    cards().sort((a, b) => (k === "high" ? by(b) - by(a) : by(a) - by(b))).forEach((c) => grid.appendChild(c));
  });
  const post = (form) => fetch("/favourite", { method: "POST", body: new FormData(form), headers: { "x-fetch": "1" }, credentials: "same-origin" }).then((r) => r.ok);
  sec.addEventListener("submit", async (e) => {
    const form = e.target.closest(".sv-rm");
    if (!form) return;
    e.preventDefault();
    const box = form.closest(".sv, .sv-gone-r");
    if (!(await post(form).catch(() => false))) return form.submit();
    if (box.matches(".sv-gone-r")) { box.remove(); return; }
    const keep = box.innerHTML, title = box.querySelector("h3")?.textContent || "Home";
    box.innerHTML = `<p class="sv-undo"><span>Removed “${title.replace(/[<>&]/g, "")}” from saved homes.</span><button type="button">Undo</button></p>`;
    box.querySelector(".sv-undo button").addEventListener("click", async () => { if (await post(form).catch(() => false)) box.innerHTML = keep; });
  });
})();

// Profile menu: close on outside click or Escape.
(function () {
  var me = document.getElementById("me");
  if (!me) return;
  var btn = me.querySelector(".me-btn");
  function close() { me.classList.remove("open"); btn.setAttribute("aria-expanded", "false"); }
  document.addEventListener("click", function (e) { if (!me.contains(e.target)) close(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && me.classList.contains("open")) { close(); btn.focus(); } });
})();

// Show / hide password: an eye button inside every password field.
(function () {
  var EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  var OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-2.6 3.5M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="m3 3 18 18"/></svg>';
  document.querySelectorAll('input[type="password"]').forEach(function (inp) {
    if (inp.closest(".pw")) return;
    var wrap = document.createElement("span"); wrap.className = "pw";
    inp.parentNode.insertBefore(wrap, inp); wrap.appendChild(inp);
    var b = document.createElement("button");
    b.type = "button"; b.className = "pw-eye"; b.innerHTML = EYE;
    b.setAttribute("aria-label", "Show password"); b.setAttribute("aria-pressed", "false");
    b.addEventListener("click", function () {
      var show = inp.type === "password";
      inp.type = show ? "text" : "password";
      b.innerHTML = show ? OFF : EYE;
      b.setAttribute("aria-label", show ? "Hide password" : "Show password");
      b.setAttribute("aria-pressed", String(show));
      inp.focus({ preventScroll: true });
    });
    // Never submit the password while it is showing as plain text in a saved form.
    if (inp.form) inp.form.addEventListener("submit", function () { inp.type = "password"; });
    wrap.appendChild(b);
  });
})();

// Account page: tabs show one section at a time instead of one long page.
(function () {
  var acc = document.querySelector(".acc"), tabs = acc && acc.querySelectorAll(".acc-tabs a[data-tab]");
  if (!tabs || !tabs.length) return;
  var top = document.querySelector("header.top");
  function setTop() { if (top) document.documentElement.style.setProperty("--top-h", top.offsetHeight + "px"); }
  setTop(); addEventListener("resize", setTop);
  var ids = [].map.call(tabs, function (a) { return a.dataset.tab; });
  function pick(id) { return ids.indexOf(id) >= 0 ? id : (id === "roles" ? "profile" : ids[0]); }
  function show(id, scroll) {
    id = pick(id);
    acc.classList.add("tabbed");
    ids.forEach(function (k) { var s = document.getElementById(k); if (s) s.classList.toggle("on", k === id); });
    acc.classList.toggle("on-overview", id === "overview");
    tabs.forEach(function (a) { if (a.dataset.tab === id) { a.setAttribute("aria-current", "page"); a.scrollIntoView({ block: "nearest", inline: "nearest" }); } else a.removeAttribute("aria-current"); });
    if (scroll) { var bar = acc.querySelector(".acc-tabs"); var y = bar.getBoundingClientRect().top + scrollY - (top ? top.offsetHeight : 0); if (scrollY > y) scrollTo({ top: y }); }
  }
  tabs.forEach(function (a) {
    a.addEventListener("click", function (e) { e.preventDefault(); history.replaceState(null, "", "#" + a.dataset.tab); show(a.dataset.tab, true); });
  });
  acc.addEventListener("click", function (e) { var g = e.target.closest("[data-go]"); if (!g) return; e.preventDefault(); history.replaceState(null, "", "#" + g.dataset.go); show(g.dataset.go, true); });
  addEventListener("hashchange", function () { show(location.hash.slice(1), true); });
  show(location.hash.slice(1), false);
  if (location.hash) scrollTo({ top: 0 });
})();

// File uploads: show what was chosen (photo thumbnails, PDF badge, video player) with Remove, before anything is sent.
// Turn it on with data-up on an <input type="file">. Options:
//   multiple + data-max="12"  a grid you can add to and remove from; data-cover marks the first as the cover
//   data-shrink               photos are shrunk on the device (max 1600 px, JPEG) before upload
//   data-max-mb="1.9"         larger files are refused with a clear message
//   data-max-secs="90" data-secs-into="id"  videos longer than this are refused; the length goes into that hidden field
;(() => {
  const inputs = document.querySelectorAll('input[type="file"][data-up]');
  if (!inputs.length) return;
  const canSet = (() => { try { return !!new DataTransfer().files; } catch { return false; } })();
  const size = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const shrink = (file) => new Promise((res) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1600 / Math.max(img.width, img.height)), cv = document.createElement("canvas");
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(img.src);
      cv.toBlob((b) => res(b && b.size < file.size ? new File([b], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" }) : file), "image/jpeg", 0.8);
    };
    img.onerror = () => { URL.revokeObjectURL(img.src); res(file); };
    img.src = URL.createObjectURL(file);
  });
  const seconds = (f) => new Promise((res) => {
    const v = document.createElement("video"); v.preload = "metadata";
    v.onloadedmetadata = () => { URL.revokeObjectURL(v.src); res(Math.round(v.duration || 0)); };
    v.onerror = () => { URL.revokeObjectURL(v.src); res(0); };
    v.src = URL.createObjectURL(f);
  });
  const UP = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const X = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';

  inputs.forEach((inp) => {
    const multi = inp.multiple, max = multi ? +inp.dataset.max || 12 : 1, maxB = (+inp.dataset.maxMb || 0) * 1048576, maxS = +inp.dataset.maxSecs || 0;
    const secsInto = inp.dataset.secsInto && document.getElementById(inp.dataset.secsInto);
    const isVideo = /video/.test(inp.accept), allowsPdf = /pdf/.test(inp.accept);
    const what = isVideo ? "video" : allowsPdf ? "photo or PDF" : multi ? "photos" : "photo";
    const okType = (f) => (isVideo ? /^video\//.test(f.type) : /^image\//.test(f.type) || (allowsPdf && f.type === "application/pdf"));
    // A <label class="f"> around the field would make every click open the file picker, so it becomes a <div>.
    const outer = inp.closest("label.f");
    if (outer) { const d = document.createElement("div"); d.className = outer.className; while (outer.firstChild) d.append(outer.firstChild); outer.replaceWith(d); }
    const wrap = document.createElement("div");
    wrap.className = "up" + (multi ? " up-multi" : "");
    inp.before(wrap);
    const limit = [maxB ? "up to " + (+inp.dataset.maxMb) + " MB" : "", maxS ? maxS + " seconds max" : ""].filter(Boolean).join(" · ");
    wrap.innerHTML = `<label class="up-box"><span class="up-empty">${UP}<b class="up-cta"></b><small>or drag ${multi ? "them" : "it"} here${limit ? " · " + limit : ""}</small></span></label><div class="up-list"></div><p class="up-err" role="alert" hidden></p>`;
    const box = wrap.querySelector(".up-box"), list = wrap.querySelector(".up-list"), err = wrap.querySelector(".up-err"), cta = wrap.querySelector(".up-cta");
    box.prepend(inp); inp.classList.add("up-in");
    let files = [], urls = [], busy = false;

    const sync = () => { if (!canSet) return; const d = new DataTransfer(); files.forEach((f) => d.items.add(f)); inp.files = d.files; };
    const say = (m) => { err.hidden = !m; err.textContent = m || ""; };
    const render = () => {
      urls.forEach((u) => URL.revokeObjectURL(u)); urls = [];
      const media = (f) => {
        if (/^image\//.test(f.type)) { const u = URL.createObjectURL(f); urls.push(u); return `<img src="${u}" alt="">`; }
        if (/^video\//.test(f.type)) { const u = URL.createObjectURL(f); urls.push(u); return `<video src="${u}" controls playsinline preload="metadata" muted></video>`; }
        return '<span class="up-pdf">PDF</span>';
      };
      list.innerHTML = multi
        ? (files.length ? `<div class="up-grid">${files.map((f, i) => `<div class="up-tile">${media(f)}${i === 0 && inp.dataset.cover !== undefined ? '<span class="up-cover">Cover</span>' : ""}<button type="button" class="up-x" data-i="${i}" aria-label="Remove ${esc(f.name)}">${X}</button></div>`).join("")}</div><p class="up-count">${files.length} of ${max}${inp.dataset.cover !== undefined && files.length > 1 ? " · the first one is the cover" : ""}</p>` : "")
        : files.map((f, i) => `<div class="up-row${/^video\//.test(f.type) ? " up-vid" : ""}"><span class="up-thumb">${media(f)}</span><span class="up-meta"><b>${esc(f.name)}</b><small>${size(f.size)}${f.secs ? " · " + f.secs + " seconds" : ""}</small></span><button type="button" class="up-rm" data-i="${i}">Remove</button></div>`).join("");
      wrap.classList.toggle("has", files.length > 0);
      box.hidden = multi && files.length >= max;
      cta.textContent = busy ? "Preparing…" : multi ? (files.length ? `Add more ${what}` : `Add ${what}`) : files.length ? `Choose a different ${what}` : `Choose a ${what}`;
    };
    const take = async (picked) => {
      if (!picked.length) return;
      say(""); busy = true; render();
      const bad = [];
      const room = max - (multi ? files.length : 0);
      if (multi && picked.length > room) { const n = picked.length - room; bad.push(`You can add up to ${max}, so ${n === 1 ? "1 was" : n + " were"} left out.`); }
      const keep = [];
      for (const f0 of picked.slice(0, Math.max(0, room))) {
        if (!okType(f0)) { bad.push(`${f0.name} is not a ${what}.`); continue; }
        let f = f0;
        if (inp.dataset.shrink !== undefined && /^image\//.test(f.type) && f.size > 600000) f = await shrink(f);
        if (maxB && f.size > maxB) { bad.push(`${f.name} is ${size(f.size)}. It must be under ${inp.dataset.maxMb} MB.`); continue; }
        if (isVideo) { const s = await seconds(f); if (maxS && s > maxS) { bad.push(`This video is ${s} seconds long. Please keep it under ${maxS} seconds, or trim it first.`); continue; } f.secs = s; }
        keep.push(f);
      }
      files = multi ? files.concat(keep) : keep.length ? keep : files;
      if (secsInto) secsInto.value = files[0]?.secs || "";
      busy = false; sync(); render(); say(bad.join(" "));
      inp.dispatchEvent(new CustomEvent("up:change", { bubbles: true, detail: { files } }));
    };
    inp.addEventListener("change", () => { const picked = [...inp.files]; if (!canSet) { files = picked; render(); return; } sync(); take(picked); });
    list.addEventListener("click", (e) => {
      const b = e.target.closest("[data-i]"); if (!b) return;
      files.splice(+b.dataset.i, 1); if (secsInto && !files.length) secsInto.value = "";
      sync(); render(); say(""); inp.focus();
      inp.dispatchEvent(new CustomEvent("up:change", { bubbles: true, detail: { files } }));
    });
    ["dragenter", "dragover"].forEach((t) => box.addEventListener(t, (e) => { e.preventDefault(); box.classList.add("over"); }));
    ["dragleave", "drop"].forEach((t) => box.addEventListener(t, (e) => { e.preventDefault(); box.classList.remove("over"); }));
    box.addEventListener("drop", (e) => { const p = [...(e.dataTransfer?.files || [])]; if (p.length && canSet) take(multi ? p : p.slice(0, 1)); });
    render();
  });
})();

// Buttons say what is happening while a form is sent ("Signing in…", "Saving…") and cannot be pressed twice.
// A button can name its own words with data-busy. Forms that send themselves (they call preventDefault) are left alone.
(() => {
  const WORDS = [[/^sign in/i, "Signing in…"], [/^(create|sign up|join)/i, "Creating your account…"], [/^(save|update|set|change)/i, "Saving…"],
    [/^(send|submit|request|reply|report|share)/i, "Sending…"], [/^(post|publish|list)/i, "Posting…"], [/^delete/i, "Deleting…"],
    [/^approve/i, "Approving…"], [/^reject/i, "Rejecting…"], [/^(remove|revoke|suspend)/i, "Removing…"], [/^apply/i, "Applying…"],
    [/^(make a backup|back up)/i, "Making the backup…"], [/^restore/i, "Restoring…"], [/^renew/i, "Renewing…"],
    [/^sign out/i, "Signing out…"], [/^verify/i, "Checking…"], [/^download/i, "Preparing the download…"]];
  const label = (b) => b.dataset.busy || (WORDS.find(([re]) => re.test(b.textContent.trim())) || [, "Please wait…"])[1];
  const idle = (b) => {
    if (!b.classList.contains("is-busy")) return;
    b.innerHTML = b.dataset.idle; b.classList.remove("is-busy"); b.removeAttribute("aria-busy"); b.disabled = false;
  };
  const busy = (b, text) => {
    if (!b || b.classList.contains("is-busy")) return;
    b.dataset.idle = b.innerHTML; b.classList.add("is-busy"); b.setAttribute("aria-busy", "true");
    b.innerHTML = `<span class="spin" aria-hidden="true"></span> ${text}`;
    // Disabled a moment later, so the button's own name and value are still sent with the form.
    setTimeout(() => { b.disabled = true; }, 0);
    // A download or a slow page can leave the form in place: give the button back after a while.
    setTimeout(() => idle(b), 20000);
  };
  const free = (f) => f.removeAttribute("data-sending");
  document.addEventListener("submit", (e) => {
    const f = e.target;
    if (e.defaultPrevented || f.method === "get" || f.hasAttribute("data-nobusy")) return;
    if (f.hasAttribute("data-sending")) { e.preventDefault(); return; }
    f.setAttribute("data-sending", "1"); setTimeout(() => free(f), 20000);
    const b = e.submitter && e.submitter.tagName === "BUTTON" ? e.submitter : f.querySelector("button[type=submit], button:not([type])");
    if (b) busy(b, label(b));
  });
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="/auth/google"]');
    if (a && !e.ctrlKey && !e.metaKey) busy(a, "Opening Google…");
  });
  // Coming back with the Back button shows the page as it was left: give the buttons back.
  addEventListener("pageshow", (e) => {
    if (!e.persisted) return;
    document.querySelectorAll(".is-busy").forEach(idle);
    document.querySelectorAll("form[data-sending]").forEach(free);
  });
})();
