/* Аналитика сайта: PostHog. Конфиг и контекст страницы — window.shiftAnalytics
   (пишет layout.html из src/data/analytics.js и publications.js). Скрипт
   подключается только в продовой сборке и только при заданном токене.

   Что собираем:
   — $pageview / $pageleave — сам PostHog; pageview и на смену URL без перезагрузки
     (фильтры на /publications/ живут в query-строке), pageleave — с глубиной
     скролла, по ней видно дочитывание гайда;
   — наши события (ниже): поиск, клики по результатам, пины, скачивания,
     копирование цветов, открытие галереи, переключение языка, уходы по
     внешним ссылкам (в архив старого сайта — отдельным видом), 404.
   Ко всем событиям подмешиваются свойства страницы: lang, page_type, а у
   публикаций — pub_slug, pub_status и теги. Автокапчер кликов выключен:
   своих событий хватает, а шума от него много.

   Автокапчер и запись сессий управляются в настройках проекта PostHog,
   здесь ничего менять не нужно. */
(function () {
  var cfg = window.shiftAnalytics;
  if (!cfg || !cfg.token) return;
  // Та же продовая сборка лежит на превью и может открываться локально — не считаем
  if (cfg.hosts && cfg.hosts.indexOf(location.hostname) === -1) return;

  /* ---------- Загрузка PostHog ---------- */

  // События до загрузки библиотеки складываются в очередь
  var queue = [];
  var ready = false;
  function capture(name, props, options) {
    if (ready) window.posthog.capture(name, props, options);
    else queue.push([name, props, options]);
  }
  // Для событий перед уходом со страницы: отправить сразу, маяком
  var NOW = { send_instantly: true, transport: "sendBeacon" };

  var page = cfg.page || {};
  function pageProps() {
    var p = { lang: page.lang, page_type: page.type };
    if (page.slug) {
      p.pub_slug = page.slug;
      p.pub_status = page.status;
      p.pub_teams = page.teams;
      p.pub_markets = page.markets;
      p.pub_areas = page.areas;
      p.pub_collections = page.collections;
      p.pub_authors = page.authors;
    }
    return p;
  }

  var script = document.createElement("script");
  script.async = true;
  script.src = cfg.assetsHost + "/static/array.js";
  script.onload = function () {
    window.posthog.init(cfg.token, {
      api_host: cfg.apiHost,
      ui_host: cfg.uiHost,
      // Профили людей — только для identify(); у нас никто не логинится,
      // все анонимные (это и дешевле)
      person_profiles: "identified_only",
      // Pageview и при pushState — фильтры публикаций меняют URL без перезагрузки
      capture_pageview: "history_change",
      // Pageleave несёт глубину скролла предыдущего pageview
      capture_pageleave: true,
      autocapture: false,
      capture_dead_clicks: false,
      // Свойства страницы — ко всем событиям, включая $pageview и $pageleave
      before_send: function (event) {
        if (!event) return event;
        event.properties = Object.assign({}, event.properties, pageProps());
        return event;
      }
    });
    ready = true;
    queue.forEach(function (item) { window.posthog.capture(item[0], item[1], item[2]); });
    queue = [];
  };
  document.head.appendChild(script);

  /* ---------- Вспомогательное ---------- */

  var text = function (el) { return el ? el.textContent.replace(/\s+/g, " ").trim() : ""; };

  function linkKind(url) {
    var host = url.hostname;
    if (host === "shift-archive.intuition.team") return "archive";
    if (host === "t.me" || host === "telegram.me") return "telegram";
    if (/(^|\.)dodobrands\.io$/.test(host) || /(^|\.)dodopizza\./.test(host)) return "dodo";
    return "external";
  }

  /* ---------- Поиск ---------- */

  // search — запрос и число результатов, через полторы секунды после последнего
  // ввода (а не на каждую букву). Один и тот же запрос второй раз не шлём.
  var searchTimer = null;
  var lastQuery = "";
  function flushSearch(input) {
    clearTimeout(searchTimer);
    searchTimer = null;
    var query = input.value.trim();
    if (query.length < 2 || query === lastQuery) return;
    lastQuery = query;
    var root = input.closest(".search");
    var results = root ? root.querySelectorAll(".search-result").length : 0;
    capture("search", { query: query, results: results, has_results: results > 0 });
  }
  document.addEventListener("input", function (e) {
    var input = e.target.closest && e.target.closest(".search-input");
    if (!input) return;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () { flushSearch(input); }, 1500);
  });
  document.addEventListener("focusout", function (e) {
    var input = e.target.closest && e.target.closest(".search-input");
    if (input && searchTimer) flushSearch(input);
  });

  // search_result_click — что выбрали: человека, тег или публикацию, и на какой позиции
  function searchPick(li, input) {
    var a = li.querySelector("a");
    if (!a) return;
    var kind = li.classList.contains("person") ? "person" : li.classList.contains("tag") ? "tag" : "pub";
    var items = Array.prototype.slice.call(li.parentNode.querySelectorAll(".search-result"));
    capture("search_result_click", {
      query: input ? input.value.trim() : lastQuery,
      result_type: kind,
      href: a.getAttribute("href"),
      position: items.indexOf(li) + 1,
      results: items.length
    }, NOW);
  }
  document.addEventListener("click", function (e) {
    var li = e.target.closest && e.target.closest(".search-result");
    if (!li) return;
    var root = li.closest(".search");
    searchPick(li, root && root.querySelector(".search-input"));
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Enter") return;
    var input = e.target.closest && e.target.closest(".search-input");
    if (!input) return;
    var root = input.closest(".search");
    var panel = root && root.querySelector(".search-results");
    if (!panel || panel.hidden) return;
    var li = panel.querySelector(".search-result.is-active") || panel.querySelector(".search-result");
    if (li) searchPick(li, input);
  });

  /* ---------- Клики: пины, скачивания, копирование, галерея, язык, внешние ---------- */

  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t.closest) return;

    // pin_toggle — состояние после клика читаем из localStorage (там его держит pubs-table.js)
    var pin = t.closest(".ids__pubs--pin");
    if (pin) {
      var row = pin.closest(".ids__pubs--row");
      var slug = row && row.dataset.slug;
      var on = false;
      try { on = (JSON.parse(localStorage.getItem("shift:pins")) || []).indexOf(slug) !== -1; } catch (err) { /* приватный режим */ }
      var titleEl = row && row.querySelector(".ids__pubs--title a");
      capture("pin_toggle", { slug: slug, title: text(titleEl), on: on });
      return;
    }

    // copy — цвет из палитры (текст) или SVG-иконка
    var copy = t.closest(".ids__copy, .ids__icon-copy");
    if (copy) {
      var isIcon = copy.classList.contains("ids__icon-copy");
      var img = isIcon ? copy.querySelector("img") : null;
      capture("copy", {
        kind: isIcon ? "icon" : "text",
        value: isIcon ? (img ? img.getAttribute("src") : null) : (copy.dataset.copy || text(copy))
      });
      return;
    }

    var a = t.closest("a[href]");
    if (!a) return;
    var url;
    try { url = new URL(a.href, location.href); } catch (err) { return; }

    // download — ссылка из меню виджета скачивания (архивы в /cdn/)
    var menu = a.closest(".ids__download-menu");
    if (menu || /\.(zip|pdf|ai|eps|psd|indd|sketch|fig|key|pptx?|docx?|xlsx?|mp4|mov)$/i.test(url.pathname)) {
      var item = a.closest(".ids__download-item");
      capture("download", {
        url: url.href,
        file: url.pathname.split("/").pop(),
        item: text(item && item.querySelector("figcaption")),
        option: text(a).split("⋅")[0].trim()
      }, NOW);
      return;
    }

    // gallery_open — клик по картинке в галерее (PhotoSwipe перехватывает переход)
    if (a.closest("ids-gallery")) {
      capture("gallery_open", { src: a.getAttribute("href") });
      return;
    }

    // language_switch — переключалка в шапке (main.js ставит куку и переходит)
    if (a.closest(".switcher")) {
      capture("language_switch", { from: page.lang, to: a.dataset.locale === "en_US" ? "en" : "ru" }, NOW);
      return;
    }

    // outbound_click — уход на другой хост; архив старого сайта и телеграм помечены отдельно
    if (url.host !== location.host && /^https?:$/.test(url.protocol)) {
      capture("outbound_click", {
        url: url.href,
        host: url.hostname,
        kind: linkKind(url),
        text: text(a).slice(0, 120)
      }, NOW);
    }
  });

  /* ---------- 404 ---------- */

  if (page.type === "not-found") {
    capture("page_not_found", { path: location.pathname + location.search, referrer: document.referrer || null });
  }
})();
