import assert from 'node:assert/strict';
import test from 'node:test';
import { whoTooltipPosition } from '../client/shared/whoLabels.js';

const viewport = { offsetLeft: 0, offsetTop: 0, width: 390, height: 700 };
const tooltip = { width: 180, height: 44 };

test('centers above the control when the header is clear', () => {
	const placed = whoTooltipPosition({
		anchor: { left: 160, right: 200, top: 240, bottom: 268 },
		tooltip,
		viewport,
		topInset: 64,
	});
	assert.equal(placed.placement, 'above');
	assert.equal(placed.left, 90);
	assert.equal(placed.top, 240 - 8 - tooltip.height);
	assert.ok(placed.top >= 64 + 8);
});

test('drops below the control instead of covering the header', () => {
	const placed = whoTooltipPosition({
		anchor: { left: 160, right: 200, top: 80, bottom: 108 },
		tooltip,
		viewport,
		topInset: 64,
	});
	assert.equal(placed.placement, 'below');
	assert.equal(placed.top, 116);
	assert.ok(placed.top >= 64 + 8);
});

test('hides when the control has scrolled under the header', () => {
	const placed = whoTooltipPosition({
		anchor: { left: 160, right: 200, top: 20, bottom: 48 },
		tooltip,
		viewport,
		topInset: 64,
	});
	assert.equal(placed, null);
});

test('shifts a wide tooltip back onto the screen', () => {
	const placed = whoTooltipPosition({
		anchor: { left: 320, right: 360, top: 240, bottom: 268 },
		tooltip,
		viewport,
	});
	assert.equal(placed.left, 390 - 8 - tooltip.width);
	assert.ok(placed.left + tooltip.width <= 390 - 8);
});

test('follows the anchor when the visual viewport is offset from the layout viewport', () => {
	const placed = whoTooltipPosition({
		anchor: { left: 24, right: 64, top: 40, bottom: 68 },
		tooltip,
		viewport: { offsetLeft: 0, offsetTop: 180, width: 390, height: 420 },
		topInset: 0,
	});
	assert.equal(placed.top, 180 + 68 + 8);
	assert.ok(placed.top < 180 + 420);
});

test('hides when the control is behind the bottom nav', () => {
	const placed = whoTooltipPosition({
		anchor: { left: 160, right: 200, top: 640, bottom: 668 },
		tooltip,
		viewport,
		bottomInset: 620,
	});
	assert.equal(placed, null);
});
