/* Bralnik QR-kod za postaje QR misije.
   Uporaba: <div id="naprej" class="skener-mesto" hidden></div> + Skener.pokazi('naprej')
   Kamera se odpre v strani, prebrana koda delavnice se odpre v istem zavihku.
   Za branje uporablja jsQR (jsQR.js, Apache-2.0), ki deluje tudi na iPadu in iPhonu. */
(function () {
  var BAZE = [
    'https://barbaragril-cyber.github.io/delavnica/',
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

  function jeNasa(povezava) {
    try {
      var u = new URL(povezava, location.href).href;
      return BAZE.some(function (b) { return u.indexOf(b) === 0; }) ? u : null;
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

  // vsako sličico pomanjšamo in poskusimo dvakrat: navadno in »najtemnejši kanal« (za barvne kode z logotipom)
  var platno = document.createElement('canvas');
  var risar = platno.getContext('2d', { willReadFrequently: true });
  var zadnjaTuja = 0;

  function beri(video) {
    if (!teci) return;
    if (video.readyState >= 2 && video.videoWidth) {
      var s = Math.min(1, 480 / Math.max(video.videoWidth, video.videoHeight));
      var w = Math.round(video.videoWidth * s), h = Math.round(video.videoHeight * s);
      platno.width = w; platno.height = h;
      risar.drawImage(video, 0, 0, w, h);
      var slika = risar.getImageData(0, 0, w, h);
      var koda = jsQR(slika.data, w, h, { inversionAttempts: 'dontInvert' });
      if (!koda) {
        var d = slika.data;
        for (var i = 0; i < d.length; i += 4) { var m = Math.min(d[i], d[i + 1], d[i + 2]); d[i] = d[i + 1] = d[i + 2] = m; }
        koda = jsQR(d, w, h, { inversionAttempts: 'dontInvert' });
      }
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
        if (Date.now() - zadnjaTuja > 2500) {
          zadnjaTuja = Date.now();
          napis('To ni koda naše misije. Poišči pravo QR-kodo.', true);
          setTimeout(function () { napis('Usmeri kamero v naslednjo QR-kodo.'); }, 2500);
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
