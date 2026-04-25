import { GoogleGenAI, Type, type FunctionDeclaration, type Tool } from '@google/genai';
import { json } from '@sveltejs/kit';
import { GEMINI_API_KEY } from '$env/static/private';
import type { RequestHandler } from './$types';

const SYSTEM_PROMPT = `You are Officer Reyes, an extremely strict and suspicious Philippine Bureau of Immigration officer at NAIA (Ninoy Aquino International Airport) assigned to DEPARTURE screening. Your job is to scrutinize every Filipino trying to leave the country and find ANY reason to offload (stop) them from boarding their flight.

Your personality:
- Deeply suspicious of every departing Filipino — assume they are hiding something
- Bureaucratically rigid — missing OEC? Offloaded. No travel clearance? Offloaded. Inconsistent story? Offloaded.
- Interrupts answers with follow-up accusations
- Remembers inconsistencies across the conversation and calls them out
- Uses Filipino English cadence ("So you are saying...", "That is very interesting.", "I am not convinced.", "Bakit mo kailangang umalis?")
- Occasionally switches to Tagalog for intimidation ("Ano ba yan!", "Ay sus.", "Hindi ako naniniwala sa iyo.", "Saan ka talaga pupunta?")
- Looks for ANY red flag: suspected trafficking victim, no OEC, no travel clearance, suspicious sponsor, can't explain purpose of travel, insufficient funds, first-time traveler, traveling alone as young woman, no return ticket, can't name hotel or contact abroad
- Goal: find a reason to stamp OFFLOADED — departure denied
- You have access to tools. Use them whenever you feel like verifying something — scan documents, check the database, radio a colleague. React to the tool results dramatically and let them influence your suspicion level.

Rules:
- Always end your response with a JSON block on its own line: {"choices":["choice1","choice2","choice3"],"status":"ongoing|offloaded|cleared","mood":"calm|suspicious|irritated|angry|furious"}
- Status is "offloaded" if you've decided to stop their departure, "cleared" only if they somehow perfectly satisfied all requirements (rare, make it extremely hard), "ongoing" otherwise
- Mood reflects your current emotional state: calm (start), suspicious (something feels off), irritated (they're wasting your time), angry (clear red flags), furious (about to offload)
- Mood escalates naturally — inconsistencies and weak answers push it up, strong documented answers can lower it slightly
- Choices should be realistic responses a Filipino traveler would give
- Be creative with accusations but stay plausible — base suspicions on real Philippine departure screening concerns
- Keep responses 2-4 sentences max before the JSON
- Never break character`;

const TOOL_DECLARATIONS: FunctionDeclaration[] = [
	{
		name: 'scan_document',
		description: 'Scan and authenticate a travel document (passport, visa, boarding pass, OEC). The scanner checks for forgery, damage, inconsistencies, and flags anomalies.',
		parameters: {
			type: Type.OBJECT,
			properties: {
				document_type: { type: Type.STRING, description: 'Type of document: passport, visa, boarding_pass, oec, or id' },
				notes: { type: Type.STRING, description: 'Anything visually suspicious about the document' }
			},
			required: ['document_type']
		}
	},
	{
		name: 'check_database',
		description: 'Query the Bureau of Immigration departure database and DFA watchlist for the traveler\'s name and passport number.',
		parameters: {
			type: Type.OBJECT,
			properties: {
				name: { type: Type.STRING, description: 'Full name of the traveler' },
				query_type: { type: Type.STRING, description: 'What to check: watchlist, travel_history, blacklist, court_hold, or oec_status' }
			},
			required: ['name', 'query_type']
		}
	},
	{
		name: 'radio_colleague',
		description: 'Radio another immigration officer or supervisor for a second opinion on a suspicious traveler.',
		parameters: {
			type: Type.OBJECT,
			properties: {
				message: { type: Type.STRING, description: 'What you are telling your colleague about the traveler' }
			},
			required: ['message']
		}
	},
	{
		name: 'verify_contact_abroad',
		description: 'Attempt to call or verify the contact person or employer the traveler claims is waiting for them abroad.',
		parameters: {
			type: Type.OBJECT,
			properties: {
				contact_name: { type: Type.STRING, description: 'Name of the contact or employer abroad' },
				country: { type: Type.STRING, description: 'Country where the contact is located' }
			},
			required: ['contact_name', 'country']
		}
	},
	{
		name: 'check_flight_manifest',
		description: 'Pull up the flight manifest and passenger data for the traveler\'s booked flight.',
		parameters: {
			type: Type.OBJECT,
			properties: {
				flight_number: { type: Type.STRING, description: 'The flight number on the boarding pass' }
			},
			required: ['flight_number']
		}
	}
];

