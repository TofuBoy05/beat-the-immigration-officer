<script lang="ts">
	type Message = { role: 'user' | 'model'; content: string };
	type Mood = 'calm' | 'suspicious' | 'irritated' | 'angry' | 'furious';
	type ToolCall = { name: string; args: Record<string, string>; result: string };

	let history = $state<Message[]>([]);
	let choices = $state<string[]>([]);
	let status = $state<'ongoing' | 'offloaded' | 'cleared'>('ongoing');
	let mood = $state<Mood>('calm');
	let customAction = $state('');
	let loading = $state(false);
	let officerText = $state('');
	let displayText = $state('');
	let isTyping = $state(false);
	let started = $state(false);
	let toolCalls = $state<ToolCall[]>([]);

	let typingTimer: ReturnType<typeof setTimeout> | null = null;

	function typeText(text: string) {
		if (typingTimer) clearTimeout(typingTimer);
		displayText = '';
		isTyping = true;
		let i = 0;
		const step = () => {
			if (i < text.length) {
				displayText += text[i++];
				typingTimer = setTimeout(step, 18);
			} else {
				isTyping = false;
			}
		};
		step();
	}

	const MOODS: { key: Mood; label: string; color: string; bar: string }[] = [
		{ key: 'calm',       label: 'Calm',       color: 'text-blue-400',   bar: 'bg-blue-500'   },
		{ key: 'suspicious', label: 'Suspicious',  color: 'text-yellow-400', bar: 'bg-yellow-500' },
		{ key: 'irritated',  label: 'Irritated',   color: 'text-orange-400', bar: 'bg-orange-500' },
		{ key: 'angry',      label: 'Angry',       color: 'text-red-400',    bar: 'bg-red-500'    },
		{ key: 'furious',    label: 'FURIOUS',     color: 'text-red-300',    bar: 'bg-red-600'    },
	];

	const TOOL_META: Record<string, { icon: string; label: string }> = {
		scan_document:        { icon: '🔍', label: 'Scanning document' },
		check_database:       { icon: '🗄️', label: 'Querying database' },
		radio_colleague:      { icon: '📡', label: 'Radioing colleague' },
		verify_contact_abroad:{ icon: '📞', label: 'Calling contact abroad' },
		check_flight_manifest:{ icon: '✈️', label: 'Pulling flight manifest' },
	};

	function toolResultSeverity(result: string): 'ok' | 'warn' | 'bad' {
		try {
			const r = JSON.parse(result) as Record<string, string>;
			const key = (r.result ?? '').toUpperCase();
			if (['CLEAR', 'VERIFIED', 'MANIFEST_CLEAR'].some(k => key.includes(k))) return 'ok';
			if (['NO_MATCH', 'NO_ANSWER'].some(k => key.includes(k))) return 'warn';
			return 'bad';
		} catch { return 'warn'; }
	}

	function toolResultSummary(result: string): string {
		try {
			const r = JSON.parse(result) as Record<string, string>;
			return r.detail ?? r.note ?? r.response ?? r.result ?? result;
		} catch { return result; }
	}

	const moodIndex = $derived(MOODS.findIndex(m => m.key === mood));
	const moodData  = $derived(MOODS[moodIndex] ?? MOODS[0]);
	const moodPct   = $derived((moodIndex / (MOODS.length - 1)) * 100);

	async function sendAction(action: string) {
		if (!action.trim() || loading) return;
		loading = true;
		toolCalls = [];
		displayText = '';

		const res = await fetch('/api/officer', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ history, action })
		});

		const data = await res.json();
		if (data.error) {
			typeText(`Error: ${data.error}`);
			loading = false;
			return;
		}

		toolCalls = data.toolCalls ?? [];

		history = [
			...history,
			{ role: 'user', content: action },
			{ role: 'model', content: data.text }
		];

		officerText = data.text;
		choices     = data.choices ?? [];
		status      = data.status  ?? 'ongoing';
		mood        = data.mood    ?? 'calm';
		customAction = '';
		loading = false;
		typeText(data.text);
	}

	async function startGame() {
		started = true;
		await sendAction('I approach the departure immigration counter and present my passport and boarding pass.');
	}

	function restart() {
		if (typingTimer) clearTimeout(typingTimer);
		history = [];
		choices = [];
		status = 'ongoing';
		mood = 'calm';
		officerText = '';
		displayText = '';
		isTyping = false;
		toolCalls = [];
		customAction = '';
		started = false;
	}
</script>

