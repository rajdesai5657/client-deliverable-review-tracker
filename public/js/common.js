'use strict';

/* Shared helpers for both dashboards: API client, toasts, formatting, nav. */

const STATUS = Object.freeze({
  PENDING: 'Pending',
  APPROVED: 'Approved',
  CHANGES_REQUESTED: 'Changes Requested',
});

const ICONS = {
  external:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6"/><path d="M10 14 21 3"/></svg>',
  check:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
  edit:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
  inbox:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11Z"/></svg>',
  alert:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg>',
};

/** Tiny DOM builder. Text is always set via textContent, so user input can never inject HTML. */
function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'html') node.innerHTML = value; // trusted static icon markup only
    else if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

/** Thin fetch wrapper that always resolves to the API's JSON or throws an ApiClientError. */
class ApiClientError extends Error {
  constructor(message, status, details) {
    super(message);
    this.status = status;
    this.details = details || {};
  }
}

async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(path, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiClientError('Cannot reach the server. Check your connection and try again.', 0);
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    /* non-JSON response */
  }

  if (!response.ok || !payload || payload.success !== true) {
    const err = payload && payload.error;
    throw new ApiClientError(
      (err && err.message) || `Request failed (${response.status}).`,
      response.status,
      err && err.details
    );
  }
  return payload.data;
}

/* ---------- Toasts ---------- */
function toastHost() {
  let host = document.querySelector('.toasts');
  if (!host) {
    host = h('div', { class: 'toasts', role: 'region', 'aria-label': 'Notifications', 'aria-live': 'polite' });
    document.body.append(host);
  }
  return host;
}

function toast(type, title, message) {
  const symbols = { success: '✓', error: '!', info: 'i' };
  const el = h(
    'div',
    { class: `toast toast-${type}`, role: type === 'error' ? 'alert' : 'status' },
    h('span', { class: 'toast-icon', 'aria-hidden': 'true', text: symbols[type] || 'i' }),
    h('div', {}, h('div', { class: 'toast-title', text: title }), message && h('div', { class: 'toast-msg', text: message })),
    h('button', { class: 'toast-close', type: 'button', 'aria-label': 'Dismiss notification', text: '×' })
  );
  const dismiss = () => {
    el.classList.add('leaving');
    setTimeout(() => el.remove(), 250);
  };
  el.querySelector('.toast-close').addEventListener('click', dismiss);
  toastHost().append(el);
  setTimeout(dismiss, type === 'error' ? 7000 : 4500);
}

/* ---------- Formatting ---------- */
function formatDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function statusBadge(status) {
  const cls = { [STATUS.PENDING]: 'pending', [STATUS.APPROVED]: 'approved', [STATUS.CHANGES_REQUESTED]: 'changes' }[status] || 'pending';
  return h('span', { class: `badge badge-${cls}`, text: status });
}

function repoLabel(url) {
  return url.replace(/^https:\/\/(www\.)?github\.com\//, '');
}

/* ---------- Responsive sidebar ---------- */
function initNav() {
  const toggle = document.getElementById('nav-toggle');
  const scrim = document.getElementById('scrim');
  if (!toggle || !scrim) return;
  const set = (open) => {
    document.body.classList.toggle('nav-open', open);
    toggle.setAttribute('aria-expanded', String(open));
  };
  toggle.addEventListener('click', () => set(!document.body.classList.contains('nav-open')));
  scrim.addEventListener('click', () => set(false));
  document.addEventListener('keydown', (e) => e.key === 'Escape' && set(false));
}

document.addEventListener('DOMContentLoaded', initNav);
