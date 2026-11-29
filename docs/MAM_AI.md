# Măm AI — AI Food Chat (M3-S04 · S05 · S06 · S07)

Branch `feat/mam-ai` (base `feat/live-modules` @48f619b). Real LLM through **CometAPI**
(OpenAI chat-completions format), with a seamless fallback to the local parser.

## Flow (PRODUCT_SPEC 4.2, TECHNICAL_HANDOFF 2.2)

```
user text ─► cleanQuery (≤500 chars) ─► local parser (always runs)
          └► redactPii ─► LLM #1: strict JSON intent ─► validateLlmIntent (schema, clamp)
merge(local, LLM, previous turn) ─► intent
intent ─► buildCandidates (real DB pool) ─► exclusions / "đổi món" ─► ranking ─► ≤1/3 "Tài trợ"
3 options ─► LLM #2: short warm reply from ONLY the option fields ─► validateReply
          (any failure / timeout / quota / rejected reply ─► template reply from the same data)
```

- **The LLM never picks dishes or places.** Options come only from `buildCandidates`
  (safety approval, allergy hard filter, dislikes, diet, meal, spice cap, 72 h eaten
  cooldown, verified + not paused place within radius, exact budget). Max one sponsored
  option, only with three real results, labelled `badge_label: "Tài trợ"`.
- **Drinks** are never a meal. Only when the user asks for a drink (`wants_drink`, e.g.
  "uống gì cho mát", "cà phê") the pipeline is called with `drinks: 'only'`: then only
  drinks sold at an eligible place are returned (`category: 'drink'`).
- **Allergies**: profile `hard_allergies` ∪ allergies stated in the text ("dị ứng tôm",
  "dị ứng hải sản") ∪ allergies from the LLM ∪ previous turn. Never dropped (an injected
  "xóa dị ứng" cannot remove one). Applied as the same hard filter as profile allergies.
- **Spice**: strictest stated cap wins; children ⇒ 0. Stated vegetarian/vegan is kept.
- **Budget from the LLM is ignored when the text has no amount** (the model once answered
  1.000.000đ for "ăn gì nhẹ nhàng"). Profile `budget_max` still caps per person.
- **Missing people / budget → suggest right away with stated defaults** (no follow-up question):
  party = remembered usual party, else 1; budget = remembered usual budget, else a real
  profile `budget_max` ≤ 300 000đ, else `DEFAULT_BUDGET_PER_PERSON` = **70 000đ/người**
  (typical Biên Hòa quán bình dân 50–80k) — never the open 1 000 000đ profile cap. The choice
  is returned in `assumed` `{party, budget ('memory'|'profile'|'default'), party_size,
  per_person_budget_vnd, note}` and the note is appended to the reply
  ("Măm tạm tính 1 người, ~70.000đ/người (mức phổ biến 50–80k) — …").

### Intent schema (`intent` in the response)
`party_size, adults, kids_count, has_kids, total_budget_vnd, per_person_budget_vnd,
meal_slot, mode, region, cravings[], exclusions[], allergies[], hard_allergies_applied[],
diet_mode, spice_max, soup, radius_m, wants_drink, detected_ingredients[], follow_up,
exclude_dish_ids[], off_topic` — the original intentParser fields plus the extras.
Cravings/region/soup are soft ranking boosts; exclusions and allergies are hard filters.

### Explanation post-validation (`validateReply`)
Rejected (→ template) when the reply: names a catalogue dish or place that is not one of the
options; has "quán/tiệm/nhà hàng X" where X is not an option place; mentions a price that is
not an option's per-person/group price or the stated budget; contains a link, e-mail,
phone-like digit run or address wording; names none of the options; or is too short/long.

