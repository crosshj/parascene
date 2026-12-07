import markup from './rightSidebar.html';
import { createTemplateFactory } from '../utils/dom.js';
import { CHAT_PAGE_BACK_ICON_HTML } from '../shared/chatPageHeader.js';
import { documentHasNestedEscapeLayer } from '../shared/escapeLayers.js';
import { afterNextPaint } from '../shared/afterPaint.js';
const clone = createTemplateFactory(markup);

// Layout owns the rail. Features supply a mount function and release their lease
// at teardown; a stale lease can never close another feature's content.
export function createRightSidebar({ root }) {
 const host = clone('right-sidebar');
 host.querySelector('.app-right-sidebar__back').innerHTML = CHAT_PAGE_BACK_ICON_HTML;
 root.append(host);
 const content = host.querySelector('.app-right-sidebar__content');
 const title = host.querySelector('h2');
 const handle = host.querySelector('[role=separator]');
 const closeButton = host.querySelector('.app-right-sidebar__close');
 const backButton = host.querySelector('.app-right-sidebar__back');
 const listeners = new AbortController();
 const MIN_WIDTH = 475;
 let active = null, dragging = false, origin = 0, startWidth = 0, frame = 0, pending = MIN_WIDTH;
 const maximum = () => Math.max(MIN_WIDTH, innerWidth - (matchMedia('(min-width: 1024px)').matches ? Number.parseFloat(getComputedStyle(document.body).getPropertyValue('--app-sidebar-width')) || 272 : 0) - 180);
 const clamp = value => Math.min(maximum(), Math.max(MIN_WIDTH, Number(value) || MIN_WIDTH));
 const routeStorage = 'prsn-right-sidebar-open-by-route-v1';
 let restoration = null, restoreDismissed = false, routePath = location.pathname;
 try { restoration = JSON.parse(localStorage.getItem(routeStorage) || '{}')[location.pathname] || null; } catch {}
 function saveRoute(path, value) {
  try { const map = JSON.parse(localStorage.getItem(routeStorage) || '{}'); if (value) map[path] = value; else delete map[path]; localStorage.setItem(routeStorage, JSON.stringify(map)); } catch {}
 }
 let width = MIN_WIDTH;
 try { width = clamp(localStorage.getItem('prsn-right-sidebar-width-px')); } catch {}
 function setWidth(value, persist = false) {
  width = clamp(value); document.body.style.setProperty('--app-right-sidebar-width', `${width}px`);
  handle.setAttribute('aria-valuemax', String(Math.round(maximum())));
  handle.setAttribute('aria-valuenow', String(Math.round(width)));
  if (persist) try { localStorage.setItem('prsn-right-sidebar-width-px', String(width)); } catch {}
 }
 function stop() {
  if (!dragging) return;
  cancelAnimationFrame(frame); frame = 0; setWidth(pending, true); dragging = false;
  handle.classList.remove('is-resizing'); document.body.classList.remove('is-resizing-sidebar');
 }
 // Dispose only feature content. Visibility and width belong to the rail.
 function retire({ forget = false } = {}) {
  const prior = active; active = null;
  if (forget) saveRoute(prior?.path || routePath, null);
  prior?.handle?.destroy?.(); content.replaceChildren();
  prior?.onClose?.({ forget });
 }
 function close({ forget = true } = {}) {
  stop();
  if (forget && !active && restoration) restoreDismissed = true;
  retire({ forget }); restoration = null;
  document.documentElement.classList.remove('app-right-sidebar-restoring');
  host.hidden = true; host.removeAttribute('data-mobile-back'); document.body.classList.remove('app-right-sidebar-open');
 }
 function open({ key, title: label = '', mount, onClose, onMounted, remember = true, sticky = false, mobileBack = false } = {}) {
  retire(); restoration = null;
  document.documentElement.classList.remove('app-right-sidebar-restoring');
  const record = { key, onClose, handle: null, path: routePath, sticky }; active = record;
  if (remember) saveRoute(record.path, { key, title: label });
  title.textContent = label; closeButton.hidden = false; host.setAttribute('aria-label', label || 'Sidebar');
  host.toggleAttribute('data-mobile-back', mobileBack);
  backButton.setAttribute('aria-label', mobileBack ? `Close ${label || 'sidebar'}` : 'Back to conversation');
  // The shell is instant. Feature content mounts after it paints, so a heavy
  // form cannot hold the pane off screen. Cached detail still fills on the next frame.
  host.hidden = false; document.body.classList.add('app-right-sidebar-open');
  void afterNextPaint().then(() => {
   if (active !== record) return;
   try { record.handle = mount?.({ outlet: content, close: () => { if (active === record) close(); } }); }
   catch (error) { close(); console.error('[sidebar] mount failed', error); return; }
   if (active === record) onMounted?.();
  });
  return { close(options) { if (active === record) close(options); }, get isOpen() { return active === record; } };
 }
 handle.addEventListener('pointerdown', event => {
  if (event.button !== 0) return;
  dragging = true; origin = event.clientX; startWidth = width; pending = width;
  handle.setPointerCapture(event.pointerId); handle.classList.add('is-resizing');
  document.body.classList.add('is-resizing-sidebar'); event.preventDefault();
 }, { signal: listeners.signal });
 handle.addEventListener('pointermove', event => {
  if (!dragging) return; pending = startWidth + origin - event.clientX;
  if (!frame) frame = requestAnimationFrame(() => { frame = 0; setWidth(pending); });
 }, { signal: listeners.signal });
 for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) handle.addEventListener(event, stop, { signal: listeners.signal });
 handle.addEventListener('keydown', event => {
  const next = { ArrowLeft: width + 8, ArrowRight: width - 8, Home: MIN_WIDTH, End: maximum() }[event.key];
  if (next !== undefined) { event.preventDefault(); setWidth(next, true); }
 }, { signal: listeners.signal });
 closeButton.addEventListener('click', () => close(), { signal: listeners.signal });
 backButton.addEventListener('click', () => close(), { signal: listeners.signal });
 function escapeIsForOverlay() {
  const overlay = document.querySelector('.app-overlay-host');
  if (overlay instanceof HTMLElement && !overlay.hidden) return true;
  return documentHasNestedEscapeLayer();
 }
 document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented || host.hidden || escapeIsForOverlay()) return;
  // Menus, dialogs, and page overlays receive Escape first.
  queueMicrotask(() => { if (!event.defaultPrevented && !host.hidden && !escapeIsForOverlay()) { event.preventDefault(); close(); } });
 }, { signal: listeners.signal });
 setWidth(width);
 function fillSkeleton() {
  const loading = content.querySelector('.app-right-sidebar__loading');
  if (!loading || host.hidden || !content.clientHeight) return;
  const paragraph = loading.firstElementChild;
  const step = paragraph.getBoundingClientRect().height + 24;
  if (!step) return;
  const count = Math.max(1, Math.ceil(content.clientHeight / step) + 1);
  while (loading.children.length < count) loading.append(clone('right-sidebar-loading-paragraph'));
  while (loading.children.length > count) loading.lastElementChild.remove();
 }
 const loadingResize = new ResizeObserver(fillSkeleton);
 loadingResize.observe(content);
 function prepare(path = routePath) {
  stop();
  const nextPath = new URL(path, location.origin).pathname;
  // A sticky pane belongs to the session, not the page that opened it.
  if (active?.sticky) {
   routePath = nextPath;
   active.path = nextPath;
   return;
  }
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(routeStorage) || '{}')[nextPath] || null; } catch {}
  // WWW enters mobile channels on the message view; a remembered canvas is
  // available from the title switcher but never replaces the conversation.
  if (matchMedia('(max-width: 768px)').matches && root.dataset.mobileMode === 'conversation') saved = null;
  // Invalidate the old feature lease before its view tears down. When the
  // destination has a sidebar, its loading content replaces the old content
  // without hiding the rail or changing the outlet's reserved space.
  if (saved) retire(); else close({ forget: false });
  restoreDismissed = false; routePath = nextPath; restoration = saved;
  if (restoration) {
   host.hidden = false; closeButton.hidden = true; title.replaceChildren();
   const titleSkeleton = document.createElement('span');
   titleSkeleton.className = 'skeleton skeleton-line app-right-sidebar__skeleton-title';
   title.append(titleSkeleton); content.replaceChildren(clone('right-sidebar-loading'));
   document.body.classList.add('app-right-sidebar-open');
   fillSkeleton();
  }
 }
 prepare(routePath);
 window.addEventListener('resize', () => setWidth(width), { signal: listeners.signal });
 return { open, close, prepare, header: host.querySelector('.app-right-sidebar__header'), get restoreDismissed() { return restoreDismissed; }, get restoration() { return restoration; }, get key() { return active?.key; }, get sticky() { return Boolean(active?.sticky); }, destroy() { close({ forget: false }); loadingResize.disconnect(); listeners.abort(); host.remove(); document.body.style.removeProperty('--app-right-sidebar-width'); } };
}
