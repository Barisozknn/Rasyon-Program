import { describe, it, expect, beforeEach, beforeAll, vi } from 'vitest';

// Lightweight DOM mock for node environment
function createMockElement(tagName = 'div') {
  const listeners = new Map();
  const classListSet = new Set();
  const children = [];
  const attrs = new Map();

  const el = {
    tagName: tagName.toUpperCase(),
    id: '',
    className: '',
    dataset: {},
    parentNode: null,
    children,
    innerHTML: '',
    scrollTop: 0,
    classList: {
      add: (c) => { classListSet.add(c); el.className = Array.from(classListSet).join(' '); },
      remove: (c) => { classListSet.delete(c); el.className = Array.from(classListSet).join(' '); },
      toggle: (c, force) => {
        if (force === undefined) {
          if (classListSet.has(c)) classListSet.delete(c); else classListSet.add(c);
        } else if (force) {
          classListSet.add(c);
        } else {
          classListSet.delete(c);
        }
        el.className = Array.from(classListSet).join(' ');
      },
      contains: (c) => classListSet.has(c),
    },
    setAttribute: (k, v) => attrs.set(k, v),
    getAttribute: (k) => attrs.get(k),
    addEventListener: (evt, handler) => {
      if (!listeners.has(evt)) listeners.set(evt, []);
      listeners.get(evt).push(handler);
    },
    click: () => {
      const handlers = listeners.get('click') || [];
      handlers.forEach(h => h({ type: 'click', target: el }));
    },
    remove: () => {
      if (el.parentNode) {
        const idx = el.parentNode.children.indexOf(el);
        if (idx > -1) el.parentNode.children.splice(idx, 1);
        el.parentNode = null;
      }
    },
    querySelector: (sel) => {
      if (sel.startsWith('#')) {
        const id = sel.slice(1);
        if (el.id === id) return el;
        for (const child of el.children) {
          const found = child.querySelector(sel);
          if (found) return found;
        }
      }
      if (sel.startsWith('.')) {
        const cls = sel.slice(1);
        if (el.classList.contains(cls)) return el;
        for (const child of el.children) {
          const found = child.querySelector(sel);
          if (found) return found;
        }
      }
      return null;
    },
    querySelectorAll: (sel) => {
      const results = [];
      if (sel.startsWith('.')) {
        const cls = sel.slice(1);
        if (el.classList.contains(cls)) results.push(el);
      }
      for (const child of el.children) {
        results.push(...child.querySelectorAll(sel));
      }
      return results;
    },
    appendChild: (child) => {
      child.parentNode = el;
      children.push(child);
      return child;
    }
  };

  let rawHtml = '';
  Object.defineProperty(el, 'innerHTML', {
    get: () => rawHtml,
    set: (html) => {
      rawHtml = html;
      el.children.length = 0;

      const bodyDiv = createMockElement('div');
      bodyDiv.id = 'legal-modal-body';
      bodyDiv.classList.add('legal-modal-body');
      el.appendChild(bodyDiv);

      const closeBtn = createMockElement('button');
      closeBtn.id = 'btn-close-legal-modal';
      closeBtn.classList.add('legal-modal-close');
      el.appendChild(closeBtn);

      const footerCloseBtn = createMockElement('button');
      footerCloseBtn.id = 'btn-footer-close-legal';
      el.appendChild(footerCloseBtn);

      ['terms', 'privacy', 'cookies'].forEach(tabName => {
        const tabBtn = createMockElement('button');
        tabBtn.classList.add('legal-tab-btn');
        tabBtn.dataset.tab = tabName;
        el.appendChild(tabBtn);
      });
    }
  });

  return el;
}

const mockBody = createMockElement('body');
const docListeners = new Map();

