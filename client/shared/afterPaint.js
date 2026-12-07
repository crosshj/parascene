/** Resolve after the current frame has painted. Missing animation frames run immediately. */
export function afterNextPaint() {
	return new Promise((resolve) => {
		const raf = globalThis.requestAnimationFrame?.bind(globalThis);
		if (typeof raf !== 'function') {
			resolve();
			return;
		}
		raf(() => raf(resolve));
	});
}