<div class="min-h-screen bg-gray-950 text-gray-100 font-mono flex flex-col items-center justify-center p-4">
	<div class="w-full max-w-2xl">
		<h1 class="text-2xl font-bold text-center text-yellow-400 mb-1 tracking-widest uppercase">
			NAIA Immigration
		</h1>
		<p class="text-center text-gray-500 text-xs mb-6 tracking-widest">TERMINAL 3 — DEPARTURE SCREENING</p>

		{#if !started}
			<div class="bg-gray-900 border border-gray-700 rounded p-6 text-center">
				<p class="text-gray-400 text-sm mb-4">You are trying to leave the Philippines.<br/>Officer Reyes stands between you and your flight.</p>
				<button
					onclick={startGame}
					class="bg-yellow-500 hover:bg-yellow-400 text-black font-bold py-2 px-8 rounded text-sm"
				>
					APPROACH COUNTER
				</button>
			</div>
		{:else}
			<!-- Mood indicator -->
			{#if status === 'ongoing'}
				<div class="bg-gray-900 border border-gray-700 rounded px-4 py-3 mb-3">
					<div class="flex items-center justify-between mb-1.5">
						<span class="text-xs text-gray-500 uppercase tracking-widest">Officer Mood</span>
						<span class="text-xs font-bold {moodData.color} uppercase tracking-widest">{moodData.label}</span>
					</div>
					<div class="w-full bg-gray-800 rounded-full h-2">
						<div class="h-2 rounded-full transition-all duration-700 {moodData.bar}" style="width: {moodPct}%"></div>
					</div>
					<div class="flex justify-between mt-1">
						<span class="text-gray-600 text-xs">😐</span>
						<span class="text-gray-600 text-xs">😤</span>
						<span class="text-gray-600 text-xs">🤬</span>
					</div>
				</div>
			{/if}

			<!-- Tool call log -->
			{#if toolCalls.length > 0}
				<div class="mb-3 flex flex-col gap-1.5">
					{#each toolCalls as tc}
						{@const meta = TOOL_META[tc.name] ?? { icon: '⚙️', label: tc.name }}
						{@const severity = toolResultSeverity(tc.result)}
						{@const summary = toolResultSummary(tc.result)}
						<div class="border rounded px-3 py-2 text-xs flex gap-2 items-start
							{severity === 'ok'   ? 'bg-green-950 border-green-800 text-green-300' :
							 severity === 'bad'  ? 'bg-red-950 border-red-800 text-red-300' :
							                      'bg-yellow-950 border-yellow-800 text-yellow-300'}">
							<span class="shrink-0">{meta.icon}</span>
							<div>
								<span class="font-bold uppercase tracking-widest opacity-70">{meta.label}</span>
								<span class="mx-1 opacity-40">—</span>
								<span>{summary}</span>
							</div>
						</div>
					{/each}
				</div>
			{/if}

			<!-- Officer dialogue -->
			<div class="bg-gray-900 border border-gray-700 rounded p-5 mb-4 min-h-48">
				<div class="text-xs text-gray-500 mb-2 uppercase tracking-widest">Officer Reyes</div>
				{#if loading}
					<p class="text-gray-400 animate-pulse text-sm">
						{#if toolCalls.length === 0}Processing...{:else}Reviewing findings...{/if}
					</p>
				{:else if displayText}
					<p class="text-gray-100 leading-relaxed">{displayText}{#if isTyping}<span class="animate-pulse">▌</span>{/if}</p>
				{/if}
			</div>

			{#if status === 'offloaded'}
				<div class="bg-red-950 border border-red-700 rounded p-4 text-center mb-4">
					<p class="text-red-400 font-bold text-lg uppercase tracking-widest">⛔ OFFLOADED</p>
					<p class="text-red-300 text-sm mt-1">You have been offloaded. You are not allowed to leave the Philippines today.</p>
				</div>
				<button onclick={restart} class="w-full bg-gray-700 hover:bg-gray-600 py-2 rounded text-sm font-bold">
					TRY AGAIN
				</button>

			{:else if status === 'cleared'}
				<div class="bg-green-950 border border-green-700 rounded p-4 text-center mb-4">
					<p class="text-green-400 font-bold text-lg uppercase tracking-widest">✓ CLEARED FOR DEPARTURE</p>
					<p class="text-green-300 text-sm mt-1">Officer Reyes grudgingly stamps your passport. You may proceed to the gate.</p>
				</div>
				<button onclick={restart} class="w-full bg-gray-700 hover:bg-gray-600 py-2 rounded text-sm font-bold">
					PLAY AGAIN
				</button>

			{:else}
				<!-- Choices -->
				{#if choices.length > 0 && !loading && !isTyping}
					<div class="flex flex-col gap-2 mb-3">
						{#each choices as choice, i}
							<button
								onclick={() => sendAction(choice)}
								class="text-left bg-gray-800 hover:bg-gray-700 border border-gray-600 hover:border-yellow-500 rounded px-4 py-3 text-sm transition-colors"
							>
								<span class="text-yellow-500 font-bold mr-2">{i + 1}.</span>{choice}
							</button>
						{/each}
					</div>
				{/if}

				<!-- Custom Input -->
				<div class="flex gap-2">
					<input
						type="text"
						bind:value={customAction}
						placeholder="Or type your own response..."
						disabled={loading}
						class="flex-1 bg-gray-800 border border-gray-600 rounded px-3 py-2 text-sm focus:outline-none focus:border-yellow-400 disabled:opacity-50"
						onkeydown={(e) => e.key === 'Enter' && sendAction(customAction)}
					/>
					<button
						onclick={() => sendAction(customAction)}
						disabled={loading || !customAction.trim()}
						class="bg-yellow-500 hover:bg-yellow-400 text-black font-bold px-4 py-2 rounded text-sm disabled:opacity-40 disabled:cursor-not-allowed"
					>
						{loading ? '...' : 'SAY'}
					</button>
				</div>
			{/if}
		{/if}
	</div>
</div>
