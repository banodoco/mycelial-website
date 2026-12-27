// Both the standalone page and the journey use the same markup and data.
import { GRANTS, TRANSFERS, OWNERSHIP } from './data.js';
import { BLURBS } from './blurbs.js';

// Build detached rows only when the reader approaches an expansion button.
// The click handler uses the very same cache and can finish immediately if
// the browser never grants idle time. Never schedule work for a closed tab.
export function prepareNearby(button, count, makeRow) {
  if (!globalThis.IntersectionObserver || !globalThis.requestIdleCallback) return;
  let next = 0, pending = null, near = false, missed = false;
  const observer = new IntersectionObserver(entries => {
    // Both crossings can arrive together on a busy frame.
    near = entries[entries.length - 1].isIntersecting;
    if (near) {
      missed = false;
      pending ??= requestIdleCallback(step);
    } else if (pending !== null && globalThis.cancelIdleCallback) {
      cancelIdleCallback(pending);
      pending = null;
    }
  }, { rootMargin: '400px 0px' });
  function step(deadline) {
    pending = null;
    // A tab or the whole shadow reader can close before the exit record.
    if (!near || !button.isConnected || button.ownerDocument?.hidden || button.closest('[hidden]')
        || button.getRootNode().host?.closest('[hidden]')) return;
    const start = next;
    const until = performance.now() + 2;
    while (next < count && deadline.timeRemaining() > 2 && performance.now() < until) {
      makeRow(next++);
    }
    if (next === count) return observer.disconnect();
    // Allow one short idle period. After two empty slices, wait for
    // re-entry or let the click build any missing rows directly.
    if (next === start && missed) return;
    missed = next === start;
    pending = requestIdleCallback(step);
  }
  observer.observe(button);
}

