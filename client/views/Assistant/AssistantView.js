import { createImageApprovals } from './ImageApprovals.js';
import { showToast } from '../../shared/toast.js';
import { bindMessageComposer } from '../../components/Messages/Composer.js';
import { mountMessages } from '../../components/Messages/Messages.js';
import { assistantChatPath, canUseAssistant } from '../../providers/assistant/index.js';
import { bindRefs, htmlFragment } from '../../utils/dom.js';
import { createAssistantController, isActive } from './AssistantController.js';
import template from './AssistantView.html';
import './AssistantView.css';
import { createAgentRow } from './AgentRow.js';
import { mountDraftLayout } from './DraftLayout.js';
import { mountThinkingControl } from './ThinkingControl.js';

export function requestLabel(request) {
	if (request?.status === 'failed') return 'Response failed';
	if (!isActive(request)) return '';
	if (request.canceling) return 'Stopping';
	if (request.status === 'queued') return 'Waiting for Agent…';
	return 'Thinking…';
}

export const AssistantView = {
	mount({ outlet, composer, services, actions, setHeaderTitle, sessionId }) {
		const assistant = services.providers.assistant;
		const user = services.session.user;
		if (!canUseAssistant(user) || !assistant || Number(user.id) !== services.providers.viewerId) {
			composer.hidden = true;
			outlet.textContent = 'This page is unavailable.';
			return { destroy() {} };
		}
		const body = document.createElement('div');
		body.append(htmlFragment(template));
		const refs = bindRefs(body);
		let controller;
		let lastError = '';
		const images = createImageApprovals(user.id);
		const timeline = mountMessages({ outlet, viewerId: user.id, createRow: message => createAgentRow(message, images),
			onRetry: () => controller?.refresh(),
			onRead: id => controller?.read(id),
			onLoadOlder: () => controller?.older(),
		});
		const emptyTitle = 'What can I help you with?';
		if (!sessionId) timeline.render({ messages: [], emptyTitle });
		const thinking = mountThinkingControl(composer, refs, { sessionId,
			onModelChange: model => binding.setImageModel(model),
		});
		const draft = mountDraftLayout(composer, refs);
		const binding = bindMessageComposer({
			resizeInput: draft.resize,
			form: composer,
			onAttachmentError: message => showToast(message, { error: true }),
			imageModel: thinking.model(),
			textOnly: !assistant.upload,
			agentUpload: assistant.upload && (file => assistant.upload(file)),
			onSend: (text, images) => controller.send(text, thinking.settings(), images),
			onStop: () => controller.stop(),
		});
		binding.setReady(!sessionId);

		controller = createAssistantController({
			assistant, sessionId,
			onStart: session => actions.navigate(assistantChatPath(session.id), { replace: true }),
			render({ session, busy, error }) {
				const processing = isActive(session?.request);
				binding.setReady(Boolean(session) || !sessionId);
				binding.setProcessing(processing, busy || session?.request?.canceling);
				if (error && error !== lastError && (session || !sessionId)) showToast(error);
				lastError = error;
				const label = requestLabel(session?.request);
				if (refs.statusLabel.textContent !== label) refs.statusLabel.textContent = label;
				refs.status.classList.toggle('is-active', processing);
				refs.status.classList.toggle('is-failed', session?.request?.status === 'failed');
				if (!session) {
					if (sessionId && error) timeline.setStatus({error:{message:error}});
					return;
				}
				thinking.restore(session.setup);
				setHeaderTitle(session.title);
				services.providers.document.setTitle(`${session.title} - parascene`);
				timeline.render({
					emptyTitle,
					editable: false,
					trailingStatus: label ? refs.status : null,
					hasMore: session.hasMore,
					messages: session.messages.map(message => ({
						...message,
						sender_id: message.role === 'user' ? user.id : -1,
					})),
				});
			},
		});

		return {
			destroy() {
				images.destroy();
				controller.destroy();
				draft.destroy();
				thinking.destroy();
				binding.destroy();
				timeline.destroy();
				refs.status.remove();
			},
		};
	},
};
