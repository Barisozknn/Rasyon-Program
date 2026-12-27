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
    textContent: '',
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
      handlers.forEach(h => h({ type: 'click', target: el, preventDefault: () => {}, stopPropagation: () => {} }));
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
    },
  };

  let rawHtml = '';
  Object.defineProperty(el, 'innerHTML', {
    get: () => rawHtml,
    set: (html) => {
      rawHtml = String(html);
      el.children.length = 0;

      if (!rawHtml.includes('legal-modal-dialog')) return;

      const bodyDiv = createMockElement('div');
      bodyDiv.id = 'legal-modal-body';
      bodyDiv.classList.add('legal-modal-body');
      el.appendChild(bodyDiv);

      const titleEl = createMockElement('h2');
      titleEl.id = 'legal-modal-title';
      el.appendChild(titleEl);

      const iconBadge = createMockElement('div');
      iconBadge.id = 'legal-modal-icon-badge';
      el.appendChild(iconBadge);

      const publicLink = createMockElement('a');
      publicLink.id = 'legal-public-page-link';
      const hrefMatch = rawHtml.match(/id="legal-public-page-link"[\s\S]*?href="([^"]+)"/);
      if (hrefMatch) publicLink.setAttribute('href', hrefMatch[1]);
      el.appendChild(publicLink);

      const closeBtn = createMockElement('button');
      closeBtn.id = 'btn-close-legal-modal';
      closeBtn.classList.add('legal-modal-close');
      el.appendChild(closeBtn);

      const footerCloseBtn = createMockElement('button');
      footerCloseBtn.id = 'btn-footer-close-legal';
      el.appendChild(footerCloseBtn);

      if (rawHtml.includes('id="btn-accept-legal-terms"')) {
        const acceptBtn = createMockElement('button');
        acceptBtn.id = 'btn-accept-legal-terms';
        el.appendChild(acceptBtn);
      }

      ['kvkk', 'terms'].forEach((tabName) => {
        const tabBtn = createMockElement('button');
        tabBtn.classList.add('legal-tab-btn');
        tabBtn.dataset.tab = tabName;
        const activeRegex = new RegExp(`class="legal-tab-btn\\s+active"[^>]*data-tab="${tabName}"`);
        if (activeRegex.test(rawHtml)) tabBtn.classList.add('active');
        el.appendChild(tabBtn);
      });
    },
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
  },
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
  },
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

  it('renders legal modal into DOM with default kvkk tab and data controller details', () => {
    openLegalModal();
    const overlay = document.getElementById('legal-modal-overlay');
    expect(overlay).not.toBeNull();
    expect(overlay.querySelector('#legal-modal-body')).not.toBeNull();
    expect(overlay.innerHTML).toContain('Barış Özkan');
    expect(overlay.innerHTML).toContain('rasyometri@gmail.com');
    expect(overlay.querySelector('#legal-public-page-link').getAttribute('href')).toBe('/gizlilik.html');
  });

  it('maps legacy privacy and cookies tab aliases to kvkk', () => {
    openLegalModal('privacy');
    let overlay = document.getElementById('legal-modal-overlay');
    let activeTab = overlay.querySelectorAll('.legal-tab-btn').find(b => b.classList.contains('active'));
    expect(activeTab?.dataset?.tab).toBe('kvkk');

    openLegalModal('cookies');
    overlay = document.getElementById('legal-modal-overlay');
    activeTab = overlay.querySelectorAll('.legal-tab-btn').find(b => b.classList.contains('active'));
    expect(activeTab?.dataset?.tab).toBe('kvkk');
  });

  it('switches between kvkk and terms tabs and updates public link', () => {
    openLegalModal('kvkk');
    const overlay = document.getElementById('legal-modal-overlay');
    const tabBtns = overlay.querySelectorAll('.legal-tab-btn');

    const termsBtn = tabBtns.find(b => b.dataset.tab === 'terms');
    expect(termsBtn).toBeDefined();
    termsBtn.click();
    expect(termsBtn.classList.contains('active')).toBe(true);
    expect(overlay.querySelector('#legal-public-page-link').getAttribute('href')).toBe('/kullanim-kosullari.html');

    const kvkkBtn = tabBtns.find(b => b.dataset.tab === 'kvkk');
    kvkkBtn.click();
    expect(kvkkBtn.classList.contains('active')).toBe(true);
    expect(overlay.querySelector('#legal-public-page-link').getAttribute('href')).toBe('/gizlilik.html');
  });

  it('invokes onAccept callback when accept button is clicked', () => {
    const onAccept = vi.fn();
    openLegalModal('terms', { onAccept });
    const overlay = document.getElementById('legal-modal-overlay');
    const acceptBtn = overlay.querySelector('#btn-accept-legal-terms');
    expect(acceptBtn).not.toBeNull();

    acceptBtn.click();
    expect(onAccept).toHaveBeenCalledTimes(1);
    expect(overlay.classList.contains('closing')).toBe(true);
  });

  it('closes modal when close buttons are clicked', () => {
    openLegalModal('terms');
    const overlay = document.getElementById('legal-modal-overlay');
    overlay.querySelector('#btn-close-legal-modal').click();
    expect(overlay.classList.contains('closing')).toBe(true);

    openLegalModal('kvkk');
    const overlay2 = document.getElementById('legal-modal-overlay');
    overlay2.querySelector('#btn-footer-close-legal').click();
    expect(overlay2.classList.contains('closing')).toBe(true);
  });

  it('opens modal on rasyon:open-legal-modal custom event', () => {
    window.dispatchEvent(new CustomEvent('rasyon:open-legal-modal', { detail: { tab: 'kvkk' } }));
    const overlay = document.getElementById('legal-modal-overlay');
    expect(overlay).not.toBeNull();
  });

  it('does not expose removed license sales/refund tab and exposes only kvkk and terms', () => {
    openLegalModal('license');
    const overlay = document.getElementById('legal-modal-overlay');
    expect(overlay).not.toBeNull();
    const tabBtns = overlay.querySelectorAll('.legal-tab-btn');
    expect(tabBtns.map(b => b.dataset.tab)).toEqual(['kvkk', 'terms']);
    expect(overlay.innerHTML).not.toContain('data-tab="license"');
  });
});
