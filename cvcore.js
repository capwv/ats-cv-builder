/* cvcore.js — CV text extraction helpers + parser (no DOM, runs in browser and node)
   Exposes global CVCore. Used by cvimport.js (browser) and tests (node). */
(function (global) {
  'use strict';

  var AR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
  var AR_STRONG = /[\u0621-\u064A\u0660-\u0669\u066E-\u06D3\u06FA-\u06FF]/;

  function isArabic(s) { return AR_RE.test(String(s || '')); }

  /* ---------- normalisation ---------- */

  function toBaseArabic(s) {
    // NFKC turns Arabic presentation forms (FE70..FEFF, FB50..FDFF) into base letters.
    try { return s.normalize('NFKC'); } catch (e) { return s; }
  }

  function normText(s) {
    s = toBaseArabic(String(s || ''));
    s = s.replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '');
    s = s.replace(/[\u0640]/g, '');                       // tatweel
    s = s.replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); });
    s = s.replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); });
    s = s.replace(/[\uFB01]/g, 'fi').replace(/[\uFB02]/g, 'fl');
    s = s.replace(/\r\n?/g, '\n');
    s = s.replace(/[ \t\u00A0\u2000-\u200A]+/g, ' ');
    s = s.replace(/[•▪◦●‣∙·]/g, '•');
    s = s.replace(/^[ \t]*[-–—*·][ \t]*(?=\S)/gm, '• ');
    s = s.replace(/^[ \t]*[«©●○▪]\s+(?=\S)/gm, '• ');
    return s;
  }

  function cleanValue(s) {
    return String(s || '')
      .replace(/^[\s•\-–—:|,;]+/, '')
      .replace(/[\s•\-–—:|,;]+$/, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  /* ---------- visual -> logical Arabic ----------
     PDF producers emit Arabic in visual order (left-to-right glyph order).
     Split into direction runs, then put the runs back in logical order:
     run order reversed, RTL runs reversed inside, LTR runs kept. */
  function classify(ch) {
    if (/[\u0621-\u064A\u066E-\u06D3\u06FA-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(ch)) return 'R';
    if (/[\u060C\u061B\u061F\u066A-\u066D\u06D4]/.test(ch)) return 'R';   // Arabic punctuation travels with the RTL text
    if (/[A-Za-z\u00C0-\u024F]/.test(ch)) return 'L';
    if (/[0-9\u0660-\u0669\u06F0-\u06F9]/.test(ch)) return 'D';
    return 'N';
  }

  function visualToLogical(v, baseRtl) {
    if (!v) return '';
    if (!isArabic(v)) return v;
    var chars = Array.from(v), classes = chars.map(classify);
    var rtl = baseRtl === undefined ? true : baseRtl;

    // group into maximal same-class runs
    var runs = [], i = 0;
    while (i < chars.length) {
      var c = classes[i], j = i;
      while (j < chars.length && classes[j] === c) j++;
      runs.push({ cls: c, text: chars.slice(i, j).join('') });
      i = j;
    }
    // neutrals inside a run of one direction belong to that run (spaces inside "Power BI", around commas)
    for (var k = 0; k < runs.length; k++) {
      if (runs[k].cls !== 'N') continue;
      var pv = k > 0 ? runs[k - 1].cls : null, nx = k < runs.length - 1 ? runs[k + 1].cls : null;
      if (pv === nx && (pv === 'L' || pv === 'R')) runs[k].cls = pv;
    }
    // merge adjacent runs of the same class (neutrals/digits stay their own runs so they are never reversed inside)
    var merged = [];
    for (var m = 0; m < runs.length; m++) {
      var last = merged[merged.length - 1];
      if (last && last.cls === runs[m].cls) last.text += runs[m].text;
      else merged.push({ cls: runs[m].cls, text: runs[m].text });
    }
    if (!rtl) {
      return merged.map(function (r) { return r.cls === 'R' ? Array.from(r.text).reverse().join('') : r.text; }).join('');
    }
    var out = [];
    for (var n = merged.length - 1; n >= 0; n--) {
      var r = merged[n];
      out.push(r.cls === 'R' ? Array.from(r.text).reverse().join('') : r.text);
    }
    return out.join('');
  }

  var PRESENTATION_RE = /[\uFB50-\uFDFF\uFE70-\uFEFF]/;
  // PDF text items arrive either as shaped presentation forms in visual order, or as base
  // letters in logical order (producers mix both inside one line). Make every item visual order.
  function itemToVisual(s) {
    var raw = String(s || '');
    var base = toBaseArabic(raw);
    if (PRESENTATION_RE.test(raw)) return base;              // shaped glyphs: already visual order
    if (!isArabic(raw)) return base;                          // latin/digits: same either way
    if (/[A-Za-z]/.test(raw)) return base;                    // mixed item: leave alone
    var chars = Array.from(base);
    if (chars.length < 2) return base;
    return chars.reverse().join('');
  }

  var MIRROR = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<' };
  function unmirror(s) {
    return s.replace(/[()\[\]{}<>]/g, function (c) { return MIRROR[c] || c; });
  }

  /* ---------- positioned items -> lines ---------- */
  // items: [{str, x, y, w, h}]. Returns array of {text, y, x, size}
  function itemsToLines(items, opts) {
    opts = opts || {};
    var list = (items || []).filter(function (it) { return it && typeof it.str === 'string' && it.str.length; });
    if (!list.length) return [];
    var heights = list.map(function (i) { return i.h || 10; }).sort(function (a, b) { return a - b; });
    var medH = heights[Math.floor(heights.length / 2)] || 10;
    var tol = Math.max(2, medH * 0.6);

    var sorted = list.slice().sort(function (a, b) { return (b.y - a.y) || (a.x - b.x); });
    var rows = [], cur = null;
    for (var i = 0; i < sorted.length; i++) {
      var it = sorted[i];
      if (cur && Math.abs(cur.y - it.y) <= tol) cur.items.push(it);
      else { cur = { y: it.y, items: [it] }; rows.push(cur); }
    }
    var lines = [];
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r];
      row.items.sort(function (a, b) { return a.x - b.x; });
      var text = '', prev = null, hasSpaceItems = false;
      for (var k = 0; k < row.items.length; k++) {
        var item = row.items[k];
        var s = itemToVisual(item.str);
        if (!s.trim()) { hasSpaceItems = true; text += ' '; prev = item; continue; }
        if (prev && !hasSpaceItems) {
          var gap = item.x - (prev.x + (prev.w || 0));
          if (gap > medH * 0.18 && !/\s$/.test(text) && !/^\s/.test(s)) text += ' ';
        }
        text += s;
        prev = item;
      }
      text = text.replace(/\s+/g, ' ').trim();
      if (!text) continue;
      if (!hasSpaceItems) text = rebuildSpaces(row.items, medH);
      var lineText = isArabic(text) ? visualToLogical(unmirror(text)) : text;
      lines.push({ text: lineText, y: row.y, x: row.items[0].x, size: row.items[0].h || medH });
    }
    return lines;
  }

  function rebuildSpaces(items, medH) {
    var text = '', prev = null;
    for (var i = 0; i < items.length; i++) {
      var it = items[i], s = itemToVisual(it.str);
      if (!s.trim()) { if (text && !/\s$/.test(text)) text += ' '; prev = it; continue; }
      if (prev) {
        var gap = it.x - (prev.x + (prev.w || 0));
        if (gap > medH * 0.16 && !/\s$/.test(text) && !/^\s/.test(s)) text += ' ';
      }
      text += s; prev = it;
    }
    return text.replace(/\s+/g, ' ').trim();
  }
  /* ---------- column detection ---------- */
  function splitColumns(items) {
    if (!items || items.length < 30) return [items || []];
    var minX = Infinity, maxX = -Infinity;
    items.forEach(function (i) { minX = Math.min(minX, i.x); maxX = Math.max(maxX, i.x + (i.w || 0)); });
    if (!isFinite(minX) || maxX - minX < 100) return [items];
    var bins = 240, occ = new Array(bins).fill(0);
    items.forEach(function (i) {
      var a = Math.floor((i.x - minX) / (maxX - minX) * bins);
      var b = Math.floor((i.x + (i.w || 0) - minX) / (maxX - minX) * bins);
      for (var k = Math.max(0, a); k <= Math.min(bins - 1, b); k++) occ[k]++;
    });
    var best = null, run = 0, start = 0;
    for (var k = 0; k < bins; k++) {
      if (occ[k] === 0) { if (run === 0) start = k; run++; }
      else {
        if (run > 0 && start > 8 && start + run < bins - 8 && (!best || run > best.run)) best = { start: start, run: run };
        run = 0;
      }
    }
    if (run > 0 && start > 8 && start + run < bins - 8 && (!best || run > best.run)) best = { start: start, run: run };
    if (!best || best.run < 4) return [items];
    var cut = minX + (best.start + best.run / 2) / bins * (maxX - minX);
    var L = items.filter(function (i) { return i.x < cut; });
    var R = items.filter(function (i) { return i.x >= cut; });
    if (L.length < 20 || R.length < 20) return [items];
    return [L, R];
  }

  // pdf.js textContent items -> page lines (handles columns and RTL)
  function pdfItemsToLines(items) {
    var flat = [];
    (items || []).forEach(function (it) {
      if (!it || typeof it.str !== 'string') return;
      var tr = it.transform || [1, 0, 0, 1, 0, 0];
      var size = Math.abs(tr[3]) || Math.abs(it.height) || 10;
      flat.push({ str: it.str, x: tr[4], y: tr[5], w: it.width || 0, h: size });
    });
    var cols = splitColumns(flat);
    var lines = [];
    for (var c = 0; c < cols.length; c++) {
      var colLines = itemsToLines(cols[c]);
      for (var i = 0; i < colLines.length; i++) lines.push(colLines[i]);
    }
    return lines;
  }

  /* ---------- section headings ---------- */
  var SECTION_DEFS = [
    { key: 'summary', en: ['professional summary', 'summary', 'profile', 'career objective', 'objective', 'about me', 'about', 'personal statement', 'executive summary', 'overview'],
      ar: ['الملخص المهني', 'ملخص مهني', 'نبذة', 'نبذة عني', 'الملف الشخصي', 'الهدف الوظيفي', 'الهدف المهني', 'ملخص', 'عن نفسي', 'تعريف'] },
    { key: 'education', en: ['education', 'academic background', 'education and training', 'academics', 'educational background', 'qualifications', 'academic qualifications'],
      ar: ['التعليم', 'المؤهل العلمي', 'المؤهلات العلمية', 'التحصيل الدراسي', 'الدراسة', 'التعليم والخبرات', 'المؤهل'] },
    { key: 'experience', en: ['experience', 'work experience', 'professional experience', 'employment history', 'employment', 'work history', 'career history', 'relevant experience'],
      ar: ['الخبرة العملية', 'الخبرات العملية', 'الخبرة', 'الخبرات', 'الخبرة المهنية', 'الخبرات المهنية', 'خبرة العمل', 'الوظائف السابقة'] },
    { key: 'projects', en: ['projects', 'personal projects', 'key projects', 'selected projects', 'academic projects'],
      ar: ['المشاريع', 'مشاريع', 'المشروعات', 'مشاريع شخصية', 'مشاريع أكاديمية', 'أعمال'] },
    { key: 'skills', en: ['skills', 'technical skills', 'core skills', 'key skills', 'skills and interests', 'competencies', 'core competencies', 'professional skills'],
      ar: ['المهارات', 'مهارات', 'المهارات التقنية', 'المهارات الشخصية', 'الكفاءات', 'القدرات'] },
    { key: 'certs', en: ['certifications', 'certificates', 'courses', 'training', 'licenses', 'certifications and courses', 'training and courses', 'professional development'],
      ar: ['الشهادات', 'شهادات', 'الدورات', 'الدورات التدريبية', 'الشهادات والدورات', 'التدريب', 'شهادات معتمدة'] },
    { key: 'languages', en: ['languages', 'language skills', 'languages spoken'],
      ar: ['اللغات', 'اللغات المتحدثة', 'مستوى اللغات'] },
    { key: 'activities', en: ['activities', 'extracurricular activities', 'volunteering', 'volunteer experience', 'leadership', 'memberships', 'interests', 'hobbies', 'awards', 'achievements'],
      ar: ['الأنشطة', 'الأنشطة الطلابية', 'التطوع', 'العمل التطوعي', 'الاهتمامات', 'الهوايات', 'الجوائز', 'الإنجازات', 'العضويات'] },
    { key: 'contact', en: ['contact', 'contact information', 'personal details', 'personal information', 'details'],
      ar: ['البيانات الشخصية', 'معلومات الاتصال', 'بيانات الاتصال', 'بيانات شخصية'] },
    { key: 'references', en: ['references', 'referees'], ar: ['المراجع', 'التوصيات'] }
  ];

  function headingKey(line) {
    var t = cleanValue(line).toLowerCase().replace(/[:：.]+$/, '').trim();
    if (!t || t.length > 42) return null;
    var words = t.split(/\s+/).length;
    if (words > 5) return null;
    for (var i = 0; i < SECTION_DEFS.length; i++) {
      var d = SECTION_DEFS[i];
      for (var j = 0; j < d.en.length; j++) if (t === d.en[j]) return d.key;
      for (var k = 0; k < d.ar.length; k++) if (t === d.ar[k]) return d.key;
    }
    return null;
  }

  /* ---------- dictionaries ---------- */
  var MONTHS = {
    jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
    jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
    'يناير': 1, 'فبراير': 2, 'مارس': 3, 'أبريل': 4, 'ابريل': 4, 'مايو': 5, 'يونيو': 6, 'يونيه': 6,
    'يوليو': 7, 'يوليه': 7, 'أغسطس': 8, 'اغسطس': 8, 'سبتمبر': 9, 'أكتوبر': 10, 'اكتوبر': 10,
    'نوفمبر': 11, 'ديسمبر': 12
  };
  var MONTH_SHORT = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  var CITIES = [
    ['cairo', 'القاهرة'], ['giza', 'الجيزة'], ['alexandria', 'الإسكندرية'], ['assiut', 'أسيوط'], ['aswan', 'أسوان'],
    ['luxor', 'الأقصر'], ['mansoura', 'المنصورة'], ['tanta', 'طنطا'], ['zagazig', 'الزقازيق'], ['ismailia', 'الإسماعيلية'],
    ['port said', 'بورسعيد'], ['suez', 'السويس'], ['fayoum', 'الفيوم'], ['beni suef', 'بني سويف'], ['minya', 'المنيا'],
    ['sohag', 'سوهاج'], ['qena', 'قنا'], ['damietta', 'دمياط'], ['kafr el sheikh', 'كفر الشيخ'], ['shibin el kom', 'شبين الكوم'],
    ['hurghada', 'الغردقة'], ['sharm el sheikh', 'شرم الشيخ'], ['new cairo', 'القاهرة الجديدة'], ['6th of october', 'السادس من أكتوبر'],
    ['el mahalla', 'المحلة'], ['damanhour', 'دمنهور'], ['banha', 'بنها'], ['arish', 'العريش']
  ];

  var SKILL_MAP = [
    // [canonical english, arabic variants]
    ['Excel', ['excel', 'اكسل', 'إكسل', 'مايكروسوفت اكسل', 'اكسيل']],
    ['Power BI', ['power bi', 'powerbi', 'باور بي آي', 'باور بي']],
    ['SQL', ['sql', 'sequel', 'إس كيو إل']],
    ['Python', ['python', 'بايثون']],
    ['Pandas', ['pandas', 'pandas library', 'بايثون بانداس']],
    ['Tableau', ['tableau', 'تابلو']],
    ['SPSS', ['spss']],
    ['Statistics', ['statistics', 'statistical analysis', 'إحصاء', 'الإحصاء', 'تحليل إحصائي', 'التحليل الإحصائي']],
    ['Data Analysis', ['data analysis', 'data analytics', 'analytical skills', 'تحليل البيانات', 'تحليل بيانات']],
    ['Data Visualization', ['data visualization', 'visualization', 'تصوير البيانات', 'تمثيل البيانات', 'عرض البيانات']],
    ['Data Modeling', ['data modeling', 'data modelling', 'نمذجة البيانات']],
    ['Microsoft Office', ['microsoft office', 'ms office', 'office', 'مايكروسوفت أوفيس', 'أوفيس']],
    ['Word', ['word', 'ms word', 'وورد']],
    ['PowerPoint', ['powerpoint', 'power point', 'بوربوينت']],
    ['Google Sheets', ['google sheets', 'جوجل شيتس']],
    ['HTML', ['html', 'html5']],
    ['CSS', ['css', 'css3']],
    ['JavaScript', ['javascript', 'java script', 'js', 'جافا سكريبت']],
    ['React', ['react', 'react.js', 'reactjs']],
    ['Node.js', ['node.js', 'nodejs', 'node']],
    ['PHP', ['php']],
    ['Java', ['java', 'جافا']],
    ['C++', ['c++']],
    ['C#', ['c#']],
    ['Git', ['git', 'github', 'git & github', 'جيت']],
    ['Flutter', ['flutter']],
    ['Figma', ['figma', 'فيجما']],
    ['Photoshop', ['photoshop', 'adobe photoshop', 'فوتوشوب']],
    ['Illustrator', ['illustrator', 'adobe illustrator', 'إليستريتور']],
    ['Canva', ['canva', 'كانفا']],
    ['UI/UX Design', ['ui/ux', 'ui ux', 'ui/ux design', 'ux design', 'ui design', 'تصميم واجهات', 'تجربة المستخدم']],
    ['Adobe Premiere', ['premiere', 'adobe premiere', 'بريمير']],
    ['Branding', ['branding', 'الهوية البصرية', 'هوية بصرية']],
    ['SEO', ['seo', 'search engine optimization', 'تحسين محركات البحث']],
    ['Google Ads', ['google ads', 'adwords', 'إعلانات جوجل']],
    ['Facebook Ads', ['facebook ads', 'meta ads', 'إعلانات فيسبوك']],
    ['Social Media Marketing', ['social media marketing', 'social media', 'التسويق عبر السوشيال ميديا', 'سوشيال ميديا', 'إدارة صفحات']],
    ['Content Writing', ['content writing', 'copywriting', 'content creation', 'كتابة المحتوى', 'كتابة محتوى']],
    ['Email Marketing', ['email marketing', 'التسويق بالبريد']],
    ['Market Research', ['market research', 'أبحاث السوق', 'بحوث السوق']],
    ['Project Management', ['project management', 'إدارة المشاريع']],
    ['CRM', ['crm', 'salesforce', 'إدارة علاقات العملاء']],
    ['Data Entry', ['data entry', 'إدخال البيانات']],
    ['Business Analysis', ['business analysis', 'تحليل الأعمال']],
    ['Presentation Skills', ['presentation skills', 'presentations', 'العرض والتقديم', 'مهارات العرض']],
    ['Communication', ['communication', 'communication skills', 'التواصل', 'مهارات التواصل']],
    ['Teamwork', ['teamwork', 'team work', 'العمل الجماعي', 'العمل ضمن فريق']],
    ['Leadership', ['leadership', 'القيادة']],
    ['Problem Solving', ['problem solving', 'حل المشكلات', 'حل المشاكل']],
    ['Time Management', ['time management', 'إدارة الوقت']],
    ['Adaptability', ['adaptability', 'المرونة', 'القدرة على التكيف']],
    ['Critical Thinking', ['critical thinking', 'التفكير النقدي']],
    ['Public Speaking', ['public speaking', 'التحدث أمام الجمهور']],
    ['English', ['english', 'الإنجليزية', 'الانجليزية', 'إنجليزي', 'انجليزي']],
    ['Arabic', ['arabic', 'العربية', 'عربي']],
    ['German', ['german', 'الألمانية', 'الالمانية', 'ألماني']],
    ['French', ['french', 'الفرنسية', 'فرنسي']]
  ];

  var SKILL_INDEX = (function () {
    var m = {};
    SKILL_MAP.forEach(function (row) {
      row[1].forEach(function (alias) { m[alias] = row[0]; });
    });
    return m;
  })();

  function canonicalSkill(raw) {
    var s = cleanValue(raw).toLowerCase().replace(/\s+/g, ' ');
    if (!s) return '';
    if (SKILL_INDEX[s]) return SKILL_INDEX[s];
    // allow trailing qualifiers: "excel (advanced)", "python - pandas"
    var head = s.split(/[\(\-–—:]/)[0].trim();
    if (SKILL_INDEX[head]) return SKILL_INDEX[head];
    // check alias contained as a whole phrase
    for (var i = 0; i < SKILL_MAP.length; i++) {
      for (var j = 0; j < SKILL_MAP[i][1].length; j++) {
        var a = SKILL_MAP[i][1][j];
        if (a.length > 2 && new RegExp('(^|[^a-z\\u0600-\\u06FF])' + a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-z\\u0600-\\u06FF])').test(s)) return SKILL_MAP[i][0];
      }
    }
    return '';
  }

  var LANG_LEVELS = {
    'native': 'Native', 'mother tongue': 'Native', 'اللغة الأم': 'Native', 'لغة أم': 'Native', 'الام': 'Native', 'الأم': 'Native',
    'fluent': 'Fluent', 'بطلاقة': 'Fluent', 'طليق': 'Fluent',
    'professional': 'Professional', 'professional working proficiency': 'Professional', 'جيد جدا': 'Professional', 'جيد جدًا': 'Professional', 'ممتاز': 'Professional',
    'intermediate': 'Intermediate', 'متوسط': 'Intermediate', 'جيد': 'Intermediate',
    'basic': 'Basic', 'أساسيات': 'Basic', 'مبتدئ': 'Basic', 'ضعيف': 'Basic'
  };

  var DEGREES = [
    ['BSc', ['bsc', 'b.sc', 'bachelor of science', 'bachelor', 'bs', 'بكالوريوس', 'بكالريوس', 'ليسانس']],
    ['BA', ['ba', 'b.a', 'bachelor of arts']],
    ['MSc', ['msc', 'm.sc', 'master of science', 'master', 'ماجستير']],
    ['MBA', ['mba']],
    ['PhD', ['phd', 'ph.d', 'doctorate', 'دكتوراه']],
    ['Diploma', ['diploma', 'دبلوم', 'دبلومة']],
    ['HighSchool', ['high school', 'secondary school', 'ثانوية عامة', 'الثانوية العامة']]
  ];

  function canonicalDegree(raw) {
    var s = String(raw || '').toLowerCase();
    for (var i = 0; i < DEGREES.length; i++) {
      for (var j = 0; j < DEGREES[i][1].length; j++) {
        var d = DEGREES[i][1][j];
        if (new RegExp('(^|[^a-z])' + d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-z])').test(s)) return DEGREES[i][0];
      }
    }
    return '';
  }

  /* ---------- field regexes ---------- */
  var EMAIL_RE = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/;
  var PHONE_RE = /(?:\+?\d{1,4}[\s\-().]*)?(?:\(?\d{1,4}\)?[\s\-.]*){2,5}\d{2,4}/g;
  var URL_RE = /(?:https?:\/\/)?(?:www\.)?[a-z0-9\-]+(?:\.[a-z0-9\-]+)*\.[a-z]{2,}(?:\/[^\s,;|]*)?/gi;

  function findEmail(text) {
    var m = String(text).match(EMAIL_RE);
    return m ? m[0].replace(/[.,;]+$/, '') : '';
  }

  function findPhones(text) {
    var out = [], seen = {};
    var re = /(?:\+?\d[\d\s\-().]{6,20}\d)/g, m;
    while ((m = re.exec(String(text)))) {
      var raw = m[0].trim();
      var digits = raw.replace(/\D/g, '');
      if (digits.length < 8 || digits.length > 15) continue;
      var norm = normalizePhone(raw);
      if (!norm || seen[norm]) continue;
      seen[norm] = 1; out.push(norm);
    }
    return out;
  }

  function normalizePhone(raw) {
    var d = String(raw).replace(/[^\d+]/g, '');
    var digits = d.replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 15) return '';
    if (/^01[0125]\d{8}$/.test(digits)) return digits;                       // Egyptian mobile
    if (/^201[0125]\d{8}$/.test(digits)) return '0' + digits.slice(2);       // +20 1x...
    if (/^00201[0125]\d{8}$/.test(digits)) return '0' + digits.slice(4);
    if (/^\d{8,9}$/.test(digits) && digits[0] === '0') return digits;        // landline
    if (d[0] === '+') return '+' + digits;
    return digits;
  }

  function findLinks(text) {
    var t = String(text), out = { linkedin: '', github: '', website: '' };
    var li = t.match(/(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/(?:in|pub)\/[A-Za-z0-9\-_%]+/i);
    if (li) out.linkedin = li[0].replace(/^https?:\/\//i, '').replace(/\/$/, '');
    var gh = t.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/[A-Za-z0-9\-_]+/i);
    if (gh) out.github = gh[0].replace(/^https?:\/\//i, '').replace(/\/$/, '');
    var site = t.match(/(?:https?:\/\/)?(?:www\.)?(?:behance\.net|dribbble\.com|medium\.com|notion\.site|vercel\.app|netlify\.app|github\.io)\/[^\s,;|)]+/i);
    if (site) out.website = site[0].replace(/^https?:\/\//i, '').replace(/\/$/, '');
    return out;
  }

  function findCity(text) {
    var t = String(text).toLowerCase();
    for (var i = 0; i < CITIES.length; i++) {
      if (t.indexOf(CITIES[i][0]) >= 0) return CITIES[i][0].replace(/\b\w/g, function (c) { return c.toUpperCase(); });
    }
    for (var k = 0; k < CITIES.length; k++) {
      if (String(text).indexOf(CITIES[k][1]) >= 0) return CITIES[k][1];
    }
    return '';
  }

  var MONTH_WORDS = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?|يناير|فبراير|مارس|أبريل|ابريل|مايو|يونيو|يونيه|يوليو|يوليه|أغسطس|اغسطس|سبتمبر|أكتوبر|اكتوبر|نوفمبر|ديسمبر';
  var RANGE_RE = new RegExp(
    '((?:' + MONTH_WORDS + ')?\\s*(?:19|20)\\d{2})\\s*(?:[-–—]|to|until|till|إلى|الى|حتى)\\s*((?:' + MONTH_WORDS + ')?\\s*(?:(?:19|20)\\d{2}|present|current|now|date|الآن|الان|حاليا|حاليًا|حتى الآن))',
    'i');
  var DATE_RANGE_RE = RANGE_RE;

  function monthFromToken(tok) {
    var m = String(tok).match(new RegExp(MONTH_WORDS, 'i'));
    return m ? m[0] : '';
  }

  function findYears(text) {
    var t = String(text || '');
    var m = t.match(RANGE_RE);
    if (m) {
      var sMon = monthFromToken(m[1]), eMon = monthFromToken(m[2]);
      var sYear = (m[1].match(/(?:19|20)\d{2}/) || [''])[0];
      var eYear = (m[2].match(/(?:19|20)\d{2}/) || [''])[0];
      var endVal = eYear ? ((eMon ? monthNum(eMon) + ' ' : '') + eYear) : 'Present';
      return { start: (sMon ? monthNum(sMon) + ' ' : '') + sYear, end: endVal };
    }
    var single = t.match(new RegExp('(?:(?:' + MONTH_WORDS + ')\\s*)?(?:19|20)\\d{2}', 'i'));
    if (single) {
      var mon = monthFromToken(single[0]);
      var yr = (single[0].match(/(?:19|20)\d{2}/) || [''])[0];
      return { start: (mon ? monthNum(mon) + ' ' : '') + yr, end: '' };
    }
    return { start: '', end: '' };
  }

  function stripDates(text) {
    return cleanValue(String(text)
      .replace(new RegExp(RANGE_RE.source, 'gi'), ' ')
      .replace(new RegExp('\\(?\\s*(?:(?:' + MONTH_WORDS + ')\\s*)?(?:19|20)\\d{2}\\s*\\)?', 'gi'), ' ')
      .replace(/\b(?:present|current|now)\b/gi, ' '));
  }

  function monthNum(name) {
    var k = String(name).toLowerCase().replace(/[.\s]/g, '');
    return MONTHS[k] ? MONTH_SHORT[MONTHS[k]] : '';
  }

  var GPA_RE = /\b(?:gpa|grade point average|التقدير|المعدل|معدل تراكمي)\b[^\d]{0,12}(\d(?:\.\d{1,2})?)\s*(?:\/\s*(\d(?:\.\d{1,2})?))?/i;

  /* ---------- main parser ---------- */
  function parseCV(rawText, opts) {
    opts = opts || {};
    var text = normText(rawText || '');
    var rawLines = text.split('\n').map(function (l) { return l.replace(/\s+$/, ''); });
    var lines = rawLines.filter(function (l) { return l.trim(); });

    var result = {
      lang: isArabic(text) ? (hasLatin(text) ? 'mixed' : 'ar') : 'en',
      contact: { name: '', email: '', phone: '', city: '', linkedin: '', github: '', website: '' },
      summary: '',
      edu: { uni: '', faculty: '', major: '', degree: '', start: '', end: '', gpa: '', courses: '' },
      exps: [], projs: [], certs: [], skills: [], langs: [],
      confidence: {},
      unread: [],
      sections: {},
      text: text
    };

    // ---- contact block
    result.contact.email = findEmail(text);
    var phones = findPhones(text);
    result.contact.phone = phones[0] || '';
    var links = findLinks(text);
    result.contact.linkedin = links.linkedin;
    result.contact.github = links.github;
    result.contact.website = links.website;
    result.contact.city = findCity(text);

    // ---- section split
    var current = 'header', buckets = { header: [] };
    var sectionOrder = [];
    for (var i = 0; i < lines.length; i++) {
      var key = headingKey(lines[i]);
      if (key) {
        current = key;
        if (!buckets[key]) { buckets[key] = []; sectionOrder.push(key); }
        continue;
      }
      if (!buckets[current]) buckets[current] = [];
      buckets[current].push(lines[i]);
    }
    result.sections = Object.keys(buckets).reduce(function (o, k) { o[k] = buckets[k].slice(0, 60); return o; }, {});

    // ---- name
    var header = buckets.header || [];
    result.contact.name = guessName(header, lines);

    // ---- summary
    if (buckets.summary && buckets.summary.length) {
      result.summary = cleanValue(buckets.summary.join(' ')).slice(0, 900);
    }

    // ---- education
    parseEducation(buckets.education || [], result);

    // ---- experience
    result.exps = parseEntries(buckets.experience || [], 'exp');

    // ---- projects
    result.projs = parseEntries(buckets.projects || [], 'proj');

    // ---- skills
    result.skills = parseSkills(buckets.skills || []);

    // ---- certifications
    result.certs = parseCerts(buckets.certs || []);

    // ---- languages
    result.langs = parseLangs(buckets.languages || [], text);

    // ---- confidence
    var c = result.confidence;
    c.email = result.contact.email ? 'high' : '';
    c.phone = result.contact.phone ? 'high' : '';
    c.linkedin = result.contact.linkedin ? 'high' : '';
    c.github = result.contact.github ? 'high' : '';
    c.name = result.contact.name ? (result.contact.name.split(/\s+/).length >= 2 ? 'med' : 'low') : '';
    c.city = result.contact.city ? 'med' : '';
    c.uni = result.edu.uni ? 'med' : '';
    c.major = result.edu.major ? 'med' : '';
    c.years = (result.edu.start || result.edu.end) ? 'high' : '';
    c.exps = result.exps.length ? 'med' : '';
    c.projs = result.projs.length ? 'med' : '';
    c.skills = result.skills.length ? 'med' : '';
    c.certs = result.certs.length ? 'med' : '';
    c.langs = result.langs.length ? 'med' : '';
    c.summary = result.summary ? 'low' : '';

    // ---- what we could not read
    var missing = [];
    if (!result.contact.name) missing.push('name');
    if (!result.contact.email) missing.push('email');
    if (!result.contact.phone) missing.push('phone');
    if (!result.edu.uni && !result.edu.major) missing.push('education');
    if (!result.exps.length) missing.push('experience');
    if (!result.skills.length) missing.push('skills');
    result.unread = missing;

    return result;
  }

  function hasLatin(s) { return /[A-Za-z]{3,}/.test(s); }

  function guessName(header, allLines) {
    var pool = (header.length ? header : allLines).slice(0, 8);
    for (var i = 0; i < pool.length; i++) {
      var l = cleanValue(pool[i]);
      if (!l) continue;
      if (EMAIL_RE.test(l) || /\d{3,}/.test(l)) continue;
      if (/@|https?:|www\.|linkedin|github/i.test(l)) continue;
      if (headingKey(l)) continue;
      var words = l.split(/\s+/);
      if (words.length < 2 || words.length > 5) continue;
      if (l.length > 60) continue;
      var latin = /^[A-Za-z\u00C0-\u024F][A-Za-z\u00C0-\u024F.'\- ]*$/.test(l);
      var arabic = /^[\u0600-\u06FF\s.'\-]+$/.test(l);
      if (!latin && !arabic) continue;
      if (latin && words.some(function (w) { return w.length === 1 && w !== w.toUpperCase(); })) continue;
      return l;
    }
    return '';
  }

  function parseEducation(lines, result) {
    var edu = result.edu;
    if (!lines.length) {
      lines = (result.sections.header || []).filter(function (l) { return /university|جامعة|academy|أكاديمية|institute|معهد|college|كلية/i.test(l); });
    }
    var all = lines.join('\n');
    var uniLine = lines.find(function (l) { return /(university|جامعة|academy|أكاديمية|institute|معهد|college|كلية)/i.test(l); }) || '';
    var facLine = lines.find(function (l) { return /(faculty|كلية|school|مدرسة)/i.test(l) && l !== uniLine; }) || '';
    var majorLine = lines.find(function (l) { return /(major|specialization|specialisation|field of study|تخصص|شعبة|قسم)\s*[:\-–]/i.test(l); }) || '';
    var degLine = lines.find(function (l) { return canonicalDegree(l); }) || '';

    var DEGREE_WORDS = /^(?:b\.?sc\.?|b\.?a\.?|bachelor(?:'s)?(?: of (?:science|arts|commerce))?|master(?:'s)?(?: of (?:science|arts|business administration))?|m\.?sc\.?|mba|ph\.?d\.?|diploma|higher diploma|بكالوريوس|بكالريوس|ليسانس|ماجستير|دبلومة|دبلوم|دكتوراه)\s*(?:in|of|في)?\s*/i;

    if (degLine) {
      edu.degree = canonicalDegree(degLine);
      var rest = stripDates(degLine).replace(DEGREE_WORDS, '');
      rest = cleanValue(rest.replace(/^[\s\-–—:،,]+/, ''));
      if (rest && rest.length > 2 && rest.length < 90) edu.major = rest;
    }
    if (!edu.major && majorLine) {
      var mm = majorLine.match(/(?:major|specialization|specialisation|field of study|تخصص|شعبة|قسم)\s*[:\-–]\s*(.+)$/i);
      if (mm) edu.major = cleanValue(mm[1]);
    }
    if (uniLine) {
      var parts = uniLine.split(/[,،|·]/).map(cleanValue).filter(Boolean);
      var uniName = parts.find(function (p) { return /(university|جامعة|academy|أكاديمية|institute|معهد)/i.test(p); }) || parts[0] || '';
      edu.uni = cleanValue(stripDates(uniName));
      if (!edu.major) {
        var other = parts.find(function (p) {
          if (p === uniName) return false;
          if (/^\d/.test(p)) return false;
          if (/تقدير|معدل|جيد|ممتاز|مقبول|grade|gpa/i.test(p)) return false;
          if (findCity(p)) return false;
          return p.length > 3;
        });
        if (other) edu.major = cleanValue(other);
      }
      // a faculty on the same line ("Faculty of X, University Y")
      if (!edu.faculty) {
        var facPart = parts.find(function (p) { return /(faculty|كلية)/i.test(p) && p !== uniName; });
        if (facPart) edu.faculty = cleanValue(facPart);
      }
    }
    if (facLine && !edu.faculty) edu.faculty = cleanValue(stripDates(facLine));
    var yrs = findYears(all);
    edu.start = yrs.start; edu.end = yrs.end;
    var g = all.match(GPA_RE);
    if (g) edu.gpa = g[2] ? g[1] + '/' + g[2] : g[1];
    var courses = all.match(/(?:relevant coursework|coursework|courses|المواد|المقررات)\s*[:\-–]?\s*(.+)/i);
    if (courses) edu.courses = cleanValue(courses[1]).slice(0, 300);
  }

  function isBullet(line) {
    return /^[•\-–—*·]\s+/.test(String(line).trim());
  }

  function stripBullet(line) {
    return cleanValue(String(line).replace(/^[•\-–—*·«©●○▪0٠]\s+/, ''));
  }

  var DATE_IN_LINE = /((?:19|20)\d{2})\s*(?:[-–—]|to|until|till|إلى|الى|حتى)\s*((?:19|20)\d{2}|present|current|now|date|الآن|الان|حاليا|حاليًا|حتى الآن)/i;
  var MONTH_DATE_IN_LINE = /(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s*(?:19|20)\d{2}/i;
  var AR_MONTH_IN_LINE = /(?:يناير|فبراير|مارس|أبريل|ابريل|مايو|يونيو|يونيه|يوليو|يوليه|أغسطس|اغسطس|سبتمبر|أكتوبر|اكتوبر|نوفمبر|ديسمبر)\s*(?:19|20)\d{2}/;

  function hasDateRange(line) {
    return RANGE_RE.test(line);
  }

  var BULLET_VERBS = ('built|wrote|presented|launched|delivered|improved|developed|designed|created|managed|led|analyzed|analysed|conducted|assisted|worked|implemented|reduced|increased|achieved|produced|prepared|handled|supported|coordinated|trained|organized|organised|maintained|tested|deployed|migrated|automated|mentored|collaborated|contributed|participated|provided|performed|reviewed|reported|generated|established|initiated|negotiated|supervised|monitored|researched|documented|translated|edited|taught|ran|made|grew|sold|owned|served|helped|studied|joined|completed|earned|won|awarded|published|architected|refactored|optimized|optimised|integrated|configured|installed|validated|verified|audited|forecast|modeled|modelled|visualized|cleaned|collected|gathered|interviewed|recruited|onboarded|scheduled|planned|tracked|processed|entered|updated|compiled|summarized|drafted|proofread|promoted|increased|boosted|cut|saved|drove|spearheaded|head|headed').split('|');
  var AR_BULLET_VERBS = ['بنيت','كتبت','أطلقت','اطلقت','طورت','صممت','عملت','حللت','أدرت','ادرت','قمت','ساهمت','شاركت','نفذت','أنشأت','انشأت','راجعت','قدمت','نظمت','دربت','ساعدت','حسبت','أنجزت','انجزت','أعددت','اعددت','جهزت','درست','أجريت','اجريت','حللت','حسّنت','حسنت','قللت','زودت','أضفت','اضفت','استخدمت','تعاملت','حققت','سجلت','أدخلت','ادخلت','نسقت','تابعت','أشرفت','اشرفت','قدت','أعدت','اعدت','حررت','ترجمت','اختبرت','راقبت','وثقت','جمعت','نظفت','حللت'];

  function looksLikeBullet(line) {
    var t = cleanValue(line);
    if (!t) return false;
    if (/[.!?]$/.test(t)) return true;
    var words = t.split(/\s+/);
    if (words.length >= 11) return true;
    var first = words[0].toLowerCase().replace(/[^a-z\u0600-\u06FF]/g, '');
    if (BULLET_VERBS.indexOf(first) >= 0) return true;
    for (var i = 0; i < AR_BULLET_VERBS.length; i++) {
      if (t.indexOf(AR_BULLET_VERBS[i]) === 0) return true;
    }
    return false;
  }

  function parseEntries(lines, kind) {
    var rows = lines.map(function (l) { return { raw: l.trim(), bullet: isBullet(l), text: stripBullet(l) }; })
      .filter(function (r) { return r.text; });
    if (!rows.length) return [];

    var anchors = [];
    for (var i = 0; i < rows.length; i++) if (!rows[i].bullet && hasDateRange(rows[i].text)) anchors.push(i);

    var entries = [];

    function headerParts(text) {
      var dates = findYears(text);
      var rest = stripDates(text);
      var role = rest, org = '';
      var m = rest.match(/^(.{2,70}?)\s+(?:at|@|في|بـ|لدى)\s+(.{2,70})$/i);
      if (m) { role = cleanValue(m[1]); org = cleanValue(m[2]); }
      else {
        var parts = rest.split(/\s*[—–|]\s*|\s+-\s+/).map(cleanValue).filter(Boolean);
        if (parts.length >= 2) { role = parts[0]; org = parts.slice(1).join(' — '); }
      }
      return { role: cleanValue(role), org: cleanValue(org), start: dates.start, end: dates.end };
    }

    function pushEntry(headerIdx, bodyFrom, bodyTo) {
      var head = headerParts(rows[headerIdx].text);
      var entry = { title: head.role, org: head.org, start: head.start, end: head.end, bullets: [], tools: '', link: '' };
      var body = rows.slice(bodyFrom, bodyTo);
      for (var b = 0; b < body.length; b++) {
        var t = body[b].text;
        if (!t) continue;
        if (!entry.org && !body[b].bullet && !looksLikeBullet(t) && t.length < 60 && (t.length < 25 || !/،/.test(t))) { entry.org = cleanValue(t); continue; }
        if (/^(tools|أدوات|technologies|stack|stack:)\s*[:\-]/i.test(t)) { entry.tools = cleanValue(t.split(/[:\-]/).slice(1).join(':')); continue; }
        if (/^(link|github|demo|الرابط|رابط)\s*[:\-]/i.test(t)) { entry.link = cleanValue(t.split(/[:\-]/).slice(1).join(':')); continue; }
        entry.bullets.push(cleanValue(t));
      }
      if (entry.title || entry.bullets.length) entries.push(entry);
      return entry;
    }

    if (anchors.length) {
      for (var a = 0; a < anchors.length; a++) {
        var headIdx = anchors[a];
        var bodyStart = headIdx + 1;
        var bodyEnd = a + 1 < anchors.length ? anchors[a + 1] : rows.length;
        // a title line directly above the dated line belongs to this entry
        if (headIdx > 0 && !rows[headIdx - 1].bullet && !looksLikeBullet(rows[headIdx - 1].text) && !hasDateRange(rows[headIdx - 1].text) && rows[headIdx - 1].text.length < 80 &&
            (a === 0 || headIdx - 1 > anchors[a - 1])) {
          var combined = rows[headIdx - 1].text + ' — ' + rows[headIdx].text;
          rows[headIdx - 1].text = combined;
          headIdx = headIdx - 1;
          bodyStart = headIdx + 2;
        }
        // a following dated line for the same entry (start line + end line) stays in the header
        while (bodyStart < bodyEnd && !rows[bodyStart].bullet && hasDateRange(rows[bodyStart].text)) {
          rows[headIdx].text += ' ' + rows[bodyStart].text;
          bodyStart++;
        }
        pushEntry(headIdx, bodyStart, bodyEnd);
      }
      return entries;
    }

    // no dated anchors: projects and short experience sections
    var cur = null;
    for (var k = 0; k < rows.length; k++) {
      var r = rows[k];
      if (cur && /^(tools|أدوات|technologies|stack|link|github|demo|الرابط|رابط)\s*[:\-]/i.test(r.text)) {
        if (/^(tools|أدوات|technologies|stack)/i.test(r.text)) cur.tools = cleanValue(r.text.split(/[:\-]/).slice(1).join(':'));
        else cur.link = cleanValue(r.text.split(/[:\-]/).slice(1).join(':'));
        continue;
      }
      var short = r.text.length <= 70;
      var looksTitle = short && !r.bullet && !looksLikeBullet(r.text) && (/[\u0600-\u06FF]/.test(r.text) || /^[A-Z0-9]/.test(r.text));
      var startsNew = looksTitle && (!cur || cur.bullets.length > 0 || (kind === 'proj' && !cur.org && cur.title));
      if (startsNew || !cur) {
        cur = { title: cleanValue(r.text.replace(/\s*[—–-]\s*(?:19|20)\d{2}\s*$/, '')), org: '', start: '', end: '', bullets: [], tools: '', link: '' };
        var yr = r.text.match(/\b(?:19|20)\d{2}\b/);
        if (yr) { cur.start = yr[0]; cur.end = yr[0]; }
        var head = headerParts(r.text);
        if (head.org) { cur.title = head.role; cur.org = head.org; cur.start = head.start || cur.start; cur.end = head.end || cur.end; }
        entries.push(cur);
        continue;
      }
      if (/^(tools|أدوات|technologies|stack)\s*[:\-]/i.test(r.text)) { cur.tools = cleanValue(r.text.split(/[:\-]/).slice(1).join(':')); continue; }
      if (/^(link|github|demo|الرابط|رابط)\s*[:\-]/i.test(r.text)) { cur.link = cleanValue(r.text.split(/[:\-]/).slice(1).join(':')); continue; }
      if (!cur.org && !r.bullet && !looksLikeBullet(r.text) && r.text.length < 60 && (r.text.length < 25 || !/،/.test(r.text))) { cur.org = cleanValue(r.text); continue; }
      cur.bullets.push(cleanValue(r.text));
    }
    return entries.filter(function (e) { return e.title || e.bullets.length; });
  }

  function splitSkills(text) {
    var parts = [], buf = '', depth = 0;
    var str = String(text);
    for (var i = 0; i < str.length; i++) {
      var ch = str[i];
      if (ch === '(' || ch === '[') depth++;
      else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
      var isSep = depth === 0 && /[·•|,،;؛\/\n\t]/.test(ch);
      if (depth === 0 && (ch === '٠' || ch === '0') && /\s/.test(str[i - 1] || ' ') && /\s/.test(str[i + 1] || ' ')) isSep = true;
      if (depth === 0 && ch === '-' && /\s/.test(str[i - 1] || ' ') && /\s/.test(str[i + 1] || ' ')) isSep = true;
      if (isSep) { if (buf.trim()) parts.push(buf.trim()); buf = ''; continue; }
      buf += ch;
    }
    if (buf.trim()) parts.push(buf.trim());
    return parts;
  }

  function parseSkills(lines) {
    var out = [], seen = {};
    var parts = splitSkills(lines.join(' · ')).map(cleanValue).filter(Boolean);
    parts.forEach(function (p) {
      if (p.length > 60 && /\s{2,}/.test(p)) {
        p.split(/\s{2,}/).forEach(function (q) { push(q); });
        return;
      }
      push(p);
    });
    function push(p) {
      p = cleanValue(p);
      if (!p || p.length < 2 || p.length > 45) return;
      var canon = canonicalSkill(p) || p;
      var k = canon.toLowerCase();
      if (seen[k]) return;
      seen[k] = 1; out.push(canon);
    }
    return out.slice(0, 30);
  }

  function parseCerts(lines) {
    var out = [];
    var items = splitSkills(lines.join(' · ')).map(cleanValue).filter(function (x) { return x && x.length > 2; });
    items.forEach(function (l) {
      var date = '';
      var dm = l.match(/\(?((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*)?((?:19|20)\d{2})\)?/i) ||
               l.match(/\(?((?:يناير|فبراير|مارس|أبريل|ابريل|مايو|يونيو|يونيه|يوليو|يوليه|أغسطس|اغسطس|سبتمبر|أكتوبر|اكتوبر|نوفمبر|ديسمبر)\s*)?((?:19|20)\d{2})\)?/);
      if (dm) date = cleanValue(dm[0].replace(/[()]/g, ''));
      var body = cleanValue(l.replace(dm ? dm[0] : '', ''));
      var parts = body.split(/\s*[—–|]\s*|\s+-\s+|\s+by\s+/).map(cleanValue).filter(Boolean);
      var issuer = cleanValue((parts[1] || '').replace(/[()\[\]]/g, ' '));
      var cname = cleanValue((parts[0] || body).replace(/[()\[\]]/g, ' '));
      out.push({ name: cname, issuer: issuer, date: date });
    });
    return out.slice(0, 20);
  }

  function isLikelyCV(result, rawText) {
    var text = String(rawText || '');
    var sectionHits = 0;
    var keys = ['education', 'experience', 'skills', 'projects', 'certs', 'languages', 'summary'];
    keys.forEach(function (k) { if (result.sections[k] && result.sections[k].length) sectionHits++; });
    var contactPoints = (result.contact.email ? 1 : 0) + (result.contact.phone ? 1 : 0) +
      (result.contact.linkedin ? 1 : 0) + (result.contact.github ? 1 : 0);
    var wordCount = text.split(/\s+/).filter(Boolean).length;
    var ok = (sectionHits >= 1 && (contactPoints >= 1 || result.exps.length || result.edu.major)) ||
             (sectionHits >= 2) ||
             (contactPoints >= 2 && (result.edu.uni || result.exps.length));
    return { ok: !!ok, sectionHits: sectionHits, contactPoints: contactPoints, wordCount: wordCount };
  }

  function parseLangs(lines, whole) {
    var out = [], seen = {};
    var src = lines.length ? lines.join(' · ') : '';
    if (!src) return out;
    var parts = src.split(/\s*[·•|,،;؛]\s*/).map(cleanValue).filter(Boolean);
    parts.forEach(function (p) {
      var m = p.match(/^(.{2,30}?)\s*[\(\-–:]\s*(.{2,40}?)\)?$/);
      var name = m ? cleanValue(m[1]) : p;
      var levelRaw = m ? cleanValue(m[2]) : '';
      var level = LANG_LEVELS[levelRaw.toLowerCase()] || '';
      var canon = canonicalSkill(name);
      if (!canon && !m) return;
      if (!/^(Arabic|English|German|French|Spanish|Italian|Turkish|Chinese|Japanese|Russian|العربية|الإنجليزية|الانجليزية|الألمانية|الفرنسية|الإسبانية|التركية)$/i.test(name) && !canon) return;
      var key = (canon || name).toLowerCase();
      if (seen[key]) return; seen[key] = 1;
      out.push({ lang: canon || name, level: level || '' });
    });
    return out.slice(0, 8);
  }

  global.CVCore = {
    normText: normText, cleanValue: cleanValue, isArabic: isArabic,
    visualToLogical: visualToLogical, itemsToLines: itemsToLines, splitColumns: splitColumns, pdfItemsToLines: pdfItemsToLines,
    parseCV: parseCV, isLikelyCV: isLikelyCV, splitSkills: splitSkills, canonicalSkill: canonicalSkill, canonicalDegree: canonicalDegree,
    findPhones: findPhones, findEmail: findEmail, findLinks: findLinks, findCity: findCity,
    headingKey: headingKey, looksLikeBullet: looksLikeBullet, stripDates: stripDates, findYears: findYears, SKILL_MAP: SKILL_MAP, CITIES: CITIES, MONTHS: MONTHS,
    LANG_LEVELS: LANG_LEVELS, DEGREES: DEGREES
  };
})(typeof window !== 'undefined' ? window : globalThis);
