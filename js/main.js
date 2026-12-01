const sheetId = '1w10Z4aiZABMsu47t93x7Ire7xlTV4nq8colp7OG_JAE';
const apiKey = 'AIzaSyDNFXGwkDlGVMkOLFdob9X7j3IPyExLOhQ';

const ranges = {
  projects: 'projects!A2:H',
  phrases: 'phrases!A2:B'
};

const navDiv = document.getElementById('nav');
const aboutBox = document.getElementById('qabout');
const floatLayer = document.getElementById('float-layer');

let projects = [];
let imageManifest = {};

init();

async function init() {
  try {
    const [projectsRows, phrasesRows, manifest] = await Promise.all([
      fetchSheetRange(ranges.projects),
      fetchSheetRange(ranges.phrases),
      fetchImageManifest()
    ]);

    imageManifest = manifest;
    projects = normalizeProjects(projectsRows);

    renderNav(projects, phrasesRows);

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

async function fetchImageManifest() {
  try {
    const res = await fetch('images-manifest.json');
    return await res.json();
  } catch {
    return {};
  }
}

async function fetchSheetRange(range) {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${range}?key=${apiKey}`;
  const res = await fetch(url);
  const json = await res.json();
  return json.values || [];
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function normalizeProjects(rows) {
  return rows
    .map((row, index) => {
      const [
        title,
        shorthand,
        category,
        year,
        metadata,
        description,
        url,
        images
      ] = row;

      if (!title || !shorthand) return null;

      const slug = shorthand
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');

      return {
        index,
        slug: slug || `project-${index}`,
        title,
        shorthand,
        category,
        year,
        metadata,
        description,
        url,
        images: images
          ? images.split(',').map(i => i.trim())
          : []
      };
    })
    .filter(Boolean);
}

// Trims trailing punctuation/whitespace so project descriptions join
// cleanly into one sentence — case is left as-is from the sheet.
function cleanDescription(desc) {
  return (desc || 'more soon')
    .trim()
    .replace(/[.\s]+$/, '');
}

// Convert a phrase/description HTML string to plain text. This resolves
// entities like &shy; into their actual characters (a soft hyphen stays
// a soft hyphen), so typing it out char-by-char preserves the manual
// hyphenation the descriptions rely on.
function htmlToText(html) {
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  return tmp.textContent || '';
}

const INITIAL_COUNT = 7;
const TYPE_SPEED = 18; // ms per character

function renderNav(projects, phraseRows) {
  navDiv.innerHTML = '';

  // filled circle acts as both typing cursor and "show more" control
  const cursor = document.createElement('span');
  cursor.className = 'type-cursor';
  cursor.setAttribute('role', 'button');
  cursor.setAttribute('aria-label', 'Reveal remaining projects');
  cursor.tabIndex = 0;
  navDiv.appendChild(cursor);

  // ── phrase + colon, wrapped so #about still routes to the bio view ──
  const aboutSpan = document.createElement('span');
  aboutSpan.id = 'about';
  aboutSpan.className = 'menu-item active';
  aboutSpan.dataset.slug = 'about';

  const aSpan = document.createElement('span');
  aSpan.id = 'a';
  aSpan.className = 'menu-text';
  aboutSpan.appendChild(aSpan);

  const colonNode = document.createTextNode('');
  aboutSpan.appendChild(colonNode);
  navDiv.insertBefore(aboutSpan, cursor);

  const phraseText = htmlToText(pickPhrase(phraseRows));

  // A "step" is a single character appended to a specific node.
  const initialSteps = [];
  const restSteps = [];
  const pushChars = (steps, node, str) => {
    for (const ch of str) steps.push({ node, ch });
  };

  pushChars(initialSteps, aSpan, phraseText);
  pushChars(initialSteps, colonNode, ': ');

  const total = projects.length;
  const shown = Math.min(INITIAL_COUNT, total);
  const hasMore = total > INITIAL_COUNT;

  // connector that precedes project i in the full sentence
  const connectorFor = i => (i === total - 1 ? ', and ' : ', ');

  // build a project span (empty) inserted before the cursor
  const makeProjectSpan = project => {
    const item = document.createElement('span');
    item.className = 'menu-item';
    item.dataset.slug = project.slug;
    navDiv.insertBefore(item, cursor);
    return item;
  };
  const makeConnectorNode = () => {
    const node = document.createTextNode('');
    navDiv.insertBefore(node, cursor);
    return node;
  };

  // First batch (up to INITIAL_COUNT). connectorFor handles the ", and "
  // before the final item when the list isn't long enough to truncate.
  projects.slice(0, shown).forEach((project, i) => {
    if (i > 0) pushChars(initialSteps, makeConnectorNode(), connectorFor(i));
    pushChars(initialSteps, makeProjectSpan(project), htmlToText(cleanDescription(project.description)));
  });

  // Ellipsis node lives between the shown batch and the rest
  let ellipsisNode = null;
  if (hasMore) {
    ellipsisNode = makeConnectorNode();
    pushChars(initialSteps, ellipsisNode, '…');
  } else {
    pushChars(initialSteps, makeConnectorNode(), '.');
  }

  // Remaining batch, queued for when the circle is clicked
  if (hasMore) {
    projects.slice(shown).forEach((project, idx) => {
      const i = shown + idx;
      pushChars(restSteps, makeConnectorNode(), connectorFor(i));
      pushChars(restSteps, makeProjectSpan(project), htmlToText(cleanDescription(project.description)));
    });
    pushChars(restSteps, makeConnectorNode(), '.');
  }

  let typing = false;
  let expanded = !hasMore;

  const runSteps = (steps, done) => {
    typing = true;
    let i = 0;
    const step = () => {
      if (i >= steps.length) {
        typing = false;
        if (done) done();
        return;
      }
      const { node, ch } = steps[i++];
      node.textContent += ch;
      setTimeout(step, TYPE_SPEED);
    };
    step();
  };

  const expand = () => {
    if (typing || expanded) return;
    expanded = true;
    if (ellipsisNode) ellipsisNode.textContent = '';
    cursor.classList.remove('more');
    runSteps(restSteps);
  };

  cursor.addEventListener('click', expand);
  cursor.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      expand();
    }
  });

  runSteps(initialSteps, () => {
    if (hasMore) cursor.classList.add('more');
  });
}

function pickPhrase(rows) {
  if (!rows || !rows.length) return '';
  const openings = [];
  const closings = [];
  rows.forEach(([open, close]) => {
    if (open) openings.push(open);
    if (close) closings.push(close);
  });
  return pick(openings) + (pick(closings) || '');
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
