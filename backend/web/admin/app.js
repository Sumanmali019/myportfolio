// Portfolio admin: a small hash-routed app over the REST API (/api/v1/admin). Each section is
// described by a schema (fields → form, columns → table), so adding a field is one line.

const API = '/api/v1/admin';

/** Chapters of the journey (src/content/scenes.ts). */
const SCENES = [
  '00-intro',
  '01-jadavpur',
  '02-graduation',
  '03-kolkata',
  '04-interview',
  '04-flight-hyd',
  '05-hyderabad',
  '07-flight-home',
  '08-interview',
  '09-leading',
  '09-cicd',
  '09-neura-apps',
  '10-open-source',
  '11-quiet-shelf',
  '11-khyaati',
  '15-departures',
];

/* ------------------------------------------------------------------ schemas */

const list = (name, label, hint) => ({
  name,
  label,
  type: 'list',
  wide: true,
  hint: hint ?? 'One per line',
});
const text = (name, label, extra = {}) => ({ name, label, type: 'text', ...extra });

const SECTIONS = {
  companies: {
    title: 'Companies',
    blurb: 'Your experience timeline: one entry per job.',
    singular: 'company',
    columns: [
      { label: 'Company', get: (c) => c.company },
      { label: 'Role', get: (c) => c.role },
      { label: 'Period', get: (c) => c.period },
      { label: 'Location', get: (c) => c.location },
    ],
    groups: [
      {
        legend: 'Job',
        fields: [
          text('id', 'ID', { idField: true, hint: 'e.g. neura-dynamics (cannot change later)' }),
          text('company', 'Company'),
          text('role', 'Role'),
          text('period', 'Period', { hint: 'e.g. May 2024 – Present' }),
          { name: 'start', label: 'Start year', type: 'number' },
          text('location', 'Location'),
        ],
      },
      {
        legend: 'Details',
        fields: [list('apps', 'Apps'), list('stack', 'Stack'), list('highlights', 'Highlights')],
      },
    ],
    blank: () => ({
      id: '',
      company: '',
      role: '',
      period: '',
      start: new Date().getFullYear(),
      location: '',
      apps: [],
      stack: [],
      highlights: [],
    }),
  },
  projects: {
    title: 'Projects',
    blurb: 'Sites, repositories and contributions with a link.',
    singular: 'project',
    columns: [
      { label: '', get: (p) => thumb(p.logo) },
      { label: 'Name', get: (p) => p.name },
      { label: 'Link', get: (p) => link(p.url) },
    ],
    groups: [
      {
        legend: 'Project',
        fields: [
          text('id', 'ID', { idField: true, hint: 'e.g. quiet-shelf' }),
          text('name', 'Name'),
          { name: 'url', label: 'Link', type: 'url', wide: true },
          { name: 'summary', label: 'Summary', type: 'textarea', wide: true },
          list('stack', 'Stack'),
          { name: 'logo', label: 'Logo', type: 'media', folder: 'projects', wide: true },
        ],
      },
    ],
    blank: () => ({ id: '', name: '', url: '', summary: '', stack: [], logo: '' }),
  },
  apps: {
    title: 'Apps',
    blurb: 'Apps shown in the journey: links, downloads and their screens on the desk monitor.',
    singular: 'app',
    columns: [
      { label: '', get: (a) => thumb(a.showcase?.logo) },
      { label: 'Name', get: (a) => a.name },
      { label: 'Company', get: (a) => a.company },
      { label: 'Chapter', get: (a) => a.scene },
      { label: 'Downloads', get: (a) => a.badge || (a.downloads ?? '—') },
      {
        label: 'Links',
        get: (a) =>
          [
            ['playStore', 'Play'],
            ['appStore', 'iOS'],
            ['web', 'Web'],
          ]
            .filter(([k]) => a.links?.[k])
            .map(([, l]) => `<span class="pill">${l}</span>`)
            .join(' ') || '<span class="pill pill--warn">none</span>',
      },
    ],
    groups: [
      {
        legend: 'App',
        fields: [
          text('id', 'ID', { idField: true, hint: 'e.g. qomix (matches its screens)' }),
          text('name', 'Name'),
          text('company', 'Company'),
          { name: 'scene', label: 'Chapter', type: 'select', options: SCENES },
          { name: 'summary', label: 'Summary', type: 'textarea', wide: true },
          text('role', 'Your role', { hint: 'Optional' }),
        ],
      },
      {
        legend: 'Downloads',
        fields: [
          {
            name: 'downloads',
            label: 'Download count',
            type: 'number',
            nullable: true,
            hint: 'Known installs: adds to the odometer. Leave empty if unknown.',
          },
          text('badge', 'Badge', { hint: 'e.g. 10K+ downloads' }),
        ],
      },
      {
        legend: 'Links',
        fields: [
          { name: 'links.playStore', label: 'Google Play', type: 'url' },
          { name: 'links.appStore', label: 'App Store', type: 'url' },
          { name: 'links.web', label: 'Website', type: 'url' },
          {
            name: 'links.primary',
            label: 'Main link (the shelf)',
            type: 'select',
            options: [
              ['', 'First available'],
              ['playStore', 'Google Play'],
              ['appStore', 'App Store'],
              ['web', 'Website'],
            ],
          },
        ],
      },
      {
        legend: 'On the desk monitor',
        optional: 'showcase',
        toggle: 'Show this app’s screens on the monitor',
        blank: () => ({ logo: '', about: '', stack: [], shots: [], accent: '#c8674a' }),
        fields: [
          { name: 'showcase.logo', label: 'Logo', type: 'media', folder: 'apps' },
          { name: 'showcase.accent', label: 'Accent colour', type: 'color' },
          { name: 'showcase.about', label: 'About', type: 'textarea', wide: true },
          list('showcase.stack', 'Stack'),
          {
            name: 'showcase.shots',
            label: 'Screenshots',
            type: 'repeat',
            wide: true,
            blank: () => ({ url: '', caption: '' }),
            fields: [
              { name: 'url', label: 'Image', type: 'media', folder: 'apps' },
              text('caption', 'Caption'),
            ],
          },
          {
            name: 'showcase.shotSeconds',
            label: 'Seconds per screen',
            type: 'number',
            nullable: true,
            step: 0.1,
          },
          {
            name: 'showcase.liveSeconds',
            label: 'Seconds on the live page',
            type: 'number',
            nullable: true,
            step: 0.1,
          },
          { name: 'showcase.personal', label: 'Personal project', type: 'bool' },
        ],
      },
      {
        legend: 'Play Store listing',
        optional: 'showcase.store',
        toggle: 'Show a store listing when it goes live',
        needs: 'showcase',
        blank: () => ({ title: '', publisher: '', downloads: '' }),
        fields: [
          text('showcase.store.title', 'Title'),
          text('showcase.store.publisher', 'Publisher'),
          text('showcase.store.downloads', 'Downloads text', { hint: 'e.g. 10K+' }),
          text('showcase.store.rating', 'Rating', { hint: 'e.g. 4.3★' }),
          text('showcase.store.reviews', 'Reviews', { hint: 'e.g. 53 reviews' }),
        ],
      },
      {
        legend: 'Live website',
        optional: 'showcase.site',
        toggle: 'It is a web app: show its site when it goes live',
        needs: 'showcase',
        blank: () => ({ url: '', title: '' }),
        fields: [
          { name: 'showcase.site.url', label: 'Site URL', type: 'url' },
          text('showcase.site.title', 'Site title'),
        ],
      },
    ],
    blank: () => ({
      id: '',
      name: '',
      company: '',
      scene: '03-kolkata',
      summary: '',
      links: {},
      showcase: null,
    }),
  },
  animations: {
    title: 'Animations',
    blurb:
      'Lottie animations the scenes play. Upload a file to replace one; reset to go back to the original.',
    singular: 'animation',
    columns: [
      { label: 'Name', get: (a) => a.name },
      { label: 'Chapter', get: (a) => a.scene || '—' },
      {
        label: 'File',
        get: (a) =>
          a.file
            ? `<span class="pill pill--ok">uploaded</span> <span class="muted">${a.info ? `${Math.round(((a.info.op - a.info.ip) / a.info.fr) * 10) / 10}s · ${a.info.layers} layers` : ''}</span>`
            : '<span class="pill">original</span>',
      },
      {
        label: 'Used',
        get: (a) => (a.wired ? 'in a scene' : '<span class="pill pill--warn">not yet</span>'),
      },
    ],
    groups: [
      {
        legend: 'Animation',
        fields: [
          text('id', 'Slot ID', {
            idField: true,
            hint: 'File name in src/assets/lottie, e.g. typing-top-view',
          }),
          text('name', 'Name'),
          { name: 'scene', label: 'Chapter', type: 'select', options: [['', '—'], ...SCENES] },
          { name: 'description', label: 'Description', type: 'textarea', wide: true },
        ],
      },
    ],
    blank: () => ({ id: '', name: '', scene: '', description: '', wired: false }),
    extra: animationExtra,
  },
};

