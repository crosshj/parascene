import { disposeProviderFormFields } from '../../components/ProviderFields/ProviderFields.js';
import { createMutateWorkflow } from './MutateCreate.js';
import { disposeTriggeredSuggestFields } from '../../shared/triggeredSuggest.js';
import { disposeAutoGrowTextareas } from '../../shared/autogrow.js';
import { createWorkflowLifetime } from './lifetime.js';
import { mountBasicCreateWorkflow } from './BasicCreate.js';
import './AdvancedCreate.js';
import { releaseCreatePageBindings } from '../../shared/createPageRuntime.js';
import { advancedCreatePaneEnabled, openAdvancedCreatePane } from '../../components/AdvancedCreate/open.js';
import { setCreateWorkflowHost, getCreateWorkflowHost, clearCreateWorkflowHost } from '../../shared/createWorkflowHost.js';

export function createCreateController({ root, creationId, markup, providers, actions, renderError }) {
 let alive = true;
 const workflow = providers.create.workflow;
 let handingOff = false;
 const workflowHref = () => location.pathname + location.search;
 const continuing = workflow.consumeEditorTransition(workflowHref());
 let fileMutateHandoff = null;
 if (creationId) workflow.beginEditing({ creationId, href: workflowHref() });
 else if (!continuing) {
  workflow.beginCreate();
  try {
   const key = 'parascene:file-mutate-image:v1';
   const raw = sessionStorage.getItem(key);
   if (raw) {
    sessionStorage.removeItem(key);
    const handoff = JSON.parse(raw);
    const age = Date.now() - Number(handoff?.savedAt);
    const url = new URL(handoff?.url, location.origin);
    if (age >= 0 && age < 60_000 && /^https?:$/.test(url.protocol) && String(handoff?.contentType || '').startsWith('image/')) {
     fileMutateHandoff = { url: url.href, filename: String(handoff.filename || 'image.png'), contentType: String(handoff.contentType) };
    }
   }
  } catch { try { sessionStorage.removeItem('parascene:file-mutate-image:v1'); } catch {} }
 }
 const lifetime = createWorkflowLifetime();
 lifetime.listen(document, "credits-updated", event => {
  const query = providers.credits.query;
  if (!query) return;
  const balance = event.detail?.count;
  if (Number.isFinite(balance)) query.setData({ ...query.data, balance });
  else void query.refresh().catch(() => {});
 });
 let unmount = () => {};
 let modeLifetime;
 let currentMode;
 async function prepareFileMutateHandoff() {
  if (!fileMutateHandoff) return;
  const handoff = fileMutateHandoff;
  fileMutateHandoff = null;
  const response = await fetch(handoff.url, { signal: lifetime.signal, credentials: 'omit' });
  if (!response.ok) throw new Error(`Could not read the selected file (${response.status}).`);
  const blob = await response.blob();
  const contentType = String(blob.type || handoff.contentType).toLowerCase();
  if (!contentType.startsWith('image/')) throw new Error('The selected file is not a supported image.');
  const file = new File([blob], handoff.filename, { type: contentType });
  const saved = await workflow.selectImages(file, { first: true, signal: lifetime.signal });
  if (!saved || !lifetime.active) return;
  workflow.enterMode({ mode: 'image-edit' });
  localStorage.setItem('create_page_tab', 'image-edit');
 }
 const readMutateSourceKey = () => { const params = new URLSearchParams(location.search); return JSON.stringify([params.get("source_id"), params.get("group_of")]); };
 let mutateSourceKey = readMutateSourceKey();
 let generation = 0;
 const host = {
  pendingCreations: providers.creations.pending,
  root,
  onSwitchEditor: mode => {
   if (!alive) return;
   const href = workflow.prepareEditorTransition(mode);
   handingOff = true;
   void actions.navigate(href).catch(error => {
    handingOff = false;
    workflow.consumeEditorTransition(href);
    if (alive) renderError(error);
   });
  },
  onNavigate: (href, options) => alive && actions.navigate(href, options),
  onShellOut: href => alive && actions.navigate(href),
  onClose: () => alive && actions.dismissOverlay(),
  onDismiss: () => alive && actions.dismissOverlay(),
  onShellSync: () => {
   if (!alive) return;
   document.dispatchEvent(new CustomEvent('credits-updated'));
   void providers.creations.query?.refresh({ force: true }).catch(() => {});
  },
 };
 setCreateWorkflowHost(host);
 function disposeDomWork() {
  disposeProviderFormFields(root);
  disposeAutoGrowTextareas(root);
  disposeTriggeredSuggestFields(root);
  root.querySelectorAll('[data-image-picker-modal], [data-audio-clip-picker-modal], [data-import-suno-modal]').forEach(modal => modal.__disposeCreate?.());
 }
 function shouldUseBasicEditor() {
  const prefersBasic = /(?:^|;\s*)create_editor=simple(?:;|$)/i.test(document.cookie);
  const outputMode = providers.create.draft.read().outputMode || 'image';
  return prefersBasic && outputMode === 'image';
 }
 function mountMode() {
  const mountGeneration = ++generation;
  disposeDomWork();
  modeLifetime?.destroy();
  modeLifetime = createWorkflowLifetime();
  releaseCreatePageBindings(root);
  unmount();
  root.replaceChildren();
  if (creationId) {
   root.classList.add('creation-edit-page', 'create-page');
   const mutate = createMutateWorkflow({ root, creationId, providers });
   unmount = mutate.destroy;
   return mutate.ready;
  }
  const basic = shouldUseBasicEditor();
  currentMode = basic;
  if (!basic) {
   if (advancedCreatePaneEnabled()) {
    const draft = providers.create.draft.read();
    const images = Array.isArray(draft.inputImages) ? draft.inputImages : [];
    const output = ['video', 'audio', 'upload'].includes(draft.outputMode) ? draft.outputMode : 'image';
    const model = typeof draft.fieldValues?.model === 'string' ? draft.fieldValues.model : '';
    openAdvancedCreatePane({
     output,
     handoff: {
      preset: draft.serverId && draft.methodKey ? { serverId: draft.serverId, methodKey: draft.methodKey, model } : null,
      values: { prompt: draft.fieldValues?.prompt || '', aspect_ratio: draft.fieldValues?.aspect_ratio || '' },
      image: images[0] || '',
      extraImages: images.slice(1),
      sources: draft.imageSources || {},
     },
    });
    queueMicrotask(() => { if (alive) actions.dismissOverlay?.(); });
    return Promise.resolve();
   }
   root.classList.add('create-page', 'create-page-advanced');
   const element = document.createElement('app-route-create');
   element.createProvider = providers.create;
   element.creditsProvider = providers.credits;
   root.append(element);
   unmount = () => element.remove();
   return element.ready || Promise.resolve();
  }
  root.classList.add('create-page');
  root.classList.remove('create-page-advanced');
  return mountBasicCreateWorkflow(root, { markup, lifetime: modeLifetime, createProvider: providers.create }).then(cleanup => {
   if (alive && mountGeneration === generation) unmount = cleanup;
   else cleanup();
  });
 }
 const readyGeneration = generation + 1;
 const ready = prepareFileMutateHandoff().then(() => mountMode()).catch(error => { if (alive && generation === readyGeneration) renderError(error); });
 return {
  ready,
  update() {
   if (!alive) return;
   if (workflow.consumeEditorTransition(workflowHref())) handingOff = false;
   const basic = shouldUseBasicEditor();
   const nextSourceKey = readMutateSourceKey();
   if (creationId ? nextSourceKey === mutateSourceKey : basic === currentMode) return;
   mutateSourceKey = nextSourceKey;
   const expectedGeneration = generation + 1;
   void mountMode().catch(error => { if (alive && generation === expectedGeneration) renderError(error); });
  },
  destroy() {
   if (!alive) return;
   alive = false;
   if (!handingOff) workflow.endEditing();
   lifetime.destroy();
   generation++;
   disposeDomWork();
   modeLifetime?.destroy();
   releaseCreatePageBindings(root);
   unmount();
   if (getCreateWorkflowHost() === host) clearCreateWorkflowHost();
   root.remove();
  },
 };
}