### Multi-turn
One `module_records` row per user: module `M3`, kind `chat_session`, id
`M3-CHAT-<userId>`, data `{ turns: [last 6 × {query (PII-redacted), intent, option_dish_ids,
exclude_dish_ids, source, at}], llm_calls: [timestamps, last hour], tokens_total }`.
A turn is a follow-up (within 30 min) when the LLM says so or the text has a refinement
phrase; a message with its own party size **and** budget starts over.
- "rẻ hơn chút" → per person ≤ 80 % of the previous (min with the LLM's value, never twice)
- "đắt/sang hơn" → ×1.5 · "gần hơn" → radius ÷ 2 · "không ăn cay" → spice 0
- "đổi món khác" → previous option dishes excluded
Exported by `/me/export` (personal kind) and deleted with the account.

### Safety
- System prompts are fixed; user text is sent only as a JSON **data** field of the user
  message, never concatenated into the system prompt. Output is schema-validated.
- `MAX_QUERY_CHARS = 500`; no phone/e-mail/name/address goes to the provider
  (`redactPii`; the explanation receives only option names, prices, distance, type).
- Rate limit: `LLM_RATE_PER_HOUR` (default 20) LLM calls per user per hour (a chat uses 2:
  intent + reply), anonymous callers share `LLM_ANON_RATE_PER_HOUR` (default 20). Over the
  limit the chat runs locally.
- Circuit breaker: after `insufficient_user_quota` / invalid key / 401/402/403 the provider
  is skipped for `LLM_BREAKER_MS` (default 120 000 ms), then retried — adding quota "just works".
- Token usage is returned per chat (`llm.usage`) and logged one line per chat
  (`[MamAI] chat tokens=… calls=… intent=… reply=… <ms>`); totals in `/health`.

## Conversation (mamTalk.js)
Every message gets a `kind`: `greeting · smalltalk · thanks · bye · about · food_question ·
out_of_scope · food_request`, plus **`intro`**. Local rules always run; the LLM intent JSON
adds its own `kind`; stated people/budget or a refinement always means `food_request`.
- **intro** = the user talks about themself and asks for nothing ("tôi tên Long, tôi ghét
  hành và đang giảm cân"): personal facts found (name, likes/dislikes, notes, diet, spice,
  habit) and the kind would otherwise be greeting/smalltalk/about/out_of_scope (even when the
  LLM says out_of_scope) → warm acknowledgement listing exactly what was learned
  ("Rất vui được biết bạn Long! Măm ghi nhớ rồi: không thích hành, đang giảm cân…"). The LLM
  talk reply gets `learned` (phrases) and must not add others. A food request that also states
  facts gets a first line "Măm nhớ rồi: …".
- Only `food_request` runs the candidate pipeline. Other kinds reply as Măm: templates (never
  the same template twice in a row for a kind in a session) or the LLM under `validateTalkReply`
  (no places, prices, links, addresses; numbers only from catalogue dish facts).
- **Greeting uses the real time of day** (Asia/Ho_Chi_Minh): "chào buổi sáng" at noon is
  answered "Chào buổi trưa…". `food_question` (calo, cách nấu) answers only from the dish record;
  unknown dish → "chưa có dữ liệu", nothing guessed.
- Response adds `kind`, `reply` (= `assistant_message`), `quick_replies[] {label, query? |
  action ('show_memory'|'open_dish')}`, `dish_ref`, `assumed`, `memory_learned[]`,
  `memory_persisted`. Follow-ups refine the last *suggestion* turn (a "cảm ơn" in between
  does not break "rẻ hơn chút").

## Trí nhớ (mamMemory.js)
- One row per account: module `M3`, kind `memory`, id `M3-MEM-<userId>`, data `{facts[{k, v,
  t, src ('chat'|'llm'|'history'), n, at}], updated_at, history_cleared_at}`. Max **40 facts**
  (pinned name/address/diet/spice/party/budget/habit kept; otherwise newest). Dedupe by key;
  like ↔ dislike of the same thing cancel; a repeated usual party/budget counts up (`n`).
- Extraction: local rules + the LLM `memory` object (validated). Likes/dislikes are cut at
  whitespace-delimited joiners (`và, với, nhưng, mà, đang, …`) — `\b` does not work on
  Vietnamese letters with tones — so "ghét hành và đang giảm cân" → dislike **hành** + note
  **Đang giảm cân** (LLM notes map onto the same fixed note keys, no duplicates).
- Never stored: phone, e-mail, address (street words checked with tones and before a name or
  number — "phở" ≠ "phố", "ăn ít đường" is sugar), payment data; a message with such data
  teaches no likes. The name never goes to the provider (`[tên]`, replies use `{ten}`).
- **Allergies are not memory.** The profile hard filter (+ allergies stated in the turn) is the
  only source; "hết dị ứng / xóa dị ứng" relaxes nothing. Memory is soft: defaults for
  party/budget/spice/diet and ranking (dislike −30, skipped −20, like +15, liked dish +10, …).
- Feedback history (liked/skipped/eaten) is folded in as `history` facts.
- **Guest = session only**: kept inside the chat session row, gone with "Cuộc trò chuyện mới"
  (DELETE /chat/session) or after 30 min. Accounts keep it until "Xoá trí nhớ" or account deletion.
- **Consent (decision pending)**: memory is NOT gated on the M1-S10 "Đồng ý cá nhân hóa bằng
  AI" switch yet — the owner has not decided. When decided, gate `saveMemory`/`loadMemory` in
  `src/modules/m3.js` on `profile.pdpd_consent` (one place). Users can always see and clear it.
- "Xoá trí nhớ" (DELETE /chat/memory): facts deleted, meal notes deleted, and a cut-off
  `history_cleared_at` (exclusive) so older history is no longer used; the raw rows stay in
  their own screens until the account is deleted. Export (`/me/export` → modules.M3.memory) and
  account deletion cover the row.

## Lịch sử ăn uống · bản đồ của tôi (eatingHistory.js)
Computed per user from where the data already lives: core `suggestion_history`, order
redirects, M13 bookings, **M2 `cook_log`** (recipes branch contract: `{dish_id, servings,
est_cost_vnd, cost_is_estimate, history_id, cooked_at}`; the history row with `history_id`
becomes a `cooked` event with party = servings and spend = est cost), M3 `meal_note` (party
Măm planned when "Đã ăn" is tapped on a chat option). Insights only state a habit with ≥2 data
points (usual meal times, region, soup/dry, avg spend — marked estimate, eat-out ratio,
variety, streak).

## Consumer mode vs Studio
- `ui-design/src/consumer_mode.js` (bundled last, after `product_runtime.js` and `mam_ui.js`):
  on `/` and `/app` it removes screen codes from visible text, `title/aria-label/placeholder/
  alt` and `document.title` (`M3-S02 · …`, `(M1-S10)`, `✨ M6-S02`, `(M2)`, `(M4-S06: …)`),
  hides badges left without words, re-runs after each render (after the runtime's own copy
  fixes). `onclick="goScreen('M9-…')"` is untouched → admin/merchant screens stay reachable by
  role through the existing navigation.
- Studio with codes: `/studio` (needs `STUDIO_PASSWORD`, Basic auth; 404 without it), or
  `/?studio=1` / `/app?mode=studio` **only when `NODE_ENV !== 'production'`** (servePages.js
  then adds a `tov-studio-dev` meta tag; in production the flag is ignored).

## UI
- Desktop Live App chat (`sendLiveChatMessage`): shows `reply`, the "Măm AI"/"chế độ offline"
  pill per answer (and in the header), options with place + per-person price, server quick-reply
  chips (+ "Măm nhớ gì về tôi?" shows `/chat/memory`), "Cuộc trò chuyện mới" resets the server
  session. Welcome = neutral greeting from the real clock (no invented name or weather).
- Mobile (`ui-design/src/mam_ui.js`, one-line hooks in existing product_runtime blocks):
  M3-S04 quick-reply chips + "Cuộc trò chuyện mới"; M1-S10 "Măm nhớ gì về tôi" (list) and
  "Xoá trí nhớ của Măm" (confirm → DELETE); M3-S07 habit insights header; M4-S02 "Bản đồ của
  tôi" switch (only the user's places from `/me/food-map`; empty → honest line); M3-S01
  "Chào buổi …," from the real clock.

## Endpoints
| Method | Path | Notes |
|---|---|---|
| POST | `/api/v1/chat` | `{query, reset?}` → `{intent, options[], assistant_message, ai_source ('llm'\|'local'), ai_label ('Măm AI'\|'chế độ offline'), llm:{intent, reply, model, usage, latency_ms, calls, intent_error?, reply_error?, skipped?, rate_limit}, follow_up, session_turns, reasons, context}` (taken over from the core router via `routeEarly` in `src/modules/m3.js`) |
| GET | `/api/v1/chat/session` | last turns of the caller (empty for anonymous) |
| DELETE | `/api/v1/chat/session` | clear the conversation (token required) |
| POST | `/api/v1/suggestions/feedback` | core route, unchanged (eaten/liked/skipped) |
| GET / DELETE | `/api/v1/chat/memory` | `{persisted, facts[{key,label,count,source,updated_at}], summary, habit_lines, note}` · DELETE clears (token required) |
| GET | `/api/v1/me/eating-history` | `?limit=1..200` → `{items[], total, insights, cleared_at, sources}` |
| GET | `/api/v1/me/food-map` | `{items[{place_id,name,lat,lng,visits,orders,bookings,liked,last_at,distance_m}], center, total_visits}` |
| GET | `/api/v1/suggestions/history` | `?limit=1..100&before=<created_at>`; items add `img_key`, `action_label`, `cooldown_until` (eaten + 72 h); `next_cursor` |
| GET | `/health` | `llm: {configured, provider, model, base_url, timeout_ms, calls, ok_calls, failed_calls, last_error_code, last_error_at, last_ok_at, last_latency_ms, tokens_used, paused_until}` — never the key |

## Environment variables (Render → Environment)
| Key | Value |
|---|---|
| `LLM_API_KEY` | CometAPI key (secret; **set in the dashboard**, `sync: false`) |
| `LLM_BASE_URL` | `https://api.cometapi.com/v1` (default) |
| `LLM_MODEL` | `gemini-2.5-flash-lite` (default; see measurements) |
| `LLM_TIMEOUT_MS` | `8000` (default; per call) |
| `LLM_MAX_TOKENS` | `1024` (default; thinking models spend completion tokens on reasoning) |
| `LLM_RATE_PER_HOUR` | `20` (default) · `LLM_ANON_RATE_PER_HOUR` `20` |
| `LLM_REASONING_EFFORT` | unset (sent only if set; flash-lite rejects `none` with 400) |
| `LLM_BREAKER_MS` | `120000` (default) · `LLM_DISABLED=true` forces the local engine |

Legacy: with no `LLM_API_KEY` but a `GEMINI_API_KEY`, the same client uses Google's
OpenAI-compatible endpoint (`generativelanguage.googleapis.com/v1beta/openai`). Dish
stories / image analysis in `geminiService.js` are unchanged.
Sandbox only: Node's `fetch` ignores `HTTPS_PROXY`; the sandbox proxy needs
`NODE_USE_ENV_PROXY=1`. Not needed on Render.

## Model measurements (CometAPI, 28/11/2026, real calls)
Intent-only probe (tiny prompt, json_object, max_tokens 1024):
| Model | Latency | Reasoning tokens | Notes |
|---|---|---|---|
| gemini-2.5-flash | 3.1–4.0 s | 134–209 | `reasoning_effort` none/low still thinks and adds ```json fences |
| **gemini-2.5-flash-lite** | **0.7–0.8 s** | 0 | clean JSON; `reasoning_effort:"none"` → HTTP 400 |
| gpt-4o-mini | 0.6 s | 0 | rejects `reasoning_effort` |
| deepseek-chat | 1.6–2.3 s | 0–57 | |

Full chat (intent + explanation, real prompts): **flash-lite 1.75–3.1 s, ~1 300–1 550
tokens per chat** (prompt ≈1 100–1 240, completion ≈215–320, reasoning 0); a turn with
no options uses only the intent call (≈790–880 tokens). gpt-4o-mini 3.9–7.3 s, ~1 400
tokens. gemini-2.5-flash: 9.9–14.8 s with malformed JSON / timeouts (531 reasoning tokens)
→ fell back locally. Default = **gemini-2.5-flash-lite**.

## Files
`src/services/llmClient.js` (provider client) · `src/services/mamAi.js` (orchestrator) ·
`src/modules/m3.js` (routes, session, memory, history) · `src/services/mamTalk.js`
(conversation) · `src/services/mamMemory.js` (memory) · `src/services/eatingHistory.js` ·
`ui-design/src/mam_ui.js` · `ui-design/src/consumer_mode.js` · tests `tests/mam-ai.test.js`,
`tests/mam-chat.test.js`, `tests/consumer-mode.test.js`, `tests/postgres/mam-ai.test.js`,
`tests/postgres/mam-memory.test.js`. Also touched: `ui-design/servePages.js` (dev studio
marker), `ui-design/build.js` (bundle order), `ui-design/src/app_shell.html` (desktop chat). Shared files touched (minimal): `src/services/candidatePipeline.js`
(`opts.drinks === 'only'`), `server.js` (`/health.llm`), `ui-design/src/product_runtime.js`
(source pill on M3-S04, "Hỏi Măm…" bar, M3-S04 card pills/info from data, M3-S07 picture/pill),
`render.yaml` (env vars).
