import { ASSISTANT_MODELS, formatEffortLabel } from '../../providers/assistant/models.js';
import { copyIcon, pictureIcon } from '../../icons/svg-strings.js';
import { normalizeChatBubbleInlineImageSpacing } from '../../components/Messages/MessageRow.js';
import { parseDate } from '../../shared/datetime.js';
import { showToast } from '../../shared/toast.js';
import { processUserText } from '../../shared/userText.js';
import { createTemplateFactory } from '../../utils/dom.js';
import template from './AgentRow.html';
import './AgentMarkdown.css';
import './AgentRow.css';

const clone = createTemplateFactory(template);
const HISTORICAL_MODEL_LABELS = {
	'claude-sonnet-5': 'Claude Sonnet 5',
	'gpt-oss-20b': 'GPT-OSS 20B',
	'gpt-5.6-luna': 'GPT-5.6 Luna',
	'gemma-4-31b-it': 'Gemma 4 31B',
	'qwen3-32b': 'Qwen3 32B',
	'gpt-oss-120b': 'GPT-OSS 120B',
	'gpt-5.6-terra': 'GPT-5.6 Terra',
	'gemini-3-pro': 'Gemini 3 Pro',
	'gpt-5.6-sol': 'GPT-5.6 Sol',
	'gemini-3.5-flash': 'Gemini 3.5 Flash',
};

function agentMessageLabel(message) {
	const modelId = message.settings?.modelId;
	const model = ASSISTANT_MODELS.find(item => item.id === modelId);
	const modelLabel = model?.label || HISTORICAL_MODEL_LABELS[modelId];
	if (!modelLabel) return [modelId || 'Agent', message.settings?.effort].filter(Boolean).join(' · ');
	const effort = message.settings?.effort || model?.defaultEffort;
	return `${modelLabel} · ${formatEffortLabel(effort)}`;
}

function copyButton(label, getText) {
	const button = clone('copy');
	button.title = label;
	button.setAttribute('aria-label', label);
	button.innerHTML = copyIcon('agent-copy-icon').trim().replace(/>\s+</g, '><');
	button.addEventListener('click', async () => {
		try {
			await navigator.clipboard.writeText(getText());
			if (button.isConnected) showToast('Copied');
		} catch {
			if (button.isConnected) showToast('Could not copy to clipboard.');
		}
	});
	return button;
}

function addOverlay(item, button) {
	item.classList.add('agent-copy-block');
	item.append(button);
	revealOnTap(item);
}

function revealOnTap(item) {
	// Touch has no hover. Reveal the action on tap without stealing link clicks.
	item.addEventListener('pointerup', event => {
		if (event.pointerType !== 'touch' || event.target.closest('a, button, img, video, input')) return;
		if (event.target.closest('.agent-copy-block, .agent-prompt') !== item || !window.getSelection()?.isCollapsed) return;
		item.tabIndex = -1;
		item.focus({ preventScroll: true });
	});
}

function addBlockControls(bubble) {
	for (const block of bubble.querySelectorAll('pre, .agent-table, :scope > blockquote')) {
		const wrapper = document.createElement('div');
		block.replaceWith(wrapper);
		wrapper.append(block);
		if (block.matches('pre')) {
			addOverlay(wrapper, copyButton('Copy code', () => block.textContent.replace(/\n$/, '')));
		} else if (block.matches('.agent-table')) {
			// Paste as rows and columns in a spreadsheet.
			addOverlay(wrapper, copyButton('Copy table', () => Array.from(block.querySelector('table').rows,
				row => Array.from(row.cells, cell => cell.textContent.trim().replace(/\s+/g, ' ')).join('\t')).join('\n')));
		} else {
			addOverlay(wrapper, copyButton('Copy quote', () => block.innerText.trim()));
		}
	}
}