const PROFILE = {
  groups: [
    {
      legend: 'About you',
      fields: [
        text('name', 'Name'),
        text('headline', 'Headline', { wide: true }),
        text('city', 'City'),
        text('status', 'Status', { hint: 'Optional, e.g. Open to roles' }),
        { name: 'intro', label: 'Intro', type: 'textarea', wide: true },
        { name: 'about', label: 'About', type: 'textarea', wide: true },
        {
          name: 'now',
          label: 'Now',
          type: 'textarea',
          wide: true,
          hint: 'Shown on the "Today" chapter',
        },
      ],
    },
    {
      legend: 'Contact',
      fields: [
        { name: 'contact.email', label: 'Email', type: 'email' },
        { name: 'contact.linkedin', label: 'LinkedIn', type: 'url' },
        { name: 'contact.github', label: 'GitHub', type: 'url' },
        {
          name: 'contact.resume',
          label: 'Résumé (PDF)',
          type: 'media',
          folder: 'resume',
          accept: 'application/pdf',
        },
      ],
    },
    {
      legend: 'Education',
      fields: [
        {
          name: 'education',
          label: 'Schools',
          type: 'repeat',
          wide: true,
          blank: () => ({ school: '', course: '', period: '', short: '' }),
          fields: [
            text('school', 'School'),
            text('course', 'Course'),
            text('period', 'Period'),
            text('short', 'Short name'),
          ],
        },
      ],
    },
    {
      legend: 'More',
      fields: [list('writing', 'Writing'), list('certifications', 'Certifications')],
    },
  ],
};

