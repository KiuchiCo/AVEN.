'use client';

import { useEffect, useRef } from 'react';

/**
 * One tooltip for the whole app, in AVEN's own style instead of the browser's: it appears when a control with a `title` (or a
 * `data-tip`) is hovered or reached with the keyboard, says what the control is (and with `data-tip-desc`, what it does), and
 * shows its shortcut apart. WCAG 1.4.13: Esc dismisses it, the pointer can move onto it, and it stays until interest moves away.
 * It is a top-layer popover (above dialogs) placed by script, so it needs no polyfill; where popovers are missing it is a
 * fixed element instead. A `title` is moved to `data-tip` the first time the control is used, so the browser's own tooltip
 * never doubles it; a control that had no other accessible name keeps the title as its aria-label.
 */
export function TooltipLayer() {
  const tip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = tip.current; if (!box) return;
    let target: HTMLElement | null = null; let timer = 0; let hideTimer = 0;
    const isOpen = () => box.dataset.open === 'true';
    const sourceOf = (node: EventTarget | null) => (node instanceof Element ? node.closest<HTMLElement>('[title], [data-tip]') : null);
    const adopt = (node: HTMLElement) => {
      const title = node.getAttribute('title'); if (!title) return;
      if (!node.getAttribute('aria-label') && !node.getAttribute('aria-labelledby') && !node.textContent?.trim()) node.setAttribute('aria-label', title);
      node.dataset.tip = title; node.removeAttribute('title');
    };
    const place = (node: HTMLElement) => {
      const anchor = node.getBoundingClientRect(); const size = box.getBoundingClientRect(); const gap = 8; const edge = 8;
      const beside = node.dataset.tipSide; // a side dock: the tooltip sits beside the icon, towards the page
      if (beside === 'left' || beside === 'right') {
        const x = beside === 'right' ? anchor.right + gap + 4 : anchor.left - gap - 4 - size.width;
        box.style.left = `${Math.round(Math.min(Math.max(edge, x), window.innerWidth - size.width - edge))}px`;
        box.style.top = `${Math.round(Math.min(Math.max(edge, anchor.top + anchor.height / 2 - size.height / 2), window.innerHeight - size.height - edge))}px`;
        box.dataset.side = beside; return;
      }
      const below = anchor.bottom + gap; const above = anchor.top - gap - size.height;
      const top = below + size.height <= window.innerHeight - edge || above < edge ? below : above;
      const left = Math.min(Math.max(edge, anchor.left + anchor.width / 2 - size.width / 2), window.innerWidth - size.width - edge);
      box.style.top = `${Math.round(top)}px`; box.style.left = `${Math.round(left)}px`;
      box.dataset.side = top === below ? 'below' : 'above';
    };
    const show = (node: HTMLElement) => {
      const text = node.dataset.tip?.trim(); if (!text || !node.isConnected) return;
      const keys = /\s\(([^()]{1,24})\)$/.exec(text); // "Bold (⌘B)": the shortcut is drawn on its own
      box.replaceChildren();
      const head = document.createElement('span'); head.className = 'aven-tip__label'; head.textContent = keys ? text.slice(0, keys.index) : text; box.append(head);
      if (keys) { const kbd = document.createElement('kbd'); kbd.textContent = keys[1]; head.append(kbd); }
      const desc = node.dataset.tipDesc?.trim();
      if (desc) { const line = document.createElement('span'); line.className = 'aven-tip__desc'; line.textContent = desc; box.append(line); }
      box.dataset.open = 'true';
      if (typeof box.showPopover === 'function' && !box.matches(':popover-open')) box.showPopover();
      place(node);
    };
    const hide = () => {
      window.clearTimeout(timer); window.clearTimeout(hideTimer); target = null;
      if (!isOpen()) return;
      box.dataset.open = 'false';
      if (typeof box.hidePopover === 'function' && box.matches(':popover-open')) box.hidePopover();
    };
    const interest = (node: HTMLElement, delay: number) => {
      window.clearTimeout(hideTimer); if (node === target) return;
      adopt(node); target = node; window.clearTimeout(timer);
      timer = window.setTimeout(() => { if (target === node) show(node); }, isOpen() ? 0 : delay); // moving along a toolbar: no second wait
    };
    const over = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      if (box.contains(event.target as Node)) { window.clearTimeout(hideTimer); return; } // hoverable: reading it keeps it open
      const node = sourceOf(event.target); if (node) interest(node, 450);
    };
    const out = (event: PointerEvent) => {
      const next = event.relatedTarget as Node | null;
      if (next && (box.contains(next) || (target && target.contains(next)))) return;
      if (target || isOpen()) { window.clearTimeout(timer); hideTimer = window.setTimeout(hide, 120); }
    };
    const focus = (event: FocusEvent) => { const node = sourceOf(event.target); if (node && (event.target as Element).matches(':focus-visible')) interest(node, 150); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape' && isOpen()) hide(); };
    document.addEventListener('pointerover', over); document.addEventListener('pointerout', out);
    document.addEventListener('focusin', focus); document.addEventListener('focusout', hide);
    document.addEventListener('pointerdown', hide, true); document.addEventListener('keydown', key, true);
    window.addEventListener('scroll', hide, true); window.addEventListener('resize', hide);
    return () => {
      hide();
      document.removeEventListener('pointerover', over); document.removeEventListener('pointerout', out);
      document.removeEventListener('focusin', focus); document.removeEventListener('focusout', hide);
      document.removeEventListener('pointerdown', hide, true); document.removeEventListener('keydown', key, true);
      window.removeEventListener('scroll', hide, true); window.removeEventListener('resize', hide);
    };
  }, []);
  return <div ref={tip} className="aven-tip" role="tooltip" popover="manual" data-open="false" />;
}
