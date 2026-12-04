'use strict';

/* Reviewer dashboard: list, filter, search, approve and request changes. */

const FILTERS = ['All', STATUS.PENDING, STATUS.APPROVED, STATUS.CHANGES_REQUESTED];

const state = {
  submissions: [],
  filter: 'All',
  query: '',
  loading: true,
  loadError: null,
  busyIds: new Set(), // submissions with a review request in flight
  flashId: null,
};

const els = {
  stats: document.getElementById('stats'),
  filters: document.getElementById('filters'),
  list: document.getElementById('list'),
  search: document.getElementById('search'),
  refresh: document.getElementById('refresh-btn'),
  modal: document.getElementById('modal'),
  modalProject: document.getElementById('modal-project'),
  feedback: document.getElementById('feedback'),
  feedbackError: document.getElementById('feedback-error'),
  feedbackCount: document.getElementById('feedback-count'),
  modalSubmit: document.getElementById('modal-submit'),
  modalCancel: document.getElementById('modal-cancel'),
};

let modalTarget = null; // submission being reviewed in the modal
let modalOpener = null; // element to return focus to

const countBy = (status) => state.submissions.filter((s) => s.status === status).length;

/* ---------- Data ---------- */
async function load() {
  state.loading = true;
  state.loadError = null;
  render();
  try {
    state.submissions = await api('/api/submissions');
  } catch (err) {
    state.loadError = err.message;
  } finally {
    state.loading = false;
    render();
  }
}

async function review(submission, status, feedback, trigger) {
  if (state.busyIds.has(submission.id)) return false;
  state.busyIds.add(submission.id);
  render();
  try {
    const updated = await api(`/api/submissions/${submission.id}/review`, {
      method: 'PATCH',
      body: status === STATUS.APPROVED ? { status } : { status, feedback },
    });
    const index = state.submissions.findIndex((s) => s.id === updated.id);
    if (index !== -1) state.submissions[index] = updated;
    state.flashId = updated.id;
    toast(
      'success',
      status === STATUS.APPROVED ? 'Submission approved' : 'Changes requested',
      status === STATUS.APPROVED ? `“${updated.title}” was approved.` : `Feedback saved for “${updated.title}”.`
    );
    return true;
  } catch (err) {
    toast('error', 'Review not saved', err.message);
    return false;
  } finally {
    state.busyIds.delete(submission.id);
    render();
    state.flashId = null;
  }
}

/* ---------- Rendering ---------- */
function visibleSubmissions() {
  const q = state.query.trim().toLowerCase();
  return state.submissions.filter(
    (s) => (state.filter === 'All' || s.status === state.filter) && (!q || s.title.toLowerCase().includes(q))
  );
}

function renderStats() {
  const cards = [
    ['Total', state.submissions.length, ''],
    ['Pending', countBy(STATUS.PENDING), 'stat-pending'],
    ['Approved', countBy(STATUS.APPROVED), 'stat-approved'],
    ['Changes Requested', countBy(STATUS.CHANGES_REQUESTED), 'stat-changes'],
  ];
  els.stats.replaceChildren(
    ...cards.map(([label, value, cls]) =>
      h('div', { class: `card stat ${cls}` }, h('div', { class: 'stat-label', text: label }), h('div', { class: 'stat-value', text: state.loading ? '–' : value }), h('div', { class: 'stat-bar' }))
    )
  );
}

function renderFilters() {
  els.filters.replaceChildren(
    ...FILTERS.map((name) => {
      const count = name === 'All' ? state.submissions.length : countBy(name);
      return h(
        'button',
        { class: 'chip', type: 'button', 'aria-pressed': String(state.filter === name), onClick: () => { state.filter = name; render(); } },
        name,
        h('span', { class: 'chip-count', text: count })
      );
    })
  );
}

function feedbackCell(s) {
  if (!s.feedback) return h('span', { class: 'no-feedback', text: '—' });
  const cls = s.status === STATUS.CHANGES_REQUESTED ? 'feedback feedback-changes' : s.status === STATUS.APPROVED ? 'feedback feedback-approved' : 'feedback';
  return h('div', { class: cls, text: s.feedback });
}

function actionsCell(s) {
  const busy = state.busyIds.has(s.id);
  const approveLabel = busy ? h('span', { class: 'spinner', 'aria-hidden': 'true' }) : h('span', { html: ICONS.check });
  return h(
    'div',
    { class: 'actions' },
    h(
      'button',
      { class: 'btn btn-success btn-sm', type: 'button', disabled: busy || s.status === STATUS.APPROVED, 'aria-label': `Approve ${s.title}`, onClick: () => review(s, STATUS.APPROVED) },
      approveLabel,
      s.status === STATUS.APPROVED ? 'Approved' : 'Approve'
    ),
    h(
      'button',
      { class: 'btn btn-warn btn-sm', type: 'button', disabled: busy, 'aria-label': `Request changes for ${s.title}`, onClick: (e) => openModal(s, e.currentTarget) },
      h('span', { html: ICONS.edit }),
      'Request Changes'
    )
  );
}

