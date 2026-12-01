const navDiv = document.getElementById('nav');
const aboutBox = document.getElementById('qabout');
const floatLayer = document.getElementById('float-layer');

let projects = [];
let phrases = { openings: [], closings: [] };
let imageManifest = {};

init();

async function init() {
  try {
    const [data, manifest] = await Promise.all([
      fetchData(),
      fetchImageManifest()
    ]);

    imageManifest = manifest;
    phrases = data.phrases || phrases;
    projects = normalizeProjects(data.projects || []);

    renderNav(projects, phrases);

    setupNavigation();
    setupOutsideClicks();
    setupEmailButton();
    setupHoverPreview();

    routeFromHash();
  } catch (err) {
    console.error(err);
    navDiv.textContent = 'Total failure. Try again later.';
  }
}

async function fetchData() {
  const res = await fetch('data.json');
  return res.json();
}

async function fetchImageManifest() {
  try {
    const res = await fetch('images-manifest.json');
    return await res.json();
  } catch {
    return {};
  }
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

// data.json projects are plain objects; derive a routing slug from the
// shorthand and drop any entry missing a title/shorthand.
function normalizeProjects(items) {
  return items
    .filter(p => p && p.title && p.shorthand)
    .map((p, index) => {
      const slug = p.shorthand
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
      return { ...p, index, slug: slug || `project-${index}`, images: p.images || [] };
    });
}

// Trims trailing punctuation/whitespace so project descriptions join
// cleanly into one sentence — case (acronyms, names) is left untouched.
function cleanDescription(desc) {
  return (desc || 'more soon')
    .trim()
    .replace(/[.\s]+$/, '');
}

function pickPhrase() {
  const open = pick(phrases.openings) || '';
  const close = pick(phrases.closings) || '';
  return [open, close].filter(Boolean).join(' ');
}

const FADE_STAGGER = 15; // ms between each piece fading in

// Renders the whole sentence into the DOM immediately (readable from the
// first frame, good for scanning / SEO / screen readers), then runs a
// quick staggered opacity fade so it feels composed rather than mechanical.
function renderNav(projects, phrases) {
  navDiv.innerHTML = '';
  const pieces = [];

  const addPiece = el => { navDiv.appendChild(el); pieces.push(el); };
  const addText = str => navDiv.appendChild(document.createTextNode(str));

  // phrase + colon, wrapped so #about still routes to the bio view
  const aboutSpan = document.createElement('span');
  aboutSpan.id = 'about';
  aboutSpan.className = 'menu-item active';
  aboutSpan.dataset.slug = 'about';

  const aSpan = document.createElement('span');
  aSpan.id = 'a';
  aSpan.className = 'menu-text';
  aSpan.textContent = pickPhrase();
  aboutSpan.appendChild(aSpan);
  aboutSpan.appendChild(document.createTextNode(': '));
  addPiece(aboutSpan);

  const total = projects.length;
  projects.forEach((project, i) => {
    if (i > 0) {
      const conn = document.createElement('span');
      conn.className = 'conn';
      conn.textContent = i === total - 1 ? ', and ' : ', ';
      addPiece(conn);
    }
    const item = document.createElement('span');
    item.className = 'menu-item';
    item.dataset.slug = project.slug;
    item.innerHTML = cleanDescription(project.description);
    addPiece(item);
  });

  // small filled circle as a quiet end-of-sentence mark
  const end = document.createElement('span');
  end.className = 'end-mark';
  addPiece(end);
  addText('');

  // stagger the fade-in across every piece
  pieces.forEach((el, i) => {
    el.classList.add('fade');
    el.style.transitionDelay = `${i * FADE_STAGGER}ms`;
  });
  requestAnimationFrame(() =>
    requestAnimationFrame(() =>
      pieces.forEach(el => el.classList.add('in'))
    )
  );
}

// Smallest available variant for a given project image — used for the
// lightweight cursor-trailing hover preview.
function smallestImageUrl(src) {
  const filename = src.split('/').pop();
  const entry = imageManifest[filename];

  if (entry && entry.variants && entry.variants.length) {
    return `https://jschinkel.com/images/${entry.variants[0].file}`;
  }

  return `https://jschinkel.com${src}`;
}

// Builds a <picture> using the pre-generated webp variants when the
// manifest has them, falling back to the original file otherwise.
function buildResponsiveImage(src, alt) {
  const filename = src.split('/').pop();
  const entry = imageManifest[filename];
  const fallback = `https://jschinkel.com${src}`;

  if (!entry || !entry.variants || !entry.variants.length) {
    const img = document.createElement('img');
    img.src = fallback;
    img.alt = alt;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.className = 'image';
    return { el: img, fullSrc: fallback };
  }

  const picture = document.createElement('picture');

  const source = document.createElement('source');
  source.type = 'image/webp';
  source.srcset = entry.variants
    .map(v => `https://jschinkel.com/images/${v.file} ${v.w}w`)
    .join(', ');
  source.sizes = '(max-width: 767px) 45vw, 220px';
  picture.appendChild(source);

  const img = document.createElement('img');
  const largest = entry.variants[entry.variants.length - 1];
  img.src = `https://jschinkel.com/images/${largest.file}`;
  img.alt = alt;
  img.loading = 'lazy';
  img.decoding = 'async';
  img.width = entry.width;
  img.height = entry.height;
  img.className = 'image';
  picture.appendChild(img);

  return { el: picture, fullSrc: img.src };
}

function clearFloatLayer() {
  floatLayer.innerHTML = '';
  if (floatLayer._raf) {
    cancelAnimationFrame(floatLayer._raf);
    floatLayer._raf = null;
  }
}

// Images stack in the centre of the screen, staggered by small random
// x/y offsets (cards stay straight). Hovering an image brings it to the
// front and keeps it there — it only yields when another image is
// moused over.
function openProjectImages(project) {
  clearFloatLayer();
  if (!project || !project.images.length) return;

  const isMobile = window.innerWidth < 768;
  // Card width as a fraction of the viewport — large but not full-bleed
  const cardW = isMobile
    ? Math.round(window.innerWidth * 0.88)
    : Math.min(560, Math.round(window.innerWidth * 0.46));

  // How much each card is offset from centre — randomized translation
  // (no rotation) creates the messy stagger while keeping cards straight
  const spreadX = isMobile ? 34 : 78;
  const spreadY = isMobile ? 28 : 64;

  let topZ = 20 + project.images.length;

  const holders = project.images.map((src, i) => {
    const { el } = buildResponsiveImage(src, `${project.title} image`);

    const holder = document.createElement('div');
    holder.className = 'stack-img';
    holder.appendChild(el);

    // Offset from centre — each card nudged a little so edges peek out
    const offsetX = (Math.random() - 0.5) * spreadX * 2;
    const offsetY = (Math.random() - 0.5) * spreadY * 2;

    holder.style.width = `${cardW}px`;
    holder.style.zIndex = 20 + i;        // first in array = bottom
    holder.style.setProperty('--tx', `${offsetX.toFixed(1)}px`);
    holder.style.setProperty('--ty', `${offsetY.toFixed(1)}px`);
    holder.style.transitionDelay = `${i * 35}ms`;

    holder.addEventListener('mouseenter', () => {
      // Lift this card above everything
      topZ = Math.max(topZ, ...holders.map(h => parseInt(h.style.zIndex))) + 1;
      holder.style.zIndex = topZ;
    });
    // No mouseleave reset — z-index sticks until another card takes over

    floatLayer.appendChild(holder);
    return holder;
  });

  // Trigger the fade-in on next paint so transition fires
  requestAnimationFrame(() => {
    holders.forEach(h => h.classList.add('in'));
  });
}

function updateMetaUI(project) {
  const oldMeta = document.getElementById('meta-ui');

  if (!project) {
    oldMeta.classList.remove('active');
    return;
  }

  const meta = document.createElement(project.url ? 'a' : 'div');
  meta.id = 'meta-ui';

  if (project.url) {
    meta.href = project.url;
    meta.target = '_blank';
    meta.rel = 'noopener';
    meta.classList.add('is-link');
  }

  const inner = document.createElement('div');
  inner.className = 'meta-inner';
  inner.innerHTML = `
    ${project.year ? `<span class="meta-date">${project.year}</span>` : ''}
    <span class="meta-title">${project.shorthand}</span>${project.category ? `, ${project.category}` : ''}
    ${project.metadata ? `<br>${project.metadata.replace(/\n/g, '<br>')}` : ''}
  `;

  meta.appendChild(inner);
  oldMeta.replaceWith(meta);

  requestAnimationFrame(() => meta.classList.add('active'));
}

function closeActiveProject() {
  document.querySelectorAll('.menu-item.active').forEach(m =>
    m.classList.remove('active')
  );

  clearFloatLayer();
  aboutBox.classList.add('active');

  const meta = document.getElementById('meta-ui');
  if (meta) meta.classList.remove('active');

  history.pushState('', document.title, window.location.pathname);

  location.hash = 'about';
  routeFromHash();
}

function routeFromHash() {
  const slug = location.hash.replace('#', '') || 'about';
  const project = projects.find(p => p.slug === slug);

  document.querySelectorAll('.menu-item').forEach(item => {
    item.classList.toggle('active', item.dataset.slug === slug);
  });

  aboutBox.classList.toggle('active', !project);

  if (project) {
    openProjectImages(project);
  } else {
    clearFloatLayer();
  }

  updateMetaUI(project || null);
}

function setupHoverPreview() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;

  const preview = document.createElement('div');
  preview.className = 'hover-preview';
  preview.setAttribute('aria-hidden', 'true');
  const previewImg = document.createElement('img');
  preview.appendChild(previewImg);
  document.body.appendChild(preview);

  let activeSlug = null;
  const OFFSET_X = 22;
  const OFFSET_Y = 22;

  function position(e) {
    const w = preview.offsetWidth || 180;
    const h = preview.offsetHeight || 120;
    let x = e.clientX + OFFSET_X;
    let y = e.clientY + OFFSET_Y;

    if (x + w > window.innerWidth - 10) x = e.clientX - OFFSET_X - w;
    if (y + h > window.innerHeight - 10) y = e.clientY - OFFSET_Y - h;

    preview.style.transform = `translate(${x}px, ${y}px)`;
  }

  navDiv.addEventListener('mouseover', e => {
    const item = e.target.closest('.menu-item');
    if (!item || item.dataset.slug === activeSlug) return;

    const project = projects.find(p => p.slug === item.dataset.slug);
    if (!project || !project.images.length) {
      activeSlug = null;
      preview.classList.remove('active');
      return;
    }

    activeSlug = item.dataset.slug;
    previewImg.src = smallestImageUrl(project.images[0]);
    preview.classList.add('active');
  });

  navDiv.addEventListener('mousemove', e => {
    if (activeSlug) position(e);
  });

  navDiv.addEventListener('mouseleave', () => {
    activeSlug = null;
    preview.classList.remove('active');
  });
}

