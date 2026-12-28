/* cvpdf.js — turn the rendered CV sheet into a real, downloadable PDF.
   The page is rasterised with an SVG foreignObject and each A4 slice is embedded
   as a JPEG (DCTDecode) in a hand-built PDF, so it works on static hosting with
   no libraries and keeps Arabic shaping exactly as the browser renders it. */
(function () {
  var A4W = 595.28, A4H = 841.89;      // points
  var PXW = 794;                        // A4 width at 96dpi
  var SCALE = 2;                        // render scale for sharp text

  var COPY = ['display', 'position', 'top', 'right', 'bottom', 'left', 'float', 'clear',
    'box-sizing', 'width', 'height', 'min-width', 'max-width', 'min-height', 'max-height',
    'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
    'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
    'border', 'border-top', 'border-right', 'border-bottom', 'border-left', 'border-color', 'border-style', 'border-width', 'border-radius',
    'background', 'background-color', 'color', 'opacity', 'visibility',
    'font', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'text-transform', 'text-decoration', 'text-align', 'text-indent', 'white-space', 'word-break', 'overflow-wrap', 'vertical-align',
    'direction', 'unicode-bidi', 'list-style', 'list-style-type', 'list-style-position',
    'flex', 'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'align-content', 'gap', 'grid-template-columns', 'grid-template-rows',
    'table-layout', 'border-collapse', 'box-shadow'];

  function inlineStyles(src, dst) {
    if (src.nodeType !== 1 || dst.nodeType !== 1) return;
    var cs = window.getComputedStyle(src), out = '';
    for (var i = 0; i < COPY.length; i++) {
      var v = cs.getPropertyValue(COPY[i]);
      if (!v) continue;
      if (COPY[i] === 'position' && (v === 'fixed' || v === 'sticky')) v = 'static';
      out += COPY[i] + ':' + v + ';';
    }
    dst.setAttribute('style', out);
    var sk = dst.querySelectorAll('script,link,iframe,video,audio');
    for (var k = 0; k < sk.length; k++) sk[k].parentNode.removeChild(sk[k]);
    var a = src.children, b = dst.children;
    for (var j = 0; j < a.length && j < b.length; j++) inlineStyles(a[j], b[j]);
  }

  function b64(bytes) {
    var s = '', CH = 0x8000;
    for (var i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(s);
  }

  function fontCSS() {
    return fetch('https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700&display=swap', { mode: 'cors' })
      .then(function (r) { return r.text(); })
      .then(function (css) {
        var urls = (css.match(/url\((https:[^)]+\.woff2)\)/g) || []).map(function (u) { return u.slice(4, -1); }).slice(0, 3);
        return Promise.all(urls.map(function (u) {
          return fetch(u, { mode: 'cors' }).then(function (r) { return r.arrayBuffer(); })
            .then(function (b) {
              var bytes = new Uint8Array(b);
              return '@font-face{font-family:"Cairo";font-style:normal;font-weight:400 700;src:url(data:font/woff2;base64,' + b64(bytes) + ') format("woff2")}';
            }).catch(function () { return ''; });
        }));
      })
      .then(function (list) { return list.join(''); })
      .catch(function () { return ''; });
  }

  function renderSheet(sheet) {
    var clone = sheet.cloneNode(true);
    inlineStyles(sheet, clone);
    clone.style.width = PXW + 'px';
    clone.style.maxWidth = PXW + 'px';
    clone.style.margin = '0';
    clone.style.boxShadow = 'none';
    clone.style.borderRadius = '0';
    var wrap = document.createElement('div');
    wrap.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
    wrap.style.cssText = 'width:' + PXW + 'px;background:#fff;margin:0;padding:0;direction:' + (clone.style.direction || 'ltr');
    wrap.appendChild(clone);
    var holder = document.createElement('div');
    holder.style.cssText = 'position:fixed;left:-10000px;top:0;width:' + PXW + 'px;background:#fff';
    holder.appendChild(wrap);
    document.body.appendChild(holder);
    var H = Math.max(clone.scrollHeight, clone.offsetHeight, 200);
    holder.parentNode.removeChild(holder);

    return fontCSS().then(function (ff) {
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + PXW + '" height="' + H + '">' +
        '<foreignObject x="0" y="0" width="100%" height="100%">' +
        '<div xmlns="http://www.w3.org/1999/xhtml" style="width:' + PXW + 'px;background:#fff;margin:0;padding:0">' +
        '<style>' + ff + '*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff}</style>' +
        wrap.innerHTML +
        '</div></foreignObject></svg>';
      return new Promise(function (res, rej) {
        var img = new Image();
        img.onload = function () { res({ img: img, w: PXW, h: H }); };
        img.onerror = function () { rej(new Error('render failed')); };
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      });
    });
  }

  function slices(img, w, h) {
    var cv = document.createElement('canvas');
    cv.width = Math.round(w * SCALE);
    cv.height = Math.round(h * SCALE);
    var ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    var sliceH = Math.round(cv.width * (A4H / A4W));   // pixels per page
    var pages = [];
    for (var y = 0; y < cv.height; y += sliceH) {
      var hh = Math.min(sliceH, cv.height - y);
      var part = document.createElement('canvas');
      part.width = cv.width; part.height = hh;
      var pc = part.getContext('2d');
      pc.fillStyle = '#fff'; pc.fillRect(0, 0, part.width, part.height);
      pc.drawImage(cv, 0, y, cv.width, hh, 0, 0, cv.width, hh);
      var durl = part.toDataURL('image/jpeg', 0.92);
      var bin = atob(durl.split(',')[1]);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      pages.push({ jpeg: bytes, pxW: part.width, pxH: part.height, ptH: A4H });
    }
    return pages;
  }

  // Full builder with correct byte offsets (two passes: measure, then write).
  function assemble(pages) {
    var enc = new TextEncoder(), parts = [], pos = 0;
    function push(x) { var b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); pos += b.length; }
    var off = {}, n = 1;
    function mark(id) { off[id] = pos; }
    push('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n');
    var catId = n++; var pagesObjId = n++;
    var pageObjs = [];
    for (var i = 0; i < pages.length; i++) {
      var p = pages[i];
      var imgId = n++, cntId = n++, pageId = n++;
      pageObjs.push({ imgId: imgId, cntId: cntId, pageId: pageId, p: p });
    }
    mark(catId); push(catId + ' 0 obj\n<< /Type /Catalog /Pages ' + pagesObjId + ' 0 R >>\nendobj\n');
    mark(pagesObjId);
    push(pagesObjId + ' 0 obj\n<< /Type /Pages /Kids [' + pageObjs.map(function (o) { return o.pageId + ' 0 R'; }).join(' ') + '] /Count ' + pageObjs.length + ' >>\nendobj\n');
    for (var j = 0; j < pageObjs.length; j++) {
      var o = pageObjs[j], pg = o.p;
      mark(o.imgId);
      push(o.imgId + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + pg.pxW + ' /Height ' + pg.pxH + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + pg.jpeg.length + ' >>\nstream\n');
      push(pg.jpeg);
      push('\nendstream\nendobj\n');
      var content = 'q\n' + A4W.toFixed(2) + ' 0 0 ' + pg.ptH.toFixed(2) + ' 0 0 cm\n/Im0 Do\nQ\n';
      var cb = enc.encode(content);
      mark(o.cntId);
      push(o.cntId + ' 0 obj\n<< /Length ' + cb.length + ' >>\nstream\n');
      push(cb);
      push('\nendstream\nendobj\n');
      mark(o.pageId);
      push(o.pageId + ' 0 obj\n<< /Type /Page /Parent ' + pagesObjId + ' 0 R /MediaBox [0 0 ' + A4W.toFixed(2) + ' ' + pg.ptH.toFixed(2) + '] /Resources << /XObject << /Im0 ' + o.imgId + ' 0 R >> >> /Contents ' + o.cntId + ' 0 R >>\nendobj\n');
    }
    var xrefPos = pos;
    push('xref\n0 ' + n + '\n0000000000 65535 f \n');
    for (var k = 1; k < n; k++) push(('0000000000' + off[k]).slice(-10) + ' 00000 n \n');
    push('trailer\n<< /Size ' + n + ' /Root ' + catId + ' 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF\n');
    var total = 0; for (var m = 0; m < parts.length; m++) total += parts[m].length;
    var buf = new Uint8Array(total), at = 0;
    for (var q = 0; q < parts.length; q++) { buf.set(parts[q], at); at += parts[q].length; }
    return buf;
  }

  function save(name) {
    var sheet = document.getElementById('cvSheet');
    if (!sheet) return Promise.reject(new Error('no sheet'));
    return renderSheet(sheet)
      .then(function (r) { return assemble(slices(r.img, r.w, r.h)); })
      .then(function (bytes) {
        var blob = new Blob([bytes], { type: 'application/pdf' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = (name || 'CV') + '.pdf';
        document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
        window.__cvPdf = { size: bytes.length, head: String.fromCharCode.apply(null, bytes.subarray(0, 8)), b64: b64(bytes) };
        return bytes.length;
      });
  }

  function fileName() {
    var n = (document.getElementById('c_name') || {}).value || 'CV';
    return String(n).trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '-') || 'CV';
  }
  window.cvDownloadPDF = function () {
    var btn = event && event.currentTarget;
    if (btn) { btn.disabled = true; var t = btn.innerHTML; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> بيجهّز الـ PDF…'; }
    var done = function () { if (btn) { btn.disabled = false; btn.innerHTML = t; } };
    save(fileName()).then(done, function (e) { done(); try { window.print(); } catch (x) {} });
  };
  window.CVPDF = { save: save, _assemble: assemble, _slices: slices, _render: renderSheet, fileName: fileName };
})();
