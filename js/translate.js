/**
 * TRADING — Custom Obsidian & Burgundy 1-Click Language Switcher
 * Wraps Google Translate silently while hiding default banners/tooltips.
 */

window.trGoogleTranslateInit = function () {
  if (window.google && google.translate && google.translate.TranslateElement) {
    new google.translate.TranslateElement(
      {
        pageLanguage: 'vi',
        includedLanguages: 'vi,en,zh-CN,ja,ko,fr',
        autoDisplay: false
      },
      'google_translate_element'
    );
  }
};

(function () {
  'use strict';

  var switcher = document.getElementById('tr-lang-switcher');
  var moreBtn = document.getElementById('tr-lang-more-btn');
  var menu = document.getElementById('tr-lang-menu');
  if (!switcher || !moreBtn || !menu) return;

  function getCookieLang() {
    var m = document.cookie.match(/(?:^|;\s*)googtrans=([^;]+)/);
    if (!m) return 'vi';
    var parts = decodeURIComponent(m[1]).split('/');
    return parts.length >= 3 && parts[2] ? parts[2] : 'vi';
  }

  function setGoogTransCookie(lang) {
    var host = window.location.hostname;
    var val = lang === 'vi' ? '' : '/vi/' + lang;
    var expire = lang === 'vi' ? '; expires=Thu, 01 Jan 1970 00:00:00 GMT' : '';
    document.cookie = 'googtrans=' + val + '; path=/' + expire;
    if (host && host.indexOf('.') !== -1) {
      document.cookie = 'googtrans=' + val + '; path=/; domain=.' + host + expire;
      document.cookie = 'googtrans=' + val + '; path=/; domain=' + host + expire;
    }
  }

  function updateActiveUI(lang) {
    switcher.querySelectorAll('.tr-lang-btn').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-lang') === lang);
    });
    menu.querySelectorAll('.tr-lang-opt').forEach(function (o) {
      o.classList.toggle('active', o.getAttribute('data-lang') === lang);
    });
    moreBtn.classList.toggle('active', lang !== 'vi' && lang !== 'en');
  }

  function applyLanguage(lang) {
    var prevLang = getCookieLang();
    setGoogTransCookie(lang);
    updateActiveUI(lang);
    menu.classList.remove('open');
    moreBtn.setAttribute('aria-expanded', 'false');

    if (lang === 'vi') {
      if (
        prevLang !== 'vi' ||
        document.documentElement.classList.contains('translated-ltr') ||
        document.documentElement.classList.contains('translated-rtl')
      ) {
        window.location.reload();
      }
      return;
    }

    var attempts = 0;
    function triggerCombo() {
      var combo = document.querySelector('.goog-te-combo');
      if (combo) {
        combo.value = lang;
        combo.dispatchEvent(new Event('change'));
        return;
      }
      attempts++;
      if (attempts < 25) {
        setTimeout(triggerCombo, 200);
      } else {
        window.location.reload();
      }
    }
    triggerCombo();
  }

  switcher.addEventListener('click', function (e) {
    var langTarget = e.target.closest('[data-lang]');
    if (langTarget) {
      e.preventDefault();
      e.stopPropagation();
      applyLanguage(langTarget.getAttribute('data-lang'));
      return;
    }
    if (e.target.closest('#tr-lang-more-btn')) {
      e.preventDefault();
      e.stopPropagation();
      var isOpen = menu.classList.toggle('open');
      moreBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    }
  });

  document.addEventListener('click', function (e) {
    if (!switcher.contains(e.target)) {
      menu.classList.remove('open');
      moreBtn.setAttribute('aria-expanded', 'false');
    }
  });

  updateActiveUI(getCookieLang());

  if (window.location.protocol !== 'file:' && !document.getElementById('tr-gt-script')) {
    var s = document.createElement('script');
    s.id = 'tr-gt-script';
    s.src = 'https://translate.google.com/translate_a/element.js?cb=trGoogleTranslateInit';
    s.async = true;
    document.body.appendChild(s);
  }
})();
