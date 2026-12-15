// Opening a page can fail when a new version of the site has just gone live, or when
// the browser has kept a bad copy of a file. This downloads fresh copies and reloads
// once; if that doesn't help, the error is passed on and the app shows a message.
const KEY = 'page-repair-at';

async function refreshFiles() {
  const urls = new Set(
    performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.startsWith(location.origin + '/assets/'))
  );
  const html = await (await fetch('/', { cache: 'reload' })).text();
  for (const [file] of html.matchAll(/\/assets\/[\w.-]+\.(?:js|css)/g)) urls.add(location.origin + file);
  // The main script names all the page files.
  for (const url of [...urls].filter((u) => /\/index-[\w-]+\.js$/.test(u))) {
    const js = await (await fetch(url, { cache: 'reload' })).text();
    for (const [file] of js.matchAll(/assets\/[\w.-]+\.(?:js|css)/g)) urls.add(`${location.origin}/${file}`);
    for (const [, file] of js.matchAll(/["'`]\.\/([\w.-]+\.js)["'`]/g)) urls.add(`${location.origin}/assets/${file}`);
  }
  // "reload" skips the browser's saved copy and replaces it.
  await Promise.allSettled([...urls].map((u) => fetch(u, { cache: 'reload' }).then((r) => r.arrayBuffer())));
}

export async function loadPage(load) {
  try {
    return await load();
  } catch (e) {
    const last = Number(sessionStorage.getItem(KEY)) || 0;
    if (!navigator.onLine || Date.now() - last < 60000) throw e;
    sessionStorage.setItem(KEY, String(Date.now()));
    await refreshFiles().catch(() => {});
    location.reload();
    return new Promise(() => {}); // keep showing "loading" until the reload happens
  }
}
