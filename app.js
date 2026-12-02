'use strict';

// Each seed row contains a phone name, its SKU, and one status letter per storefront.
const storefronts = ['Northline Mobile', 'Juniper Wireless', 'Harbor Cell'];
const products = [
  ['Aster Nova X', 'AST-NVX-128', 'DDA'],
  ['Aster Nova X Pro', 'AST-NXP-256', 'AAD'],
  ['Aster Drift 5G', 'AST-DR5-128', 'ADA'],
  ['Cobalt Arc 8', 'COB-ARC-128', 'AAA'],
  ['Cobalt Arc 8 Plus', 'COB-ARP-256', 'DAD'],
  ['Cobalt Fuse Mini', 'COB-FMN-64', 'ADD'],
  ['Orion Atlas 5G', 'ORI-AT5-128', 'DAA'],
  ['Orion Atlas Ultra', 'ORI-ATU-256', 'AAD'],
  ['Orion Vale', 'ORI-VLE-64', 'DDD'],
  ['Solace Ridge 5G', 'SOL-RG5-128', 'AAA'],
  ['Solace Ridge Plus', 'SOL-RGP-256', 'ADA'],
  ['Solace Ember', 'SOL-EMB-128', 'DDA']
];
// Expand the seed letters into full status names, keyed by SKU for easy lookup.
const defaults = Object.fromEntries(products.map(([, sku, pattern]) => [
  sku, Array.from(pattern, value => value === 'A' ? 'Active' : 'Draft')
]));
const storageKey = 'store-switchboard:listings:v1';
// Cache the controls and create the Bootstrap panel and toast instances.
const get = id => document.getElementById(id);
const search = get('search');
const store = get('store');
const status = get('status');
const rows = get('rows');
const manager = get('manager');
const panel = bootstrap.Offcanvas.getOrCreateInstance(manager);
const toastElement = get('notification');
const toast = bootstrap.Toast.getOrCreateInstance(toastElement, { autohide: false });
const resetDialog = get('reset-dialog');
const apply = get('apply');
const storeOptions = get('store-options');
const review = get('review');

// Listings are the current state. The selected SKU identifies the open panel, and lastUpdate records one reversible change.
let listings = readListings();
let selectedSku;
let lastUpdate;

// Keep the demo usable when storage is unavailable or data has been cleared.
function readListings() {
  const initial = structuredClone(defaults);
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    // Restore only valid entries for known SKUs so outdated or malformed storage can fall back to demo values.
    for (const sku of Object.keys(initial)) {
      const values = saved?.[sku];
      if (Array.isArray(values) && values.length === storefronts.length &&
          values.every(value => value === 'Active' || value === 'Draft')) {
        initial[sku] = values;
      }
    }
  } catch {
    return initial;
  }
  return initial;
}

// Store listing statuses in this browser. The return value lets callers report storage failures.
function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(listings));
    return true;
  } catch {
    return false;
  }
}

function badge(value) {
  return `<span class="pill ${value.toLowerCase()}">${value}</span>`;
}

// Rebuild the table and summary from the current data and search controls.
function render() {
  const query = search.value.trim().toLowerCase();
  const storeIndex = store.value;
  const matches = products.filter(([name, sku]) => {
    const matchesSearch = name.toLowerCase().includes(query) || sku.toLowerCase().includes(query);
    const values = listings[sku];
    // With a storefront selected, check only its status. Otherwise, any storefront can match.
    const matchesStatus = !status.value || (storeIndex === ''
      ? values.includes(status.value)
      : values[Number(storeIndex)] === status.value);
    return matchesSearch && matchesStatus;
  });

  // All interpolated values come from the demo catalog or validated status values.
  rows.innerHTML = matches.map(([name, sku]) => `
    <tr role="row">
      <th scope="row" role="rowheader"><div class="product"><span class="phone-icon" aria-hidden="true"></span>${name}</div></th>
      <td role="cell"><code>${sku}</code></td>
      ${listings[sku].map((value, index) => `<td role="cell"><span class="mobile-label" aria-hidden="true">${storefronts[index]}</span>${badge(value)}</td>`).join('')}
      <td role="cell"><button class="btn btn-outline-primary manage" type="button" data-sku="${sku}" aria-label="Manage listings for ${name}">Manage listings</button></td>
    </tr>`).join('');

  get('results').textContent = `${matches.length} of ${products.length} phones`;
  get('catalog-table').hidden = matches.length === 0;
  get('empty').hidden = matches.length !== 0;
  // The summary cards count listings across the full catalog, even when the table is filtered.
  const allStatuses = Object.values(listings).flat();
  const activeCount = allStatuses.filter(value => value === 'Active').length;
  get('active-count').textContent = activeCount;
  get('draft-count').textContent = allStatuses.length - activeCount;
}

