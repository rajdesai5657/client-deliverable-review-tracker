'use strict';

/* Developer dashboard: validated submission form + recent submissions panel. */

const form = document.getElementById('submission-form');
const submitBtn = document.getElementById('submit-btn');
const recentList = document.getElementById('recent-list');
const summaryInput = document.getElementById('summary');
const summaryCount = document.getElementById('summary-count');
const FIELDS = ['title', 'github_url', 'summary'];

const OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPO_RE = /^[A-Za-z0-9._-]{1,100}$/;

let isSubmitting = false; // hard lock against accidental repeated clicks / Enter presses

function isValidGithubUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }

  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split('/').filter(Boolean);
  const owner = segments[0];
  const repo = segments[1] ? segments[1].replace(/\.git$/i, '') : '';

  return (
    url.protocol === 'https:' &&
    (host === 'github.com' || host === 'www.github.com') &&
    !url.port &&
    !url.username &&
    !url.password &&
    !url.search &&
    !url.hash &&
    segments.length === 2 &&
    OWNER_RE.test(owner) &&
    REPO_RE.test(repo) &&
    repo !== '.' &&
    repo !== '..'
  );
}

function validate(values) {
  const errors = {};
  if (!values.title) errors.title = 'Project title is required.';
  else if (values.title.length > 120) errors.title = 'Project title must be 120 characters or fewer.';

  if (!values.github_url) errors.github_url = 'GitHub repository URL is required.';
  else if (!isValidGithubUrl(values.github_url))
    errors.github_url = 'Enter a valid GitHub repository URL, e.g. https://github.com/owner/repo.';

  if (!values.summary) errors.summary = 'Project summary is required.';
  else if (values.summary.length > 1000) errors.summary = 'Project summary must be 1000 characters or fewer.';
  return errors;
}

function showErrors(errors) {
  for (const name of FIELDS) {
    const input = document.getElementById(name);
    const box = document.getElementById(`${name}-error`);
    box.textContent = errors[name] || '';
    if (errors[name]) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }
  const first = FIELDS.find((name) => errors[name]);
  if (first) document.getElementById(first).focus();
}

function setSubmitting(state) {
  isSubmitting = state;
  submitBtn.disabled = state;
  submitBtn.replaceChildren(
    ...(state ? [h('span', { class: 'spinner', 'aria-hidden': 'true' }), 'Submitting…'] : ['Submit for review'])
  );
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (isSubmitting) return;

  const values = Object.fromEntries(FIELDS.map((name) => [name, form.elements[name].value.trim()]));
  const errors = validate(values);
  showErrors(errors);
  if (Object.keys(errors).length) return;

  setSubmitting(true);
  try {
    const created = await api('/api/submissions', { method: 'POST', body: values });
    form.reset();
    summaryCount.textContent = '0';
    showErrors({});
    toast('success', 'Submission received', `“${created.title}” is now Pending review.`);
    loadRecent();
  } catch (err) {
    if (err.status === 400 && Object.keys(err.details).length) showErrors(err.details);
    else if (err.status === 409) toast('info', 'Already submitted', err.message);
    else toast('error', 'Could not submit', err.message);
  } finally {
    setSubmitting(false);
  }
});

// Clear a field's error as soon as the user edits it.
for (const name of FIELDS) {
  document.getElementById(name).addEventListener('input', () => {
    document.getElementById(`${name}-error`).textContent = '';
    document.getElementById(name).removeAttribute('aria-invalid');
  });
}
summaryInput.addEventListener('input', () => (summaryCount.textContent = String(summaryInput.value.length)));

/* ---------- Recent submissions ---------- */
function renderRecentSkeleton() {
  recentList.replaceChildren(
    ...[0, 1, 2].map(() =>
      h('li', { class: 'recent-item' }, h('div', { class: 'recent-text', style: 'flex:1' }, h('div', { class: 'skeleton-line', style: 'width:70%' }), h('div', { class: 'skeleton-line', style: 'width:40%;margin-top:8px' })))
    )
  );
}

async function loadRecent() {
  try {
    const items = (await api('/api/submissions')).slice(0, 5);
    if (!items.length) {
      recentList.replaceChildren(h('li', { class: 'recent-empty', text: 'No submissions yet. Your first one will appear here.' }));
      return;
    }
    recentList.replaceChildren(
      ...items.map((s) =>
        h(
          'li',
          { class: 'recent-item' },
          h('div', { class: 'recent-text' }, h('div', { class: 'recent-title', text: s.title }), h('div', { class: 'recent-meta', text: formatDate(s.created_at) })),
          statusBadge(s.status)
        )
      )
    );
  } catch (err) {
    recentList.replaceChildren(h('li', { class: 'recent-empty', text: `Could not load submissions. ${err.message}` }));
  }
}

renderRecentSkeleton();
loadRecent();