/* ------------------------------------------------------------------ helpers */

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const isBundled = (v) => typeof v === 'string' && v.startsWith('asset:');
/** A URL the admin can show for an image reference (bundled images via /site-assets/). */
const previewSrc = (v) => (isBundled(v) ? `/site-assets/${v.slice(6)}` : v);
const previewable = (v) =>
  typeof v === 'string' && /^(https?:|\/media\/|asset:)/.test(v) && !/\.(json|pdf)(\?|$)/.test(v);
function thumb(v) {
  if (previewable(v))
    return `<img class="thumb" src="${esc(previewSrc(v))}" alt="" onerror="this.style.visibility='hidden'">`;
  return `<span class="thumb" style="display:inline-block"></span>`;
}
function link(u) {
  return u
    ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40))}</a>`
    : '—';
}
const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
function setPath(o, p, v) {
  const ks = p.split('.');
  let cur = o;
  for (const k of ks.slice(0, -1)) {
    if (cur[k] == null || typeof cur[k] !== 'object') cur[k] = {};
    cur = cur[k];
  }
  cur[ks.at(-1)] = v;
}
function toast(msg, bad = false) {
  const el = document.createElement('div');
  el.className = `toast${bad ? ' toast--bad' : ''}`;
  el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), bad ? 6000 : 3200);
}
function confirmDialog(message, okLabel = 'Delete') {
  const d = $('#dialog');
  d.innerHTML = `<p>${esc(message)}</p><div class="actions"><button class="btn" value="cancel">Cancel</button><button class="btn btn--primary" value="ok">${esc(okLabel)}</button></div>`;
  return new Promise((resolve) => {
    d.querySelectorAll('button').forEach((b) =>
      b.addEventListener('click', () => {
        d.close();
        resolve(b.value === 'ok');
      }),
    );
    d.showModal();
  });
}

class ApiError extends Error {
  constructor(status, body) {
    super(body?.error || `HTTP ${status}`);
    this.status = status;
    this.fields = body?.fields || {};
  }
}
async function api(method, path, body) {
  const init = { method, headers: {} };
  if (body instanceof FormData) init.body = body;
  else if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const res = await fetch(path.startsWith('/') ? path : `${API}/${path}`, init);
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}
/** A list from the API (always an array, even when the server sends null). */
const getList = async (path) => (await api('GET', path)) ?? [];

async function upload(file, folder) {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('folder', folder || 'misc');
  return api('POST', 'media', fd);
}

/* ------------------------------------------------------------------ form renderer */

/**
 * Renders `groups` for `value` into a <form>. Returns { form, read(), showErrors(fields) }.
 * Values are edited in place on a deep copy.
 */
function buildForm(groups, value, { isNew }) {
  const data = structuredClone(value);
  const form = document.createElement('form');
  form.className = 'editor';
  form.noValidate = true;
  const fieldEls = new Map();

  const renderField = (f, getV, setV, keyPrefix = '') => {
    const wrap = document.createElement('div');
    wrap.className = `field${f.wide || f.type === 'repeat' ? ' field--wide' : ''}`;
    const id = `f-${(keyPrefix + f.name).replace(/[^a-z0-9]/gi, '-')}`;
    const v = getV();
    const label = f.type === 'bool' ? '' : `<label for="${id}">${esc(f.label)}</label>`;
    let input;
    switch (f.type) {
      case 'textarea':
        input = Object.assign(document.createElement('textarea'), { id, value: v ?? '' });
        input.addEventListener('input', () => setV(input.value));
        break;
      case 'list':
        input = Object.assign(document.createElement('textarea'), {
          id,
          value: (v ?? []).join('\n'),
        });
        input.addEventListener('input', () =>
          setV(
            input.value
              .split('\n')
              .map((s) => s.trim())
              .filter(Boolean),
          ),
        );
        break;
      case 'number':
        input = Object.assign(document.createElement('input'), {
          id,
          type: 'number',
          value: v ?? '',
          step: f.step ?? 1,
        });
        input.addEventListener('input', () =>
          setV(input.value === '' ? (f.nullable ? null : 0) : Number(input.value)),
        );
        break;
      case 'select': {
        input = document.createElement('select');
        input.id = id;
        for (const o of f.options) {
          const [val, lab] = Array.isArray(o) ? o : [o, o];
          input.append(new Option(lab, val, false, (v ?? '') === val));
        }
        input.addEventListener('change', () => setV(input.value));
        break;
      }
      case 'color': {
        input = document.createElement('div');
        input.className = 'color-row';
        const picker = Object.assign(document.createElement('input'), {
          type: 'color',
          value: v || '#c8674a',
        });
        const hex = Object.assign(document.createElement('input'), {
          id,
          type: 'text',
          value: v ?? '',
        });
        picker.addEventListener('input', () => {
          hex.value = picker.value;
          setV(picker.value);
        });
        hex.addEventListener('input', () => {
          if (/^#[0-9a-f]{6}$/i.test(hex.value)) picker.value = hex.value;
          setV(hex.value);
        });
        input.append(picker, hex);
        break;
      }
      case 'bool': {
        input = document.createElement('label');
        input.className = 'toggle';
        const cb = Object.assign(document.createElement('input'), {
          id,
          type: 'checkbox',
          checked: !!v,
        });
        cb.addEventListener('change', () => setV(cb.checked));
        input.append(cb, document.createTextNode(f.label));
        break;
      }
      case 'media': {
        input = document.createElement('div');
        input.className = 'media-row';
        const prev = document.createElement('div');
        const txt = Object.assign(document.createElement('input'), {
          id,
          type: 'text',
          value: v ?? '',
          placeholder: 'Upload, or paste a URL',
        });
        const file = Object.assign(document.createElement('input'), {
          type: 'file',
          hidden: true,
          accept: f.accept || 'image/*',
        });
        const btn = Object.assign(document.createElement('button'), {
          type: 'button',
          className: 'btn btn--sm',
          textContent: 'Upload',
        });
        const paint = () => {
          prev.innerHTML = previewable(txt.value)
            ? `<img src="${esc(previewSrc(txt.value))}" alt="">`
            : `<span class="bundled">${isBundled(txt.value) ? 'bundled' : txt.value ? 'file' : 'none'}</span>`;
          prev.firstElementChild.title = txt.value;
        };
        txt.addEventListener('input', () => {
          setV(txt.value);
          paint();
        });
        btn.addEventListener('click', () => file.click());
        file.addEventListener('change', async () => {
          if (!file.files?.[0]) return;
          btn.disabled = true;
          btn.textContent = 'Uploading…';
          try {
            const m = await upload(file.files[0], f.folder);
            txt.value = m.url;
            setV(m.url);
            paint();
          } catch (e) {
            toast(e.fields?.file || e.message, true);
          } finally {
            btn.disabled = false;
            btn.textContent = 'Upload';
            file.value = '';
          }
        });
        paint();
        input.append(prev, txt, btn, file);
        break;
      }
      case 'repeat': {
        input = document.createElement('div');
        input.className = 'repeat';
        const items = () => getV() ?? [];
        const draw = () => {
          input.innerHTML = '';
          items().forEach((item, i) => {
            const row = document.createElement('div');
            row.className = 'repeat__item';
            const fields = document.createElement('div');
            fields.className = 'repeat__fields';
            for (const sf of f.fields)
              fields.append(
                renderField(
                  sf,
                  () => item[sf.name],
                  (nv) => (item[sf.name] = nv),
                  `${keyPrefix}${f.name}[${i}].`,
                ),
              );
            const tools = document.createElement('div');
            tools.className = 'repeat__tools';
            const mk = (label, title, fn, disabled = false) => {
              const b = Object.assign(document.createElement('button'), {
                type: 'button',
                className: 'btn btn--sm btn--icon',
                textContent: label,
                title,
                disabled,
              });
              b.addEventListener('click', fn);
              return b;
            };
            tools.append(
              mk('↑', 'Move up', () => move(i, -1), i === 0),
              mk('↓', 'Move down', () => move(i, 1), i === items().length - 1),
              mk('✕', 'Remove', () => {
                items().splice(i, 1);
                draw();
              }),
            );
            row.append(fields, tools);
            input.append(row);
          });
          const add = Object.assign(document.createElement('button'), {
            type: 'button',
            className: 'btn btn--sm',
            textContent: `+ Add ${f.label.toLowerCase().replace(/s$/, '')}`,
          });
          add.addEventListener('click', () => {
            if (!getV()) setV([]);
            getV().push(f.blank());
            draw();
          });
          input.append(add);
        };
        const move = (i, d) => {
          const a = items();
          [a[i], a[i + d]] = [a[i + d], a[i]];
          draw();
        };
        draw();
        break;
      }
      default:
        input = Object.assign(document.createElement('input'), {
          id,
          type: f.type === 'url' || f.type === 'email' ? f.type : 'text',
          value: v ?? '',
        });
        if (f.idField && !isNew) input.readOnly = true;
        input.addEventListener('input', () => setV(input.value));
    }
    wrap.innerHTML = label;
    wrap.append(input);
    if (f.hint) wrap.insertAdjacentHTML('beforeend', `<span class="hint">${esc(f.hint)}</span>`);
    fieldEls.set(keyPrefix + f.name, wrap);
    return wrap;
  };

  for (const g of groups) {
    const fs = document.createElement('fieldset');
    fs.innerHTML = `<legend>${esc(g.legend)}</legend>`;
    const body = document.createElement('div');
    body.style.display = 'contents';
    const drawBody = () => {
      body.innerHTML = '';
      if (g.optional && getPath(data, g.optional) == null) return;
      for (const f of g.fields)
        body.append(
          renderField(
            f,
            () => getPath(data, f.name),
            (nv) => setPath(data, f.name, nv),
          ),
        );
    };
    if (g.optional) {
      const t = document.createElement('label');
      t.className = 'toggle field--wide';
      const cb = Object.assign(document.createElement('input'), {
        type: 'checkbox',
        checked: getPath(data, g.optional) != null,
      });
      cb.addEventListener('change', () => {
        if (g.needs && getPath(data, g.needs) == null) {
          cb.checked = false;
          toast('Turn on “On the desk monitor” first', true);
          return;
        }
        setPath(data, g.optional, cb.checked ? g.blank() : null);
        drawBody();
      });
      t.append(cb, document.createTextNode(g.toggle));
      fs.append(t);
    }
    drawBody();
    fs.append(body);
    form.append(fs);
  }

  const showErrors = (fields = {}) => {
    form.querySelectorAll('.error').forEach((e) => e.remove());
    form.querySelectorAll('.invalid').forEach((e) => e.classList.remove('invalid'));
    let first = null;
    for (const [path, msg] of Object.entries(fields)) {
      // "showcase.shots[1].url" → field key; list items "stack[2]" → the list field.
      const key = fieldEls.has(path) ? path : path.replace(/\[\d+\]$/, '');
      const el = fieldEls.get(key) ?? fieldEls.get(path.split('[')[0]);
      const target = el ?? form;
      target.classList.add('invalid');
      target.insertAdjacentHTML(
        'beforeend',
        `<span class="error">${esc(el ? msg : `${path}: ${msg}`)}</span>`,
      );
      first ??= target;
    }
    first?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  return { form, read: () => data, showErrors };
}

/** Clean empty optional strings / nulls the API does not need. */
function tidy(v) {
  if (Array.isArray(v)) return v.map(tidy);
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      if (x === undefined) continue;
      if (x === null && !['showcase', 'downloads'].includes(k)) continue;
      out[k] = tidy(x);
    }
    return out;
  }
  return v;
}

/* ------------------------------------------------------------------ pages */

const main = $('#main');
const counts = {};

function head(title, blurb, actions = '') {
  return `<div class="page-head"><div><h1>${esc(title)}</h1>${blurb ? `<p>${esc(blurb)}</p>` : ''}</div><div class="actions">${actions}</div></div>`;
}

async function dashboard() {
  const [companies, projects, apps, animations, publishes] = await Promise.all(
    ['companies', 'projects', 'apps', 'animations', 'publish'].map((p) => getList(p)),
  );
  Object.assign(counts, {
    companies: companies.length,
    projects: projects.length,
    apps: apps.length,
    animations: animations.length,
  });
  drawNav();
  const total = apps.reduce((n, a) => n + (a.downloads ?? 0), 0);
  const last = publishes[0];
  main.innerHTML =
    head(
      'Dashboard',
      'Edit content in the sections on the left, then publish to rebuild the site.',
    ) +
    `<div class="stats">
      ${[
        ['Companies', companies.length],
        ['Projects', projects.length],
        ['Apps', apps.length],
        ['Downloads counted', total.toLocaleString()],
        ['Animations replaced', animations.filter((a) => a.file).length],
      ]
        .map(([l, n]) => `<div class="card stat"><b>${n}</b><span class="muted">${l}</span></div>`)
        .join('')}
    </div>
    <div class="card"><h2>Last publish</h2>${last ? publishRow(last) : '<p class="muted">Never published from the admin.</p>'}</div>
    <div class="card"><h2>Apps missing links</h2>${
      apps
        .filter((a) => !a.links?.playStore && !a.links?.appStore && !a.links?.web)
        .map(
          (a) =>
            `<a class="btn btn--sm" href="#/apps/${encodeURIComponent(a.id)}">${esc(a.name)}</a>`,
        )
        .join(' ') || '<p class="muted">Every app has a link.</p>'
    }</div>`;
}

const STATUS = { triggered: 'ok', skipped: 'warn', failed: 'bad' };
const publishRow = (p) =>
  `<p><span class="pill pill--${STATUS[p.status]}">${esc(p.status)}</span> ${new Date(p.at).toLocaleString()} <span class="muted">${esc(p.message || '')}</span></p>`;

async function listPage(key) {
  const s = SECTIONS[key];
  const items = await getList(key);
  counts[key] = items.length;
  drawNav();
  main.innerHTML =
    head(
      s.title,
      s.blurb,
      `<a class="btn btn--primary" href="#/${key}/new">+ New ${s.singular}</a>`,
    ) +
    `<div class="card" style="padding:0">${
      items.length
        ? `<table><thead><tr>${s.columns.map((c) => `<th>${esc(c.label)}</th>`).join('')}<th></th></tr></thead><tbody>${items
            .map(
              (it, i) =>
                `<tr data-id="${esc(it.id)}">${s.columns.map((c) => `<td>${typeof c.get(it) === 'string' && c.get(it).startsWith('<') ? c.get(it) : esc(c.get(it))}</td>`).join('')}
                <td class="row-actions">
                  <button class="btn btn--sm btn--icon" data-move="-1" ${i === 0 ? 'disabled' : ''} title="Move up">↑</button>
                  <button class="btn btn--sm btn--icon" data-move="1" ${i === items.length - 1 ? 'disabled' : ''} title="Move down">↓</button>
                  <a class="btn btn--sm" href="#/${key}/${encodeURIComponent(it.id)}">Edit</a>
                  <button class="btn btn--sm btn--danger" data-delete>Delete</button>
                </td></tr>`,
            )
            .join('')}</tbody></table>`
        : `<div class="empty">No ${esc(s.title.toLowerCase())} yet.</div>`
    }</div>`;
  main.querySelectorAll('tr[data-id]').forEach((tr) => {
    const id = tr.dataset.id;
    tr.querySelector('[data-delete]').addEventListener('click', async () => {
      if (!(await confirmDialog(`Delete ${s.singular} “${id}”? This cannot be undone.`))) return;
      try {
        await api('DELETE', `${key}/${encodeURIComponent(id)}`);
        toast('Deleted');
        listPage(key);
      } catch (e) {
        toast(e.message, true);
      }
    });
    tr.querySelectorAll('[data-move]').forEach((b) =>
      b.addEventListener('click', async () => {
        const ids = items.map((x) => x.id);
        const i = ids.indexOf(id);
        const j = i + Number(b.dataset.move);
        [ids[i], ids[j]] = [ids[j], ids[i]];
        try {
          await api('PUT', `${key}/order`, { ids });
          listPage(key);
        } catch (e) {
          toast(e.message, true);
        }
      }),
    );
  });
}

async function editPage(key, id) {
  const s = SECTIONS[key];
  const isNew = id === 'new';
  const value = isNew ? s.blank() : await api('GET', `${key}/${encodeURIComponent(id)}`);
  main.innerHTML = head(
    isNew ? `New ${s.singular}` : value.name || value.company || id,
    isNew ? '' : `${s.title} · ${id}`,
    `<a class="btn" href="#/${key}">← Back</a>`,
  );
  const { form, read, showErrors } = buildForm(s.groups, value, { isNew });
  if (s.extra && !isNew) form.prepend(await s.extra(value));
  const bar = document.createElement('div');
  bar.className = 'sticky-actions';
  bar.innerHTML = `<a class="btn" href="#/${key}">Cancel</a><button class="btn btn--primary" type="submit">${isNew ? 'Create' : 'Save changes'}</button>`;
  form.append(bar);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = bar.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      const body = tidy(read());
      const saved = isNew
        ? await api('POST', key, body)
        : await api('PUT', `${key}/${encodeURIComponent(id)}`, body);
      toast(isNew ? 'Created' : 'Saved');
      showErrors();
      if (isNew) location.hash = `#/${key}/${encodeURIComponent(saved.id)}`;
    } catch (err) {
      showErrors(err.fields);
      toast(err.status === 422 ? 'Fix the highlighted fields' : err.message, true);
    } finally {
      btn.disabled = false;
    }
  });
  main.append(form);
}

