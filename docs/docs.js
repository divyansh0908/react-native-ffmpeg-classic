// Client-only documentation interactions; all pages and assets are generated locally.
const $ = s => document.querySelector(s);
const all = s => [...document.querySelectorAll(s)];
// Storage can be blocked, for example in private windows or local files.
const store = {
  get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Storage is optional; the current page remains usable.
    }
  },
};
// Apply the saved theme without changing the page structure.
function theme(dark) {
  document.documentElement.classList.toggle('dark', dark);
  $('#theme').textContent = dark ? '☀' : '☾';
}
theme(store.get('forge-theme') === 'dark');
$('#theme').onclick = () => {
  theme(!document.documentElement.classList.contains('dark'));
  store.set('forge-theme', document.documentElement.className);
};
$('#menu').onclick = () => {
  $('#menu').setAttribute('aria-expanded', $('nav').classList.toggle('open'));
};
const dialog = $('dialog'),
  field = $('dialog input');
function results() {
  const query = field.value.toLowerCase().trim();
  const list = $('dialog section');
  list.replaceChildren();
  // Page titles first, then section and method headings, then body text.
  const ranked = [[], [], []];
  for (const [key, title, group, sections] of docsIndex) {
    if ((title + ' ' + group).toLowerCase().includes(query)) {
      ranked[0].push([key, title, group, sections[0]]);
      continue;
    }
    const named = sections.filter(([heading]) =>
      heading.toLowerCase().includes(query)
    );
    for (const section of named) ranked[1].push([key, title, group, section]);
    const text = sections.find(([, , body]) =>
      body.toLowerCase().includes(query)
    );
    if (!named.length && text) ranked[2].push([key, title, group, text]);
  }
  for (const [key, title, group, [heading, anchor]] of ranked.flat()) {
    const link = document.createElement('a');
    link.href = key + '.html' + (anchor ? '#' + anchor : '');
    link.textContent = title + (heading ? ' · ' + heading : '');
    const label = document.createElement('small');
    label.textContent = group;
    link.append(label);
    list.append(link);
  }
  if (!list.children.length)
    list.textContent = 'No matching pages. Try “trim” or “plugin”.';
}
$('#search').onclick = () => {
  field.value = '';
  results();
  dialog.showModal();
  field.focus();
};
$('#close').onclick = () => dialog.close();
field.oninput = results;
field.onkeydown = e => {
  if (e.key === 'Escape') {
    e.preventDefault();
    dialog.close();
    return;
  }
  if (e.key === 'Enter') $('section a')?.click();
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    $('section a')?.focus();
  }
};
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    $('#search').click();
  }
  if (e.key === 'Escape' && $('nav.open')) $('#menu').click();
});
// Synchronize every package-manager tab and its visible command.
function manager(pm) {
  for (const tab of all('.managers button'))
    tab.setAttribute('aria-selected', tab.dataset.pm === pm);
  for (const pane of all('.pm pre')) pane.hidden = pane.dataset.pm !== pm;
}
for (const tab of all('.managers button'))
  tab.onclick = () => {
    manager(tab.dataset.pm);
    store.set('forge-pm', tab.dataset.pm);
  };
if ($('.managers')) manager(store.get('forge-pm') || 'npm');
for (const button of all('.copy'))
  button.onclick = async () => {
    const code = button
      .closest('.sample')
      .querySelector('pre:not([hidden]) code');
    const label = button.querySelector('span');
    clearTimeout(button.reset);
    try {
      await navigator.clipboard.writeText(code.textContent);
      button.classList.add('done');
      label.textContent = 'Copied';
    } catch {
      window.getSelection().selectAllChildren(code);
      label.textContent = 'Selected';
    }
    button.reset = setTimeout(() => {
      button.classList.remove('done');
      label.textContent = 'Copy';
    }, 1800);
  };
// Use the current scroll position to mark the corresponding outline entry.
function highlight() {
  const heads = all('main h2, main h3');
  const current =
    heads.filter(h => h.getBoundingClientRect().top < 130).pop() || heads[0];
  for (const a of all('.toc a'))
    a.classList.toggle('current', a.hash === '#' + current.id);
}
highlight();
window.addEventListener('scroll', highlight, { passive: true });
if ($('#editor')) {
  const start = $('#start'),
    end = $('#end');
  const numbers = all('#editor + .sample .s4');
  const update = event => {
    if (+start.value >= +end.value) {
      if (event.target === start) start.value = +end.value - 100;
      else end.value = +start.value + 100;
    }
    const a = +start.value,
      b = +end.value;
    const format = ms => (ms / 1000).toFixed(1) + 's';
    $('.selection').style.inset =
      '0 ' + (100 - b / 100) + '% 0 ' + a / 100 + '%';
    $('.times strong').textContent = format(b - a) + ' selected';
    all('output').forEach((el, i) => (el.value = format(i ? b : a)));
    numbers.forEach((el, i) => (el.textContent = i ? b : a));
  };
  start.oninput = end.oninput = update;
  update();
}