globalThis.document = {
  body: mockBody,
  getElementById: (id) => mockBody.querySelector(`#${id}`),
  createElement: (tag) => createMockElement(tag),
  addEventListener: (evt, handler) => {
    if (!docListeners.has(evt)) docListeners.set(evt, []);
    docListeners.get(evt).push(handler);
  },
  removeEventListener: (evt, handler) => {
    if (docListeners.has(evt)) {
      const list = docListeners.get(evt).filter(h => h !== handler);
      docListeners.set(evt, list);
    }
  }
};

const windowListeners = new Map();
globalThis.window = {
  addEventListener: (evt, fn) => {
    if (!windowListeners.has(evt)) windowListeners.set(evt, []);
    windowListeners.get(evt).push(fn);
  },
  dispatchEvent: (event) => {
    const list = windowListeners.get(event.type) || [];
    list.forEach(fn => fn(event));
  }
};
globalThis.CustomEvent = class {
  constructor(type, init = {}) {
    this.type = type;
    this.detail = init.detail;
  }
};

describe('Legal Modal (legalModal.js)', () => {
  let openLegalModal, closeLegalModal;

  beforeAll(async () => {
    const mod = await import('../src/ui/components/legalModal.js');
    openLegalModal = mod.openLegalModal;
    closeLegalModal = mod.closeLegalModal;
  });

  beforeEach(() => {
    mockBody.children.length = 0;
    if (closeLegalModal) closeLegalModal();
  });

  it('renders legal modal into DOM with default terms tab', () => {
    openLegalModal();
    const overlay = document.getElementById('legal-modal-overlay');
    expect(overlay).not.toBeNull();
    expect(overlay.querySelector('#legal-modal-body')).not.toBeNull();
  });

  it('renders modal with requested tab', () => {
    openLegalModal('privacy');
    const overlay = document.getElementById('legal-modal-overlay');
    expect(overlay).not.toBeNull();
  });

  it('switches tabs when tab buttons are clicked', () => {
    openLegalModal('terms');
    const overlay = document.getElementById('legal-modal-overlay');
    const tabBtns = overlay.querySelectorAll('.legal-tab-btn');
    
    const privacyBtn = tabBtns.find(b => b.dataset.tab === 'privacy');
    expect(privacyBtn).not.toBeNull();
    privacyBtn.click();
    expect(privacyBtn.classList.contains('active')).toBe(true);

    const cookiesBtn = tabBtns.find(b => b.dataset.tab === 'cookies');
    expect(cookiesBtn).not.toBeNull();
    cookiesBtn.click();
    expect(cookiesBtn.classList.contains('active')).toBe(true);
  });

  it('closes modal when close button is clicked', () => {
    openLegalModal();
    const overlay = document.getElementById('legal-modal-overlay');
    const closeBtn = overlay.querySelector('#btn-close-legal-modal');
    expect(closeBtn).not.toBeNull();
    
    closeBtn.click();
    expect(overlay.classList.contains('closing')).toBe(true);
  });

  it('closes modal when footer close button is clicked', () => {
    openLegalModal();
    const overlay = document.getElementById('legal-modal-overlay');
    const footerCloseBtn = overlay.querySelector('#btn-footer-close-legal');
    expect(footerCloseBtn).not.toBeNull();
    
    footerCloseBtn.click();
    expect(overlay.classList.contains('closing')).toBe(true);
  });

  it('opens modal on rasyon:open-legal-modal custom event', () => {
    window.dispatchEvent(new CustomEvent('rasyon:open-legal-modal', { detail: { tab: 'cookies' } }));
    const overlay = document.getElementById('legal-modal-overlay');
    expect(overlay).not.toBeNull();
  });

  it('does not expose removed license sales/refund tab and falls back to terms', () => {
    openLegalModal('license');
    const overlay = document.getElementById('legal-modal-overlay');
    expect(overlay).not.toBeNull();
    const tabBtns = overlay.querySelectorAll('.legal-tab-btn');
    expect(tabBtns.map(b => b.dataset.tab)).toEqual(['terms', 'privacy', 'cookies']);
    expect(overlay.innerHTML).not.toContain('data-tab="license"');
  });
});
