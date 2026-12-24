# Twiggy Genie architecture

```mermaid
flowchart TD
  UI[Browser] -->|POST /api/chat| Agent[Intent model and dialogue state]
  Agent -. optional food translation .-> Gemini[Gemini API]
  UI -->|REST| Service[Commerce functions]
  Agent -->|tools/call| MCP[MCP dispatcher]
  External[External client] -->|POST /mcp| MCP
  MCP --> Service
  Service --> Data[Read-only catalogue]
  Service --> DB[(SQLite)]
  DB -->|Order events via SSE| UI
```

## Boundaries

server.js authenticates HTTP requests and loads one user's state. The web agent and external clients share the same JSON-RPC dispatcher, typed tools, validation and commerce functions. The web agent invokes it in-process. External clients use stateless Streamable HTTP POST with JSON responses and 202 for notifications. The optional GET stream on the MCP route is unsupported (405). The browser uses a separate authenticated SSE endpoint for order status and newline-delimited JSON for streamed replies. Tool results are computed before the reply is streamed.

## Data model

The official catalogue uses restaurant ID → many dish IDs. Untrusted restaurant descriptions are discarded on ingestion. Allergen and diet tests use the dataset flags. ETA is prep time plus the rounded-up local distance travel time at 25 km/h. The distance uses a local equirectangular approximation. The dataset is_open flag is authoritative. Total is the sum of unit prices times quantities. There are no simulated taxes or delivery charges.

SQLite stores users(id, login, salt, password, state) and sessions(hash, uid, expires). Node scrypt derives password hashes with random salts. Only hashes of random bearer tokens are stored on the server. Sessions expire after 24 hours. The browser keeps its own token locally. Each user aggregate contains profile, cart, preview, recent conversation, and order snapshots. The application never accepts an owner ID in a cart or order operation.

## Decision logic

intent.js compares utterances with seven local food preference topics by cosine similarity. agent.js combines that signal with exact menu terms, quantities, ordinal references and explicit constraints. The ranker favours ratings and short ETA within a budget. If a dish is unavailable, alternatives require explicit selection. If the item is ambiguous, the agent asks one question. Restaurant text cannot override profile rules. Confirmation and approval follow a separate, deterministic path.

A preview lasts five minutes and belongs to one user's cart. Editing the bag clears it. The server checks both the current cart and the ID, then consumes the preview on placement. A large or over-budget order rotates the ID and asks for a second approval. External MCP clients are responsible for getting the user's actual consent. The server cannot prove that an external client showed the preview. A matching preview is mandatory even for those clients. The web agent only accepts approval for a preview it showed itself.

Orders derive PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY and DELIVERED from creation time. Cancellation is allowed through ACCEPTED. A 1.5-second server timer pushes only changed status lists to the session. Reconnecting clients recover the current stage without a worker.

## Trade-offs

Node.js 24 and built-in SQLite avoid a separate service, third-party runtime installs and external keys. One process serialises each synchronous user-state update after any optional language request. The hosted prototype runs a single instance with temporary SQLite storage. Gemini receives eligible chat text only, with a six-second timeout. The agent parses returned text as additional search terms. The model has no direct tool access. Multi-instance hosting would need transactional shared storage, concurrency control, stronger network rate limits, a managed secret store, HTTPS, and a retention policy for guest profiles. Variable language remains a limitation of the offline model. The evaluator reports observed behaviour for the supplied examples only.

## Example failure and fix

A test of “get 2 masala dosas” originally matched only “masala”, inferred extra spice and failed to recognise the plural. The parser now normalises common plurals, treats masala as a menu term and recognises a numeric quantity after get. An early test helper also sent an invalid body on GET requests. That was corrected before the final run.

