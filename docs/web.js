/* VORN Vendor – parti solo per la versione web (iPhone e browser): installazione, aggiornamenti, scansione */
'use strict';
(function(){
  /* ---- aggiornamenti: il service worker scarica la versione nuova a ogni apertura ---- */
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    let reloaded = false;
    navigator.serviceWorker.register('sw.js').then(r=>{ try { r.update(); } catch(e){} }).catch(()=>{});
    navigator.serviceWorker.addEventListener('controllerchange', ()=>{
      if (reloaded || !navigator.serviceWorker.controller) return; reloaded = true;
      if (!document.querySelector('#sheet.on')) location.reload();
    });
  }
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch(e){}

  /* ---- lettore di testo nella pagina (Tesseract), caricato solo quando serve ---- */
  let workerP = null;
  function loadScript(src){ return new Promise((res,rej)=>{ const s=document.createElement('script'); s.src=src; s.onload=res; s.onerror=rej; document.head.appendChild(s); }); }
  function ocr(){
    if (workerP) return workerP;
    const base = new URL('ocr/', location.href).href;
    workerP = (async()=>{
      if (!window.Tesseract) await loadScript(base+'tesseract.min.js');
      const w = await Tesseract.createWorker('eng', 1, { workerPath: base+'worker.min.js', corePath: base, langPath: base, gzip: true, cacheMethod: 'none' });
      return w;
    })().catch(e=>{ workerP = null; throw e; });
    return workerP;
  }
  function linesOf(data, scale){
    const out = [];
    const push = l => { const b = l.bbox; const t = (l.text||'').trim(); if (!t) return; out.push({t, x:b.x0/scale, y:b.y0/scale, w:(b.x1-b.x0)/scale, h:(b.y1-b.y0)/scale}); };
    if (data.lines && data.lines.length) data.lines.forEach(push);
    else (data.blocks||[]).forEach(bl=>(bl.paragraphs||[]).forEach(p=>(p.lines||[]).forEach(push)));
    return out;
  }
  const toast = t => { const el=document.getElementById('toast'); if(!el) return; el.textContent=t; el.classList.add('on'); clearTimeout(toast.t); toast.t=setTimeout(()=>el.classList.remove('on'),2600); };

  /* ---- foto: una o più, anche con tante carte ---- */
  function pickFiles(){
    return new Promise(res=>{
      const i = document.createElement('input'); i.type='file'; i.accept='image/*'; i.multiple=true;
      i.onchange = ()=>res([...(i.files||[])]); i.click();
    });
  }
  function fileToCanvas(f, max){
    return new Promise((res,rej)=>{
      const u = URL.createObjectURL(f), im = new Image();
      im.onload = ()=>{ const k = Math.min(1, max/Math.max(im.naturalWidth, im.naturalHeight)); const c=document.createElement('canvas'); c.width=Math.round(im.naturalWidth*k); c.height=Math.round(im.naturalHeight*k); c.getContext('2d').drawImage(im,0,0,c.width,c.height); URL.revokeObjectURL(u); res(c); };
      im.onerror = rej; im.src = u;
    });
  }
  function rotate(c, deg){
    const r = document.createElement('canvas'); const s = deg % 180 !== 0;
    r.width = s ? c.height : c.width; r.height = s ? c.width : c.height;
    const g = r.getContext('2d'); g.translate(r.width/2, r.height/2); g.rotate(deg*Math.PI/180); g.drawImage(c, -c.width/2, -c.height/2);
    return r;
  }
  async function scanImages(){
    const files = await pickFiles();
    if (!files.length) return;
    window.onVornScanBusy && window.onVornScanBusy(files.length);
    const images = [];
    try {
      const w = await ocr();
      await w.setParameters({ tessedit_pageseg_mode: '11' });
      for (const f of files.slice(0, 12)){
        let big = await fileToCanvas(f, 2600);
        let { data } = await w.recognize(big);
        const numRe = /(?<!\d)\d{1,3}\s*[\/|]\s*\d{2,3}(?!\d)|\b(SWSH|SVP|SM|XY|BW)\s?(EN|IT|FR|DE|ES|PT)?\s?\d{1,3}\b|\bGEM\s?M[IN]*T\b|\b(PSA|BECKETT|BGS|CGC|GRAAD|VORN)\b/gi;
        let best = ((data.text||'').match(numRe)||[]).length;
        if (!best) for (const deg of [90, 270]) {
          const r = rotate(big, deg); const d2 = (await w.recognize(r)).data; const n = ((d2.text||'').match(numRe)||[]).length;
          if (n > best){ best = n; big = r; data = d2; break; }
        }
        const k = Math.min(1, 1600 / Math.max(big.width, big.height));
        const small = document.createElement('canvas'); small.width = Math.round(big.width*k); small.height = Math.round(big.height*k); small.getContext('2d').drawImage(big, 0, 0, small.width, small.height);
        images.push({ w: small.width, h: small.height, data: small.toDataURL('image/jpeg', .82), lines: linesOf(data, 1/k) });
      }
    } catch(e){ toast('Lettore di testo non caricato: serve internet la prima volta'); }
    window.onVornScan && window.onVornScan(JSON.stringify({ images }));
  }

  /* ---- fotocamera dal vivo ---- */
  const NUM = /(?<!\d)(\d{1,3})\s*[\/|]\s*(\d{2,3})(?!\d)/;
  async function scanLive(){
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;z-index:60;background:#000;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#f2ead6;font:600 15px Manrope,system-ui,sans-serif';
    ov.innerHTML = `<video playsinline muted autoplay style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover"></video>
      <div class="fr" style="position:relative;width:min(78vw,52vh*0.716);aspect-ratio:63/88;border:3px solid #c9a85a;border-radius:14px;box-shadow:0 0 0 100vmax #0009">
        <div style="position:absolute;left:0;right:0;bottom:0;height:14%;border-top:2px dashed #c9a85a99"></div></div>
      <div class="st" style="position:relative;margin-top:18px;padding:8px 14px;border-radius:12px;background:#0c1630d9;text-align:center;max-width:86vw">Inquadra la carta: il numero in basso nella striscia tratteggiata</div>
      <button class="x" style="position:absolute;top:calc(14px + env(safe-area-inset-top));right:14px;width:46px;height:46px;border-radius:50%;background:#0c1630d9;color:#fff;font-size:26px;border:0">×</button>`;
    document.body.appendChild(ov);
    const v = ov.querySelector('video'), st = ov.querySelector('.st'), fr = ov.querySelector('.fr');
    let stream = null, stop = false, last = null, hits = 0;
    const close = (msg)=>{ stop = true; try { stream && stream.getTracks().forEach(t=>t.stop()); } catch(e){} ov.remove(); if (msg) window.onVornScan && window.onVornScan(msg); };
    ov.querySelector('.x').onclick = ()=>close(JSON.stringify({live:true, cancel:true}));
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      v.srcObject = stream; await v.play();
    } catch(e){ st.textContent = 'Fotocamera non disponibile: consenti l\'accesso alla fotocamera e riprova.'; return; }
    st.textContent = 'Preparo il lettore…';
    let w; try { w = await ocr(); } catch(e){ st.textContent = 'Lettore di testo non caricato: serve internet la prima volta.'; return; }
    st.textContent = 'Inquadra la carta: il numero in basso nella striscia tratteggiata';
    const grab = (y0, y1, x0 = 0, x1 = 1, up = 2)=>{
      const vr = v.getBoundingClientRect(), r = fr.getBoundingClientRect();
      const vw = v.videoWidth, vh = v.videoHeight; if (!vw) return null;
      const s = Math.max(vr.width/vw, vr.height/vh), ox = (vr.width - vw*s)/2, oy = (vr.height - vh*s)/2;
      const sx = (r.left + r.width*x0 - vr.left - ox)/s, sy = (r.top + r.height*y0 - vr.top - oy)/s;
      const sw = r.width*(x1-x0)/s, sh = r.height*(y1-y0)/s;
      const c = document.createElement('canvas'); c.width = Math.round(sw*up); c.height = Math.round(sh*up);
      const g = c.getContext('2d'); g.filter = 'grayscale(1) contrast(1.4)'; g.drawImage(v, sx, sy, sw, sh, 0, 0, c.width, c.height);
      return c;
    };
    while (!stop){
      const c = grab(0.84, 1.0);
      if (c){
        try {
          await w.setParameters({ tessedit_pageseg_mode: '11', tessedit_char_whitelist: '0123456789/' });
          const { data } = await w.recognize(c);
          const m = (data.text||'').replace(/\s+/g,' ').match(NUM);
          if (m){
            const key = parseInt(m[1])+'/'+parseInt(m[2]);
            hits = (key === last) ? hits+1 : 1; last = key;
            st.textContent = 'Letto ' + key + (hits < 2 ? '… tieni ferma la carta' : '');
            if (hits >= 2){
              if (navigator.vibrate) navigator.vibrate(60);
              const top = grab(0.0, 0.14, 0.0, 0.8, 2);
              let lines = [];
              try { await w.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '' }); const r2 = await w.recognize(top); if ((r2.data.text||'').trim()) lines.push({t:r2.data.text.trim(), y:0.05, h:0.06}); } catch(e){}
              close(JSON.stringify({ live:true, key, code:null, lines }));
              return;
            }
          }
        } catch(e){}
      }
      await new Promise(r=>setTimeout(r, 250));
    }
  }

  async function ocrText(file){
    const w = await ocr();
    await w.setParameters({ tessedit_pageseg_mode: '11', tessedit_char_whitelist: '' });
    let c = await fileToCanvas(file, 2400), best = '', bs = -1;
    for (const deg of [0, 90, 270]){
      const cv = deg ? rotate(c, deg) : c;
      const t = ((await w.recognize(cv)).data.text || '');
      const sc = (t.match(/\d/g)||[]).length + (t.match(/[A-Za-z]{3,}/g)||[]).length*2;
      if (sc > bs){ bs = sc; best = t; }
      if (!deg && /(PSA|BGS|BECKETT|CGC|VORN|GEM|MINT)/i.test(t)) break;
    }
    return best;
  }
  window.WebScan = { canScan: ()=>true, scanLive, scanImages, ocr: ocrText };
  window.VV_WEB = true;
  /* il link che si condivide punta sempre alla versione web pubblica */
  window.VV_SHARE_BASE = location.origin + location.pathname.replace(/index\.html$/, '');
  if (window.__vvReady) window.__vvReady();
})();