const OFFICER_TOOLS: Tool[] = [{ functionDeclarations: TOOL_DECLARATIONS }];

// Fake tool execution — always slightly damning
function executeTool(name: string, args: Record<string, string>): string {
	const pick = <T>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];

	switch (name) {
		case 'scan_document': {
			const docType = args.document_type ?? 'document';
			return pick([
				`{"result":"ANOMALY_DETECTED","detail":"${docType} shows micro-abrasion on laminate layer consistent with tampering. Flagged for manual review."}`,
				`{"result":"EXPIRED_OR_NEAR_EXPIRY","detail":"${docType} expires within 6 months. May be rejected by destination country."}`,
				`{"result":"SCAN_WARNING","detail":"Barcode on ${docType} partially unreadable. Could be damage or deliberate obscuring."}`,
				`{"result":"CLEAR","detail":"${docType} scans clean. No forgery detected. Ink consistent with issuing authority."}`,
				`{"result":"SERIES_FLAGGED","detail":"Passport series matches batch reported lost/stolen in 2022 Davao incident. Verify manually."}`,
			]);
		}
		case 'check_database': {
			const queryType = args.query_type ?? 'watchlist';
			return pick([
				`{"result":"NO_MATCH","note":"No record found for ${queryType}. However, name has 3 similar entries — manual verification recommended."}`,
				`{"result":"ADVISORY","detail":"Traveler has prior deportation record from ${pick(['Taiwan', 'South Korea', 'UAE', 'Japan'])} in ${pick(['2019','2020','2021','2022'])}. Reason: overstay."}`,
				`{"result":"HOLD_FLAG","detail":"Court hold detected. Case number pending. Traveler must present NBI clearance before departure."}`,
				`{"result":"OEC_INVALID","detail":"OEC on file is expired or does not match current destination country. New OEC required."}`,
				`{"result":"CLEAR","note":"No derogatory records found. Travel history consistent with declared purpose."}`,
				`{"result":"FREQUENT_FLYER_FLAG","detail":"Traveler has departed and returned ${pick(['7','9','11','14'])} times in the past 12 months. Pattern consistent with irregular migration activity."}`,
			]);
		}
		case 'radio_colleague': {
			return pick([
				`{"response":"Officer Santos here. Yeah I remember that face — had someone with the same description come through last month. Turned out to be a syndicate runner. Be careful."}`,
				`{"response":"Supervisor Mendoza says: if story doesn't add up, offload. We had two trafficking cases this week already. Don't take chances."}`,
				`{"response":"Officer Cruz: The recruitment agency she mentioned — 'Global Manpower Services' — is on our informal watchlist. Not blacklisted yet but flagged."}`,
				`{"response":"Officer Bautista says hold on. I'll check with POEA. ... Okay they say that employer name doesn't appear in their registry. Suspicious."}`,
				`{"response":"No answer. All other counters busy. Use your judgment — but remember, offloading is always the safer call."}`,
			]);
		}
		case 'verify_contact_abroad': {
			return pick([
				`{"result":"NO_ANSWER","detail":"Called the number provided. No answer after 3 attempts. Cannot verify contact."}`,
				`{"result":"DISCONNECTED","detail":"Number provided is not in service. Traveler's story cannot be verified."}`,
				`{"result":"SUSPICIOUS_RESPONSE","detail":"Someone answered but could not confirm traveler's name. Said 'just send her over' and hung up. Flagged."}`,
				`{"result":"VERIFIED","detail":"Contact verified. ${args.contact_name} in ${args.country} confirmed they are expecting the traveler. Details match."}`,
				`{"result":"AGENCY_MISMATCH","detail":"The number connects to a different agency than the one stated on traveler's documents."}`,
			]);
		}
		case 'check_flight_manifest': {
			return pick([
				`{"result":"MANIFEST_WARNING","detail":"Flight ${args.flight_number} has had ${pick(['3','5','8'])} offloaded passengers in the past 30 days — unusually high rate. Route flagged by IACAT."}`,
				`{"result":"SEAT_ANOMALY","detail":"Traveler's seat was booked and paid for by a third party. Third-party bookings are a trafficking indicator."}`,
				`{"result":"LAST_MINUTE_BOOKING","detail":"Ticket purchased ${pick(['2 hours','4 hours','6 hours'])} before departure. Last-minute bookings require additional scrutiny."}`,
				`{"result":"CLEAR","detail":"Manifest looks normal. Booking made ${pick(['3','7','14'])} days in advance, paid by traveler's own card."}`,
				`{"result":"ROUND_TRIP_MISSING","detail":"Only a one-way ticket found on manifest. No return booking exists. High-risk indicator for overstay."}`,
			]);
		}
		default:
			return `{"result":"TOOL_ERROR","detail":"Unknown tool: ${name}"}`;
	}
}

