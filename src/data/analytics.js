// Аналитика: PostHog. Токен проекта публичный (он всё равно виден в исходнике
// страницы), поэтому лежит в репозитории. Пока токен пустой — на сайте нет
// никакой аналитики (layout.html не подключает скрипт). Облако PostHog бывает
// US и EU — адреса должны совпадать с регионом проекта (Settings → Project →
// Project ID / API host). assetsHost — откуда грузится сам скрипт array.js;
// у PostHog он живёт на «*-assets.i.posthog.com». Если потом поставим
// реверс-прокси в nginx (/ingest/ → PostHog), apiHost меняется на свой домен,
// assetsHost и uiHost остаются.
export default {
  // События уходят только с этих хостов: превью shift.dev.intuition.team и
  // локальная продовая сборка отдают ту же сборку, но в статистику не попадают
  hosts: ["shift.dodobrands.io"],
  posthog: {
    token: "phc_wY57mS2S4XA8h4hX9xpkgAaNaUkptEyueiR4aJEGbGqm",
    apiHost: "https://us.i.posthog.com",
    assetsHost: "https://us-assets.i.posthog.com",
    uiHost: "https://us.posthog.com"
  }
};