/** Animations: the file card (preview, upload, reset) above the form. */
async function animationExtra(a) {
  const card = document.createElement('div');
  card.className = 'card';
  card.style.margin = '0';
  card.innerHTML = `<h2>Lottie file</h2>
    <p class="muted">${a.file ? `Uploaded: ${a.info ? `${a.info.w}×${a.info.h}, ${a.info.fr} fps, ${a.info.layers} layers` : ''}` : 'Using the animation bundled with the site.'}
    ${a.wired ? '' : ' This slot is not played by any scene yet: a developer wires new slots into a scene.'}</p>
    ${a.file ? '<div class="lottie-preview" id="lottie"></div>' : ''}
    <p class="muted">Keep layer names and timings when replacing an animation a scene plays: sounds and scene code follow them.</p>
    <div style="display:flex;gap:8px"><label class="btn btn--primary">Upload .json<input type="file" accept="application/json,.json" hidden></label>${a.file ? '<button class="btn" type="button" data-reset>Reset to original</button>' : ''}</div>`;
  card.querySelector('input[type=file]').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const fd = new FormData();
    fd.append('file', f);
    try {
      await api('POST', `animations/${encodeURIComponent(a.id)}/file`, fd);
      toast('Animation uploaded');
      editPage('animations', a.id);
    } catch (err) {
      toast(err.fields?.file || err.message, true);
    }
  });
  card.querySelector('[data-reset]')?.addEventListener('click', async () => {
    if (!(await confirmDialog('Go back to the animation bundled with the site?', 'Reset'))) return;
    await api('DELETE', `animations/${encodeURIComponent(a.id)}/file`);
    toast('Reset');
    editPage('animations', a.id);
  });
  if (a.file)
    loadLottie().then((lottie) =>
      lottie?.loadAnimation({
        container: card.querySelector('#lottie'),
        path: a.file,
        loop: true,
        autoplay: true,
        renderer: 'svg',
      }),
    );
  return card;
}
let lottiePromise;
function loadLottie() {
  lottiePromise ??= new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/lottie-web/5.12.2/lottie.min.js';
    s.onload = () => resolve(window.lottie);
    s.onerror = () => resolve(null);
    document.head.append(s);
  });
  return lottiePromise;
}

