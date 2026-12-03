(() => {
  const dates = [
    '2026-12-12', '2026-12-13', '2026-12-19', '2026-12-20',
    '2027-01-09', '2027-01-10', '2027-01-16', '2027-01-17'
  ];
  const formatter = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Vilnius'
  });
  const form = document.querySelector('#ski-vote');
  const name = document.querySelector('#ski-name');
  const save = document.querySelector('#ski-save');
  const status = document.querySelector('#ski-save-status');
  const loading = document.querySelector('#ski-loading');
  const options = document.querySelector('#ski-date-options');
  const results = document.querySelector('#ski-results');
  const summary = document.querySelector('#ski-result-summary');
  const store = window.Store;
  const rows = new Map();
  let editedDates = false;

  if (!store || store.trip !== 'liepkalnis') {
    loading.textContent = 'The poll couldn’t load. Refresh the page to try again.';
    return;
  }

  function dateLabel(date) {
    return formatter.format(new Date(date + 'T12:00:00Z'));
  }

  function selections(signup) {
    const available = dates.filter(date => Array.isArray(signup?.dates) && signup.dates.includes(date));
    const preferred = available.filter(date => Array.isArray(signup?.preferredDates) && signup.preferredDates.includes(date));
    return { available, preferred };
  }

  function restore(crew) {
    if (editedDates) return;
    const { available, preferred } = selections(crew[store.key(name.value)]?.signup);
    for (const [date, controls] of rows) {
      controls.available.checked = available.includes(date);
      controls.preferred.checked = preferred.includes(date);
    }
  }

  function renderResults(crew) {
    const votes = Object.values(crew).filter(entry => Array.isArray(entry?.signup?.dates));
    const ballots = votes.map(entry => selections(entry.signup));
    const rankedDates = dates.map(date => ({
      date,
      available: ballots.filter(ballot => ballot.available.includes(date)).length,
      preferred: ballots.filter(ballot => ballot.preferred.includes(date)).length
    })).sort((a, b) => b.available - a.available || b.preferred - a.preferred || a.date.localeCompare(b.date));
    const count = votes.length;
    summary.textContent = count
      ? `${count} ${count === 1 ? 'response' : 'responses'}. Dates with the most availability come first.`
      : 'No responses yet. Saved dates will appear here.';

    results.replaceChildren(...rankedDates.filter(row => row.available).map(row => {
      const item = document.createElement('li');
      const date = document.createElement('time');
      const total = document.createElement('span');
      date.dateTime = row.date;
      date.textContent = dateLabel(row.date);
      total.textContent = `${row.available} can make it · ${row.preferred} prefer it`;
      item.append(date, total);
      return item;
    }));

    if (count && !results.children.length) {
      summary.textContent = `${count} ${count === 1 ? 'response' : 'responses'} so far. No dates marked available.`;
    }
  }

  for (const date of dates) {
    const row = document.createElement('div');
    const label = dateLabel(date);
    row.className = 'ski-date-row';
    row.innerHTML = `
      <time datetime="${date}">${label}</time>
      <label class="ski-check">
        <input type="checkbox" aria-label="Can make ${label}"><span>Can make it</span>
      </label>
      <label class="ski-check">
        <input type="checkbox" aria-label="Prefer ${label}"><span>Prefer it</span>
      </label>`;
    const [available, preferred] = row.querySelectorAll('input');
    rows.set(date, { available, preferred });
    available.addEventListener('change', () => {
      if (!available.checked) preferred.checked = false;
    });
    preferred.addEventListener('change', () => {
      if (preferred.checked) available.checked = true;
    });
    options.append(row);
  }

  function refresh() {
    const crew = store.cached();
    restore(crew);
    renderResults(crew);
  }

  function canUseNickname(nickname) {
    const key = nickname.toLowerCase().replace(/[^a-z0-9_ -]/g, '').trim();
    const identity = nickname.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return /[a-z0-9]/.test(key) && !(key in Object.prototype) && !(identity in Object.prototype);
  }

  name.value = store.me();
  name.addEventListener('input', () => name.setCustomValidity(''));
  name.addEventListener('change', () => restore(store.cached()));
  options.addEventListener('change', () => {
    editedDates = true;
    status.textContent = '';
  });
  window.addEventListener('wtc:crew-updated', refresh);
  refresh();
  if (location.protocol === 'file:') form.querySelector('[data-share-trip]').hidden = true;
  loading.hidden = true;
  form.hidden = false;

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const nickname = name.value.trim().replace(/\s+/g, ' ');
    if (!canUseNickname(nickname)) {
      name.setCustomValidity('Choose a nickname with at least one A–Z letter or number.');
      name.reportValidity();
      return;
    }

    const available = dates.filter(date => rows.get(date).available.checked);
    const preferred = available.filter(date => rows.get(date).preferred.checked);
    name.disabled = save.disabled = options.closest('fieldset').disabled = true;
    status.textContent = 'Saving your dates…';
    try {
      store.setMe(nickname);
      const result = await store.saveMine({ name: nickname, signup: { dates: available, preferredDates: preferred } });
      if (!result) throw new Error('No response saved');
      status.textContent = result.synced ? 'Your dates are saved and shared.'
        : store.enabled ? 'Saved on this device. Your dates will sync when you reconnect.'
        : 'Saved on this device.';
      editedDates = false;
    } catch {
      status.textContent = 'Your dates couldn’t be saved. Try again.';
    } finally {
      name.disabled = save.disabled = options.closest('fieldset').disabled = false;
    }
  });
})();
