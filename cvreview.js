/* cvreview.js — recruiter-style pass on a finished CV + job-advert gap.
   Rule-based and honest about it: no invented facts, no claims about real ATS vendors. */
(function (global) {
  'use strict';

  var STOP = new Set(('a an the and for with you your are will this that from have has our their they them who can all any per etc job role work team skills experience years plus strong ability knowledge including other about into across within such well must new we looking requirements seeking candidate responsibilities nice ideal preferred bonus familiarity of to in on is be as at by or it its if so us do does not no off up out over more most than then too very just also may might would could should we our us you your they their he she his her its i me my').split(' '));

  var GENERIC = [
    [/\bhard[\s-]?work(er|ing)\b/i, 'كلمة عامة محدش بيقيسها'],
    [/\bteam[\s-]?player\b/i, 'كلمة عامة — اللي بيقرا عايز يشوف مثال'],
    [/\bresponsible for\b/i, '«مسؤول عن» وصف وظيفة مش إنجاز — اكتب عملت إيه ونتيجته'],
    [/\bworked on\b/i, '«اشتغلت على» مش إنجاز — قول عملت إيه بالتحديد'],
    [/\bhelped (with|to)\b/i, '«ساعدت في» بيقلل دورك — اكتب اللي عملته انت'],
    [/\bvarious (tasks|duties)\b/i, '«مهام متعددة» ملهاش معنى محدد'],
    [/\bduties included\b/i, 'سرد مهام مش إنجازات'],
    [/\bgood communication skills?\b/i, 'مهارة عامة من غير دليل'],
    [/\bability to work under pressure\b/i, 'جملة مستهلكة'],
    [/\bfast learner\b/i, 'جملة مستهلكة'],
    [/\bself[\s-]?motivated\b/i, 'جملة مستهلكة'],
    [/\bdetail[\s-]?oriented\b/i, 'جملة مستهلكة'],
    [/\bpassionate about\b/i, '«شغوف بـ» مش دليل'],
    [/\breferences available\b/i, 'مساحة ضايعة — تتشال'],
    [/\bمهام متعددة\b/, 'جملة عامة ملهاش معنى محدد'],
    [/\bتحت الضغط\b/, 'جملة مستهلكة'],
    [/\bسريع التعلم\b/, 'جملة مستهلكة'],
    [/\bمجتهد\b/, 'كلمة عامة محدش بيقيسها'],
    [/\bشخص مجتهد\b/, 'كلمة عامة محدش بيقيسها'],
    [/\bالعمل الجماعي\b/, 'مهارة عامة من غير دليل'],
    [/\bالمساهمة في\b/, '«المساهمة في» مش إنجاز — اكتب اللي عملته'],
    [/\bالمشاركة في\b/, '«المشاركة في» مش إنجاز'],
    [/\bمساعدة الفريق\b/, 'بيقلل دورك — اكتب اللي عملته انت'],
    [/\bأعمال متنوعة\b/, 'ملهاش معنى محدد'],
    [/\bمسؤول عن\b/, 'وصف وظيفة مش إنجاز']
  ];

  var VERBS = ('built|build|wrote|write|presented|launched|delivered|improved|developed|designed|created|managed|led|analyzed|analysed|conducted|assisted|implemented|reduced|increased|achieved|produced|prepared|handled|supported|coordinated|trained|organized|maintained|tested|deployed|automated|collaborated|contributed|participated|provided|performed|reviewed|reported|generated|established|initiated|supervised|monitored|researched|documented|translated|edited|taught|ran|made|grew|sold|owned|served|helped|completed|earned|won|published|architected|refactored|optimized|integrated|configured|validated|audited|forecast|modeled|visualized|cleaned|collected|gathered|scheduled|planned|tracked|processed|updated|compiled|summarized|drafted|promoted|boosted|cut|saved|drove|headed').split('|');
  var AR_VERBS = ['بنيت', 'كتبت', 'أطلقت', 'اطلقت', 'طورت', 'صممت', 'عملت', 'حللت', 'أدرت', 'ادرت', 'قمت', 'ساهمت', 'شاركت', 'نفذت', 'أنشأت', 'انشأت', 'راجعت', 'قدمت', 'نظمت', 'دربت', 'ساعدت', 'حسبت', 'أنجزت', 'انجزت', 'جهزت', 'درست', 'أجريت', 'اجريت', 'حسّنت', 'حسنت', 'قللت', 'زودت', 'أضفت', 'اضفت', 'استخدمت', 'تعاملت', 'حققت', 'سجلت', 'أدخلت', 'ادخلت', 'نسقت', 'تابعت', 'أشرفت', 'اشرفت', 'قدت', 'أعدت', 'اعدت', 'حررت', 'ترجمت', 'اختبرت', 'راقبت', 'وثقت', 'جمعت', 'نظفت'];

  function tokens(text) {
    return (String(text || '').toLowerCase().match(/\.net\b|c\+\+|c#|[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*/g) || []).filter(function (w) { return !STOP.has(w) && w.length > 1; });
  }
  function stem(w) {
    if (w.length <= 4) return w;
    if (/ies$/.test(w)) return w.slice(0, -3) + 'y';
    var s = w.replace(/(izations?|isations?|ations?|ing|ed|es|s)$/, '');
    if (s.length > 4) s = s.replace(/(ment|er)$/, '');
    return s;
  }
  function startsWithVerb(text) {
    var first = String(text || '').trim().split(/\s+/)[0] || '';
    var low = first.toLowerCase().replace(/[^a-z]/g, '');
    if (VERBS.indexOf(low) >= 0) return true;
    for (var i = 0; i < AR_VERBS.length; i++) if (String(text).trim().indexOf(AR_VERBS[i]) === 0) return true;
    return false;
  }
  function hasNumber(text) { return /\d/.test(String(text || '')); }

  function collectBullets(S) {
    var out = [];
    (S.exps || []).forEach(function (x, i) {
      String(x.free || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean).forEach(function (b) {
        out.push({ text: b, where: 'خبرة ' + (i + 1), kind: 'exp' });
      });
      if (x.qType && x.qN) out.push({ text: 'quant:' + x.qType, where: 'خبرة ' + (i + 1), kind: 'quant', quantified: true });
    });
    (S.projs || []).forEach(function (p, i) {
      String(p.free || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean).forEach(function (b) {
        out.push({ text: b, where: 'مشروع ' + (i + 1), kind: 'proj' });
      });
      if (p.qType && p.qN) out.push({ text: 'quant:' + p.qType, where: 'مشروع ' + (i + 1), kind: 'quant', quantified: true });
    });
    return out;
  }

  function review(S, opts) {
    opts = opts || {};
    var lang = opts.lang === 'ar' ? 'ar' : 'en';
    var bullets = collectBullets(S);
    var cvText = opts.cvText || '';
    var words = cvText.split(/\s+/).filter(Boolean).length;
    var checks = [];
    function add(pts, ok, label, fix, step) { checks.push({ pts: pts, ok: !!ok, label: label, fix: fix, step: step }); }

    var c = S.contact || {}, e = S.edu || {};
    add(10, c.name && c.email && String(c.phone).replace(/\D/g, '').length >= 8, 'بيانات التواصل كاملة', 'كمّل الاسم والإيميل والموبايل', 0);
    add(4, !!c.linkedin, 'لينك LinkedIn', 'ضيف لينك لينكدإن — بيتشاف في أغلب الوظائف', 0);
    add(8, (S.summaryText || '').trim().split(/\s+/).length >= 20, 'نبذة مهنية مكتوبة', 'اكتب نبذة ٣ سطور: انت مين + أقوى حاجة عملتها + بتدور على إيه', 8);
    add(10, !!(e.major && (e.uni || e.uniOther) && e.start && e.end), 'التعليم كامل', 'كمّل الجامعة والتخصص وسنة البداية والتخرج', 2);
    add(10, (S.exps || []).filter(function (x) { return x.role && x.org; }).length > 0 || (S.projs || []).length > 0, 'خبرة أو مشروع واحد على الأقل', 'ضيف خبرة أو مشروع — دي أهم حاجة في الـCV', 3);
    add(6, bullets.length >= 4, '٤ نقاط إنجاز على الأقل', 'خلي عندك ٤ نقاط على الأقل موزعة على خبراتك ومشاريعك', 3);
    var quantified = bullets.filter(function (b) { return b.quantified || hasNumber(b.text); }).length;
    add(6, quantified >= 1, 'رقم واحد على الأقل', 'ضيف رقم: نسبة، عدد عملاء، عدد مشاريع، وقت وفّرته', 3);
    var skills = (S.skills || []).length;
    add(8, skills >= 6, '٦ مهارات على الأقل', 'وصّل مهاراتك لـ ٦ على الأقل عشان الفرز يلاقي كلامه', 5);
    add(2, skills >= 10, '١٠ مهارات أو أكتر', '', 5);
    add(6, (S.certs || []).filter(function (x) { return x.name; }).length > 0, 'شهادة واحدة على الأقل', 'ضيف شهادة — وارفعها والموقع يقراها لوحده', 6);
    add(4, (S.langs || []).some(function (l) { return l.lang === 'English'; }), 'الإنجليزية مكتوبة', 'ضيف الإنجليزية ومستواها', 5);
    add(6, words >= 150 && words <= 750, 'طول مناسب للـCV', words < 150 ? 'الـCV قصير — ضيف تفاصيل في النقاط' : 'الـCV طويل — اختصر للنقاط اللي ليها نتيجة', 3);

    // generic filler
    var generic = [];
    bullets.forEach(function (b) {
      if (b.kind === 'quant') return;
      for (var i = 0; i < GENERIC.length; i++) {
        if (GENERIC[i][0].test(b.text)) { generic.push({ text: b.text, why: GENERIC[i][1], where: b.where }); break; }
      }
    });
    add(8, generic.length === 0, 'مفيش كلام عام', 'شيل الجمل العامة واستبدلها بحاجة عملتها فعلًا', 3);

    // lines to cut
    var cut = [];
    var seen = {};
    bullets.forEach(function (b) {
      if (b.kind === 'quant') return;
      var key = b.text.toLowerCase().replace(/\s+/g, ' ').trim();
      if (seen[key]) cut.push({ text: b.text, why: 'مكررة — السطر التاني بيتشال', where: b.where });
      seen[key] = 1;
      if (b.text.length > 220) cut.push({ text: b.text.slice(0, 80) + '…', why: 'سطر طويل أوي — قسّمه أو اختصره', where: b.where });
      if (!startsWithVerb(b.text) && b.text.split(/\s+/).length > 3 && !hasNumber(b.text)) {
        cut.push({ text: b.text, why: 'مش بيبدأ بفعل ومفيهوش رقم — ضعيف', where: b.where });
      }
    });
    add(4, cut.length === 0, 'مفيش سطور ضعيفة', 'راجع السطور اللي تحت', 3);

    // job advert match
    var jd = { has: false, pct: 0, matched: [], missing: [], terms: 0 };
    var jdText = (S.job && S.job.desc) || '';
    if (jdText.trim().length > 40) {
      jd.has = true;
      var jdTerms = [], seenT = {};
      tokens(jdText).forEach(function (w) {
        var st = stem(w);
        if (!seenT[st]) { seenT[st] = 1; jdTerms.push(w); }
      });
      jdTerms = jdTerms.slice(0, 60);
      var cvStems = new Set(tokens(cvText).map(stem));
      var cvStemsFull = new Set(tokens(cvText + ' ' + (S.job.title || '')).map(stem));
      jd.terms = jdTerms.length;
      jdTerms.forEach(function (w) {
        if (cvStemsFull.has(stem(w))) jd.matched.push(w); else jd.missing.push(w);
      });
      jd.pct = jdTerms.length ? Math.round(jd.matched.length / jdTerms.length * 100) : 0;
      checks.push({ pts: 24, ok: jd.pct >= 60, label: 'تطابق مع إعلان الوظيفة', fix: 'ضيف الكلمات اللي في الإعلان ومش في الـCV (لو بتعرفها فعلًا)', step: 7, partial: jd.pct / 100 });
    }

    var got = 0, max = 0;
    checks.forEach(function (ch) {
      max += ch.pts;
      got += ch.partial !== undefined ? ch.pts * ch.partial : (ch.ok ? ch.pts : 0);
    });
    var pct = max ? Math.round(got / max * 100) : 0;

    var missing = checks.filter(function (ch) { return !ch.ok && ch.fix; })
      .sort(function (a, b) { return b.pts - a.pts; })
      .map(function (ch) { return { label: ch.label, fix: ch.fix, step: ch.step, pts: ch.pts }; });

    var strengths = checks.filter(function (ch) { return ch.ok && ch.pts >= 6; }).map(function (ch) { return ch.label; });

    return {
      pct: pct, lo: Math.max(0, pct - 4), hi: Math.min(100, pct + 3),
      checks: checks, strengths: strengths, missing: missing,
      generic: generic, cut: cut, jd: jd, words: words, bulletCount: bullets.length
    };
  }

  global.CVReview = { review: review, tokens: tokens, stem: stem, startsWithVerb: startsWithVerb, GENERIC: GENERIC };
})(typeof window !== 'undefined' ? window : globalThis);