function row(s) {
  return h(
    'tr',
    { class: state.flashId === s.id ? 'row-flash' : '', 'data-id': s.id },
    h('td', { class: 'cell-main' }, h('div', { class: 'cell-title', text: s.title }), h('div', { class: 'cell-summary', text: s.summary })),
    h('td', { 'data-label': 'Repository' }, h('a', { class: 'repo-link', href: s.github_url, target: '_blank', rel: 'noopener noreferrer' }, h('span', { html: ICONS.external }), repoLabel(s.github_url))),
    h('td', { 'data-label': 'Submitted' }, h('span', { class: 'cell-date', text: formatDate(s.created_at) })),
    h('td', { 'data-label': 'Status' }, statusBadge(s.status)),
    h('td', { 'data-label': 'Reviewer feedback' }, feedbackCell(s)),
    h('td', { 'data-label': 'Actions' }, actionsCell(s))
  );
}

function stateBox(kind, title, text, action) {
  return h(
    'div',
    { class: `state ${kind === 'error' ? 'error' : ''}` },
    h('div', { class: 'state-icon', html: kind === 'error' ? ICONS.alert : ICONS.inbox }),
    h('h3', { text: title }),
    h('p', { text }),
    action
  );
}

function renderList() {
  if (state.loading) {
    els.list.replaceChildren(
      ...[0, 1, 2, 3].map(() =>
        h('div', { class: 'skeleton-row', 'aria-hidden': 'true' }, ...[0, 1, 2, 3, 4].map(() => h('div', { class: 'skeleton-line' })))
      ),
      h('span', { class: 'visually-hidden', text: 'Loading submissions…' })
    );
    return;
  }
  if (state.loadError) {
    els.list.replaceChildren(stateBox('error', 'Could not load submissions', state.loadError, h('button', { class: 'btn btn-primary', type: 'button', onClick: load, text: 'Try again' })));
    return;
  }
  if (!state.submissions.length) {
    els.list.replaceChildren(stateBox('empty', 'No submissions yet', 'When developers submit deliverables they will show up here for review.'));
    return;
  }
  const items = visibleSubmissions();
  if (!items.length) {
    els.list.replaceChildren(
      stateBox('empty', 'No matching submissions', 'Try a different status filter or search term.', h('button', { class: 'btn btn-ghost', type: 'button', text: 'Clear filters', onClick: () => { state.filter = 'All'; state.query = ''; els.search.value = ''; render(); } }))
    );
    return;
  }
  const head = h('tr', {}, ...['Project', 'Repository', 'Submitted', 'Status', 'Reviewer feedback', 'Actions'].map((t) => h('th', { scope: 'col', text: t })));
  els.list.replaceChildren(
    h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, h('thead', {}, head), h('tbody', {}, items.map(row))))
  );
}

function render() {
  renderStats();
  renderFilters();
  renderList();
  els.refresh.disabled = state.loading;
}

/* ---------- Request-changes modal ---------- */
function openModal(submission, opener) {
  modalTarget = submission;
  modalOpener = opener;
  els.modalProject.textContent = submission.title;
  els.feedback.value = submission.status === STATUS.CHANGES_REQUESTED && submission.feedback ? submission.feedback : '';
  els.feedbackCount.textContent = String(els.feedback.value.length);
  setFeedbackError('');
  els.modal.hidden = false;
  els.feedback.focus();
}

function closeModal() {
  els.modal.hidden = true;
  modalTarget = null;
  if (modalOpener && document.contains(modalOpener)) modalOpener.focus();
}

function setFeedbackError(message) {
  els.feedbackError.textContent = message;
  if (message) els.feedback.setAttribute('aria-invalid', 'true');
  else els.feedback.removeAttribute('aria-invalid');
}

async function submitModal() {
  if (!modalTarget || els.modalSubmit.disabled) return;
  const feedback = els.feedback.value.trim();
  if (!feedback) {
    setFeedbackError('Feedback is required when requesting changes.');
    els.feedback.focus();
    return;
  }
  els.modalSubmit.disabled = true;
  els.modalSubmit.replaceChildren(h('span', { class: 'spinner', 'aria-hidden': 'true' }), 'Saving…');
  const saved = await review(modalTarget, STATUS.CHANGES_REQUESTED, feedback);
  els.modalSubmit.disabled = false;
  els.modalSubmit.textContent = 'Request changes';
  if (saved) closeModal();
}

els.modalSubmit.addEventListener('click', submitModal);
els.modalCancel.addEventListener('click', closeModal);
els.modal.addEventListener('mousedown', (e) => e.target === els.modal && closeModal());
document.addEventListener('keydown', (e) => e.key === 'Escape' && !els.modal.hidden && closeModal());
els.feedback.addEventListener('input', () => {
  els.feedbackCount.textContent = String(els.feedback.value.length);
  if (els.feedback.value.trim()) setFeedbackError('');
});

/* ---------- Toolbar ---------- */
els.search.addEventListener('input', () => { state.query = els.search.value; renderList(); });
els.refresh.addEventListener('click', load);

load();
