/**
 * Run inside eClass's own pages once the student has signed in (through the
 * University's SSO, which the app never sees). It reads, from pages the student
 * can open anyway, their courses & the links eClass gives them to their
 * calendar & each course's announcements, & hands back only those: the course
 * codes & titles & the tokens in the links. Signed out, it sends nothing.
 */
export const INJECTED_HARVEST = String.raw`
(function () {
  if (window.__uowmEclass || location.pathname.indexOf('/main/portfolio.php') !== 0) return;
  window.__uowmEclass = true;
  function send(message) {
    try { window.ReactNativeWebView.postMessage(JSON.stringify(message)); } catch (e) {}
  }
  function page(path) {
    return fetch(path, { credentials: 'include' }).then(function (r) { return r.text(); });
  }
  function parse(html) { return new DOMParser().parseFromString(html, 'text/html'); }
  function param(href, name) {
    try { return new URL(href, location.origin).searchParams.get(name); } catch (e) { return null; }
  }
  send({ type: 'eclass-progress', step: 'courses' });
  var courses = [];
  var seen = {};
  document.querySelectorAll('a[href*="/courses/"]').forEach(function (a) {
    var m = /\/courses\/([A-Za-z0-9_-]+)\//.exec(a.getAttribute('href') || '');
    if (!m) return;
    var title = (a.innerText || a.textContent || '').replace(/\s+/g, ' ').trim();
    if (!seen[m[1]]) { seen[m[1]] = { code: m[1], title: title, feedToken: null }; courses.push(seen[m[1]]); }
    else if (title.length > seen[m[1]].title.length) seen[m[1]].title = title;
  });
  var uid = null;
  var calendarToken = null;
  page('/main/personal_calendar/index.php').then(function (html) {
    parse(html).querySelectorAll('a[href*="icalendar.php"]').forEach(function (a) {
      var href = a.getAttribute('href') || '';
      if (param(href, 'token')) { uid = param(href, 'uid'); calendarToken = param(href, 'token'); }
    });
  }).catch(function () {}).then(function () {
    send({ type: 'eclass-progress', step: 'feeds', total: courses.length });
    return Promise.all(courses.map(function (course) {
      return page('/modules/announcements/index.php?course=' + encodeURIComponent(course.code)).then(function (html) {
        parse(html).querySelectorAll('a[href*="rss.php"]').forEach(function (a) {
          var href = a.getAttribute('href') || '';
          if (param(href, 'token')) { course.feedToken = param(href, 'token'); uid = uid || param(href, 'uid'); }
        });
      }).catch(function () {});
    }));
  }).then(function () {
    send({ type: 'eclass-link', link: { uid: uid, calendarToken: calendarToken, courses: courses } });
  });
})();
true;
`;

/** The page's message: progress, or the link once gathered. */
export type HarvestMessage =
  | { type: 'eclass-progress'; step: 'courses' | 'feeds'; total?: number }
  | { type: 'eclass-link'; link: unknown };

export function parseHarvestMessage(data: string): HarvestMessage | null {
  try {
    const message = JSON.parse(data) as { type?: unknown };
    return message.type === 'eclass-progress' || message.type === 'eclass-link'
      ? (message as HarvestMessage)
      : null;
  } catch {
    return null;
  }
}
