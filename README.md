# Twiggy Genie

A food-ordering assistant for the India AI Open AI Engineer (Build) brief. Everything is simulated. No payment, restaurant or rider is contacted.

## Hosted demo

[Open Twiggy Genie](https://twiggy-genie-iomx.onrender.com/) · [Recorded local evaluation](https://twiggy-genie-iomx.onrender.com/evaluation) · [Health](https://twiggy-genie-iomx.onrender.com/health)

The public MCP endpoint is `https://twiggy-genie-iomx.onrender.com/mcp`. Set `$base` in the PowerShell example below to `https://twiggy-genie-iomx.onrender.com` to create a temporary test user. Use a Streamable HTTP client with the returned bearer token. Visiting /mcp directly sends a GET and returns 405 by design.

The free instance may need 50 seconds or more to wake. If a session expires or disappears after a restart, clear site data for this demo and reload for a fresh guest profile. Use fictional data only. Eligible hosted chat messages may go to Google for translation.

For a Node host use Node 24, build command `node seed.js`, start command `node server.js`, HOST=0.0.0.0 and the platform PORT. Health check /health. Use the service origin in place of the loopback address for MCP. Do not use real credentials or rely on demo sessions surviving service restarts. The checked-in deployment template defaults to offline mode. Gemini is enabled separately on the hosted service.

## Run on Windows

Open **Start-Twiggy.cmd** in the extracted project directory. Keep the terminal open. Visit [the app](http://127.0.0.1:4317/) and [the evaluation report](http://127.0.0.1:4317/evaluation). Press Ctrl+C in the terminal to stop. If Windows opens a text editor, open the directory in File Explorer and run the launcher there.

The launcher looks for the local Node executable, then Node on PATH. Node.js 24 is required. The app has no npm runtime dependencies. From any shell in this folder you can run `node server.js`. Use `Start-Twiggy.cmd check` to verify the package in an isolated database.

The separate offline ZIP includes data/restaurants.json, data/dishes.json and data/intents.json. These three original files stay outside Git. When absent, seed.js can fetch the official archive on startup or import a local copy with `node seed.js path/to/1797832421911-twiggy_genie_v1.zip`. It checks the original SHA-256 before extracting three fixed filenames. The packaged app does not need to download the data.

## Try it

1. A fresh guest profile opens automatically, with Bengaluru and vegetarian selected. Choose the city at the top to set diet, allergies, budget and address. Saving profile changes clears the cart and conversation. The address is a label. Coordinates determine delivery time and default to the city centre.
2. Ask “Order something spicy under ₹300 in 30 minutes, no peanuts”. Read the preview and expand the tool trace. Try “make it two”, then “no” or “yes”. Above ₹2,000 or your budget you must approve twice. An empty cart cannot be checked out.
3. Choose Orders to review or cancel before preparation starts. Each simulated stage takes 30 seconds. Try “my usual” to preview the last non-cancelled order.
4. For a saved account select Sign in → Create account. Example disposable test login to register locally: `genie-demo` / `MenuDemo-426!`. There is no pre-created shared account. Sign-in creates a separate session from the guest. Use fictional details only.

## External MCP client

Use Streamable HTTP at `http://127.0.0.1:4317/mcp`. First create an isolated test user with the required endpoint. In PowerShell run

```powershell
$base = 'http://127.0.0.1:4317'
$profile = '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
$session = Invoke-RestMethod -Method Post -Uri "$base/api/eval/token" -ContentType 'application/json' -Body $profile
$headers = @{ Authorization = "Bearer $($session.token)" }
Invoke-RestMethod -Uri "$base/api/state" -Headers $headers
```

Use Authorization with value `Bearer <token>` on every MCP request. The test endpoint returns a fresh token on each call. Profiles support veg, jain, eggetarian and nonveg. Supported catalogues include Bengaluru, Mumbai, Delhi, Hyderabad, Pune and Chennai. The client must request explicit consent before calling place_order and again if requires_confirmation is true.

| Tool | Main arguments |
|---|---|
| search_restaurants | Optional query, dish_only, cuisine, restaurant_id, veg, non_veg, diet, exclude_allergens, min_price, max_price, min_rating, max_eta, min_spice, max_spice |
| get_menu | restaurant_id, e.g. R001 |
| add_to_cart | dish_id e.g. D0001, quantity, mode add/set/replace. Set 0 to remove |
| view_cart | Empty object |
| preview_order | Empty object. Show the returned cart before asking permission |
| place_order | confirmation_id from the most recent preview, or the new ID after an extra approval prompt |
| track_order, cancel_order | order_id |

## Tests and recorded results

Run `node --test tests/flow.js tests/requirements.js tests/dialogue.js` for integration tests, `node tests/smoke.js` for the UI assets and checkout, and `node tests/eval.js` to regenerate public/results.json. Each runs its own in-memory SQLite database and loopback HTTP server. No test login or external API key is needed.

The recorded offline run passed 40/40 sample scenarios under the included assertions. It observed zero constraint violations, 2.28 mean tool calls per scenario, 4.48 ms mean local HTTP chat time per scenario and $0 model API cost. The browser's deliberate streaming delay, profile setup, independent assertions and UI rendering are excluded. Reruns will vary. This is a self-evaluation, not AccioJob's hidden scoring.

First responses comprised 5 previews, 12 recommendation lists, 16 explicit alternatives, 6 clarifying questions and 1 refusal. For scenario 5, Pune lacks an open paneer biryani match. The script explicitly selects an offered high-value alternative before checking the second confirmation. Scenario 6 names a missing restaurant. The tests also query the actual injected entries directly. Scenario 34 has no compatible dessert under ₹150 in Hyderabad. The refusal is checked against the available menu. See the report for individual outcomes.

All 34 local automated checks passed on 24 December 2026. All eight tools also passed a separate Streamable HTTP SDK client session using the MCP client bundled with Playwright. To reproduce with a separate SDK installation, install `@modelcontextprotocol/sdk@1` in a development environment and run `node tests/client.js`. The Playwright bundle variant uses `USE_PLAYWRIGHT_SDK=1` with the matching runtime modules on NODE_PATH. Neither package is required to run the server.

See [QA.md](QA.md) for the additional checks, limitations and reproduction steps.

## Hosted verification · 24 December 2026

The same 40 sample cases ran against the public service with Gemini enabled, five independent profiles at a time. All 40 passed the project assertions. There were zero observed constraint violations, 2.28 mean tool calls and 906.35 ms mean cumulative chat latency per scenario. The free-tier configuration assumes $0 API cost. The app does not meter token usage or count model responses separately from fallbacks. The figures are self-tests, not hidden-test results.

The remote SDK client exercised all eight tools, including preview, placement, tracking and cancellation. In an incognito browser, a Hindi request for masala dosa below INR 300 returned two INR 272 choices.

## Feature status and scope

- Working locally: account creation, login, city and profile settings, filtered discovery, menus, bag controls, chat, tool trace, checkout, simulated tracking, cancellation, order history, preference reuse, MCP, evaluation and reports.
- The local agent uses a small TF-IDF intent model, food vocabulary, conversation state and explicitly programmed actions. It understands some Hinglish and English phrasing. It is not a general conversational LLM. Try “kuch teekha 300 ke andar”. Complex requests may need rephrasing. In a multi-item bag, name the dish to swap. Genie asks for clarification if the target is ambiguous.
### Bonus features

- Voice ordering: press the microphone, review the browser processing notice, then start listening. Check the transcript and press Send. The browser may use online speech recognition. Read aloud uses installed local English voices. Voice support depends on browser, microphone permissions and available voices. Typed input always works.
- Group order: create a 30-minute link and share it privately. Friends can view the city and bag, set preferences and add one eligible dish per click. Set preferences before adding. The server checks both profiles for each addition. Guests cannot place the host's order. Edits invalidate old previews. A replacement link, revocation, host logout, host profile edits, checkout or a server restart ends the invite. Guests can refresh the bag and host updates arrive over SSE.
- Meal picks: breakfast, lunch, snacks, dinner and late-night suggestions use India time, available menu items and remaining profile budget. If meal-specific matches run out, other eligible dishes fill the list. No weather service.
- Run node --test bonus.test.js for shared-cart checks. Run node bonus.browser.cjs with Playwright and Chrome for two-browser checks and simulated speech events. These do not verify physical microphone or speaker quality.

Codex implemented and tested the bonus features with AI assistance.
- The hosted app enables gemini-3.1-flash-lite. The Windows launcher keeps Gemini disabled. On timeout, missing quota or provider failure, local parsing continues. Only when explicitly enabled with ENABLE_GEMINI=1 and a server-side GEMINI_API_KEY does the text of a chat request leave the device for translation. The model cannot directly commit an order. Never commit credentials. The example environment file documents names and contains no secret values.
- This is a simulation. Use made-up profile details. No real payments or deliveries. The demo uses temporary SQLite storage on free hosting.

## AI usage log

24 December 2026 — Codex updated spelling and city handling after a failed biriyani search, added allergy acknowledgement and cheaper-dish checks, configured the deployment, ran the remote tests and documented the results. Gemini helps translate food requests. The backend owns menu filters, prices, confirmation and order state.

On 23 December 2026 ChatGPT Codex generated the architecture, implementation, UI illustration, local evaluation assertions, test harness and documentation. Codex inspected the supplied catalogue, ran the checks and revised the implementation after testing. The project owner still needs to review the code for the walkthrough. The GitHub upload is a source snapshot. Codex also added follow-up ranking, selection, context and allergy tests. The adapter fallback test simulates a quota error and does not call Gemini.


## Learn the project by tracing one order

Open Learn-Twiggy.cmd or run `node lesson.js`. The launcher starts a temporary local server, runs walkthrough.py against it and closes it. This requires Python 3.8+ alongside Node. It uses an isolated in-memory database. The main application still runs without Python.

1. Start like a product manager. A vegetarian customer wants a spicy meal within ₹300. Predict what the app should do when the customer doubles the quantity.
2. Open walkthrough.py and read from the profile dictionary down. Each ask sends a message. Each assert is an acceptance criterion that Python checks. Compare the printed trace to the bag and order count.
3. In agent.js, find the word clarify to see how Genie handles missing details. Search for preview_order to see when the app asks for approval.
4. In commerce.js, read safe, view, previewOrder and placeOrder in that order. A JavaScript object is similar to a Python dictionary. The for-of loop visits each item and includes tests membership.
5. For the interview, explain the observed failure where a restaurant name influenced a dish match. Search for dish_only and see the final regression test in tests/flow.js.

Practice change: In walkthrough.py, raise the profile budget to 600. Predict which assertion fails. With ₹544 below budget, a single yes should place the order. Remove the extra approval step and its intermediate bag check to test your prediction. Restore the original example afterwards.

AI usage update: Codex simplified the JavaScript checkout and diet rules and added an optional Python client that exercises the real API. Python is used for learning and verification only.
