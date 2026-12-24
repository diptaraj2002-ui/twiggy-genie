# Twiggy Genie | Local verification against AccioJob Round 2

Tested 23 December 2026 on Windows with Node 24 and Chrome. All transactions used simulated data. The package runs offline with Gemini disabled. This report describes tests run by the project developer using Codex. It is not an AccioJob score.

| Brief | Evidence and result |
|---|---|
| M1 · Auth and profiles | Registration, password rejection, logout, session isolation, 12 concurrent profiles, mobile sign-in and recovery after restarting the server passed. |
| M2 · Commerce | Checked the official catalogue, six cities, filter combinations, coordinate-based ETA, closed restaurants, cart totals and REST order flow. Chrome showed PLACED, ACCEPTED, PREPARING, OUT FOR DELIVERY and DELIVERED with live chat updates. Tested early and late cancellation. |
| M3 · MCP | An SDK client initialised a loopback Streamable HTTP session, listed eight tools and executed each. Tested authentication, altered carts, expired IDs, another user's ID, replay, duplicate placement and invalid quantities. On 24 December a remote SDK client also passed all eight tools against the deployed service. |
| M4 · Agent | Checked ambiguous input, ordinal selection, edits, named swaps, refusal, reordering, basic Hinglish and confirmation. Browser checks covered desktop and a 360-pixel viewport, tool traces, menu navigation and the report. This is a limited offline intent model. Novel phrasing can still fail. |
| M5 · Rules | Checked 3,000 dishes × four diets × eight exclusion choices (none or one of seven allergens) = 96,000 direct cart decisions. Also checked combined exclusions, an allergy or diet added mid-chat, injected descriptions, over-budget changes, exactly ₹2,000 and above ₹2,000. Dataset flags are synthetic. |
| M6 · Evaluation | 40/40 supplied samples passed local assertions, zero observed constraint violations, mean 2.28 tools and 4.48 ms per scenario, $0 model API cost. Excludes deliberate UI streaming, setup and evaluator requests. Timings vary. See public/results.json and the README. |

The 40 first replies included 5 previews, 12 recommendation lists, 16 offers of alternatives, 6 clarifying questions and 1 refusal. An alternative can pass when appropriate. The high-value Pune example explicitly selects an available alternative because no matching open restaurant has paneer biryani. These checks do not establish success on unseen language or the 15 hidden ordering tasks.

## Fixed during testing

- A time limit before a price limit caused the price to be ignored. Parsing now separates time and price.
- “Get me 2 dosas” could return one portion. Edits now keep a stated budget and zero removes the item.
- “Do not cancel my order” could trigger cancellation. Explicit cancellation wording is required.
- An ambiguous swap could target the wrong item. Named swaps preserve other items and ambiguous swaps request clarification.
- The evaluation endpoint serialised a JSON file as a byte buffer. The report now renders all 40 rows in Chrome.

## Repeat locally

From the project folder with Node 24 run the following commands. The standard suite needs no external packages.

~~~sh
node --test tests/flow.js tests/requirements.js tests/dialogue.js
node tests/restart.js
node tests/smoke.js
node tests/eval.js
~~~

The first command covers 34 tests including the catalogue matrix. The restart test uses a temporary SQLite database. The eval command updates public/results.json. Use node lesson.js for the optional Python client demonstration.

Use node tests/client.js with the MCP SDK described in README.md. Browser tests require Playwright and installed Chrome. Run node tests/browser.cjs with FULL_CLOCK=1 in the environment to wait for the two-minute delivery sequence. The test launches a separate isolated database. Browser automation and the SDK client are development tools only.

## Hosted checks and remaining limitations

On 24 December 2026 the hosted service passed all 40 sample scenarios with Gemini enabled. Incognito Chrome displayed menus and matched a Hindi search for masala dosa. A separate hosted checkout and cancellation passed before Gemini activation. The recorded web report covers the offline run. See the README for the hosted measurements.

Free hosting can sleep and loses SQLite state on restart. Uptime through 31 January, separate-device use, optional voice input, named desktop MCP clients and the hidden tasks remain unverified. The SDK check is a programmatic client. Group ordering and weather suggestions are absent. Public commits currently span 23 and 24 December. The participant must complete the walkthrough personally.

AI usage update: Codex wrote and ran the additional test cases, reproduced the defects above, revised the application code, reran the checks and wrote this report.