function timestamp(value) {
	const date = parseDate(value);
	if (!date) return null;
	const time = document.createElement('time');
	time.dateTime = date.toISOString();
	time.title = date.toLocaleString();
	time.textContent = date.toLocaleString(undefined, {
		month: 'short', day: 'numeric',
		year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
		hour: 'numeric', minute: '2-digit',
	});
	return time;
}

function addImages(bubble, images, messageId) {
	for (const marker of bubble.querySelectorAll('[data-agent-image]')) {
		const url = URL.parse(marker.dataset.agentImage);
		if (url?.protocol !== 'https:' || url.username || url.password) continue;
		const button = clone('remote-image');
		const alt = marker.textContent.trim() || 'External image';
		button.querySelector('b').textContent = alt;
		const status = button.querySelector('small');
		status.textContent = url.host;
		button.querySelector('i').insertAdjacentHTML('afterbegin', pictureIcon());
		button.setAttribute('aria-label', `Review image URL from ${url.host}: ${alt}`);
		images.bind(button, messageId, url.href, () => {
			if (!button.isConnected) return;
			status.textContent = 'Loading…';
			button.classList.add('is-loading');
			button.disabled = true;
			const img = document.createElement('img');
			img.alt = alt;
			img.className = 'user-text-inline-image';
			img.referrerPolicy = 'no-referrer';
			img.onerror = () => {
				button.disabled = false;
				button.classList.remove('is-loading');
				status.textContent = 'Could not load · Retry';
			};
			img.onload = () => {
				const link = document.createElement('a');
				link.className = 'user-text-inline-image-link agent-loaded-image';
				link.href = url.href;
				link.rel = 'noopener noreferrer';
				link.target = '_blank';
				link.setAttribute('aria-label', 'Expand image: ' + alt);
				link.append(img);
				button.replaceWith(link);
			};
			img.src = url.href;
		});
		marker.replaceWith(button);
	}
}

export function createAgentRow(message, images) {
	const row = clone('turn');
	const prompt = message.role === 'user';
	row.classList.add(prompt ? 'agent-prompt' : 'agent-reply');
	row.setAttribute('role', 'group');
	row.setAttribute('aria-label', prompt ? 'Your prompt' : 'Agent response');
	const bubble = row.querySelector('.connect-chat-msg-bubble');
	const meta = row.querySelector('.agent-turn-meta');
	const text = message.body || '';
	if (!prompt && message.agentHtml) {
		// Only the authenticated Agent API supplies sanitized Markdown.
		bubble.classList.add('agent-markdown');
		bubble.innerHTML = message.agentHtml;
		if (images) addImages(bubble, images, message.id);
		addBlockControls(bubble);
	} else if (!prompt) {
		bubble.textContent = text;
	} else {
		bubble.innerHTML = processUserText(text, { messageMarkdown: true });
		normalizeChatBubbleInlineImageSpacing(bubble);
	}
	if (prompt) {
		for (const key of message.images || []) {
			if (!/^(local|beta|prod)\/\d+\/[a-f0-9-]{36}\.jpg$/.test(key)) continue;
			const link = clone('attachment');
			const image = link.querySelector('img');
			link.href = '/api/agent/attachments/' + key;
			image.addEventListener('error', () => {
				link.removeAttribute('href');
				link.classList.remove('user-text-inline-image-link');
				link.removeAttribute('aria-label');
				link.textContent = 'Image unavailable';
			}, { once: true });
			image.src = link.getAttribute('href');
			bubble.before(link);
		}
		if (!text.trim()) bubble.remove();
		revealOnTap(row);
	} else {
		const actions = document.createElement('div');
		actions.className = 'agent-actions';
		actions.setAttribute('role', 'group');
		actions.setAttribute('aria-label', 'Response actions');
		if (text) actions.append(copyButton('Copy response', () => text));
		const label = document.createElement('span');
		label.textContent = agentMessageLabel(message);
		meta.append(actions, label);
	}
	const time = timestamp(message.created_at);
	if (time) meta.append(time);
	if (prompt && text) meta.append(copyButton('Copy prompt', () => text));
	return row;
}