function setupNavigation() {
  navDiv.addEventListener('click', e => {
    const item = e.target.closest('.menu-item');
    if (!item) return;

    const slug = item.dataset.slug;
    const current = location.hash.replace('#', '');

    if (slug === current) {
      closeActiveProject();
    } else {
      location.hash = slug;
    }
  });

  window.addEventListener('hashchange', routeFromHash);
}

function setupEmailButton() {
  const btn = document.getElementById('email-copy');
  if (!btn) return;

  const email = btn.dataset.email;
  const label = btn.querySelector('.email-label');
  const defaultText = label.textContent;
  let resetTimer = null;

  btn.addEventListener('click', async e => {
    e.preventDefault();
    clearTimeout(resetTimer);

    try {
      await navigator.clipboard.writeText(email);
      label.textContent = 'copied! say hi ✦';
    } catch {
      window.location.href = `mailto:${email}`;
      return;
    }

    btn.classList.add('copied');
    resetTimer = setTimeout(() => {
      label.textContent = defaultText;
      btn.classList.remove('copied');
    }, 2200);
  });
}

// Clicking a floating image opens it in a new tab (handled by the
// anchor itself); clicking anywhere else outside the nav/about box/
// meta strip closes whatever project is open.
function setupOutsideClicks() {
  document.addEventListener('click', e => {
    if (
      e.target.closest('.stack-img') ||
      e.target.closest('#nav') ||
      e.target.closest('#qabout') ||
      e.target.closest('#meta-ui')
    ) return;

    closeActiveProject();
  });
}
