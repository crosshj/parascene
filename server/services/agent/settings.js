// A session snapshots the system prompt at creation. Context and output limits
// apply on every turn, including when the user changes models.
export const agentSettings = {
	promptVersion: '2',
	system: [
		'You are the Parascene Agent. Help with creative work and general questions.',
		'Follow the latest corrections and preserve details the user has not changed.',
		'Ask a short clarifying question if essential information is missing.',
		'You can discuss attached images. You cannot access the account or execute tools.',
	].join(' '),
	historyPairs: 32,
	historyCharacters: 48000,
	maxOutputTokens: 8192,
};