export function initLedger(root) {
  // Retain the comparison if a remotely hosted illustration is unavailable.
  for (const image of root.querySelectorAll('.plate img')) {
    if (image.complete) image.hidden = !image.naturalWidth;
    else image.addEventListener('error', () => { image.hidden = true; }, { once: true });
  }

  /* ============================================================
     TABS — two corner-tick buttons over a hairline. Clicking or
     arrow-keying (left/right/home/end) switches the panel; the
     active tab is the only one in the tab order. ============================================================ */
  const tablist = root.querySelector('.tabs');
  const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));

  function selectTab(tab) {
    // Populate inactive panels only when first requested, while still
    // hidden. A keyboard turn and a click must expose the same complete list.
    const panel = tab.getAttribute('aria-controls');
    if (panel === 'panel-ownership' && !ordered) renderOwnership();
    if (panel === 'panel-contributors' && !entries) renderContributors();
    tabs.forEach((t) => {
      const active = t === tab;
      t.setAttribute('aria-selected', String(active));
      t.tabIndex = active ? 0 : -1;
      root.getElementById(t.getAttribute('aria-controls')).hidden = !active;
    });
  }

  tabs.forEach((t) => t.addEventListener('click', () => selectTab(t)));
  tablist.addEventListener('keydown', (e) => {
    const i = tabs.indexOf(root.activeElement);
    if (i === -1) return;
    let next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    if (next === -1) return;
    e.preventDefault();
    selectTab(tabs[next]);
    tabs[next].focus();
  });

  /* ============================================================
     GRANTS — raw strings are `|`-separated segments; a segment is
     `GROUPNAME: name;name;...` or a bare run of names (pre-group
     months, and any trailing segment without a prefix). Each group
     renders as a small-caps gold chip + middot; names are joined
     by thin middots. Newest month first from data.js; 3 rows at
     first, "Show more" reveals the rest. ============================================================ */
  const GRANT_ROWS_VISIBLE = 3;
  const grantsBody = root.querySelector('.grants-table tbody');
  const grantsMore = root.getElementById('grants-more');
  const grantsMoreLabel = root.getElementById('grants-more-label');

  function parseGrantSegment(seg) {
    seg = seg.trim();
    const m = seg.match(/^([^:]+):(.*)$/s);
    if (m) {
      return { group: m[1].trim(), names: m[2].split(';').map((s) => s.trim()).filter(Boolean) };
    }
    return { group: null, names: seg.split(';').map((s) => s.trim()).filter(Boolean) };
  }

  function middot() {
    const s = document.createElement('span');
    s.className = 'grant-sep';
    s.textContent = '\u00b7';
    return s;
  }

  const grantRows = [];
  function grantFor(i) {
    if (grantRows[i]) return grantRows[i];
    const row = GRANTS[i];
    const tr = document.createElement('tr');

    const month = document.createElement('td');
    month.className = 'month';
    month.textContent = row.month;

    const cell = document.createElement('td');
    cell.className = 'grants';
    /* each group segment is its own line — run inline, the last name of one
       group collides with the next group's chip */
    for (const seg of row.grants.split('|').map(parseGrantSegment)) {
      const line = document.createElement('div');
      line.className = 'grant-seg';
      if (seg.group) {
        const chip = document.createElement('span');
        chip.className = 'grant-group';
        chip.textContent = seg.group;
        line.appendChild(chip);
      }
      seg.names.forEach((name, i) => {
        if (i > 0) line.appendChild(middot());
        const n = document.createElement('span');
        n.className = 'grant-name';
        n.textContent = name;
        line.appendChild(n);
      });
      cell.appendChild(line);
    }
    tr.append(month, cell);
    grantRows[i] = tr;
    return tr;
  }

  function renderGrants(end) {
    const frag = document.createDocumentFragment();
    for (let i = grantsBody.rows.length; i < end; i++) frag.appendChild(grantFor(i));
    grantsBody.appendChild(frag);
  }

  let grantsExpanded = false;
  function applyGrantsVisibility() {
    if (grantsExpanded && grantsBody.rows.length < GRANTS.length) renderGrants(GRANTS.length);
    const rows = Array.from(grantsBody.rows);
    rows.forEach((r, i) => { r.hidden = !grantsExpanded && i >= GRANT_ROWS_VISIBLE; });
    grantsMoreLabel.textContent = grantsExpanded ? 'Show less' : `Show all ${GRANTS.length} months`;
  }
  grantsMore.addEventListener('click', () => {
    grantsExpanded = !grantsExpanded;
    applyGrantsVisibility();
  });

  /* ============================================================
     TRANSFERS — four columns, amount in gold tabular numerals. ============================================================ */
  const transfersBody = root.querySelector('.transfers-table tbody');
  for (const t of TRANSFERS) {
    const tr = document.createElement('tr');
    for (const key of ['from', 'to', 'amount', 'date']) {
      const td = document.createElement('td');
      if (key === 'amount') td.className = 'amount';
      td.textContent = t[key];
      tr.appendChild(td);
    }
    transfersBody.appendChild(tr);
  }

  /* ============================================================
     OWNERSHIP — 370 rows, sorted granted desc by default, 25 shown
     until "Show all". Headers sort (asc/desc with a gold arrow);
     the filter narrows by username substring as you type; the
     granted cell carries a micro-bar proportional to
     granted/max(granted). Percentages are each user's share of
     the column's total, to 4 decimals. ============================================================ */
  const OWNERSHIP_PAGE = 25;
  const ownershipBody = root.querySelector('.ownership-table tbody');
  const ownershipMore = root.getElementById('ownership-more');
  const ownershipMoreLabel = root.getElementById('ownership-more-label');
  const filterInput = root.getElementById('ownership-filter');
  const countLine = root.getElementById('ownership-count');
  const sortButtons = Array.from(root.querySelectorAll('.ownership-table .sort-btn'));

  const maxGranted = Math.max(...OWNERSHIP.map((o) => o.granted));
  /* The ledger's own numbers, printed as banodoco.ai/ownership prints them —
     toFixed(4) on the stored value. Never recomputed: the mirror must show
     the figures the source of record shows, rounding artefacts and all. */
  const pct = (v) => v.toFixed(4) + '%';

  let sortKey = 'granted';
  let sortDir = 'desc';
  let ownershipExpanded = false;
  let filterText = '';
  let ordered = null;
  const tableRows = new Map();

  // Searches preserve sort order. Keep the matching nodes in place when
  // narrowing a result, and reuse detached nodes as the query is erased.
  function reconcile(parent, next) {
    const keep = new Set(next);
    for (let node = parent.firstChild; node;) {
      const after = node.nextSibling;
      if (!keep.has(node)) node.remove();
      node = after;
    }
    let before = parent.firstChild;
    for (const node of next) {
      if (before === node) before = node.nextSibling;
      else if (node.parentNode === parent && parent.moveBefore) parent.moveBefore(node, before);
      else parent.insertBefore(node, before);
    }
  }

  function visibleRows() {
    const q = filterText.toLowerCase();
    if (!ordered) {
      const dir = sortDir === 'asc' ? 1 : -1;
      ordered = [...OWNERSHIP].sort((a, b) => {
        if (sortKey === 'username') return a.username.localeCompare(b.username) * dir;
        return (a[sortKey] - b[sortKey]) * dir;
      });
    }
    return q ? ordered.filter(o => o.username.toLowerCase().includes(q)) : ordered;
  }

  function syncSortIndicators() {
    sortButtons.forEach((btn) => {
      const th = btn.closest('th');
      const active = btn.dataset.key === sortKey;
      th.setAttribute('aria-sort', active ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none');
      btn.querySelector('.arrow').textContent = active && sortDir === 'asc' ? '\u2191' : '\u2193';
    });
  }

  function rowFor(o) {
    if (tableRows.has(o)) return tableRows.get(o);
    const tr = document.createElement('tr');

    const user = document.createElement('td');
    user.className = 'contributor';
    user.textContent = o.username;
    const blurb = BLURBS[o.username.toLowerCase()];
    if (blurb) {
      user.classList.add('has-reason');
      user.dataset.reason = blurb;
      user.tabIndex = 0;
      user.setAttribute('aria-label', `${o.username}: ${blurb}`);
    }

    const granted = document.createElement('td');
    granted.className = 'num';
    const gNum = document.createElement('span');
    gNum.textContent = pct(o.granted);
    const bar = document.createElement('span');
    bar.className = 'microbar';
    const fill = document.createElement('i');
    fill.style.width = `${maxGranted > 0 ? (o.granted / maxGranted) * 100 : 0}%`;
    bar.appendChild(fill);
    granted.append(gNum, bar);

    const total = document.createElement('td');
    total.className = 'num';
    total.textContent = pct(o.total);

    tr.append(user, granted, total);
    tableRows.set(o, tr);
    return tr;
  }

  function renderOwnership() {
    const rows = visibleRows();
    const shown = ownershipExpanded ? rows : rows.slice(0, OWNERSHIP_PAGE);
    reconcile(ownershipBody, shown.map(rowFor));

    countLine.textContent = filterText.trim()
      ? `${rows.length} of ${OWNERSHIP.length} contributors`
      : `${OWNERSHIP.length} contributors \u00b7 100% shared`;
    ownershipMoreLabel.textContent = ownershipExpanded
      ? `Show first ${OWNERSHIP_PAGE}`
      : `Show all ${OWNERSHIP.length} contributors`;
    ownershipMore.hidden = rows.length <= OWNERSHIP_PAGE;
    syncSortIndicators();
  }

  sortButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.key;
      if (key === sortKey) {
        sortDir = sortDir === 'asc' ? 'desc' : 'asc';
      } else {
        sortKey = key;
        sortDir = key === 'username' ? 'asc' : 'desc';
      }
      ordered = null;
      renderOwnership();
    });
  });

  filterInput.addEventListener('input', () => {
    filterText = filterInput.value;
    renderOwnership();
  });

  ownershipMore.addEventListener('click', () => {
    ownershipExpanded = !ownershipExpanded;
    renderOwnership();
  });

  /* ============================================================
     CONTRIBUTORS — the same ledger as a readable list: every
     owner alphabetically, name + the reason line (researched or
     category fallback) as body text, so the descriptions read
     without hovering. Filter matches name or reason text. ============================================================ */
  const contributorsList = root.getElementById('contributors-list');
  const contributorsFilter = root.getElementById('contributors-filter');
  const contributorsCount = root.getElementById('contributors-count');

  let entries = null;
  function itemFor(e) {
    if (e.item) return e.item;
    const li = document.createElement('li');
    li.className = 'contributor-item';
    const name = document.createElement('span');
    name.className = 'contributor-name';
    name.textContent = e.name;
    li.appendChild(name);
    if (e.reason) {
      const why = document.createElement('span');
      why.className = 'contributor-why';
      why.textContent = e.reason;
      li.appendChild(why);
    }
    e.item = li;
    return li;
  }

  function renderContributors() {
    if (!entries) entries = OWNERSHIP.map(o => {
      const key = o.username.toLowerCase();
      const reason = BLURBS[key];
      return { name: o.username, key, reason, reasonKey: reason?.toLowerCase() };
    });
    const q = contributorsFilter.value.toLowerCase();
    const matches = q ? entries.filter(e => e.key.includes(q) || e.reasonKey?.includes(q)) : entries;
    reconcile(contributorsList, matches.map(itemFor));
    contributorsCount.textContent = `${matches.length} of ${OWNERSHIP.length} contributors`;
  }

  contributorsFilter.addEventListener('input', renderContributors);

  /* --- boot --- */
  renderGrants(Math.min(GRANT_ROWS_VISIBLE, GRANTS.length));
  applyGrantsVisibility();
  selectTab(tabs.find(tab => tab.getAttribute('aria-selected') === 'true'));
  prepareNearby(grantsMore, GRANTS.length, grantFor);
  prepareNearby(ownershipMore, OWNERSHIP.length, i => rowFor(OWNERSHIP[i]));
}
