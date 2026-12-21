/* Bralnik QR-kod za postaje QR misije.
   Uporaba: <div id="naprej" class="skener-mesto" hidden></div> + Skener.pokazi('naprej')
   Kamera se odpre v strani, prebrana koda delavnice se odpre v istem zavihku.
   Za branje uporablja jsQR (jsQR.js, Apache-2.0), ki deluje tudi na iPadu in iPhonu. */
(function () {
  var BAZE = [
    'https://barbaragril-cyber.github.io/delavnica/',
    'https://rezervacije.os-naklo.si/nkoda/q/',   // kode, narejene v NKodi
    new URL('.', location.href).href
  ];

  var css = document.createElement('style');
  css.textContent =
    '.skener-gumb{display:block;width:100%;margin:18px 0 0;padding:16px;font:700 1.2rem system-ui,Arial,sans-serif;' +
    'color:#fff;background:#16a34a;border:0;border-radius:14px;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.2)}' +
    '.skener-gumb:active{transform:scale(.98)}' +
    '.skener-okno{position:fixed;inset:0;z-index:9999;background:#000;display:flex;flex-direction:column;align-items:center;justify-content:center}' +
    '.skener-okno video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}' +
    '.skener-okvir{position:relative;width:min(70vw,70vh);aspect-ratio:1;border:4px solid #fff;border-radius:22px;box-shadow:0 0 0 100vmax rgba(0,0,0,.45)}' +
    '.skener-besedilo{position:absolute;left:16px;right:16px;bottom:96px;text-align:center;color:#fff;font:600 1.15rem system-ui,Arial,sans-serif;text-shadow:0 1px 4px #000}' +
    '.skener-besedilo.napaka{background:rgba(153,27,27,.9);border-radius:12px;padding:10px;text-shadow:none}' +
    '.skener-okno .skener-zapri{width:auto;margin:0;position:absolute;left:50%;bottom:28px;transform:translateX(-50%);padding:12px 28px;font:700 1.1rem system-ui,Arial,sans-serif;' +
    'color:#111;background:#fff;border:0;border-radius:999px;cursor:pointer}';
  document.head.appendChild(css);

  var tok = null, okno = null, teci = false;

  function nalozi(src) {
    return new Promise(function (ok, ne) {
      if (window.jsQR) return ok();
      var s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = ne;
      document.head.appendChild(s);
    });
  }

  function napis(t, napaka) {
    var b = okno && okno.querySelector('.skener-besedilo');
    if (!b) return;
    b.textContent = t;
    b.className = 'skener-besedilo' + (napaka ? ' napaka' : '');
  }

  function zapri() {
    teci = false;
    if (tok) { tok.getTracks().forEach(function (t) { t.stop(); }); tok = null; }
    if (okno) { okno.remove(); okno = null; }
  }

  // sprejme tudi http, velike črke in povezavo brez https://
  function jeNasa(povezava) {
    try {
      var t = String(povezava).trim();
      if (!/^[a-z]+:\/\//i.test(t) && /^[\w.-]+\.[a-z]{2,}\//i.test(t)) t = 'https://' + t;
      var u = new URL(t, location.href);
      var cel = u.href.replace(/^http:/i, 'https:');
      var maleCrke = cel.toLowerCase();
      return BAZE.some(function (b) { return maleCrke.indexOf(b.toLowerCase().replace(/^http:/, 'https:')) === 0 || maleCrke.indexOf(b.toLowerCase()) === 0; })
        ? u.href : null;
    } catch (e) { return null; }
  }

  function odpri() {
    okno = document.createElement('div');
    okno.className = 'skener-okno';
    okno.innerHTML = '<video playsinline muted autoplay></video><div class="skener-okvir"></div>' +
      '<div class="skener-besedilo">Usmeri kamero v naslednjo QR-kodo.</div>' +
      '<button type="button" class="skener-zapri">✕ Zapri</button>';
    document.body.appendChild(okno);
    okno.querySelector('.skener-zapri').addEventListener('click', zapri);
    var video = okno.querySelector('video');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      napis('Ta naprava ne dovoli kamere v brskalniku. Kodo skeniraj s fotoaparatom.', true);
      return;
    }
    Promise.all([
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }),
      nalozi('jsQR.js')
    ]).then(function (r) {
      if (!okno) { r[0].getTracks().forEach(function (t) { t.stop(); }); return; }
      tok = r[0];
      video.srcObject = tok;
      video.play();
      teci = true;
      beri(video);
    }).catch(function (e) {
      napis(e && e.name === 'NotAllowedError'
        ? 'Kamera ni dovoljena. Dovoli kamero za brskalnik ali kodo skeniraj s fotoaparatom.'
        : 'Kamere ni mogoče odpreti. Kodo skeniraj s fotoaparatom.', true);
    });
  }

  // okrašene kode (barvne, svetle na temnem, srčki, pikice) beremo na več načinov:
  // vsaka sličica uporabi naslednji način, tako da bralnik ostane hiter
  var platno = document.createElement('canvas');
  var risar = platno.getContext('2d', { willReadFrequently: true });
  var zadnjaTuja = 0, korak = 0;
  var NACINI = [
    { izrez: false, vel: 480, kanal: false, obrni: 'attemptBoth', meglica: 0 },
    { izrez: true,  vel: 400, kanal: true,  obrni: 'dontInvert',  meglica: 0 },
    { izrez: true,  vel: 400, kanal: false, obrni: 'attemptBoth', meglica: 0 },
    { izrez: true,  vel: 400, kanal: true,  obrni: 'dontInvert',  meglica: 2 },
    { izrez: false, vel: 320, kanal: true,  obrni: 'dontInvert',  meglica: 0 },
    { izrez: true,  vel: 260, kanal: true,  obrni: 'dontInvert',  meglica: 1 }
  ];

  function preberi(video) {
    var n = NACINI[korak++ % NACINI.length];
    var vw = video.videoWidth, vh = video.videoHeight;
    var sx = 0, sy = 0, sw = vw, sh = vh;
    if (n.izrez) { sw = sh = Math.round(Math.min(vw, vh) * 0.8); sx = (vw - sw) / 2; sy = (vh - sh) / 2; }
    var s = Math.min(1, n.vel / Math.max(sw, sh));
    var w = Math.round(sw * s), h = Math.round(sh * s);
    platno.width = w; platno.height = h;
    risar.filter = n.meglica ? 'blur(' + n.meglica + 'px)' : 'none';
    risar.drawImage(video, sx, sy, sw, sh, 0, 0, w, h);
    var d = risar.getImageData(0, 0, w, h).data;
    if (n.kanal) for (var i = 0; i < d.length; i += 4) { var m = Math.min(d[i], d[i + 1], d[i + 2]); d[i] = d[i + 1] = d[i + 2] = m; }
    return jsQR(d, w, h, { inversionAttempts: n.obrni });
  }

  function beri(video) {
    if (!teci) return;
    if (video.readyState >= 2 && video.videoWidth) {
      var koda = preberi(video);
      if (koda && koda.data) {
        var cilj = jeNasa(koda.data);
        if (cilj) {
          if (navigator.vibrate) navigator.vibrate(120);
          napis('✅ Koda prebrana. Odpiram naslednjo postajo.');
          teci = false;
          if (tok) tok.getTracks().forEach(function (t) { t.stop(); });
          location.href = cilj;
          return;
        }
        if (Date.now() - zadnjaTuja > 4000) {
          zadnjaTuja = Date.now();
          napis('To ni koda naše misije. Prebrano: ' + String(koda.data).slice(0, 80), true);
          setTimeout(function () { napis('Usmeri kamero v naslednjo QR-kodo.'); }, 4000);
        }
      }
    }
    requestAnimationFrame(function () { beri(video); });
  }

  window.addEventListener('pagehide', zapri);

  window.Skener = {
    pokazi: function (id, pomakni) {
      var mesto = document.getElementById(id);
      if (!mesto) return;
      if (!mesto.querySelector('.skener-gumb')) {
        var g = document.createElement('button');
        g.type = 'button';
        g.className = 'skener-gumb';
        g.textContent = '📷 Skeniraj naslednjo QR\u2011kodo';
        g.addEventListener('click', odpri);
        mesto.appendChild(g);
      }
      mesto.hidden = false;
      if (pomakni !== false) mesto.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };
})();
