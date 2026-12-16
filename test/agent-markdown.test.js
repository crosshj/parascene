import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { agentMarkdown } from '../server/utils/agentMarkdown.js';

test('Agent Markdown preserves block structure, table alignment and literal examples', () => {
	const fragment = JSDOM.fragment(agentMarkdown([
		'# Formatting', '', '#### Example', '',
		'| Format | Example | Syntax |', '|:---|:---:|---:|',
		'| Bold | **Hello** | `**Hello**` |', '',
		'1. First', '   1. Substep', '2. Second', '',
		'- [x] Done', '- [ ] Pending', '',
		'> Outer', '>', '> > Inner', '',
		'~~~text', '    indented **example**', '~~~', '',
		'First  ', 'Second',
	].join('\n')));
	assert.equal(fragment.querySelector('h4').textContent, 'Example');
	assert.equal(fragment.querySelector('.agent-table td[align=center] strong').textContent, 'Hello');
	assert.equal(fragment.querySelector('td[align=right] code').textContent, '**Hello**');
	assert.equal(fragment.querySelector('ol ol li').textContent, 'Substep');
	assert.equal(fragment.querySelectorAll('input[type=checkbox]:disabled').length, 2);
	assert.equal(fragment.querySelectorAll('input:checked').length, 1);
	assert.equal(fragment.querySelector('blockquote blockquote p').textContent, 'Inner');
	assert.equal(fragment.querySelector('pre code').textContent, '    indented **example**\n');
	assert.equal(fragment.querySelectorAll('br').length, 1);
});

test('Agent Markdown never executes embedded HTML or loads external images', () => {
	const fragment = JSDOM.fragment(agentMarkdown([
		'<img src=x onerror="alert(1)">', '', '<input type="text">', '',
		'![remote](https://example.org/image.png)', '',
		'[unsafe](javascript:alert%281%29) [safe](https://example.org)',
	].join('\n')));
	assert.equal(fragment.querySelector('img, input, script, [onerror]'), null);
	assert.equal(fragment.querySelectorAll('a').length, 1);
	assert.equal(fragment.querySelector('a').rel, 'noopener noreferrer');
	assert.equal(fragment.querySelector('a').textContent, 'safe');
	assert.equal(agentMarkdown('  '), '');
});

test('text art keeps its grid without compacting regular code', () => {
	const grid = '┌──┐\n│  │\n└──┘';
	const fragment = JSDOM.fragment(agentMarkdown([
		'~~~text', '+--+', '|  |', '+--+', '~~~', '',
		'~~~', grid, '~~~', '', '~~~js', 'let a = 1;', '~~~', '',
		'~~~text', 'First line', 'Second line', '~~~',
	].join('\n')));
	const blocks = fragment.querySelectorAll('pre > code');
	assert.equal(blocks[0].className, 'agent-text-art');
	assert.equal(blocks[1].className, 'agent-text-art');
	assert.equal(blocks[1].textContent, grid + '\n');
	assert.equal(blocks[2].className, '');
	assert.equal(blocks[3].className, '');
});

test('a quoted blank line continues the Agent quote, an unquoted one separates it', () => {
	const fragment = JSDOM.fragment(agentMarkdown('> First\n> Second\n>\n> Next paragraph\n\n> Separate'));
	const quotes = fragment.querySelectorAll('blockquote');
	assert.equal(quotes.length, 2);
	assert.equal(quotes[0].querySelectorAll('p').length, 2);
	assert.equal(quotes[1].textContent.trim(), 'Separate');
});