async function profilePage() {
  let value;
  try {
    value = await api('GET', 'profile');
  } catch (e) {
    if (e.status !== 404) throw e;
    value = { writing: [], education: [], certifications: [], contact: {} };
  }
  main.innerHTML = head('Profile', 'Who you are: shown across the journey and in the CV.');
  const { form, read, showErrors } = buildForm(PROFILE.groups, value, { isNew: false });
  const bar = document.createElement('div');
  bar.className = 'sticky-actions';
  bar.innerHTML = '<button class="btn btn--primary" type="submit">Save profile</button>';
  form.append(bar);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('PUT', 'profile', tidy(read()));
      showErrors();
      toast('Profile saved');
    } catch (err) {
      showErrors(err.fields);
      toast(err.status === 422 ? 'Fix the highlighted fields' : err.message, true);
    }
  });
  main.append(form);
}

async function mediaPage() {
  const items = await getList('media');
  items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  main.innerHTML =
    head(
      'Media',
      'Uploaded logos, screenshots, animations and files. Uploading the same file twice reuses it.',
    ) +
    `<label class="drop" id="drop">Drop files here, or <u>choose files</u><input type="file" multiple hidden></label>
    <div class="media-grid">${
      items
        .map(
          (m) => `<div class="card media-card" data-id="${esc(m.id)}">
        ${m.contentType.startsWith('image/') ? `<img src="${esc(m.url)}" alt="" loading="lazy">` : `<div class="file">${esc(m.contentType.split('/')[1])}</div>`}
        <span class="name" title="${esc(m.name)}">${esc(m.name)}</span>
        <span class="muted">${(m.size / 1024).toFixed(1)} KB</span>
        <div style="display:flex;gap:6px"><button class="btn btn--sm" data-copy>Copy URL</button><button class="btn btn--sm btn--danger" data-delete>Delete</button></div>
      </div>`,
        )
        .join('') || '<div class="empty">Nothing uploaded yet.</div>'
    }</div>`;
  const drop = $('#drop');
  const send = async (files) => {
    for (const f of files) {
      try {
        await upload(f, f.type === 'application/json' ? 'animations' : 'uploads');
        toast(`Uploaded ${f.name}`);
      } catch (e) {
        toast(`${f.name}: ${e.fields?.file || e.message}`, true);
      }
    }
    mediaPage();
  };
  drop.querySelector('input').addEventListener('change', (e) => send(e.target.files));
  drop.addEventListener('dragover', (e) => {
    e.preventDefault();
    drop.classList.add('is-over');
  });
  drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('is-over');
    send(e.dataTransfer.files);
  });
  main.querySelectorAll('.media-card').forEach((card) => {
    const m = items.find((x) => x.id === card.dataset.id);
    card.querySelector('[data-copy]').addEventListener('click', async () => {
      await navigator.clipboard.writeText(m.url);
      toast('URL copied');
    });
    card.querySelector('[data-delete]').addEventListener('click', async () => {
      if (!(await confirmDialog(`Delete ${m.name}? Anything still using it will break.`))) return;
      await api('DELETE', `media/${encodeURIComponent(m.id)}`);
      toast('Deleted');
      mediaPage();
    });
  });
}