// Compare the selected storefronts with the target status. Return only entries that would change.
function updateReview() {
  const target = manager.querySelector('[name="target"]:checked')?.value;
  const checked = [...storeOptions.querySelectorAll('input:checked')];
  const changes = target ? checked
    .map(input => Number(input.value))
    .filter(index => listings[selectedSku][index] !== target)
    .map(index => ({ index, before: listings[selectedSku][index], after: target })) : [];
  apply.disabled = changes.length === 0;
  if (changes.length) {
    review.innerHTML = `<ul>${changes.map(({index, before, after}) =>
      `<li>${storefronts[index]}: ${before} → ${after}</li>`).join('')}</ul>`;
  } else {
    review.innerHTML = `<p>${checked.length && target ? 'Selected listings already have this status.' : 'Select storefronts and a target status.'}</p>`;
  }
  return changes;
}

// Build the panel for the selected phone using the latest status for every storefront.
function openListings(sku) {
  selectedSku = sku;
  get('selected-name').textContent = products.find(product => product[1] === sku)[0];
  get('selected-sku').textContent = sku;
  storeOptions.innerHTML = storefronts.map((name, index) => `
    <label class="store-option"><input type="checkbox" class="form-check-input" value="${index}" aria-label="${name}, currently ${listings[sku][index]}">
      ${name}${badge(listings[sku][index])}</label>`).join('');
  manager.querySelectorAll('[name="target"]').forEach(input => { input.checked = false; });
  updateReview();
  panel.show();
}

// Restore focus to the phone action, or to the result count if filtering removed the row.
function focusProduct(sku) {
  (rows.querySelector(`[data-sku="${sku}"]`) || get('results')).focus();
}

// Update the visible toast and announce the result to screen readers.
function notify(title, detail, canUndo = false) {
  get('undo').hidden = !canUndo;
  get('toast-title').textContent = title;
  get('toast-detail').textContent = detail;
  get('announcement').textContent = `${title}. ${detail}${canUndo ? ' Undo is available in the notification.' : ''}`;
  toast.show();
}

// Populate the storefront filter before wiring up the page controls.
storefronts.forEach((name, index) => store.add(new Option(name, index)));
search.addEventListener('input', render);
store.addEventListener('change', render);
status.addEventListener('change', render);
get('clear').addEventListener('click', () => {
  search.value = store.value = status.value = '';
  render();
  search.focus();
});
// Listen on the table body because rendering replaces the individual row buttons.
rows.addEventListener('click', event => {
  const button = event.target.closest('[data-sku]');
  if (button) openListings(button.dataset.sku);
});
manager.addEventListener('change', updateReview);
manager.addEventListener('hidden.bs.offcanvas', () => focusProduct(selectedSku));
// Keep the previous values for Undo, then save and render the new statuses.
apply.addEventListener('click', () => {
  const changes = updateReview();
  if (!changes.length) return;
  lastUpdate = { sku: selectedSku, changes };
  for (const { index, after } of changes) listings[selectedSku][index] = after;
  const stored = persist();
  render();
  panel.hide();
  notify('Listings updated', `${changes.length} ${changes.length === 1 ? 'storefront' : 'storefronts'} updated.${stored ? '' : ' Browser storage is unavailable.'}`, true);
});
// Restore and save the values from the most recent update.
get('undo').addEventListener('click', () => {
  if (!lastUpdate) return;
  const { sku, changes } = lastUpdate;
  for (const { index, before } of changes) listings[sku][index] = before;
  lastUpdate = undefined;
  const stored = persist();
  render();
  notify('Update undone', stored ? 'Previous statuses restored.' : 'Statuses restored for this session.');
  get('dismiss-toast').focus();
});
get('dismiss-toast').addEventListener('click', () => {
  if (document.activeElement === get('dismiss-toast')) {
    if (selectedSku) focusProduct(selectedSku);
    else get('reset').focus();
  }
});
get('reset').addEventListener('click', () => {
  resetDialog.returnValue = 'cancel';
  resetDialog.showModal();
});
// Reset both the listing data and Undo history only after explicit confirmation.
resetDialog.addEventListener('close', () => {
  if (resetDialog.returnValue !== 'reset') return;
  listings = structuredClone(defaults);
  lastUpdate = undefined;
  const stored = persist();
  render();
  notify('Demo data reset', stored ? 'Original statuses restored.' : 'Original statuses restored for this session.');
});
// Draw the initial table after the controls have been set up.
render();
