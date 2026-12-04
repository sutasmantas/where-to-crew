(() => {
  const form = document.querySelector('#ski-vote');
  const name = document.querySelector('#ski-name');
  const save = document.querySelector('#ski-save');
  const status = document.querySelector('#ski-save-status');
  const loading = document.querySelector('#ski-loading');
  const calendar = document.querySelector('#ski-calendar');
  const grid = document.querySelector('#ski-date-options');
  const monthLabel = document.querySelector('#ski-month-label');
  const previousMonth = document.querySelector('#ski-month-prev');
  const nextMonth = document.querySelector('#ski-month-next');
  const picked = document.querySelector('#ski-picked');
  const noDates = document.querySelector('#ski-no-dates');
  const badgeLegend = document.querySelector('#ski-crew-key');
  const results = document.querySelector('#ski-results');
  const summary = document.querySelector('#ski-result-summary');
  const respondents = document.querySelector('#ski-respondents');
  const noUpcoming = document.querySelector('#ski-no-upcoming');
  const store = window.Store;

  if (!store || store.trip !== 'liepkalnis') {
    loading.textContent = 'The poll couldn’t load. Refresh the page to try again.';
    return;
  }

  const todayParts = new Intl.DateTimeFormat('en-GB', {
    year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Europe/Vilnius'
  }).formatToParts(new Date());
  const today = ['year', 'month', 'day'].map(part => todayParts.find(item => item.type === part).value).join('-');
  const monthFormat = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const resultFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const dayFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone: 'UTC' });
  const nicknameList = new Intl.ListFormat('en-GB');
  let view = dateFromKey(today.slice(0, 7) + '-01');
  let selected = new Map();
  let voterKey = '';
  let crewDates = new Map();
  let editedDates = false;
  let visibleDays = [];
  let drag = null;

  function dateFromKey(key) {
    return new Date(key + 'T12:00:00Z');
  }

  function dateKey(date) {
    return date.toISOString().slice(0, 10);
  }

  function validDate(key) {
    if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
    const date = dateFromKey(key);
    return Number.isFinite(date.getTime()) && dateKey(date) === key;
  }

  function selections(signup) {
    const dates = Array.isArray(signup?.dates) ? signup.dates : [];
    const preferred = new Set(Array.isArray(signup?.preferredDates) ? signup.preferredDates : []);
    return new Map(dates.filter(validDate).map(date => [date, preferred.has(date) ? 'preferred' : 'available']));
  }

  function restore(crew) {
    voterKey = store.key(name.value);
    if (editedDates || drag) return;
    const signup = crew[voterKey]?.signup;
    selected = selections(signup);
    noDates.checked = signup?.noDates === true && ![...selected.keys()].some(date => date >= today);
  }

  function renderResults(crew) {
    const votes = Object.entries(crew)
      .filter(([, entry]) => Array.isArray(entry?.signup?.dates))
      .map(([key, entry]) => ({
        key,
        nickname: (typeof entry.name === 'string' && entry.name.trim()) || key,
        days: selections(entry.signup),
        noDates: entry.signup.noDates === true
      }))
      .sort((a, b) => a.nickname.localeCompare(b.nickname));
    crewDates = new Map();
    const missingDates = [];
    const unavailable = [];
    for (const vote of votes) {
      let hasUpcoming = false;
      for (const [date, selection] of vote.days) {
        if (date < today) continue;
        hasUpcoming = true;
        const row = crewDates.get(date) || { date, available: [], preferred: [] };
        row.available.push(vote);
        if (selection === 'preferred') row.preferred.push(vote);
        crewDates.set(date, row);
      }
      if (!hasUpcoming) (vote.noDates ? unavailable : missingDates).push(vote);
    }

    const rankedDates = [...crewDates.values()].sort((a, b) =>
      b.available.length - a.available.length || b.preferred.length - a.preferred.length || a.date.localeCompare(b.date));
    const count = votes.length;
    summary.textContent = count
      ? count + (count === 1 ? ' response. ' : ' responses. ') + (rankedDates.length
        ? 'Ranked by availability, then by preference.'
        : 'No upcoming dates marked available.')
      : 'No responses yet. Saved dates will appear here.';
    respondents.hidden = !count;
    respondents.textContent = count ? 'Responses from ' + formatNicknames(votes) + '.' : '';
    noUpcoming.textContent = [
      missingDates.length && 'No upcoming dates saved for ' + formatNicknames(missingDates) + '.',
      unavailable.length && formatNicknames(unavailable) + ' can’t make any upcoming dates.'
    ].filter(Boolean).join(' ');
    noUpcoming.hidden = !noUpcoming.textContent;

    results.replaceChildren(...rankedDates.map(row => {
      const item = document.createElement('li');
      const date = document.createElement('time');
      const total = document.createElement('span');
      const people = document.createElement('dl');
      people.className = 'ski-crew-names';
      date.dateTime = row.date;
      date.textContent = resultFormat.format(dateFromKey(row.date));
      total.textContent = row.available.length + ' can make it · ' + row.preferred.length + ' prefer it';
      for (const [label, members] of [['Available', row.available], ['Preferred', row.preferred]]) {
        if (!members.length) continue;
        const term = document.createElement('dt');
        const names = document.createElement('dd');
        term.textContent = label;
        names.textContent = formatNicknames(members);
        people.append(term, names);
      }
      item.append(date, total, people);
      return item;
    }));
  }

  function formatNicknames(votes) {
    return nicknameList.format(votes.map(vote => vote.nickname));
  }

  function currentMode() {
    return calendar.querySelector('[name="date-mode"]:checked').value;
  }

  function isMarked(selection, mode) {
    return mode === 'preferred' ? selection === 'preferred' : Boolean(selection);
  }

  function renderSelection() {
    const mode = currentMode();
    let hasCrewBadges = false;
    for (const button of grid.querySelectorAll('[data-date]')) {
      const day = button.dataset.date;
      const selection = selected.get(day) || '';
      const others = crewDates.get(day)?.available.filter(vote => vote.key !== voterKey) || [];
      const badge = button.querySelector('.ski-day-count');
      badge.textContent = others.length || '';
      hasCrewBadges ||= others.length > 0;
      const crewLabel = others.length === 1 ? '1 other person available' : others.length + ' other people available';
      button.title = others.length ? 'Available: ' + formatNicknames(others) : '';
      button.dataset.selection = selection;
      button.setAttribute('aria-pressed', isMarked(selection, mode));
      button.setAttribute('aria-label', [
        dayFormat.format(dateFromKey(day)), selection, others.length ? crewLabel : ''
      ].filter(Boolean).join(', '));
    }
    badgeLegend.hidden = !hasCrewBadges;
    const upcoming = [...selected].filter(([date]) => date >= today);
    const favouriteCount = upcoming.filter(([, selection]) => selection === 'preferred').length;
    picked.textContent = upcoming.length + ' available · ' + favouriteCount + ' preferred';
  }

  function renderMonth() {
    monthLabel.textContent = monthFormat.format(view);
    previousMonth.disabled = dateKey(view).slice(0, 7) === today.slice(0, 7);
    const year = view.getUTCFullYear();
    const month = view.getUTCMonth();
    const dayCount = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const offset = (view.getUTCDay() + 6) % 7;
    visibleDays = [];
    const days = document.createDocumentFragment();
    for (let index = 0; index < offset; index++) {
      const blank = document.createElement('span');
      blank.setAttribute('aria-hidden', 'true');
      days.append(blank);
    }
    for (let day = 1; day <= dayCount; day++) {
      const key = dateKey(new Date(Date.UTC(year, month, day)));
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ski-day';
      button.dataset.date = key;
      const number = document.createElement('span');
      number.textContent = day;
      const badge = document.createElement('span');
      badge.className = 'ski-day-count';
      badge.setAttribute('aria-hidden', 'true');
      button.append(number, badge);
      button.disabled = key < today;
      if (key === today) button.setAttribute('aria-current', 'date');
      visibleDays.push(key);
      days.append(button);
    }
    grid.replaceChildren(days);
    renderSelection();
  }

  function moveMonth(step) {
    if (drag) return;
    view = new Date(Date.UTC(view.getUTCFullYear(), view.getUTCMonth() + step, 1, 12));
    renderMonth();
    if (previousMonth.disabled && step < 0) nextMonth.focus();
  }

  function applyRange(operation, end) {
    const first = Math.min(operation.start, end);
    const last = Math.max(operation.start, end);
    // Restore days outside the range when the pointer moves back toward the start.
    selected = new Map(operation.before);
    for (const date of visibleDays.slice(first, last + 1)) {
      if (date < today) continue;
      if (operation.mode === 'available') {
        if (!operation.mark) selected.delete(date);
        else if (!selected.has(date)) selected.set(date, 'available');
      } else if (operation.mark) {
        selected.set(date, 'preferred');
      } else if (selected.get(date) === 'preferred') {
        selected.set(date, 'available');
      }
    }
    renderSelection();
  }

  function beginSelection(day) {
    const mode = currentMode();
    editedDates = true;
    status.textContent = '';
    const operation = {
      start: visibleDays.indexOf(day), before: selected, noDatesBefore: noDates.checked, mode,
      mark: !isMarked(selected.get(day), mode)
    };
    noDates.checked = false;
    return operation;
  }

  function dayButton(target) {
    const button = target?.closest('[data-date]');
    return button && grid.contains(button) && !button.disabled ? button : null;
  }

  grid.addEventListener('pointerdown', event => {
    const button = dayButton(event.target);
    if (!button || calendar.disabled || drag || !event.isPrimary || event.button !== 0) return;
    const operation = beginSelection(button.dataset.date);
    drag = { ...operation, pointer: event.pointerId, end: operation.start };
    grid.setPointerCapture(event.pointerId);
    applyRange(drag, drag.end);
  });
  grid.addEventListener('pointermove', event => {
    if (drag?.pointer !== event.pointerId) return;
    const button = dayButton(document.elementFromPoint(event.clientX, event.clientY));
    if (!button) return;
    const end = visibleDays.indexOf(button.dataset.date);
    if (end === drag.end) return;
    drag.end = end;
    applyRange(drag, end);
  });
  grid.addEventListener('lostpointercapture', event => {
    if (drag?.pointer === event.pointerId) drag = null;
  });
  grid.addEventListener('pointercancel', event => {
    if (drag?.pointer !== event.pointerId) return;
    selected = drag.before;
    noDates.checked = drag.noDatesBefore;
    drag = null;
    renderSelection();
  });
  grid.addEventListener('click', event => {
    // Pointer input is handled above. A keyboard or assistive click toggles one day.
    const button = dayButton(event.target);
    if (!button || calendar.disabled || event.detail !== 0) return;
    const operation = beginSelection(button.dataset.date);
    applyRange(operation, operation.start);
  });

  function refresh() {
    const crew = store.cached();
    restore(crew);
    renderResults(crew);
    renderSelection();
  }

  function canUseNickname(nickname) {
    const key = nickname.toLowerCase().replace(/[^a-z0-9_ -]/g, '').trim();
    const identity = nickname.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return /[a-z0-9]/.test(key) && !(key in Object.prototype) && !(identity in Object.prototype);
  }

  name.value = store.me();
  name.addEventListener('input', () => name.setCustomValidity(''));
  name.addEventListener('change', () => {
    restore(store.cached());
    renderSelection();
  });
  previousMonth.addEventListener('click', () => moveMonth(-1));
  nextMonth.addEventListener('click', () => moveMonth(1));
  noDates.addEventListener('change', () => {
    editedDates = true;
    status.textContent = '';
    if (noDates.checked) {
      for (const date of selected.keys()) {
        if (date >= today) selected.delete(date);
      }
    }
  });
  calendar.addEventListener('change', renderSelection);
  window.addEventListener('wtc:crew-updated', refresh);
  renderMonth();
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

    const dates = [...selected.keys()].sort();
    if (!noDates.checked && !dates.some(date => date >= today)) {
      status.textContent = 'Select at least one upcoming date, or tick “I can’t make any upcoming dates.”';
      return;
    }
    const preferredDates = dates.filter(date => selected.get(date) === 'preferred');
    name.disabled = save.disabled = calendar.disabled = true;
    status.textContent = 'Saving your dates…';
    try {
      store.setMe(nickname);
      const result = await store.saveMine({ name: nickname, signup: { dates, preferredDates, noDates: noDates.checked } });
      if (!result) throw new Error('No response saved');
      status.textContent = result.synced ? 'Your dates are saved and shared.'
        : store.enabled ? 'Saved on this device. Your dates will sync when you reconnect.'
        : 'Saved on this device.';
      editedDates = false;
    } catch {
      status.textContent = 'Your dates couldn’t be saved. Try again.';
    } finally {
      name.disabled = save.disabled = calendar.disabled = false;
    }
  });
})();