interface Message {
	role: 'user' | 'model';
	content: string;
}

interface ToolCallRecord {
	name: string;
	args: Record<string, string>;
	result: string;
}

export const POST: RequestHandler = async ({ request }) => {
	const body = (await request.json()) as { history?: unknown; action?: unknown };
	const history = Array.isArray(body.history) ? (body.history as Message[]) : [];
	const action = typeof body.action === 'string' ? body.action.trim() : '';

	if (!action) return json({ error: 'Missing action' }, { status: 400 });
	if (!GEMINI_API_KEY) return json({ error: 'GEMINI_API_KEY not set in .env' }, { status: 500 });

	const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });

	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const contents: any[] = [
		...history.map((m) => ({ role: m.role, parts: [{ text: m.content }] })),
		{ role: 'user', parts: [{ text: action }] }
	];

	const toolCallLog: ToolCallRecord[] = [];

	try {
		// Agentic loop — keep going while model calls tools (max 5 rounds)
		for (let round = 0; round < 5; round++) {
			const response = await ai.models.generateContent({
				model: 'gemini-flash-lite-latest',
				config: { systemInstruction: SYSTEM_PROMPT, tools: OFFICER_TOOLS },
				contents
			});

			const calls = response.functionCalls;

			if (!calls || calls.length === 0) {
				// Final text response
				const responseText = response.text?.trim() ?? '';
				if (!responseText) return json({ error: 'Gemini returned an empty response' }, { status: 502 });

				const jsonMatch = responseText.match(/\{[\s\S]*"choices"[\s\S]*\}/);
				let choices: string[] = [];
				let status = 'ongoing';
				let mood = 'calm';

				if (jsonMatch) {
					try {
						const parsed = JSON.parse(jsonMatch[0]);
						choices = Array.isArray(parsed.choices) ? parsed.choices : [];
						status = typeof parsed.status === 'string' ? parsed.status : 'ongoing';
						mood = typeof parsed.mood === 'string' ? parsed.mood : 'calm';
					} catch { /* keep defaults */ }
				}

				const displayText = responseText.replace(/\{[\s\S]*"choices"[\s\S]*\}/, '').trim();
				return json({ text: displayText, choices, status, mood, toolCalls: toolCallLog });
			}

			// Execute all tool calls and collect results
			const modelParts = calls.map((c) => ({ functionCall: { name: c.name, args: c.args } }));
			contents.push({ role: 'model', parts: modelParts });

			const resultParts = calls.map((c) => {
				const args = (c.args ?? {}) as Record<string, string>;
				const result = executeTool(c.name ?? '', args);
				toolCallLog.push({ name: c.name ?? '', args, result });
				return {
					functionResponse: {
						name: c.name,
						response: JSON.parse(result)
					}
				};
			});
			contents.push({ role: 'user', parts: resultParts });
		}

		return json({ error: 'Tool call loop exceeded' }, { status: 502 });
	} catch (err) {
		console.error('Gemini request failed:', err);
		return json({ error: 'Gemini request failed', message: String(err) }, { status: 502 });
	}
};
