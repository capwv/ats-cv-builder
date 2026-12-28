/* cvexport.js — one CV model, three outputs (HTML for print/PDF, real .docx, plain text) in English or Arabic.
   Exposes global CVExport. No external dependencies. */
(function (global) {
  'use strict';

  /* ---------------- bilingual dictionaries ---------------- */

  var HEADINGS = {
    summary: ['Professional Summary', 'الملخص المهني'],
    education: ['Education', 'التعليم'],
    experience: ['Experience', 'الخبرة العملية'],
    projects: ['Projects', 'المشاريع'],
    skills: ['Skills', 'المهارات'],
    certs: ['Certifications', 'الشهادات'],
    languages: ['Languages', 'اللغات']
  };

  var DEGREE_AR = {
    'BSc': 'بكالوريوس علوم', 'BA': 'بكالوريوس آداب', 'MSc': 'ماجستير علوم', 'MBA': 'ماجستير إدارة أعمال',
    'PhD': 'دكتوراه', 'Diploma': 'دبلوم', 'HighSchool': 'الثانوية العامة', 'other': ''
  };
  var DEGREE_EN = {
    'BSc': 'BSc', 'BA': 'BA', 'MSc': 'MSc', 'MBA': 'MBA', 'PhD': 'PhD', 'Diploma': 'Diploma', 'HighSchool': 'High School', 'other': ''
  };

  var LEVEL_AR = {
    'Native': 'اللغة الأم', 'Fluent': 'بطلاقة', 'Professional': 'مستوى احترافي', 'Intermediate': 'متوسط', 'Basic': 'أساسيات'
  };

  var MONTHS_AR = {
    Jan: 'يناير', Feb: 'فبراير', Mar: 'مارس', Apr: 'أبريل', May: 'مايو', Jun: 'يونيو',
    Jul: 'يوليو', Aug: 'أغسطس', Sep: 'سبتمبر', Oct: 'أكتوبر', Nov: 'نوفمبر', Dec: 'ديسمبر'
  };

  var STATUS_EN = {
    student1: 'First-year student', student3: 'Final-year student', fresh: 'Recent graduate',
    internship: 'Internship candidate', switch: 'Professional'
  };
  var STATUS_AR = {
    student1: 'طالب في السنة الأولى', student3: 'طالب في السنة النهائية', fresh: 'حديث التخرج',
    internship: 'متقدم لتدريب', switch: 'محترف'
  };

  // keyed by the English duty string used in the builder
  var DUTY_AR = {
    'Built responsive web applications': 'بنيت تطبيقات ويب متجاوبة',
    'Developed RESTful APIs and backend services': 'طوّرت واجهات برمجية وخدمات خلفية',
    'Wrote clean, tested and maintainable code': 'كتبت كودًا نظيفًا ومختبرًا وسهل الصيانة',
    'Designed and queried relational databases': 'صممت قواعد بيانات علائقية وكتبت استعلاماتها',
    'Debugged and resolved technical issues': 'حللت المشكلات التقنية وأصلحتها',
    'Collaborated with a team using Git version control': 'عملت داخل فريق باستخدام Git',
    'Converted UI designs into pixel-perfect interfaces': 'حوّلت تصاميم الواجهات إلى واجهات مطابقة',
    'Analyzed datasets to extract actionable insights': 'حللت بيانات واستخرجت منها نتائج قابلة للتنفيذ',
    'Built interactive dashboards and reports': 'بنيت لوحات معلومات وتقارير تفاعلية',
    'Cleaned and prepared raw data for analysis': 'نظفت البيانات الخام وجهزتها للتحليل',
    'Built advanced Excel models with formulas and pivot tables': 'بنيت نماذج Excel متقدمة بالمعادلات والجداول المحورية',
    'Presented findings to non-technical stakeholders': 'عرضت النتائج على غير المتخصصين',
    'Managed social media accounts and content calendars': 'أدرت حسابات التواصل الاجتماعي وجداول المحتوى',
    'Created engaging content tailored to target audiences': 'أنتجت محتوى مناسبًا للجمهور المستهدف',
    'Launched and optimized paid ad campaigns': 'أطلقت حملات إعلانية مدفوعة وحسّنتها',
    'Analyzed campaign performance and improved ROI': 'حللت أداء الحملات وحسّنت العائد على الإنفاق',
    'Conducted market and competitor research': 'أجريت أبحاث سوق ومنافسين',
    'Improved organic reach through SEO best practices': 'رفعت الوصول المجاني بتحسين محركات البحث',
    'Designed social media creatives and brand identities': 'صممت تصاميم للسوشيال ميديا وهويات بصرية',
    'Designed user interfaces and user flows': 'صممت واجهات ومسارات استخدام',
    'Built interactive prototypes': 'بنيت نماذج أولية تفاعلية',
    'Edited videos and motion graphics': 'مونتت فيديوهات وموشن جرافيك',
    'Coordinated tasks and team activities': 'نسّقت المهام وأنشطة الفريق',
    'Prepared professional presentations and reports': 'جهزت عروضًا وتقارير احترافية',
    'Handled client communication and requirements': 'تعاملت مع العملاء وفهمت متطلباتهم',
    'Assisted in project planning and follow-up': 'ساعدت في تخطيط المشاريع ومتابعتها',
    'Performed accurate data entry and documentation': 'أدخلت البيانات ووثقتها بدقة',
    'Responded to customer inquiries professionally': 'رددت على استفسارات العملاء باحترافية',
    'Resolved customer complaints and improved satisfaction': 'حللت شكاوى العملاء ورفعت رضاهم',
    'Consistently met and exceeded sales targets': 'حققت أهداف المبيعات وتجاوزتها',
    'Built long-term relationships with clients': 'بنيت علاقات طويلة المدى مع العملاء'
  };

  var QUANT_AR = {
    improve: function (n, w) { return 'حسّنت ' + (w || 'الأداء') + ' بنسبة ' + n + '%'; },
    users: function (n, w) { return 'تعاملت مع ' + n + ' ' + (w || 'عميل'); },
    projects: function (n, w) { return 'سلّمت ' + n + ' ' + (w || 'مشروع'); },
    team: function (n, w) { return 'قدت فريقًا من ' + n + ' ' + (w || 'أعضاء'); },
    money: function (n, w) { return 'وفّرت ' + n + ' جنيه في ' + (w || 'التكاليف التشغيلية'); }
  };

  var SKILL_AR = {
    'Excel': 'إكسل', 'Power BI': 'باور بي آي', 'SQL': 'SQL', 'Python': 'بايثون', 'Pandas': 'بانداس',
    'Tableau': 'تابلو', 'SPSS': 'SPSS', 'Statistics': 'الإحصاء', 'Data Analysis': 'تحليل البيانات',
    'Data Visualization': 'تمثيل البيانات', 'Data Modeling': 'نمذجة البيانات', 'Microsoft Office': 'مايكروسوفت أوفيس',
    'Word': 'وورد', 'PowerPoint': 'بوربوينت', 'Google Sheets': 'جوجل شيتس', 'HTML': 'HTML', 'CSS': 'CSS',
    'JavaScript': 'جافا سكريبت', 'React': 'React', 'Node.js': 'Node.js', 'PHP': 'PHP', 'Java': 'جافا',
    'C++': 'C++', 'C#': 'C#', 'Git': 'Git', 'Flutter': 'Flutter', 'Figma': 'فيجما', 'Photoshop': 'فوتوشوب',
    'Illustrator': 'إليستريتور', 'Canva': 'كانفا', 'UI/UX Design': 'تصميم واجهات وتجربة المستخدم',
    'Adobe Premiere': 'أدوبي بريمير', 'Branding': 'الهوية البصرية', 'SEO': 'تحسين محركات البحث',
    'Google Ads': 'إعلانات جوجل', 'Facebook Ads': 'إعلانات فيسبوك', 'Social Media Marketing': 'التسويق عبر السوشيال ميديا',
    'Content Writing': 'كتابة المحتوى', 'Email Marketing': 'التسويق بالبريد الإلكتروني', 'Market Research': 'أبحاث السوق',
    'Project Management': 'إدارة المشاريع', 'CRM': 'إدارة علاقات العملاء', 'Data Entry': 'إدخال البيانات',
    'Business Analysis': 'تحليل الأعمال', 'Presentation Skills': 'مهارات العرض', 'Communication': 'التواصل',
    'Teamwork': 'العمل الجماعي', 'Leadership': 'القيادة', 'Problem Solving': 'حل المشكلات',
    'Time Management': 'إدارة الوقت', 'Adaptability': 'المرونة', 'Critical Thinking': 'التفكير النقدي',
    'Public Speaking': 'التحدث أمام الجمهور', 'English': 'الإنجليزية', 'Arabic': 'العربية',
    'German': 'الألمانية', 'French': 'الفرنسية'
  };

  var LANG_AR = { 'Arabic': 'العربية', 'English': 'الإنجليزية', 'German': 'الألمانية', 'French': 'الفرنسية', 'Spanish': 'الإسبانية', 'Italian': 'الإيطالية', 'Turkish': 'التركية' };

  /* ---------------- helpers ---------------- */

  function t(pair, lang) { return lang === 'ar' ? pair[1] : pair[0]; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  /* RTL text that ends in a Latin/number/neutral character gets a right-to-left
     mark, so a trailing full stop stays at the end of the line instead of
     jumping to its start in the Arabic sheet and the exported PDF. */
  function escR(s, rtl) {
    var t = String(s == null ? '' : s);
    if (rtl && /[0-9A-Za-z%\)\]}"'.\-\u2013\u2014\/:]$/.test(t.replace(/\s+$/, ''))) {
      t = t.replace(/\s+$/, '') + '\u200F';
    }
    return esc(t);
  }
  function monthToLang(v, lang) {
    var s = String(v || '');
    if (lang !== 'ar') return s;
    return s.replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g, function (m) { return MONTHS_AR[m] || m; });
  }
  function pick(lang, primary, alt) {
    var p = String(primary == null ? '' : primary).trim();
    var a = String(alt == null ? '' : alt).trim();
    if (lang === 'ar') return a || p;
    return p || a;
  }

  /* ---------------- model ---------------- */

  // state: the builder state; opts: {lang, fields, quantTemplates, alt}
  function buildBlocks(S, opts) {
    opts = opts || {};
    var lang = opts.lang === 'ar' ? 'ar' : 'en';
    var alt = S.alt || {};
    var FIELDS = opts.fields || {};
    var QUANT = opts.quant || {};
    var blocks = [];
    var c = S.contact || {}, e = S.edu || {};

    function A(path, value) { return pick(lang, value, alt[path]); }

    blocks.push({ type: 'name', text: A('contact.name', c.name) });

    var contact = [];
    if (c.email) contact.push(c.email);
    if (c.phone) contact.push(c.phone);
    if (c.city) contact.push(A('contact.city', c.city));
    if (c.linkedin) contact.push(c.linkedin);
    if (c.github) contact.push(c.github);
    if (c.website) contact.push(c.website);
    if (contact.length) blocks.push({ type: 'contact', parts: contact });

    var summary = A('summary', S.summaryText || (opts.summaryFor ? opts.summaryFor(lang) : ''));
    if (summary) blocks.push({ type: 'section', text: t(HEADINGS.summary, lang) }, { type: 'para', text: summary });

    // education
    var uniName = e.uni === '__other' ? A('edu.uniOther', e.uniOther) : (e.uni || '');
    var degreeLabel = lang === 'ar' ? (DEGREE_AR[e.degree] || '') : (DEGREE_EN[e.degree] || '');
    var major = A('edu.major', e.major);
    if (uniName || major || e.start) {
      blocks.push({ type: 'section', text: t(HEADINGS.education, lang) });
      var left = [degreeLabel, major].filter(Boolean).join(lang === 'ar' ? ' في ' : ' in ');
      var years = [monthToLang(e.start, lang), monthToLang(e.end, lang)].filter(Boolean).join(' – ');
      if (years && Number(String(e.end).slice(0, 4)) > new Date().getFullYear()) {
        years = years.replace(String(e.end), (lang === 'ar' ? 'متوقع ' : 'Expected ') + monthToLang(e.end, lang));
      }
      blocks.push({
        type: 'entry', left: left || uniName, right: years,
        sub: (function () {
          var fac = A('edu.faculty', e.faculty);
          var flat = function (x) { return String(x || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); };
          var uniInFac = !!(fac && uniName && flat(fac).indexOf(flat(uniName)) >= 0);
          return [fac, (left && !uniInFac) ? uniName : ''].filter(Boolean).join(', ');
        })(),
        bullets: [],
        extras: [e.gpa ? (lang === 'ar' ? 'المعدل: ' : 'GPA: ') + e.gpa : '',
                 e.courses ? (lang === 'ar' ? 'مواد ذات صلة: ' : 'Relevant coursework: ') + A('edu.courses', e.courses) : ''].filter(Boolean)
      });
    }

    // experience
    var exps = (S.exps || []).filter(function (x) { return (x.role || '').trim() && (x.org || '').trim(); });
    if (exps.length) {
      blocks.push({ type: 'section', text: t(HEADINGS.experience, lang) });
      exps.forEach(function (x, i) {
        var bullets = (x.duties || []).map(function (di) {
          var f = FIELDS[x.field] || {};
          var d = (f.duties || [])[di];
          if (!d) return '';
          return lang === 'ar' ? (DUTY_AR[d[1]] || d[1]) : d[1];
        }).filter(Boolean);
        if (x.qType && QUANT[x.qType] && x.qN) {
          bullets.push(lang === 'ar' && QUANT_AR[x.qType] ? QUANT_AR[x.qType](x.qN, x.qWhat) : QUANT[x.qType](x.qN, x.qWhat));
        }
        var free = A('exps.' + i + '.free', x.free);
        if (free) bullets.push(free);
        var role = A('exps.' + i + '.role', x.role);
        var org = A('exps.' + i + '.org', x.org);
        blocks.push({
          type: 'entry', left: role,
          right: [monthToLang(x.start, lang), monthToLang(x.end, lang)].filter(Boolean).join(' – '),
          sub: org, bullets: bullets,
          extras: x.tools ? [(lang === 'ar' ? 'الأدوات: ' : 'Tools: ') + A('exps.' + i + '.tools', x.tools)] : []
        });
      });
    }

    // projects
    var projs = (S.projs || []).filter(function (p) { return (p.name || '').trim(); });
    if (projs.length) {
      blocks.push({ type: 'section', text: t(HEADINGS.projects, lang) });
      projs.forEach(function (p, i) {
        var bullets = (p.duties || []).map(function (di) {
          var f = FIELDS[p.field] || {};
          var d = (f.duties || [])[di];
          if (!d) return '';
          return lang === 'ar' ? (DUTY_AR[d[1]] || d[1]) : d[1];
        }).filter(Boolean);
        if (p.qType && QUANT[p.qType] && p.qN) {
          bullets.push(lang === 'ar' && QUANT_AR[p.qType] ? QUANT_AR[p.qType](p.qN, p.qWhat) : QUANT[p.qType](p.qN, p.qWhat));
        }
        var free = A('projs.' + i + '.free', p.free);
        if (free) bullets.push(free);
        var extras = [];
        if (p.tools) extras.push((lang === 'ar' ? 'الأدوات: ' : 'Tools: ') + A('projs.' + i + '.tools', p.tools));
        if (p.link) extras.push(p.link);
        blocks.push({
          type: 'entry', left: A('projs.' + i + '.name', p.name),
          right: p.year ? monthToLang(p.year, lang) : '', sub: '', bullets: bullets, extras: extras
        });
      });
    }

    // skills
    var skills = [];
    (S.skills || []).forEach(function (s) { skills.push(lang === 'ar' ? (SKILL_AR[s] || s) : s); });
    var custom = String(S.customSkills || '').split(/[,،]/).map(function (s) { return s.trim(); }).filter(Boolean);
    custom.forEach(function (s, i) { skills.push(lang === 'ar' ? pick(lang, s, (S.altSkills || [])[i]) : s); });
    skills = skills.filter(Boolean).filter(function (v, i, a) { return a.indexOf(v) === i; });
    if (skills.length) blocks.push({ type: 'section', text: t(HEADINGS.skills, lang) }, { type: 'para', text: skills.join(' · ') });

    // certifications
    var certs = (S.certs || []).filter(function (x) { return (x.name || '').trim(); });
    if (certs.length) {
      blocks.push({ type: 'section', text: t(HEADINGS.certs, lang) });
      certs.forEach(function (x, i) {
        var name = A('certs.' + i + '.name', x.name);
        var issuer = A('certs.' + i + '.issuer', x.issuer);
        var date = monthToLang(x.date, lang);
        blocks.push({
          type: 'entry', left: name,
          right: date,
          sub: issuer,
          bullets: [],
          extras: []
        });
      });
    }

    // languages
    var langs = (S.langs || []).filter(function (l) { return l && l.lang; });
    if (langs.length) {
      var parts = langs.map(function (l) {
        var name = lang === 'ar' ? (LANG_AR[l.lang] || l.lang) : l.lang;
        var level = lang === 'ar' ? (LEVEL_AR[l.level] || l.level || '') : (l.level || '');
        return level ? name + ' (' + level + ')' : name;
      });
      blocks.push({ type: 'section', text: t(HEADINGS.languages, lang) }, { type: 'para', text: parts.join(' · ') });
    }

    return blocks;
  }

  // "label: value" keeps the label in the sheet language and lets the value pick its own direction
  function labelValue(text, rtl) {
    var m = String(text).match(/^([^:：]{1,24})[:：]\s*(.+)$/);
    if (!m) return escR(text, rtl);
    return '<span class="cv-lbl">' + esc(m[1]) + ':</span> <span dir="auto">' + escR(m[2], rtl) + '</span>';
  }

  /* ---------------- HTML ---------------- */

  function renderHTML(blocks, lang) {
    var rtl = lang === 'ar';
    var h = ['<div id="cvSheet" class="' + (rtl ? 'cv-ar' : 'cv-en') + '"' + (rtl ? ' dir="rtl" lang="ar"' : ' dir="ltr" lang="en"') + '>'];
    blocks.forEach(function (b) {
      if (b.type === 'name') h.push('<h1>' + escR(b.text, rtl) + '</h1>');
      else if (b.type === 'contact') h.push('<div class="cv-contact">' + b.parts.map(function (x) { return escR(x, rtl); }).join(' | ') + '</div>');
      else if (b.type === 'section') h.push('<h2>' + escR(b.text, rtl) + '</h2>');
      else if (b.type === 'para') h.push('<p>' + labelValue(b.text, rtl) + '</p>');
      else if (b.type === 'entry') {
        h.push('<div class="cv-item">');
        h.push('<div class="cv-row"><span class="cv-bold">' + escR(b.left, rtl) + '</span>' + (b.right ? '<span>' + escR(b.right, rtl) + '</span>' : '') + '</div>');
        if (b.sub) h.push('<div class="cv-it">' + escR(b.sub, rtl) + '</div>');
        if (b.bullets && b.bullets.length) h.push('<ul>' + b.bullets.map(function (x) { return '<li>' + escR(x, rtl) + '</li>'; }).join('') + '</ul>');
        (b.extras || []).forEach(function (x) { h.push('<div class="cv-extra">' + labelValue(x, rtl) + '</div>'); });
        h.push('</div>');
      }
    });
    h.push('</div>');
    return h.join('');
  }

  /* ---------------- plain text (ATS friendly) ---------------- */

  function renderTXT(blocks, lang) {
    var out = [];
    blocks.forEach(function (b) {
      if (b.type === 'name') out.push(b.text.toUpperCase(), '');
      else if (b.type === 'contact') out.push(b.parts.join(' | '), '');
      else if (b.type === 'section') { out.push('', b.text.toUpperCase(), ''); }
      else if (b.type === 'para') out.push(b.text, '');
      else if (b.type === 'entry') {
        out.push((b.left || '') + (b.right ? '  |  ' + b.right : ''));
        if (b.sub) out.push(b.sub);
        (b.bullets || []).forEach(function (x) { out.push('- ' + x); });
        (b.extras || []).forEach(function (x) { out.push(x); });
        out.push('');
      }
    });
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  }

  /* ---------------- DOCX ---------------- */

  var CRC_TABLE = (function () {
    var table = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function zip(files) {
    // files: [{name, data:Uint8Array}] -> stored (no compression) zip
    var enc = new TextEncoder();
    var chunks = [], central = [], offset = 0;
    files.forEach(function (f) {
      var nameBytes = enc.encode(f.name), data = f.data, crc = crc32(data);
      var local = new Uint8Array(30 + nameBytes.length);
      var dv = new DataView(local.buffer);
      dv.setUint32(0, 0x04034b50, true); dv.setUint16(4, 20, true); dv.setUint16(6, 0, true);
      dv.setUint16(8, 0, true); dv.setUint16(10, 0, true); dv.setUint16(12, 0, true);
      dv.setUint32(14, crc, true); dv.setUint32(18, data.length, true); dv.setUint32(22, data.length, true);
      dv.setUint16(26, nameBytes.length, true); dv.setUint16(28, 0, true);
      local.set(nameBytes, 30);
      chunks.push(local, data);
      var cen = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(cen.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
      cv.setUint16(8, 0, true); cv.setUint16(10, 0, true); cv.setUint16(12, 0, true); cv.setUint16(14, 0, true);
      cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true); cv.setUint16(30, 0, true); cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true); cv.setUint16(36, 0, true); cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      cen.set(nameBytes, 46);
      central.push(cen);
      offset += local.length + data.length;
    });
    var centralSize = central.reduce(function (n, c) { return n + c.length; }, 0);
    var end = new Uint8Array(22);
    var ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true);
    var all = chunks.concat(central, [end]);
    var total = all.reduce(function (n, c) { return n + c.length; }, 0);
    var out = new Uint8Array(total), pos = 0;
    all.forEach(function (c) { out.set(c, pos); pos += c.length; });
    return out;
  }

  function xmlEsc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c];
    }).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  }

  function run(text, opts) {
    opts = opts || {};
    var props = [];
    if (opts.bold) props.push('<w:b/>');
    if (opts.italic) props.push('<w:i/>');
    if (opts.size) props.push('<w:sz w:val="' + opts.size + '"/><w:szCs w:val="' + opts.size + '"/>');
    if (opts.color) props.push('<w:color w:val="' + opts.color + '"/>');
    if (opts.rtl) props.push('<w:rtl/>');
    if (opts.caps) props.push('<w:caps/>');
    return '<w:r>' + (props.length ? '<w:rPr>' + props.join('') + '</w:rPr>' : '') +
      '<w:t xml:space="preserve">' + xmlEsc(text) + '</w:t></w:r>';
  }

  function para(children, opts) {
    opts = opts || {};
    var pPr = [];
    if (opts.rtl) pPr.push('<w:bidi/>');
    if (opts.align) pPr.push('<w:jc w:val="' + opts.align + '"/>');
    if (opts.tabs) pPr.push('<w:tabs><w:tab w:val="right" w:pos="' + opts.tabs + '"/></w:tabs>');
    if (opts.spaceBefore || opts.spaceAfter) {
      pPr.push('<w:spacing w:before="' + (opts.spaceBefore || 0) + '" w:after="' + (opts.spaceAfter || 0) + '"/>');
    }
    if (opts.border) pPr.push('<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="222222"/></w:pBdr>');
    if (opts.bullet) pPr.push('<w:ind w:left="360" w:hanging="200"/>');
    return '<w:p>' + (pPr.length ? '<w:pPr>' + pPr.join('') + '</w:pPr>' : '') + children + '</w:p>';
  }

  function renderDOCX(blocks, lang) {
    var rtl = lang === 'ar';
    var body = [];
    var TAB = 9360;
    blocks.forEach(function (b) {
      if (b.type === 'name') {
        body.push(para(run(b.text, { bold: true, size: 36, rtl: rtl, caps: !rtl }), { rtl: rtl, align: rtl ? 'right' : 'left', spaceAfter: 40 }));
      } else if (b.type === 'contact') {
        body.push(para(run(b.parts.join(' | '), { size: 18, color: '444444', rtl: rtl }), { rtl: rtl, align: rtl ? 'right' : 'left', spaceAfter: 120 }));
      } else if (b.type === 'section') {
        body.push(para(run(b.text, { bold: true, size: 22, rtl: rtl, caps: !rtl }), { rtl: rtl, align: rtl ? 'right' : 'left', border: true, spaceBefore: 180, spaceAfter: 80 }));
      } else if (b.type === 'para') {
        body.push(para(run(b.text, { size: 21, rtl: rtl }), { rtl: rtl, align: rtl ? 'right' : 'left', spaceAfter: 60 }));
      } else if (b.type === 'entry') {
        var row = run(b.left || '', { bold: true, size: 21, rtl: rtl });
        if (b.right) row += '<w:r><w:tab/></w:r>' + run(b.right, { size: 21, rtl: rtl });
        body.push(para(row, { rtl: rtl, tabs: TAB, align: rtl ? 'right' : 'left', spaceBefore: 80, spaceAfter: 20 }));
        if (b.sub) body.push(para(run(b.sub, { italic: true, size: 20, rtl: rtl }), { rtl: rtl, align: rtl ? 'right' : 'left', spaceAfter: 40 }));
        (b.bullets || []).forEach(function (x) {
          body.push(para(run('•  ' + x, { size: 21, rtl: rtl }), { rtl: rtl, align: rtl ? 'right' : 'left', bullet: true, spaceAfter: 20 }));
        });
        (b.extras || []).forEach(function (x) {
          body.push(para(run(x, { size: 19, color: '444444', rtl: rtl }), { rtl: rtl, align: rtl ? 'right' : 'left', spaceAfter: 40 }));
        });
      }
    });

    var sectPr = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>' +
      '<w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="850" w:header="708" w:footer="708" w:gutter="0"/>' +
      '</w:sectPr>';

    var doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<w:body>' + body.join('') + sectPr + '</w:body></w:document>';

    var styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:docDefaults><w:rPrDefault><w:rPr>' +
      '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Arial" w:eastAsia="Calibri"/>' +
      '<w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="en-US"/>' +
      '</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
      '</w:styles>';

    var settings = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:zoom w:percent="100"/>' +
      (rtl ? '<w:themeFontLang w:val="en-US" w:bidi="ar-SA"/>' : '<w:themeFontLang w:val="en-US"/>') +
      '<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>';

    var contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
      '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
      '</Types>';

    var rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
      '</Relationships>';

    var docRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' +
      '</Relationships>';

    var name = (blocks[0] && blocks[0].text) || 'CV';
    var core = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
      'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      '<dc:title>' + xmlEsc(name + ' — CV') + '</dc:title><dc:creator>' + xmlEsc(name) + '</dc:creator>' +
      '<cp:lastModifiedBy>' + xmlEsc(name) + '</cp:lastModifiedBy>' +
      '<dcterms:created xsi:type="dcterms:W3CDTF">' + new Date().toISOString() + '</dcterms:created>' +
      '</cp:coreProperties>';

    var enc = new TextEncoder();
    return zip([
      { name: '[Content_Types].xml', data: enc.encode(contentTypes) },
      { name: '_rels/.rels', data: enc.encode(rels) },
      { name: 'word/document.xml', data: enc.encode(doc) },
      { name: 'word/styles.xml', data: enc.encode(styles) },
      { name: 'word/settings.xml', data: enc.encode(settings) },
      { name: 'word/_rels/document.xml.rels', data: enc.encode(docRels) },
      { name: 'docProps/core.xml', data: enc.encode(core) }
    ]);
  }

  function download(data, filename, mime) {
    var blob = new Blob([data], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }

  global.CVExport = {
    buildBlocks: buildBlocks, renderHTML: renderHTML, renderTXT: renderTXT, renderDOCX: renderDOCX,
    download: download, zip: zip, crc32: crc32, DUTY_AR: DUTY_AR, SKILL_AR: SKILL_AR,
    HEADINGS: HEADINGS, DEGREE_AR: DEGREE_AR, LEVEL_AR: LEVEL_AR, MONTHS_AR: MONTHS_AR, QUANT_AR: QUANT_AR,
    STATUS_EN: STATUS_EN, STATUS_AR: STATUS_AR, LANG_AR: LANG_AR, pick: pick, esc: esc, monthToLang: monthToLang
  };
})(typeof window !== 'undefined' ? window : globalThis);
