/* cvimport.js — drop a CV file, read it in the browser, fill the builder.
   Everything (PDF text, PDF scan OCR, image OCR, Word) runs locally. Nothing is uploaded. */
(function (global) {
  'use strict';

  var CV = global.CVCore;
  var libs = {};
  var ocrWorker = null;

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = resolve;
      s.onerror = function () { reject(new Error('lib:' + src)); };
      document.head.appendChild(s);
    });
  }

  function getPdfjs() {
    if (!libs.pdf) {
      libs.pdf = import('./vendor/pdf.min.mjs').then(function (m) {
        m.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.mjs';
        return m;
      });
    }
    return libs.pdf;
  }
  function getTesseract() {
    if (!libs.tess) libs.tess = loadScript('./vendor/tesseract.min.js').then(function () {
      if (!global.Tesseract) throw new Error('lib:tesseract');
      return global.Tesseract;
    });
    return libs.tess;
  }
  function getMammoth() {
    if (!libs.mammoth) libs.mammoth = loadScript('./vendor/mammoth.browser.min.js').then(function () {
      if (!global.mammoth) throw new Error('lib:mammoth');
      return global.mammoth;
    });
    return libs.mammoth;
  }

  function ext(name) {
    var m = String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/);
    return m ? m[1] : '';
  }

  /* ---------- extraction ---------- */

  async function extractPdf(file, onProgress) {
    var pdfjs = await getPdfjs();
    var data = new Uint8Array(await file.arrayBuffer());
    var doc;
    try {
      doc = await pdfjs.getDocument({ data: data, isEvalSupported: false }).promise;
    } catch (e) {
      /* a password-protected PDF is not a broken file: say which it is */
      if (e && (e.name === 'PasswordException' || e.code === 1 || /password/i.test(String(e.message || '')))) throw new Error('password');
      throw e;
    }
    if (doc.numPages > 12) throw new Error('pages');
    var lines = [], textLen = 0;
    for (var p = 1; p <= doc.numPages; p++) {
      onProgress && onProgress({ phase: 'pdf', page: p, pages: doc.numPages });
      var page = await doc.getPage(p);
      var tc = await page.getTextContent();
      var pageLines = CV.pdfItemsToLines(tc.items);
      pageLines.forEach(function (l) { lines.push(l.text); textLen += l.text.length; });
    }
    // a scan has almost no text layer: OCR the rendered pages instead
    if (textLen < 120) {
      var ocrText = [];
      for (var q = 1; q <= doc.numPages; q++) {
        var pg = await doc.getPage(q);
        var viewport = pg.getViewport({ scale: 1 });
        var targetWidth = 1500;
        var scale = Math.min(2.6, Math.max(1.4, targetWidth / viewport.width));
        var vp = pg.getViewport({ scale: scale });
        var canvas = document.createElement('canvas');
        canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        await pg.render({ canvasContext: ctx, viewport: vp }).promise;
        var pageText = await ocrCanvas(canvas, onProgress, q, doc.numPages);
        ocrText.push(pageText);
      }
      await doc.destroy();
      return { text: ocrText.join('\n\n'), kind: 'pdf-scan', ocr: true };
    }
    await doc.destroy();
    return { text: lines.join('\n'), kind: 'pdf', ocr: false };
  }

  async function extractImage(file, onProgress) {
    var url = URL.createObjectURL(file);
    try {
      var img = await new Promise(function (resolve, reject) {
        var i = new Image();
        i.onload = function () { resolve(i); };
        i.onerror = function () { reject(new Error('image')); };
        i.src = url;
      });
      var maxW = 1800;
      var scale = Math.min(3, Math.max(1, maxW / Math.max(1, img.naturalWidth)));
      var canvas = document.createElement('canvas');
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      var text = await ocrCanvas(canvas, onProgress, 1, 1);
      return { text: text, kind: 'image', ocr: true };
    } finally { URL.revokeObjectURL(url); }
  }

  async function ocrCanvas(canvas, onProgress, pageNo, pageCount) {
    var Tesseract = await getTesseract();
    if (!ocrWorker) {
      onProgress && onProgress({ phase: 'ocr-load' });
      ocrWorker = await Tesseract.createWorker(['ara', 'eng'], 1, {
        workerPath: './vendor/worker.min.js',
        corePath: './vendor/',
        langPath: './vendor',
        gzip: true,
        cacheMethod: 'none',
        logger: function (m) {
          if (m && m.status === 'recognizing text' && onProgress) {
            onProgress({ phase: 'ocr', progress: m.progress, page: pageNo, pages: pageCount });
          }
        }
      });
      try {
        await ocrWorker.setParameters({ preserve_interword_spaces: '1', tessedit_pageseg_mode: '3' });
      } catch (e) {}
    }
    var res = await ocrWorker.recognize(canvas);
    return (res && res.data && res.data.text) || '';
  }

  async function extractDocx(file) {
    var mammoth = await getMammoth();
    var buf = await file.arrayBuffer();
    var out = await mammoth.extractRawText({ arrayBuffer: buf });
    return { text: out.value || '', kind: 'docx', ocr: false };
  }

  async function extractDoc(file) {
    // legacy binary .doc: pull readable text runs out of the OLE stream
    var buf = new Uint8Array(await file.arrayBuffer());
    var parts = [];
    var cur = '';
    for (var i = 0; i < buf.length; i++) {
      var b = buf[i];
      if (b === 13 || b === 10 || b === 7) {
        if (cur.trim().length > 1) parts.push(cur.trim());
        cur = ''; continue;
      }
      if ((b >= 32 && b < 127) || b === 9) { cur += String.fromCharCode(b); continue; }
      if (b >= 0x80) {
        var code = buf[i] | (buf[i + 1] << 8);
        if (code >= 0x0600 && code <= 0x06FF) { cur += String.fromCharCode(code); i++; continue; }
        if (code >= 0x20 && code < 0x2500 && (code < 0xE000 || code > 0xF8FF)) { cur += String.fromCharCode(code); i++; continue; }
      }
      if (cur.trim().length > 3) { parts.push(cur.trim()); }
      cur = '';
    }
    if (cur.trim().length > 1) parts.push(cur.trim());
    var text = parts.filter(function (p) { return /[A-Za-z\u0600-\u06FF]{2}/.test(p) && p.length < 400; }).join('\n');
    return { text: text, kind: 'doc', ocr: false, partial: true };
  }

  async function extractText(file, onProgress) {
    var e = ext(file.name), type = file.type || '';
    if (file.size > 25 * 1024 * 1024) throw new Error('size');
    if (e === 'pdf' || type === 'application/pdf') return extractPdf(file, onProgress);
    if (['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'heic', 'heif', 'tif', 'tiff'].indexOf(e) >= 0 || /^image\//.test(type)) return extractImage(file, onProgress);
    if (e === 'docx' || type.indexOf('wordprocessingml') >= 0) return extractDocx(file);
    if (e === 'doc') return extractDoc(file);
    if (['txt', 'md', 'rtf', 'text'].indexOf(e) >= 0 || /^text\//.test(type)) {
      return { text: await file.text(), kind: 'txt', ocr: false };
    }
    if (e === 'rtf') return { text: await file.text(), kind: 'rtf', ocr: false };
    throw new Error('type');
  }

  /* ---------- UI ---------- */

  var ui = {};
  var lastParse = null;
  var lastSource = null;

  function h(tag, attrs, children) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') el.className = attrs[k];
      else if (k === 'html') el.innerHTML = attrs[k];
      else if (k === 'text') el.textContent = attrs[k];
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), attrs[k]);
      else el.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { if (c) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }

  function badge(level, label) {
    var map = { high: ['ok', '✓'], med: ['warn', '؟'], low: ['warn', '؟'], none: ['miss', '—'] };
    var m = map[level] || map.none;
    return '<span class="cv-badge cv-badge-' + m[0] + '">' + m[1] + ' ' + label + '</span>';
  }

  function fieldRow(path, label, value, level, note) {
    var lv = level || (value ? 'med' : 'none');
    var id = 'cvi_' + path.replace(/[.\s]/g, '_');
    var tag = lv === 'high'
      ? '<span class="cv-ok-dot" title="مقروء من الملف">✓</span>'
      : badge(lv, lv === 'none' ? 'ناقص' : 'راجعه');
    return '<div class="cv-f" data-path="' + path + '" data-lv="' + lv + '">' +
      '<div class="cv-f-top"><label class="lbl" for="' + id + '">' + label + '</label>' + tag + '</div>' +
      '<input class="inp" id="' + id + '" data-cvpath="' + path + '" value="' + CVExport.esc(value || '') + '"' + (note ? ' placeholder="' + CVExport.esc(note) + '"' : '') + '>' +
      '</div>';
  }

  function renderReview(parse, source, state) {
    var c = parse.contact, e = parse.edu;
    var langLabel = parse.lang === 'ar' ? 'عربي' : parse.lang === 'mixed' ? 'عربي وإنجليزي' : 'إنجليزي';
    var how = source.ocr ? 'قريتها بالـOCR من صورة/سكان' : source.kind === 'docx' ? 'من ملف Word' : source.kind === 'pdf' ? 'من نص الـPDF' : 'من ملف نصي';
    var parts = [];
    parts.push('<div class="cv-review-head">' +
      '<div><b>الملف اتقرا:</b> ' + langLabel + ' · ' + how + '</div>' +
      '<div class="cv-review-sub">لقينا: ' +
      [c.name ? 'اسم' : '', c.email ? 'إيميل' : '', c.phone ? 'موبايل' : '', parse.edu.uni || parse.edu.major ? 'تعليم' : '',
       parse.exps.length ? parse.exps.length + ' خبرة' : '', parse.projs.length ? parse.projs.length + ' مشروع' : '',
       parse.skills.length ? parse.skills.length + ' مهارة' : '', parse.certs.length ? parse.certs.length + ' شهادة' : '',
       parse.langs.length ? parse.langs.length + ' لغة' : ''].filter(Boolean).join(' · ') +
      '</div></div>');

    if (source.ocr) {
      parts.push('<p class="cv-note cv-note-warn">القراءة من صورة مش دقيقة زي النص. الأرقام والإيميلات والأسماء اللي تحت ممكن تكون غلط — راجعها كلها قبل ما تستخدمها. الخط اليدوي مش بيتقرا.</p>');
    }
    if (source.partial) {
      parts.push('<p class="cv-note cv-note-warn">ملف .doc قديم — قرينا اللي قدرنا عليه. لو فيه حقول ناقصة، افتح الملف في Word واحفظه .docx وجرّب تاني، أو كمّل بنفسك.</p>');
    }
    if (!parse.exps.length && !parse.projs.length) {
      parts.push('<p class="cv-note">مفيش خبرات ولا مشاريع اتقريت من الملف. هتلاقي نص الملف كامل تحت، وتقدر تضيفهم من خطوات «الخبرة» و«المشاريع».</p>');
    }

    parts.push('<div class="cv-group-title">بياناتك</div><div class="cv-grid">');
    parts.push(fieldRow('contact.name', 'الاسم', c.name, parse.confidence.name));
    parts.push(fieldRow('contact.email', 'الإيميل', c.email, parse.confidence.email));
    parts.push(fieldRow('contact.phone', 'الموبايل', c.phone, parse.confidence.phone));
    parts.push(fieldRow('contact.city', 'المدينة', c.city, parse.confidence.city));
    parts.push(fieldRow('contact.linkedin', 'LinkedIn', c.linkedin, parse.confidence.linkedin));
    parts.push(fieldRow('contact.github', 'GitHub', c.github, parse.confidence.github));
    parts.push('</div><div class="cv-group-title">التعليم</div><div class="cv-grid">');
    parts.push(fieldRow('edu.uni', 'الجامعة', e.uni, parse.confidence.uni));
    parts.push(fieldRow('edu.major', 'التخصص', e.major, parse.confidence.major));
    parts.push(fieldRow('edu.start', 'سنة البداية', e.start, parse.confidence.years));
    parts.push(fieldRow('edu.end', 'سنة التخرج', e.end, parse.confidence.years));
    parts.push(fieldRow('edu.gpa', 'المعدل (اختياري)', e.gpa, e.gpa ? 'med' : 'none'));
    parts.push(fieldRow('summary', 'النبذة (لو موجودة)', parse.summary, parse.confidence.summary));
    parts.push('</div>');

    if (parse.exps.length) {
      parts.push('<h3 class="cv-sub">الخبرات</h3>');
      parse.exps.forEach(function (x, i) {
        parts.push('<div class="cv-entry-box">' +
          '<div class="cv-entry-line"><b>' + CVExport.esc(x.title || '—') + '</b>' +
          (x.start || x.end ? ' <span class="cv-dim">' + CVExport.esc([x.start, x.end].filter(Boolean).join(' – ')) + '</span>' : '') + '</div>' +
          (x.org ? '<div class="cv-dim">' + CVExport.esc(x.org) + '</div>' : '') +
          (x.bullets.length ? '<ul>' + x.bullets.map(function (b) { return '<li>' + CVExport.esc(b) + '</li>'; }).join('') + '</ul>' : '<div class="cv-dim">مفيش نقاط إنجاز مقروءة</div>') +
          '</div>');
      });
      parts.push('<p class="cv-note">الخبرات دي هتتضاف زي ما هي في خطوة «الخبرة». تقدر تعدّل نصها بعدين.</p>');
    }
    if (parse.projs.length) {
      parts.push('<h3 class="cv-sub">المشاريع</h3>');
      parse.projs.forEach(function (x) {
        parts.push('<div class="cv-entry-box"><div class="cv-entry-line"><b>' + CVExport.esc(x.title || '—') + '</b></div>' +
          (x.bullets.length ? '<ul>' + x.bullets.map(function (b) { return '<li>' + CVExport.esc(b) + '</li>'; }).join('') + '</ul>' : '') + '</div>');
      });
    }
    if (parse.skills.length) {
      parts.push('<h3 class="cv-sub">المهارات</h3><div class="cv-chips">' +
        parse.skills.map(function (s) { return '<span class="cv-chip">' + CVExport.esc(s) + '</span>'; }).join('') + '</div>');
    }
    if (parse.certs.length) {
      parts.push('<h3 class="cv-sub">الشهادات</h3>');
      parse.certs.forEach(function (x) {
        parts.push('<div class="cv-entry-box"><b>' + CVExport.esc(x.name) + '</b>' +
          (x.issuer ? ' <span class="cv-dim">— ' + CVExport.esc(x.issuer) + '</span>' : '') +
          (x.date ? ' <span class="cv-dim">(' + CVExport.esc(x.date) + ')</span>' : '') + '</div>');
      });
    }
    if (parse.langs.length) {
      parts.push('<h3 class="cv-sub">اللغات</h3><div class="cv-chips">' +
        parse.langs.map(function (l) { return '<span class="cv-chip">' + CVExport.esc(l.lang) + (l.level ? ' — ' + CVExport.esc(l.level) : '') + '</span>'; }).join('') + '</div>');
    }

    var existing = state && (state.contact.name || (state.exps && state.exps.length) || (state.edu && state.edu.major));
    parts.push('<div class="cv-actions">' +
      '<button class="btn btn-primary" id="cvApply">استخدم البيانات دي</button>' +
      '<button class="btn btn-ghost" id="cvCancel">تجاهل</button>' +
      '</div>');
    if (existing) {
      parts.push('<p class="cv-note">عندك بيانات متسجلة بالفعل — هنملأ الخانات الفاضية بس ومش هنلمس اللي كتبته.</p>');
    }
    parts.push('<details class="cv-src"><summary>النص الكامل اللي اتقرا من الملف</summary><textarea class="inp en" rows="10" readonly>' +
      CVExport.esc((parse.text || '').slice(0, 20000)) + '</textarea></details>');

    return parts.join('');
  }

  function progressText(p) {
    if (!p) return 'بنجهز...';
    if (p.phase === 'read') return 'بنقرا الملف على جهازك...';
    if (p.phase === 'pdf') return 'بنقرا صفحات الـPDF (' + p.page + ' من ' + p.pages + ')...';
    if (p.phase === 'ocr-load') return 'بنجهز قارئ الصور — أول مرة بس، ممكن ياخد شوية...';
    if (p.phase === 'ocr') return 'بنقرا الصورة بالـOCR' + (p.pages > 1 ? ' (صفحة ' + p.page + ' من ' + p.pages + ')' : '') + ' — ' + Math.round((p.progress || 0) * 100) + '%';
    if (p.phase === 'parse') return 'بنرتّب البيانات...';
    return 'بنجهز...';
  }

  async function handleFile(file, state, opts) {
    if (!file) return;
    var prog = document.getElementById('cvProg');
    var review = document.getElementById('cvReview');
    var drop = document.getElementById('cvDrop');
    review.innerHTML = '';
    review.hidden = true;
    if (drop) drop.classList.add('cv-drop-busy');
    prog.hidden = false;
    prog.innerHTML = '<div class="cv-prog-bar"><i id="cvProgBar"></i></div><div class="cv-prog-text" id="cvProgText">بنقرا الملف...</div>';
    var setText = function (p) {
      var t = document.getElementById('cvProgText');
      if (t) t.textContent = progressText(p);
      var bar = document.getElementById('cvProgBar');
      if (bar) {
        var pct = p && p.phase === 'ocr' ? 30 + Math.round((p.progress || 0) * 60) : p && p.phase === 'pdf' ? Math.round((p.page / p.pages) * 30) : 8;
        bar.style.width = pct + '%';
      }
    };
    try {
      setText({ phase: 'read' });
      /* binary .doc (Word 97-2003) is not readable here: say so, instead of
         letting it fall through to "this does not look like a CV" */
      if (/\.doc$/i.test(String(file.name || ''))) throw new Error('doc');
      var source = await extractText(file, setText);
      setText({ phase: 'parse' });
      var text = CV.normText(source.text || '');
      if (text.replace(/\s/g, '').length < 30) throw new Error('empty');
      var parse = CV.parseCV(text);
      parse.text = text;
      var likely = CV.isLikelyCV(parse, text);
      if (!likely.ok) throw new Error('notcv');
      lastParse = parse; lastSource = source;
      review.innerHTML = renderReview(parse, source, state);
      review.hidden = false;
      prog.hidden = true;
      if (drop) drop.classList.remove('cv-drop-busy');
      var apply = document.getElementById('cvApply');
      if (apply) apply.addEventListener('click', function () { applyImport(state, opts); });
      var cancel = document.getElementById('cvCancel');
      if (cancel) cancel.addEventListener('click', function () {
        review.innerHTML = ''; review.hidden = true; lastParse = null;
      });
    } catch (err) {
      if (ocrWorker) { try { await ocrWorker.terminate(); } catch (e) {} ocrWorker = null; }
      prog.hidden = true;
      if (drop) drop.classList.remove('cv-drop-busy');
      var msg = {
        size: 'الملف أكبر من 25 ميجا. صغّره أو ابعته نسخة أصغر.',
        type: 'الملف ده مش من الأنواع اللي بنقراها. جرّب PDF أو Word (docx) أو صورة أو TXT.',
        pages: 'الملف فيه أكتر من 12 صفحة. اختار أول صفحتين بس أو نسخة أقصر.',
        password: 'الملف ده محمي بكلمة سر. شيل الحماية (أو اعمله PDF جديد من غير كلمة سر) وارفعه تاني.',
        empty: 'مفيش نص مقروء في الملف. لو صورة مش واضحة، صوّرها بإضاءة أحسن وجرّب تاني — أو كمّل البيانات بنفسك.',
        notcv: 'الملف ده مش باين إنه سيرة ذاتية (مفيش أقسام تعليم/خبرة/مهارات). لو هو فعلاً CV، جرّب نسخة أوضح أو ابدأ من الفورم.',
        doc: 'ملف Word القديم (doc) مش مدعوم — افتحه في Word واحفظه بصيغة docx، أو اعمله PDF، وارفعه تاني.',
        image: 'الصورة مش قابلة للقراءة. جرّب صورة تانية أوضح.',
        'lib:./vendor/tesseract.min.js': 'قارئ الصور مش اتحمّل. اتأكد من النت وجرّب تاني.',
        'lib:tesseract': 'قارئ الصور مش اتحمّل. اتأكد من النت وجرّب تاني.'
      }[err && err.message];
      review.innerHTML = '<p class="cv-note cv-note-warn">' + (msg || 'معرفناش نقرا الملف ده. جرّب PDF أو Word أو صورة أوضح، أو كمّل البيانات بنفسك.') + '</p>';
      review.hidden = false;
    } finally {
      if (ocrWorker) { try { await ocrWorker.terminate(); } catch (e) {} ocrWorker = null; }
    }
  }

  function readField(path) {
    var el = document.querySelector('[data-cvpath="' + path + '"]');
    return el ? el.value.trim() : '';
  }

  function applyImport(state, opts) {
    if (!lastParse) return;
    var parse = lastParse;
    var filled = 0, kept = 0;
    function setIfEmpty(obj, key, value, path) {
      if (!value) return;
      if (String(obj[key] || '').trim()) { kept++; return; }
      obj[key] = value; filled++;
    }
    var c = state.contact, e = state.edu;
    setIfEmpty(c, 'name', readField('contact.name'));
    setIfEmpty(c, 'email', readField('contact.email'));
    setIfEmpty(c, 'phone', readField('contact.phone'));
    setIfEmpty(c, 'city', readField('contact.city'));
    setIfEmpty(c, 'linkedin', readField('contact.linkedin'));
    setIfEmpty(c, 'github', readField('contact.github'));
    var uni = readField('edu.uni');
    if (uni && !String(e.uni || '').trim()) { e.uni = '__other'; e.uniOther = uni; filled++; }
    setIfEmpty(e, 'major', readField('edu.major'));
    setIfEmpty(e, 'start', readField('edu.start'));
    setIfEmpty(e, 'end', readField('edu.end'));
    setIfEmpty(e, 'gpa', readField('edu.gpa'));
    var summary = readField('summary');
    if (summary && !String(state.summaryText || '').trim()) { state.summaryText = summary; state.summaryStyle = 'custom'; filled++; }

    // experiences and projects land as plain achievement lines the student can edit
    if (parse.exps.length && !(state.exps || []).length) {
      state.exps = parse.exps.slice(0, 6).map(function (x) {
        return {
          type: 'internship', field: 'data', role: x.title || '', org: x.org || '',
          start: x.start || '', end: x.end || '', duties: [], tools: x.tools || '',
          free: x.bullets.join('\n'), qType: '', qN: '', qWhat: ''
        };
      });
      filled += state.exps.length;
    }
    if (parse.projs.length && !(state.projs || []).length) {
      state.projs = parse.projs.slice(0, 6).map(function (x) {
        return {
          name: x.title || '', field: 'cs', duties: [], tools: x.tools || '',
          free: x.bullets.join('\n'), link: x.link || '', year: (x.start || '').slice(0, 4), qType: '', qN: '', qWhat: ''
        };
      });
      filled += state.projs.length;
    }
    if (parse.skills.length && !(state.skills || []).length) {
      var known = {}, custom = [];
      parse.skills.forEach(function (s) {
        if (CV.canonicalSkill(s) === s) known[s] = 1; else custom.push(s);
      });
      state.skills = Object.keys(known);
      if (custom.length && !String(state.customSkills || '').trim()) state.customSkills = custom.join(', ');
      filled += parse.skills.length;
    }
    if (parse.certs.length && !(state.certs || []).length) {
      state.certs = parse.certs.slice(0, 10).map(function (x) { return { name: x.name, issuer: x.issuer, date: x.date, source: 'import' }; });
      filled += state.certs.length;
    }
    if (parse.langs.length && !(state.langs || []).length) {
      state.langs = parse.langs.slice(0, 6).map(function (l) { return { lang: l.lang, level: l.level || 'Intermediate' }; });
      filled += state.langs.length;
    }
    lastParse = null;
    var review = document.getElementById('cvReview');
    if (review) { review.innerHTML = ''; review.hidden = true; }
    var status = document.getElementById('cvImportStatus');
    if (status) status.textContent = 'ملينا ' + filled + ' حقل' + (kept ? ' · سيبنا ' + kept + ' حقل عندك زي ما هو' : '') + ' — راجعهم وكمّل.';
    if (opts && opts.onApplied) opts.onApplied(filled, kept);
  }

  function init(opts) {
    opts = opts || {};
    var section = document.getElementById('cvImport');
    if (!section) return;
    var input = document.getElementById('cvFile');
    var drop = document.getElementById('cvDrop');
    if (!input || !drop) return;
    var pick = function () { input.click(); };
    drop.addEventListener('click', pick);
    drop.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(); } });
    input.addEventListener('change', function () {
      var f = input.files && input.files[0];
      input.value = '';
      if (f) handleFile(f, opts.getState(), opts);
    });
    ['dragenter', 'dragover'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('cv-drop-over'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('cv-drop-over'); });
    });
    drop.addEventListener('drop', function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) handleFile(f, opts.getState(), opts);
    });
  }

  global.CVImport = { init: init, extractText: extractText, handleFile: handleFile, _parse: function (t) { return CV.parseCV(t); } };
})(typeof window !== 'undefined' ? window : globalThis);