async function publishPage() {
  const items = await getList('publish');
  main.innerHTML =
    head(
      'Publish',
      'Publishing checks the content and asks the host to rebuild the site from it (a deploy hook). Changes are live after the build, usually 1–2 minutes.',
      '<button class="btn btn--primary" id="pub-now">Publish now</button>',
    ) +
    `<div class="card">${items.length ? items.map(publishRow).join('') : '<p class="muted">No publishes yet.</p>'}</div>
    <div class="card"><h2>What the site builds from</h2><p class="muted">The public bundle: <a href="/api/v1/content" target="_blank">/api/v1/content</a></p></div>`;
  $('#pub-now').addEventListener('click', publish);
}

async function publish() {
  const btns = [$('#publish'), $('#pub-now')].filter(Boolean);
  btns.forEach((b) => (b.disabled = true));
  try {
    const r = await api('POST', 'publish');
    toast(
      r.status === 'triggered' ? 'Site rebuild started' : `Not published: ${r.message}`,
      r.status !== 'triggered',
    );
  } catch (e) {
    toast(e.message, true);
  } finally {
    btns.forEach((b) => (b.disabled = false));
    if (location.hash.startsWith('#/publish') || location.hash === '' || location.hash === '#/')
      route();
  }
}
$('#publish').addEventListener('click', publish);

