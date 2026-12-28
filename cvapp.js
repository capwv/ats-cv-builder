/* cvapp.js — result screen, language switch, exports, interview, import wiring.
   Runs after the builder's inline script and overrides buildCV/finish. */
(function () {
  'use strict';

  var Core = window.CVCore, Ex = window.CVExport, Rv = window.CVReview;
  function ST() { return window.CV.S; }
  function save() { try { window.CV.save(); } catch (e) {} }

  /* ---------------- language ---------------- */
  function lang() { return ST().lang === 'ar' ? 'ar' : 'en'; }
  function setLang(l) {
    var s = ST();
    s.lang = l === 'ar' ? 'ar' : 'en';
    s.summaryStyle = s.summaryStyle || 'balanced';
    save();
    renderResult();
  }

  /* ---------------- summary in the active language ---------------- */
  function arabicSummary() {
    var s = ST(), c = s.contact || {}, e = s.edu || {};
    var who = (window.CVStageAr ? window.CVStageAr() : null) || { student1: 'طالب في السنة الأولى', student3: 'طالب في السنة النهائية', fresh: 'حديث التخرج', internship: 'متقدم لفرصة تدريب', switch: 'محترف' }[s.status] || 'متقدم';
    var major = (e.major || '').trim();
    var uni = (e.uni === '__other' ? e.uniOther : e.uni) || '';
    var head = who + (major ? ' في ' + major : '') + (uni ? ' بـ' + uni : '');
    var skills = (s.skills || []).slice(0, 3).map(function (x) { return Ex.SKILL_AR[x] || x; });
    var skillsLine = skills.length ? ' مهاراتي الأساسية: ' + skills.join('، ') + '.' : '';
    var exps = (s.exps || []).filter(function (x) { return x.role && x.org; });
    var projs = (s.projs || []).filter(function (x) { return x.name; });
    var hands = exps.length ? ' خبرتي تشمل ' + exps.slice(0, 2).map(function (x) { return x.role + ' في ' + x.org; }).join(' و') + '.'
      : projs.length ? ' اشتغلت على مشاريع زي ' + projs.slice(0, 2).map(function (x) { return x.name; }).join(' و') + '.' : '';
    var target = (s.job && s.job.title) ? ' بدور على فرصة كـ' + s.job.title + '.' : ' بدور على فرصة أطبق فيها اللي اتعلمته.';
    return head + '.' + skillsLine + hands + target;
  }
  function summaryFor(l) { return l === 'ar' ? arabicSummary() : (window.buildSummaries ? window.buildSummaries()[ST().summaryStyle || 'balanced'] : ''); }

  function blocks() {
    var s = ST();
    return Ex.buildBlocks(s, {
      lang: lang(),
      fields: window.CV.FIELDS(),
      quant: window.CV.QUANT(),
      summaryFor: summaryFor
    });
  }
  function cvHTML() { return Ex.renderHTML(blocks(), lang()); }
  function cvTXT() { return Ex.renderTXT(blocks(), lang()); }
  window.buildCV = cvHTML;

  /* ---------------- values that are still in the other script ---------------- */
  var AR = /[\u0600-\u06FF]/;
  function scriptIssues(l) {
    var s = ST(), out = [];
    function check(path, label, value) {
      var v = String(value || '').trim();
      if (!v) return;
      if (/^[\w.+-]+@[\w.-]+\.\w+$/.test(v) || /^[\d+\s()-]{8,}$/.test(v) || /^(https?:|www\.)/i.test(v) || /\.(com|net|org|io)\b/i.test(v)) return;
      if (l === 'en' && AR.test(v)) out.push({ path: path, label: label, value: v });
      if (l === 'ar' && !AR.test(v) && v.split(/\s+/).length >= 3) out.push({ path: path, label: label, value: v });
    }
    check('contact.name', 'الاسم', s.contact.name);
    check('contact.city', 'المدينة', s.contact.city);
    check('summary', 'النبذة', s.summaryText || summaryFor(l));
    check('edu.major', 'التخصص', s.edu.major);
    check('edu.faculty', 'الكلية', s.edu.faculty);
    check('edu.uniOther', 'الجامعة', s.edu.uni === '__other' ? s.edu.uniOther : '');
    (s.exps || []).forEach(function (x, i) {
      check('exps.' + i + '.role', 'المسمى (خبرة ' + (i + 1) + ')', x.role);
      check('exps.' + i + '.org', 'الجهة (خبرة ' + (i + 1) + ')', x.org);
      check('exps.' + i + '.free', 'نقاط (خبرة ' + (i + 1) + ')', x.free);
    });
    (s.projs || []).forEach(function (p, i) {
      check('projs.' + i + '.name', 'المشروع ' + (i + 1), p.name);
      check('projs.' + i + '.free', 'نقاط (مشروع ' + (i + 1) + ')', p.free);
    });
    (s.certs || []).forEach(function (c, i) {
      check('certs.' + i + '.name', 'شهادة ' + (i + 1), c.name);
      check('certs.' + i + '.issuer', 'جهة الشهادة ' + (i + 1), c.issuer);
    });
    return out;
  }

  /* ---------------- result screen ---------------- */
  var lastReview = null;

  function renderResult() {
    var s = ST();
    var l = lang();
    var html = cvHTML();
    var txt = cvTXT();
    var rev = Rv.review(s, { lang: l, cvText: txt });
    lastReview = rev;
    var r = document.getElementById('result');
    var verdict = rev.pct >= 85 ? 'جاهز — ناقص تفاصيل صغيرة' : rev.pct >= 70 ? 'قوي — فيه كام حاجة ترفعه' : rev.pct >= 55 ? 'مقبول — محتاج شغل على الأساسيات' : 'لسه ضعيف — ابدأ بالحاجات اللي تحت';
    var color = rev.pct >= 70 ? 'var(--brand2)' : 'var(--gold)';
    var circ = 2 * Math.PI * 80;
    var issues = scriptIssues(l);
    var langName = l === 'ar' ? 'عربي' : 'إنجليزي';

    var parts = [];
    parts.push('<div class="card score-wrap">' +
      '<div class="step-title">تقييم الـCV — زي ما الـHR بيقراه</div>' +
      '<div class="gauge"><svg width="150" height="150" viewBox="0 0 190 190">' +
      '<circle cx="95" cy="95" r="80" fill="none" stroke="#101c38" stroke-width="13"/>' +
      '<circle cx="95" cy="95" r="80" fill="none" stroke="' + color + '" stroke-width="13" stroke-linecap="round" stroke-dasharray="' + circ + '" stroke-dashoffset="' + (circ * (1 - rev.pct / 100)) + '"/>' +
      '</svg><div class="num"><div class="rng" style="color:' + color + '">' + rev.lo + '–' + rev.hi + '</div><div class="of">من 100 · تقدير</div></div></div>' +
      '<div class="score-verdict">' + verdict + '</div>' +
      '<div class="cv-dim" style="font-size:12px;margin-top:8px">الـCV ده ' + rev.words + ' كلمة · ' + rev.bulletCount + ' نقطة إنجاز · نسخة ' + langName + '</div>' +
      (rev.jd.has ? '<div class="cv-dim" style="font-size:12px;margin-top:6px">تطابق مع إعلان الوظيفة: <b style="color:' + color + '">' + rev.jd.pct + '%</b> (' + rev.jd.matched.length + ' من ' + rev.jd.terms + ' كلمة)</div>' : '') +
      '<div class="cv-dim" style="font-size:11.5px;margin-top:10px">ده تقدير مبني على قواعد مكتوبة (مش سكور رسمي من أي شركة توظيف) — بيقيس اللي بيقدر يتقاس: بيانات التواصل، الأرقام، الكلام العام، الطول، وتطابق كلمات الإعلان.</div>' +
      '</div>');

    if (rev.strengths.length) {
      parts.push('<div class="card"><div class="step-title" style="font-size:16px">اللي شغال كويس</div>' +
        '<div class="cv-chips" style="margin-top:8px">' +
        rev.strengths.map(function (x) { return '<span class="cv-chip-ok">✓ ' + Ex.esc(x) + '</span>'; }).join('') + '</div></div>');
    }

    if (rev.missing.length) {
      parts.push('<div class="card"><div class="step-title" style="font-size:17px">إيه اللي ناقص (بالأهم)</div>' +
        rev.missing.slice(0, 6).map(function (m) {
          return '<div class="fix"><i class="fa-solid fa-arrow-up"></i><span style="flex:1">' + Ex.esc(m.fix) + '</span>' +
            (m.step !== undefined && m.step >= 0 ? '<button class="chip" onclick="gotoStep(' + m.step + ')">عدّل</button>' : '') + '</div>';
        }).join('') + '</div>');
    }

    if (rev.generic.length) {
      parts.push('<div class="card"><div class="step-title" style="font-size:17px">كلام عام محدش بيقف عنده</div>' +
        rev.generic.slice(0, 8).map(function (g) {
          return '<div class="fix fix-warn"><i class="fa-solid fa-quote-left"></i><span style="flex:1"><b dir="auto">' + Ex.esc(g.text) + '</b><br><small>' + Ex.esc(g.why) + ' · ' + Ex.esc(g.where) + '</small></span></div>';
        }).join('') + '</div>');
    }

    if (rev.cut.length) {
      parts.push('<div class="card"><div class="step-title" style="font-size:17px">سطور تشيلها</div>' +
        rev.cut.slice(0, 8).map(function (g) {
          return '<div class="fix fix-warn"><i class="fa-solid fa-scissors"></i><span style="flex:1"><b dir="auto">' + Ex.esc(g.text) + '</b><br><small>' + Ex.esc(g.why) + ' · ' + Ex.esc(g.where) + '</small></span></div>';
        }).join('') + '</div>');
    }

    if (rev.jd.has) {
      parts.push('<div class="card"><div class="step-title" style="font-size:17px">الفجوة مع إعلان الوظيفة</div>' +
        (rev.jd.missing.length
          ? '<div class="lbl" style="margin-top:0">كلمات الإعلان ومش في الـCV:</div><div>' + rev.jd.missing.slice(0, 24).map(function (w) { return '<span class="kw">' + Ex.esc(w) + '</span>'; }).join('') + '</div>'
          : '<p class="step-hint">كل كلمات الإعلان المهمة موجودة في الـCV.</p>') +
        (rev.jd.matched.length ? '<div class="lbl">موجودة عندك:</div><div>' + rev.jd.matched.slice(0, 20).map(function (w) { return '<span class="kw kw-ok">' + Ex.esc(w) + '</span>'; }).join('') + '</div>' : '') +
        '<p class="step-hint" style="margin-top:8px">ضيف الكلمات اللي بتعرفها فعلًا بس — الكلمة اللي مش عندك هتتكشف في المقابلة.</p>' +
        '<button class="addbtn" onclick="gotoStep(7)"><i class="fa-solid fa-pen"></i> عدّل إعلان الوظيفة</button></div>');
    }

    // language + export card
    parts.push('<div class="card"><div class="step-title" style="font-size:17px">نسخة ' + langName + ' — صدّرها</div>' +
      '<div class="cv-langbar">' +
      '<button class="chip ' + (l === 'en' ? 'on' : '') + '" onclick="CVApp.setLang(\'en\')">English</button>' +
      '<button class="chip ' + (l === 'ar' ? 'on' : '') + '" onclick="CVApp.setLang(\'ar\')">عربي</button>' +
      '<span class="cv-dim" style="font-size:11.5px">النسختين من نفس بياناتك — كل واحدة مكتوبة بلغتها، مش ترجمة آلية.</span>' +
      '</div>' +
      (issues.length ? '<div class="cv-issues"><div class="cv-note cv-note-warn">' + issues.length + ' حقل لسه باللغة التانية وهتطلع زي ما هي. لو عايز نسخة كلها ' + langName + '، اكتبها هنا (اختياري):</div>' +
        issues.slice(0, 8).map(function (it) {
          return '<label class="lbl">' + Ex.esc(it.label) + ' <span class="cv-dim">— عندك: ' + Ex.esc(it.value.slice(0, 60)) + '</span></label>' +
            '<input class="inp" data-altpath="' + it.path + '" value="' + Ex.esc((s.alt || {})[it.path] || '') + '" placeholder="' + (l === 'ar' ? 'اكتبها بالعربي' : 'Write it in English') + '">';
        }).join('') +
        '<button class="chip" onclick="CVApp.saveAlt()">احفظ اللي كتبته</button></div>' : '') +
      '<div class="cv-export">' +
      '<button class="btn btn-gold" onclick="CVApp.printCV()"><i class="fa-solid fa-file-pdf"></i> PDF</button>' +
      '<button class="btn btn-ghost" onclick="CVApp.downloadDOCX()"><i class="fa-solid fa-file-word"></i> Word</button>' +
      '<button class="btn btn-ghost" onclick="CVApp.downloadTXT()"><i class="fa-solid fa-file-lines"></i> نص (ATS)</button>' +
      '</div>' +
      '<p class="step-hint">الـWord بيتفتح في Word وGoogle Docs ويتعدل عادي. النص العادي بيعدي على أنظمة الفرز اللي بتقرا نص بس.</p>' +
      '<button class="addbtn" style="margin-top:10px" onclick="goEdit()"><i class="fa-solid fa-pen"></i> عدّل أي حاجة</button>' +
      '<button class="addbtn" style="border-color:rgba(248,113,113,.4);color:var(--bad);background:rgba(248,113,113,.05)" onclick="resetAll()"><i class="fa-solid fa-rotate-left"></i> ابدأ CV جديد</button>' +
      '</div>');

    // the CV preview must be the last card: the print stylesheet prints only .cvholder inside it
    parts.push('<div class="card"><div class="step-title" style="font-size:17px"><i class="fa-solid fa-file-lines" style="color:var(--brand2)"></i> الـCV بتاعك</div>' +
      '<p class="step-hint">قالب عمود واحد، عناوين أقسام ستاندرد، من غير جداول ولا صور — أسهل شكل لأنظمة الفرز.</p>' +
      '<div class="cvholder">' + html + '</div></div>');

    document.getElementById('wizard').style.display = 'none';
    document.getElementById('stepnav').style.display = 'none';
    var heroEl = document.getElementById('hero');
    if (heroEl) heroEl.style.display = 'none';
    var imp = document.getElementById('cvImport');
    if (imp) imp.style.display = 'none';
    parts.push('<div class="result-editbar"><button class="btn btn-primary" onclick="goEdit()">' +
      '<i class="fa-solid fa-pen"></i> عدّل أي حاجة</button></div>');
    r.innerHTML = parts.join('');
    r.style.display = 'block';
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  window.finish = renderResult;
  window.goEdit = function () {
    var r = document.getElementById('result'), w = document.getElementById('wizard'), n = document.getElementById('stepnav');
    if (r) r.style.display = 'none';
    if (w) w.style.display = 'block';
    if (n) n.style.display = 'flex';
    var imp = document.getElementById('cvImport');
    if (imp) imp.style.display = 'none';
    try { window.CV.renderStep(); } catch (e) {}
    /* jump, do not glide: from far down the result page a smooth scroll looks
       like the page merely moved and nothing opened */
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  /* ---------------- exports ---------------- */
  function fileName(ext) {
    var name = (ST().contact.name || 'CV').trim().replace(/[\\/:*?"<>|]+/g, '').replace(/[^\x20-\x7E]+/g, '').replace(/\s+/g, '-').replace(/^-+|-+$/g, '');
    var l = lang() === 'ar' ? 'AR' : 'EN';
    return 'CV-' + (name || 'Sira') + '-' + l + '.' + ext;
  }
  var PRINT_CSS = [
    '@page{size:A4;margin:14mm 13mm}',
    '*{box-sizing:border-box}',
    'html,body{margin:0;padding:0;background:#fff}',
    'body{font-family:Arial,Helvetica,\'Segoe UI\',Tahoma,sans-serif;color:#111}',
    '#cvSheet{background:#fff;color:#111;direction:ltr;text-align:left;padding:0;font-size:10.5pt;line-height:1.45}',
    '#cvSheet.cv-ar{direction:rtl;text-align:right;font-family:\'Segoe UI\',Tahoma,Arial,sans-serif}',
    '#cvSheet h1{font-size:19pt;margin:0 0 2px;letter-spacing:.4px}',
    '#cvSheet .cv-contact{font-size:9.5pt;color:#333;margin-bottom:10px}',
    '#cvSheet a{color:inherit;text-decoration:none}',
    '#cvSheet h2{font-size:10.5pt;letter-spacing:1.2px;text-transform:uppercase;border-bottom:1.2px solid #222;padding-bottom:2px;margin:13px 0 6px;break-after:avoid}',
    '#cvSheet.cv-ar h2{letter-spacing:0}',
    '#cvSheet .cv-item{margin-bottom:9px;break-inside:avoid}',
    '#cvSheet .cv-row{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;break-after:avoid}',
    '#cvSheet .cv-bold{font-weight:700}',
    '#cvSheet .cv-it{font-style:italic;color:#333}',
    '#cvSheet ul{margin:4px 0 0;padding-inline-start:17px}',
    '#cvSheet li{margin-bottom:2.5px}',
    '#cvSheet p{margin:3px 0}',
    '#cvSheet .cv-extra{font-size:9.5pt;color:#333;margin-top:3px}',
    '#cvSheet,#cvSheet *{overflow-wrap:anywhere}'
  ].join('\n');

  function printDoc() {
    var l = lang();
    return '<!doctype html><html dir="' + (l === 'ar' ? 'rtl' : 'ltr') + '" lang="' + l + '"><head><meta charset="utf-8">' +
      '<title>' + Ex.esc((ST().contact.name || 'CV')) + '</title><style>' + PRINT_CSS + '</style></head><body>' +
      cvHTML() + '</body></html>';
  }

  function printCV() {
    var doc = printDoc();
    var w = null;
    try { w = window.open('', '_blank'); } catch (e) { w = null; }
    if (w && w.document) {
      w.document.open();
      w.document.write(doc);
      w.document.close();
      setTimeout(function () {
        try { w.focus(); w.print(); } catch (e) { window.print(); }
      }, 350);
      return;
    }
    var holder = document.querySelector('#result .cvholder');
    if (holder) holder.innerHTML = cvHTML();
    setTimeout(function () { window.print(); }, 60);
  }
  function downloadDOCX() {
    try {
      var bytes = Ex.renderDOCX(blocks(), lang());
      Ex.download(bytes, fileName('docx'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      toast('نزّل ملف Word — افتحه وعدّل براحتك');
    } catch (e) { toast('معرفناش نطلع ملف Word. جرّب PDF أو النص.'); }
  }
  function downloadTXT() {
    try {
      Ex.download(cvTXT(), fileName('txt'), 'text/plain;charset=utf-8');
      toast('نزّل النص العادي');
    } catch (e) { toast('معرفناش ننزّل النص.'); }
  }
  function toast(m) { try { window.CV.toast(m); } catch (e) {} }

  function saveAlt() {
    var s = ST();
    s.alt = s.alt || {};
    document.querySelectorAll('[data-altpath]').forEach(function (el) {
      var v = el.value.trim();
      if (v) s.alt[el.dataset.altpath] = v; else delete s.alt[el.dataset.altpath];
    });
    save();
    toast('حفظنا النسخة التانية');
    renderResult();
  }

  /* ---------------- guided interview ---------------- */
  var QUESTIONS = [
    { key: 'contact', q: 'اسمك وإيميلك وموبايلك؟', hint: 'مثال: أحمد وائل عثمان · ahmed@example.com · 01012345678', ph: 'اكتبهم في سطر واحد' },
    { key: 'status', q: 'إنت في أنهي مرحلة دلوقتي؟', hint: 'دوسة واحدة — ده اللي بيحدد افتتاحية النبذة والسكور.', chips: true },
    { key: 'edu', q: 'جامعتك وتخصصك وسنة التخرج؟', hint: 'مثال: أكاديمية السادات، نظم معلومات إدارية، 2023 إلى 2027', ph: 'اكتب جامعتك وتخصصك' },
    { key: 'exp', q: 'آخر خبرة أو تدريب عملته؟', hint: 'اكتب المسمى والجهة والمدة، وبعدهم اللي عملته — كل حاجة في سطر. سيبها فاضية لو مفيش.', ph: 'مثال: متدرب تحليل بيانات في بنك مصر، يوليو 2025 إلى سبتمبر 2025، بنيت لوحات معلومات وقللت وقت التقرير 30%' },
    { key: 'proj', q: 'مشروع واحد تفتخر بيه؟', hint: 'اسم المشروع وإيه اللي عمله — ولو ليه لينك حطه.', ph: 'مثال: منصة سامز كومباس، تطبيق بيرشد الطلاب للتخصص، استخدمه 500 طالب' },
    { key: 'skills', q: 'مهاراتك إيه؟', hint: 'اكتبهم ورا بعض بفواصل — أدوات وبرامج ومهارات شخصية.', ph: 'مثال: Excel، Power BI، SQL، Python، تحليل البيانات' },
    { key: 'certs', q: 'عندك شهادات أو دورات؟', hint: 'اسم الشهادة والجهة والسنة.', ph: 'مثال: Google Data Analytics من كورسيرا 2025' },
    { key: 'job', q: 'بتستهدف وظيفة إيه؟ ولو معاك إعلان الوظيفة، الزقه كله هنا.', hint: 'أول سطر: اسم الوظيفة. الباقي: نص الإعلان — منه بنطلع الكلمات اللي ناقصة عندك.', ph: 'مثال: Junior Data Analyst\nثم نص الإعلان…' },
    { key: 'more', q: 'حاجة تانية تحب تظهر؟ لغات، أنشطة، لينك؟', hint: 'مثال: العربية والإنجليزية، عضو GDG، github.com/username', ph: 'اختياري' }
  ];
  var interviewIdx = 0;
  var interviewAnswers = {};

  function startInterview() {
    interviewIdx = 0; interviewAnswers = {};
    document.getElementById('hero').style.display = 'none';
    document.getElementById('wizard').style.display = 'none';
    var imp = document.getElementById('cvImport');
    if (imp) imp.style.display = 'none';
    document.getElementById('stepnav').style.display = 'none';
    var r = document.getElementById('result');
    r.style.display = 'block';
    renderQuestion();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function statusOptions() {
    try { if (typeof STATUS_OPTS !== 'undefined' && STATUS_OPTS.length) return STATUS_OPTS; } catch (e) {}
    return [{ v: 'student1', t: 'طالب سنة أولى أو تانية' }, { v: 'student3', t: 'طالب سنة تالتة أو رابعة' },
      { v: 'fresh', t: 'خريج جديد (لسه متخرج)' }, { v: 'internship', t: 'بدور على إنترنشيب' },
      { v: 'switch', t: 'بشتغل وعايز أحسن' }];
  }

  function renderQuestion() {
    var q = QUESTIONS[interviewIdx];
    var r = document.getElementById('result');
    var body;
    if (q.chips) {
      var cur = ST().status || '';
      body = '<div class="chips" id="ivChips">' + statusOptions().map(function (o) {
        return '<button type="button" class="chip' + (cur === o.v ? ' on' : '') + '" data-v="' + Ex.esc(o.v) + '" onclick="CVApp.pickStatus(\'' + Ex.esc(o.v) + '\')">' + Ex.esc(o.t) + '</button>';
      }).join('') + '</div>';
    } else {
      body = '<textarea class="inp" id="ivAns" rows="' + (q.key === 'job' ? 8 : 4) + '" placeholder="' + Ex.esc(q.ph) + '">' + Ex.esc(interviewAnswers[q.key] || '') + '</textarea>';
    }
    r.innerHTML = '<div class="card">' +
      '<div class="cv-dim" style="font-size:12px">سؤال ' + (interviewIdx + 1) + ' من ' + QUESTIONS.length + '</div>' +
      '<div class="step-title" style="font-size:19px;margin-top:6px">' + Ex.esc(q.q) + '</div>' +
      '<p class="step-hint">' + Ex.esc(q.hint) + '</p>' +
      body +
      '<div class="cv-actions iv-actions">' +
      (q.chips ? '' : '<button class="btn btn-primary" onclick="CVApp.answer()">' + (interviewIdx === QUESTIONS.length - 1 ? 'شوف الـCV' : 'التالي') + '</button>') +
      '<button class="btn btn-ghost" onclick="CVApp.skip()">تخطي</button>' +
      '<button class="btn btn-ghost" onclick="CVApp.exitInterview()">الفورم العادي</button>' +
      '</div></div>';
    var ta = document.getElementById('ivAns');
    if (ta) { ta.focus(); }
  }

  /* the status question is one tap on chips: it writes the same field the
     «وضعك الحالي» step writes, then moves on by itself */
  function pickStatus(v) {
    var s = ST();
    s.status = v;
    interviewAnswers.status = v;
    save();
    document.querySelectorAll('#ivChips .chip').forEach(function (c) { c.classList.toggle('on', c.dataset.v === v); });
    setTimeout(function () {
      if (interviewIdx < QUESTIONS.length - 1) { interviewIdx++; renderQuestion(); }
      else { save(); renderResult(); }
    }, 240);
  }

  function parseAnswer(key, text) {
    var s = ST();
    text = String(text || '').trim();
    if (!text) return;
    if (key === 'contact') {
      var p = Core.parseCV(text);
      if (p.contact.name && !s.contact.name) s.contact.name = p.contact.name;
      if (p.contact.email && !s.contact.email) s.contact.email = p.contact.email;
      if (p.contact.phone && !s.contact.phone) s.contact.phone = p.contact.phone;
      if (p.contact.city && !s.contact.city) s.contact.city = p.contact.city;
      if (p.contact.linkedin && !s.contact.linkedin) s.contact.linkedin = p.contact.linkedin;
      if (p.contact.github && !s.contact.github) s.contact.github = p.contact.github;
    } else if (key === 'edu') {
      var pe = Core.parseCV('التعليم\n' + text);
      if (pe.edu.uni && !s.edu.uni) { s.edu.uni = '__other'; s.edu.uniOther = pe.edu.uni; }
      if (pe.edu.major && !s.edu.major) s.edu.major = pe.edu.major;
      if (pe.edu.start && !s.edu.start) s.edu.start = (pe.edu.start.match(/\d{4}/) || [''])[0];
      if (pe.edu.end && !s.edu.end) s.edu.end = (pe.edu.end.match(/\d{4}/) || [''])[0];
      if (pe.edu.degree && (!s.edu.degree || s.edu.degree === 'BSc')) s.edu.degree = pe.edu.degree;
    } else if (key === 'exp') {
      var px = Core.parseCV('الخبرة العملية\n' + text);
      px.exps.forEach(function (x) {
        if (!x.title) return;
        s.exps.push({
          type: 'internship', field: 'data', role: x.title, org: x.org || '',
          start: x.start || '', end: x.end || '', duties: [], tools: x.tools || '',
          free: (x.bullets || []).join('\n'), qType: '', qN: '', qWhat: ''
        });
      });
    } else if (key === 'proj') {
      var pp = Core.parseCV('المشاريع\n' + text);
      pp.projs.forEach(function (x) {
        if (!x.title) return;
        s.projs.push({
          name: x.title, field: 'cs', duties: [], tools: x.tools || '',
          free: (x.bullets || []).join('\n'), link: x.link || '', year: (x.start || '').slice(0, 4),
          qType: '', qN: '', qWhat: ''
        });
      });
    } else if (key === 'skills') {
      var ps = Core.parseCV('المهارات\n' + text);
      ps.skills.forEach(function (sk) {
        var canon = Core.canonicalSkill(sk);
        if (canon && s.skills.indexOf(canon) < 0) s.skills.push(canon);
        else if (!canon) {
          var custom = String(s.customSkills || '').split(/[,،]/).map(function (x) { return x.trim(); }).filter(Boolean);
          if (custom.indexOf(sk) < 0) custom.push(sk);
          s.customSkills = custom.join(', ');
        }
      });
    } else if (key === 'certs') {
      var pc = Core.parseCV('الشهادات\n' + text);
      pc.certs.forEach(function (c) { s.certs.push({ name: c.name, issuer: c.issuer, date: c.date, source: 'manual' }); });
    } else if (key === 'job') {
      var lines = text.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
      if (lines.length && !s.job.title) s.job.title = lines[0].slice(0, 80);
      if (lines.length > 1) s.job.desc = lines.slice(1).join('\n');
    } else if (key === 'more') {
      var pm = Core.parseCV('اللغات\n' + text + '\n' + text);
      pm.langs.forEach(function (l) {
        if (!s.langs.some(function (x) { return x.lang === l.lang; })) s.langs.push({ lang: l.lang, level: l.level || 'Intermediate' });
      });
      var links = Core.findLinks(text);
      if (links.linkedin && !s.contact.linkedin) s.contact.linkedin = links.linkedin;
      if (links.github && !s.contact.github) s.contact.github = links.github;
      if (links.website && !s.contact.website) s.contact.website = links.website;
      var city = Core.findCity(text);
      if (city && !s.contact.city) s.contact.city = city;
    }
    save();
  }

  function answer() {
    var ta = document.getElementById('ivAns');
    var text = ta ? ta.value : '';
    interviewAnswers[QUESTIONS[interviewIdx].key] = text;
    parseAnswer(QUESTIONS[interviewIdx].key, text);
    if (interviewIdx < QUESTIONS.length - 1) { interviewIdx++; renderQuestion(); }
    else { save(); renderResult(); }
  }
  function skip() {
    if (interviewIdx < QUESTIONS.length - 1) { interviewIdx++; renderQuestion(); }
    else { save(); renderResult(); }
  }
  function exitInterview() {
    document.getElementById('result').style.display = 'none';
    document.getElementById('hero').style.display = 'block';
    document.getElementById('cvImport').style.display = 'block';
    window.CV.startWizard();
  }

  /* ---------------- wiring ---------------- */
  function boot() {
    if (window.CVImport) {
      window.CVImport.init({
        getState: ST,
        onApplied: function () {
          save();
          try { window.CV.startWizard(); } catch (e) {}
        }
      });
    }
    // keep the result screen in sync when the student edits and comes back
    var origNext = window.nextStep;
    window.nextStep = function () {
      if (window.CV.S.step >= window.CV.STEPS().length - 1) { renderResult(); return; }
      origNext();
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.CVApp = {
    setLang: setLang, saveAlt: saveAlt, printCV: printCV, printDoc: printDoc, downloadDOCX: downloadDOCX, downloadTXT: downloadTXT,
    startInterview: startInterview, answer: answer, skip: skip, exitInterview: exitInterview, pickStatus: pickStatus,
    renderResult: renderResult, blocks: blocks, cvHTML: cvHTML, cvTXT: cvTXT, scriptIssues: scriptIssues,
    arabicSummary: arabicSummary, summaryFor: summaryFor
  };
})();
