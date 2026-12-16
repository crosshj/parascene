import { Marked } from 'marked';
import DOMPurify from 'isomorphic-dompurify';

// Keep model-authored HTML visible as text. Do not load remote images or
// turn examples into live controls. Only GFM task boxes may render as inputs.
function literal(text) {
	return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

const markdown = new Marked({
	gfm: true,
	renderer: {
		html({ text }) { return literal(text); },
		image({ href, text }) {
			const url = literal(href).replaceAll('"', '&quot;');
			return `<span title="${url}">${literal(text)}</span>`;
		},
	},
});

export function agentMarkdown(body) {
	if (!body?.trim()) return '';
	try {
		const fragment = DOMPurify.sanitize(markdown.parse(body), {
			RETURN_DOM_FRAGMENT: true,
			ALLOWED_TAGS: [
				'span', 'p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'em', 'del',
				'ul', 'ol', 'li', 'input', 'blockquote', 'pre', 'code', 'a',
				'table', 'thead', 'tbody', 'tr', 'th', 'td',
			],
			ALLOWED_ATTR: ['class', 'href', 'title', 'start', 'align', 'checked', 'disabled', 'type'],
			ALLOW_DATA_ATTR: false,
			ALLOW_ARIA_ATTR: false,
		});
		// Image URLs stay inert until the viewer explicitly approves one.
		for (const marker of fragment.querySelectorAll('span')) {
			const url = URL.parse(marker.title);
			if (url?.protocol !== 'https:' || url.username || url.password) {
				marker.replaceWith(marker.textContent);
				continue;
			}
			marker.removeAttribute('title');
			marker.setAttribute('data-agent-image', url.href);
		}
		for (const link of fragment.querySelectorAll('a')) {
			if (link.querySelector('[data-agent-image]') || !/^https?:\/\//i.test(link.getAttribute('href') || '')) {
				link.replaceWith(...link.childNodes);
				continue;
			}
			link.target = '_blank';
			link.rel = 'noopener noreferrer';
		}
		for (const code of fragment.querySelectorAll('pre > code')) {
			const artFence = /^language-(ascii|art)$/i.test(code.className);
			code.removeAttribute('class');
			const drawing = /[─-╿]|\+[-=]{2,}\+|^\s*\|.*\|\s*$/mu.test(code.textContent);
			if (artFence || drawing) code.className = 'agent-text-art';
		}
		for (const table of fragment.querySelectorAll('table')) {
			const wrap = fragment.ownerDocument.createElement('div');
			wrap.className = 'agent-table';
			table.replaceWith(wrap);
			wrap.append(table);
		}
		const container = fragment.ownerDocument.createElement('div');
		container.append(fragment);
		return container.innerHTML.trim();
	} catch {
		// An unusually deep or malformed reply should not block the transcript.
		return '';
	}
}
