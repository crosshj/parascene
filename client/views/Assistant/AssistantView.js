import { showToast } from '../../shared/toast.js';
import { bindMessageComposer } from '../../components/Messages/Composer.js';
import { mountMessages } from '../../components/Messages/Messages.js';
import { assistantChatPath, canUseAssistant } from '../../providers/assistant/index.js';
import { ASSISTANT_MODELS, formatEffortLabel } from '../../providers/assistant/models.js';
import { bindRefs, htmlFragment } from '../../utils/dom.js';
import { createAssistantController, isActive } from './AssistantController.js';
import template from './AssistantView.html';
import './AssistantView.css';
import { mountDraftLayout } from './DraftLayout.js';
import { mountThinkingControl } from './ThinkingControl.js';

const HISTORICAL_MODEL_LABELS = {
	'claude-sonnet-5': 'Claude Sonnet 5',
	'claude-opus-5.5': 'Claude Opus 5.5',
	'gemini-3.5-flash': 'Gemini 3.5 Flash',
};

export function requestLabel(request) {
	if (request?.status === 'failed') return 'Response failed';
	if (!isActive(request)) return '';
	if (request.canceling) return 'Stopping';
	if (request.status === 'queued') return 'Waiting for Agent…';
	return 'Thinking…';
}

function agentMessageLabel(message) {
	const modelId = message.settings?.modelId;
	const model = ASSISTANT_MODELS.find(item => item.id === modelId);
	const modelLabel = model?.label || HISTORICAL_MODEL_LABELS[modelId];
	if (!modelLabel) return 'Agent';
	const effort = message.settings?.effort || model?.defaultEffort;
	return `${modelLabel} · ${formatEffortLabel(effort)}`;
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
		const timeline = mountMessages({ outlet, viewerId: user.id,
			onRetry: () => controller?.refresh(),
			onRead: id => controller?.read(id),
			onLoadOlder: () => controller?.older(),
		});
		const emptyTitle = 'What can I help you with?';
		if (!sessionId) timeline.render({ messages: [], emptyTitle });
		const thinking = mountThinkingControl(composer, refs, { sessionId });
		const draft = mountDraftLayout(composer, refs);
		const binding = bindMessageComposer({
			resizeInput: draft.resize,
			form: composer,
			onAttachmentError: showToast,
			agentUpload: assistant.upload && (async file => {
				if (!thinking.maxImages()) throw new Error('Select a model with image support.');
				return assistant.upload(file);
			}),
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
						agentLabel: message.role === 'assistant' ? agentMessageLabel(message) : undefined,
						body: [...(message.images || []).map(key => location.origin + '/api/agent/attachments/' + key), message.body].join('\n'),
						sender_id: message.role === 'user' ? user.id : -1,
						sender_user_name: message.role === 'user' ? user.profile.user_name : undefined,
						sender_avatar_url: message.role === 'user' ? user.profile.avatar_url : undefined,
					})),
				});
			},
		});

		return {
			destroy() {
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
