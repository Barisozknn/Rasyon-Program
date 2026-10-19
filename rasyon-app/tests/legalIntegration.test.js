import { describe, it, expect, beforeEach, beforeAll, vi } from 'vitest';

// Lightweight DOM mock with regex tag parser for node/vitest environment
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
    scrollTop: 0,
    style: {},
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
      handlers.forEach(h => h({ type: 'click', target: el, preventDefault: () => {} }));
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
      for (const child of el.children) {
        if (child.tagName.toLowerCase() === sel.toLowerCase()) return child;
        const found = child.querySelector(sel);
        if (found) return found;
      }
      return null;
    },
    querySelectorAll: (sel) => {
      const matches = [];
      const walk = (node) => {
        if (sel.startsWith('.')) {
          const cls = sel.slice(1);
          if (node.classList.contains(cls)) matches.push(node);
        } else if (sel.startsWith('#')) {
          const id = sel.slice(1);
          if (node.id === id) matches.push(node);
        } else if (node.tagName && node.tagName.toLowerCase() === sel.toLowerCase()) {
          matches.push(node);
        }
        for (const c of node.children) walk(c);
      };
      for (const c of el.children) walk(c);
      return matches;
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
      rawHtml = String(html);
      el.children.length = 0;

      // Simple regex parser to create child nodes from template HTML
      const tagRegex = /<([a-z0-9\-]+)([^>]*)>/gi;
      let match;
      while ((match = tagRegex.exec(rawHtml)) !== null) {
        const tag = match[1];
        if (['img', 'br', 'hr', 'meta', 'link'].includes(tag.toLowerCase())) continue;
        const attrStr = match[2];
        const child = createMockElement(tag);

        const idMatch = attrStr.match(/id=["']([^"']+)["']/i);
        if (idMatch) child.id = idMatch[1];

        const classMatch = attrStr.match(/class=["']([^"']+)["']/i);
        if (classMatch) {
          classMatch[1].trim().split(/\s+/).forEach(c => child.classList.add(c));
        }

        const dataTabMatch = attrStr.match(/data-tab=["']([^"']+)["']/i);
        if (dataTabMatch) child.dataset.tab = dataTabMatch[1];

        el.appendChild(child);
      }
    }
  });

  return el;
}

const mockBody = createMockElement('body');
const docListeners = new Map();
const windowListeners = new Map();

globalThis.document = {
  body: mockBody,
  createElement: (tag) => createMockElement(tag),
  getElementById: (id) => mockBody.querySelector('#' + id),
  querySelector: (sel) => mockBody.querySelector(sel),
  querySelectorAll: (sel) => mockBody.querySelectorAll(sel),
  addEventListener: (evt, fn) => {
    if (!docListeners.has(evt)) docListeners.set(evt, []);
    docListeners.get(evt).push(fn);
  },
  removeEventListener: (evt, fn) => {
    if (docListeners.has(evt)) {
      docListeners.set(evt, docListeners.get(evt).filter(h => h !== fn));
    }
  },
};

globalThis.window = {
  addEventListener: (evt, fn) => {
    if (!windowListeners.has(evt)) windowListeners.set(evt, []);
    windowListeners.get(evt).push(fn);
  },
  removeEventListener: (evt, fn) => {
    if (windowListeners.has(evt)) {
      windowListeners.set(evt, windowListeners.get(evt).filter(h => h !== fn));
    }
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

describe('Legal Integrations (Aşama 4)', () => {
  let openProModal, closeProModal, openLegalModal, closeLegalModal;

  beforeAll(async () => {
    const proMod = await import('../src/ui/components/proModal.js');
    openProModal = proMod.openProModal;
    closeProModal = proMod.closeProModal;

    const legalMod = await import('../src/ui/components/legalModal.js');
    openLegalModal = legalMod.openLegalModal;
    closeLegalModal = legalMod.closeLegalModal;
  });

  beforeEach(() => {
    mockBody.children.length = 0;
    if (closeProModal) closeProModal();
    if (closeLegalModal) closeLegalModal();
  });

  it('proModal renders license and refund terms link', () => {
    openProModal();
    const overlay = document.getElementById('pro-modal-overlay');
    expect(overlay).not.toBeNull();
    const licenseLink = overlay.querySelector('#pro-modal-license-link');
    expect(licenseLink).not.toBeNull();
  });

  it('clicking proModal license link opens legal modal on license tab', () => {
    openProModal();
    const overlay = document.getElementById('pro-modal-overlay');
    const licenseLink = overlay.querySelector('#pro-modal-license-link');
    expect(licenseLink).not.toBeNull();

    licenseLink.click();
    const legalOverlay = document.getElementById('legal-modal-overlay');
    expect(legalOverlay).not.toBeNull();
  });
});