/* ------------------------------------------------------------------ routing */

const NAV = [
  ['', 'Dashboard', '▦'],
  ['profile', 'Profile', '☺'],
  ['companies', 'Companies', '▤'],
  ['projects', 'Projects', '◆'],
  ['apps', 'Apps', '▣'],
  ['animations', 'Animations', '▶'],
  ['media', 'Media', '▧'],
  ['publish', 'Publish', '↑'],
];

function drawNav() {
  const cur = location.hash.replace(/^#\/?/, '').split('/')[0];
  $('#nav').innerHTML = NAV.map(
    ([k, l, i]) =>
      `<a href="#/${k}" ${cur === k ? 'aria-current="page"' : ''}><span aria-hidden="true">${i}</span>${l}${counts[k] != null ? `<span class="count">${counts[k]}</span>` : ''}</a>`,
  ).join('');
}

async function route() {
  const [key, id] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  drawNav();
  main.innerHTML = '<p class="muted">Loading…</p>';
  try {
    if (!key) await dashboard();
    else if (key === 'profile') await profilePage();
    else if (key === 'media') await mediaPage();
    else if (key === 'publish') await publishPage();
    else if (SECTIONS[key]) await (id ? editPage(key, id) : listPage(key));
    else main.innerHTML = head('Not found', 'That page does not exist.');
  } catch (e) {
    main.innerHTML = head('Something went wrong', e.message);
  }
  main.focus({ preventScroll: true });
}
window.addEventListener('hashchange', route);
route();
