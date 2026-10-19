import { describe, it, expect, beforeEach, vi } from 'vitest';

const storageMap = new Map();
globalThis.localStorage = {
  getItem: (key) => storageMap.get(key) ?? null,
  setItem: (key, val) => storageMap.set(key, String(val)),
  removeItem: (key) => storageMap.delete(key),
  clear: () => storageMap.clear(),
};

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
    parentNode: null,
    children,
    innerHTML: '',
    classList: {
      add: (c) => { classListSet.add(c); el.className = Array.from(classListSet).join(' '); },
      remove: (c) => { classListSet.delete(c); el.className = Array.from(classListSet).join(' '); },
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
      handlers.forEach(h => h({ type: 'click' }));
    },
    remove: () => {
      if (el.parentNode) {
        const idx = el.parentNode.children.indexOf(el);
        if (idx > -1) el.parentNode.children.splice(idx, 1);
        el.parentNode = null;
      }
    },
    querySelector: (sel) => {
      // Very basic selector match for testing id / class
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
    appendChild: (child) => {
      child.parentNode = el;
      children.push(child);
      return child;
    }
  };

  // Observe innerHTML setter to create mock child elements
  let rawHtml = '';
  Object.defineProperty(el, 'innerHTML', {
    get: () => rawHtml,
    set: (html) => {
      rawHtml = html;
      el.children.length = 0;
      // Simple parse for known elements
      const acceptBtn = createMockElement('button');
      acceptBtn.id = 'btn-cookie-accept';
      acceptBtn.classList.add('cookie-banner-accept');
      el.appendChild(acceptBtn);

      const closeBtn = createMockElement('button');
      closeBtn.id = 'btn-cookie-close';
      closeBtn.classList.add('cookie-banner-close');
      el.appendChild(closeBtn);

      const policyBtn = createMockElement('button');
      policyBtn.id = 'cookie-banner-policy-btn';
      policyBtn.classList.add('cookie-banner-link');
      el.appendChild(policyBtn);

      const textDiv = createMockElement('div');
      textDiv.classList.add('cookie-banner-text');
      el.appendChild(textDiv);
    }
  });

  return el;
}

const mockBody = createMockElement('body');
globalThis.document = {
  body: mockBody,
  getElementById: (id) => {
    return mockBody.querySelector(`#${id}`);
  },
  createElement: (tag) => createMockElement(tag),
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

import { initCookieBanner, isCookieConsentGiven } from '../src/ui/components/cookieBanner.js';

describe('Cookie and Storage Banner (cookieBanner.js)', () => {
  beforeEach(() => {
    localStorage.clear();
    mockBody.children.length = 0;
  });

  it('correctly detects consent state from localStorage', () => {
    expect(isCookieConsentGiven()).toBe(false);
    localStorage.setItem('rasyometri_cookie_consent', 'true');
    expect(isCookieConsentGiven()).toBe(true);
  });

  it('renders cookie banner into DOM when consent is not given', () => {
    initCookieBanner();
    const banner = document.getElementById('rasyon-cookie-banner');
    expect(banner).not.toBeNull();
    expect(banner.querySelector('.cookie-banner-text')).not.toBeNull();
    expect(banner.querySelector('#btn-cookie-accept')).not.toBeNull();
  });

  it('does not render banner if consent was previously given', () => {
    localStorage.setItem('rasyometri_cookie_consent', 'true');
    initCookieBanner();
    const banner = document.getElementById('rasyon-cookie-banner');
    expect(banner).toBeNull();
  });

  it('does not duplicate banner on multiple init calls', () => {
    initCookieBanner();
    initCookieBanner();
    const count = mockBody.children.filter(c => c.id === 'rasyon-cookie-banner').length;
    expect(count).toBe(1);
  });

  it('dismisses banner and sets localStorage when accept button is clicked', () => {
    initCookieBanner();
    const banner = document.getElementById('rasyon-cookie-banner');
    const acceptBtn = banner.querySelector('#btn-cookie-accept');
    
    acceptBtn.click();
    expect(localStorage.getItem('rasyometri_cookie_consent')).toBe('true');
    expect(banner.classList.contains('cookie-banner-closing')).toBe(true);
  });

  it('dismisses banner and sets localStorage when close (x) button is clicked', () => {
    initCookieBanner();
    const banner = document.getElementById('rasyon-cookie-banner');
    const closeBtn = banner.querySelector('#btn-cookie-close');
    
    closeBtn.click();
    expect(localStorage.getItem('rasyometri_cookie_consent')).toBe('true');
    expect(banner.classList.contains('cookie-banner-closing')).toBe(true);
  });

  it('dispatches rasyon:open-legal-modal event when policy link is clicked', () => {
    initCookieBanner();
    const banner = document.getElementById('rasyon-cookie-banner');
    const policyBtn = banner.querySelector('#cookie-banner-policy-btn');
    
    const eventHandler = vi.fn();
    window.addEventListener('rasyon:open-legal-modal', eventHandler);

    policyBtn.click();
    expect(eventHandler).toHaveBeenCalled();
    expect(eventHandler.mock.calls[0][0].detail).toEqual({ tab: 'cookies' });
  });
});
