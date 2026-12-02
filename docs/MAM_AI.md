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
- **Guest = session only**: kept inside the chat session row (shared by the guest's conversations), gone with
  the legacy DELETE /chat/session / `reset` (the "+ Cuộc trò chuyện mới" button no longer calls it). Accounts keep it until "Xoá trí nhớ" or account deletion.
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

## UI — chat thread (mam_chat.js, branch `feat/mam-chat-ui`)
Owner complaint (29/11): "chỉ nhắn được 1 tin, khung chat cứ cố định, nội dung hiện xong xoá".
Root cause: mobile M3-S04 rendered ONE speech bubble from `appState.liveChatReply` and the input
`value` from `appState.liveChatQuery`; every send overwrote both and reset `state.chat = []`, so the
previous question/answer and the option cards disappeared, the input re-filled with the old question
(not cleared) and anything typed while Măm answered was wiped by the next re-render; `\n` collapsed
into one line. Desktop (`sendLiveChatMessage`) appended bubbles but lost everything on reload, had a
one-line input, options without actions, and the "Măm" avatar overflowed its 32 px box.

Now one module, `ui-design/src/mam_chat.js` (bundled first in the runtime script), owns ONE thread
for both surfaces (same behaviour, same data):
- Mobile M3-S04 template = header (+ "Cuộc trò chuyện mới" ＋ button) → `MAM_CHAT.threadHtml('mobile')`
  → sticky composer `MAM_CHAT.composerHtml('mobile')` (the former "Hỏi Măm bất cứ điều gì…" bar).
  Măm keeps the mascot + sky-blue bubble; the "AI Suggestions" cards are inside Măm's answer.
- Desktop `#live-chat-messages[data-mam-thread="desktop"]` + `[data-mam-composer-slot="desktop"]`;
  `sendLiveChatMessage / sendQuickPrompt / clearLiveChat` delegate to `MAM_CHAT`.
- Every user and Măm message is kept (max 60 on the device), scrolls to the newest, unlimited turns.
  Typing indicator "Măm đang soạn…"; input cleared on send and re-enabled; Enter sends, Shift+Enter =
  newline, IME composition never sends; auto-growing textarea; send disabled while empty / in flight
  (one request at a time). Error → red bubble with "↻ Thử lại" (same bubble is retried, nothing wiped;
  413/415 have no retry). The draft and previews survive any re-render of the screen (events are
  delegated on `document`, the thread is re-mounted by a MutationObserver).
- Option cards: picture, dish, place · distance or "Tự nấu", per-person + group price, **Tài trợ**
  pill, actions **Thích** (feedback liked) · **Đổi món** (sends "Đổi món khác") · **Đã ăn** (feedback
  eaten). The reply's "1) <dish> tại …" lines are hidden when the same options are shown as cards.
- Quick-reply chips only under the latest answer; source pill ("Măm AI" / "chế độ offline") per answer.
- Reply text: escaped, one paragraph per line, "1) …"/"- …" runs as lists.
- Persistence: superseded by **Nhiều cuộc trò chuyện** below (server conversations for accounts, device-only
  conversations for guests). `MAM_CHAT.hooks.reply` keeps M3-S05 (3 options) in sync; `hooks.reset` runs on a new
  or switched conversation.
- Other hooks from before stay: M1-S10 memory rows, M3-S07 insights, M4-S02 food map (mam_ui.js).
  `MAM_UI.chatChips` is no longer called (chips live in the thread).

## Giọng nói (voice) — chỉ Web Speech API của trình duyệt (mam_chat.js)

Không có STT/TTS phía máy chủ, không tốn phí. Mã: `ui-design/src/mam_chat.js` (khối "voice"), test `tests/mam-voice.test.js`.

- **Nút micro** trong ô soạn tin (M3-S04 điện thoại + chat desktop), giữa ô nhập và nút Gửi. Chỉ hiện khi trình duyệt có `SpeechRecognition` / `webkitSpeechRecognition` (Chrome, Edge, Safari). Firefox và trình duyệt không hỗ trợ: nút ẩn hẳn, không giả lập.
  - `lang = "vi-VN"`, `interimResults = true`, `continuous = false`. Chữ đang nghe hiện ngay trong ô nhập (nối sau chữ đã gõ sẵn).
  - Kết quả cuối (isFinal) → khi nhận dạng kết thúc tự gửi bằng đúng đường gõ phím (`send(v)` → `POST /api/v1/chat`), nên lọc dị ứng / luật an toàn y như tin gõ.
  - Bấm micro lần nữa: dừng (`stop()`); nếu đã có câu cuối thì vẫn gửi, chỉ có chữ tạm thì giữ trong ô nhập, không gửi.
  - Đang nghe: nút đỏ nhấp nháy (`.mam-mic-on`, `aria-pressed="true"`) + dòng "● Đang nghe…" phía trên ô nhập.
  - Lỗi → dòng đỏ trên ô nhập: `not-allowed`/`service-not-allowed` "Chưa có quyền dùng micro…", `no-speech` "Măm chưa nghe thấy gì…", `audio-capture` "Không tìm thấy micro…", `network`, `language-not-supported`; `aborted` không báo.
- **Nút loa "Đọc trả lời"** (bật/tắt, `aria-pressed`): chỉ hiện khi có `speechSynthesis` **và** có giọng tiếng Việt (`vi-VN`, rồi `vi-*`; đọc lại khi `voiceschanged`). Bật thì đọc câu trả lời mới của Măm bằng giọng đó; văn bản qua `speechText()` (bỏ emoji, dấu markdown, link/url, gộp dòng, tối đa ~600 ký tự cắt ở cuối câu). Gửi tin mới, bấm micro hoặc tắt nút → dừng đọc (`speechSynthesis.cancel()`). Mặc định tắt; lựa chọn lưu `localStorage["tov_mam_speak"]` ("1"/"0") trên máy.
- Hàm thuần (xuất trong `MAM_CHAT_CORE`): `voiceSupport(window)`, `pickViVoice(voices)`, `speechText(text)`, `voiceErrorText(code)`, `voiceStep(state, event)` (idle → listening → sending | idle | error), `voiceInputText(state)`.
- Lỗi khi đọc (trình duyệt từ chối giọng…) không bao giờ làm hỏng luồng chat.

## Ảnh trong chat (vision) — `src/services/mamVision.js`
```
📎/＋ → first time: inline consent (ảnh chỉ dùng để nhận diện, gửi tới nhà cung cấp AI, không lưu trên
máy chủ) → localStorage tov_mam_photo_consent → "Chụp ảnh" (accept=image/* capture=environment) |
"Chọn ảnh" (gallery, multiple) → ≤3 previews with ✕ → client: decode (EXIF orientation), canvas
≤1024 px, JPEG 0.8 (0.6 / 768 px if >1.5 MB) = EXIF/GPS stripped, + 160 px thumbnail for the bubble
→ POST /api/v1/chat {query?, images:[data:image/jpeg;base64,…]}
server: validateImages (data URL, jpeg|png|webp + magic bytes, ≤3, ≤1.5 MB each: 400/413/415)
  → token required (guest ok, 401 anonymous) → LLM_RATE_PER_HOUR (1 call) → daily cap
  MAM_IMAGE_DAILY_LIMIT (default 10 images / account / Asia/Ho_Chi_Minh day, in the session row; 429
  kind vision_limit with a Măm reply) → LLM vision (OpenAI `image_url` parts, model LLM_VISION_MODEL,
  default gemini-2.5-flash-lite, LLM_VISION_TIMEOUT_MS default 20000, json_object)
  → parseVisionJson (strip fences, flatten raw newlines/tabs, outer-object fallback) → validateVision
  ({type: ingredients|fridge|dish|menu|receipt|other, items[{name_vi, qty_estimate, unit}],
  dish_guess, summary}; unknown type → other; names cleaned/deduped, no prices/links; units from the
  M18 list; confidence fields ignored; summary dropped if it has money/contact/address)
```
- **ingredients / fridge** → editable chips (✕, "Thêm nguyên liệu…", **Xác nhận (n)**); items that hit
  the profile's hard allergies are marked ⚠️ (never silently dropped). Nothing is suggested before
  confirmation. **Xác nhận** → `POST /api/v1/chat/ingredients {items:[names]}` → dishes from the
  catalogue only: `buildCandidates` (mode cook, all meal slots: allergy hard filter, diet, safety),
  never drinks, re-checked against dish `allergen_tags` and ingredient-level allergens
  (`allergenLexicon`), ranked by coverage of recipe ingredients (tone-aware matching: "sỏi" ≠ "sợi"),
  "Có 2/3 nguyên liệu · thiếu: …"; tap = recipe. Then **🧊 Lưu n nguyên liệu vào tủ lạnh** →
  `POST /api/v1/fridge/inventory` per item (M18 contract; qty/unit from the photo, default 1 phần,
  ngăn mát, default expiry of M18).
- **dish** → `matchCatalogueDish` (exact / contained name, ≥0.6 word overlap; never a new dish):
  "Trông giống món X" + calories only from the dish record ("khoảng N kcal/suất; ảnh không đo được cỡ
  phần") + allergy warning + "Xem công thức"; not in the catalogue → "Măm không chắc", no number.
- **menu / receipt / other** → short honest reply (what it sees; no prices, places or amounts read).
- **text + photo**: the text goes to the model as data (PII/name redacted). **No LLM** (no key,
  disabled, breaker open) → "Nhận diện ảnh cần Măm AI trực tuyến…" (no fake detection); with text,
  the text part is still answered by the normal chat below that line. Model failure / unusable JSON →
  "Măm chưa đọc được ảnh này…" (`kind: vision_failed`).
- **Never stored / never logged**: the session turn keeps only the redacted text, `images: n`,
  `vision_type`, the reply; one log line `[MamAI] vision images=n type=… tokens=… ms`. The guards of
  the text chat are unchanged (LLM never picks places/prices, allergies hard filter, drinks only on
  request, memory soft).
- Response: `{kind: 'vision'|'vision_failed'|'vision_unavailable'|'vision_limit', reply, vision:{type,
  items[{name_vi, qty_estimate, unit, allergy[]}], needs_confirm, summary} | {status}, dish_ref,
  quick_replies, options: [], ai_label, llm:{vision, model, usage, latency_ms, rate_limit},
  images_today:{used, limit}}`.
- Live check (29/11, CometAPI, gemini-2.5-flash-lite, two 1024 px dish photos): 1.5–2.1 s, ~1 580
  prompt + 36–62 completion tokens, 0 reasoning ⇒ ≈ 0.00018 USD (≈ 4–5 đ) per image at Google's list
  price (0.10 / 0.40 USD per M tokens); both matched to the catalogue dish.


### Tủ lạnh M18-S01 — 📸 "Chụp tủ lạnh / ảnh nguyên liệu" (2026-11-30)
- Nút trong M18-S01 (điện thoại và khung desktop, không màn mới). Chỉ hiện khi `GET /fridge/inventory` trả `photo_ai.available` (có key LLM, không tắt, breaker đóng); không có thì hiện dòng "cần Măm AI trực tuyến, hiện đang tắt" (không nhận diện giả).
- Chọn/chụp ≤4 ảnh → thu nhỏ trên máy (≤1024 px, JPEG, mất EXIF/GPS) → `POST /api/v1/fridge/photo {images[≤4]}` (token bắt buộc; chung `MAM_IMAGE_DAILY_LIMIT` và `LLM_RATE_PER_HOUR` với chat — đếm trong hàng M3 chat_session; 1 lần gọi LLM cho cả lô) → `llmVision` + `parseVisionJson` (xóa xuống dòng thô trước JSON.parse) → `fridgeItemsFromVision`: tên về từ điển `INGREDIENT_DICT` (alias không dấu, "Tôm sú" → Tôm), ngăn + hạn mặc định theo loại (`FRIDGE_KINDS`, vd rau lá 3 ngày, thịt 2, cá/hải sản 1, trứng 14, đông lạnh 30; ngoài từ điển → không có hạn, để trống = 3 ngày theo M18), ⚠️ theo `allergenLexicon` + `hard_allergies` (không tự bỏ), gộp trùng.
- Trả `{kind: vision|vision_failed, vision_type, items[{name, detected_name, quantity, quantity_estimated, unit, kind, kind_label, compartment, expires_in_days, in_dictionary, in_catalogue, allergy[], allergy_labels[], selected}], saved:false, message, images_today, llm}`; 503 `vision_unavailable`, 429 `vision_limit`, 400/413/415 ảnh sai. **Không lưu gì** ở bước này (không ảnh, không nguyên liệu).
- Lọc không phải nguyên liệu (2026-11-30): prompt dặn không ghi bao bì/vật chứa rỗng/đồ dùng/kệ-ngăn tủ/đá/nước lọc (vật chứa có đồ ăn → ghi tên đồ ăn; đồ uống thật như sữa, nước ngọt, bia vẫn ghi) + server `isNonFoodItem` (mamVision.js) bỏ tên chỉ gồm chữ vật chứa/đồ dùng/chất liệu/màu, hoặc có "rỗng", "vỏ chai"… ("Hộp sữa", "Chai nước mắm", "Khay trứng" giữ). Áp cho ảnh loại ingredients/fridge (cả chat), không áp cho menu/hóa đơn. Trả `dropped_non_food[]` + câu "Đã bỏ N thứ không phải nguyên liệu (…)". Danh sách hiện 2 cột khi màn ≥1024px.
- Danh sách sửa được (tick bỏ chọn, tên, số lượng, đơn vị, ngăn, hạn) → **🧊 Lưu n nguyên liệu vào tủ lạnh** → `POST /fridge/inventory` từng dòng → tải lại M18-S01 (gợi ý món từ tủ lạnh cập nhật).
- Live 30/11 (CometAPI, gemini-2.5-flash-lite, ảnh tủ lạnh 1024 px): 3–14 s, ~1 600 token vào + 350–420 ra ⇒ ≈ 0,0003 USD ≈ 7–8 đ/ảnh giá gốc (tủ đầy nhiều món hơn ảnh món ăn nên token ra nhiều hơn). Tests: `tests/fridge-photo.test.js`.

## Nhiều cuộc trò chuyện (multi-conversation) — `src/services/mamConversations.js`
Owner spec 29/11: history like ChatGPT inside the existing M3-S04 screen and the desktop chat panel (no new screen).
- **UI** (`mam_chat.js`): header **☰ Lịch sử** (mobile: ☰ icon next to ＋; desktop: "☰ Lịch sử" + "+ Cuộc trò chuyện mới")
  opens a drawer over the chat (mobile: covers the phone frame; desktop: inside `#lpanel-chat`): "+ Cuộc trò chuyện mới",
  conversations newest first grouped **Hôm nay / Hôm qua / 7 ngày trước / Cũ hơn** (Asia/Ho_Chi_Minh days), each row =
  title + time (HH:mm today/yesterday, dd/MM older) + message count, active row highlighted ("đang mở", `aria-current`),
  ✎ rename inline (Enter saves, Esc cancels), 🗑 delete with an inline confirm. Tap a row = open it. Esc / backdrop closes.
  The open conversation shows a small "💬 title · time" chip at the top of the thread.
- **"+ Cuộc trò chuyện mới"** = an empty thread; nothing is created until the first message (`new_conversation: true`),
  the old conversation stays in the history. It no longer calls DELETE `/chat/session`.
- **Auto title** from the first user message: e-mail / phone / ≥7-digit runs / a stated name removed, ≤40 chars cut at a
  word + "…". A photo-only first message → "Ảnh nguyên liệu" / "Ảnh tủ lạnh" / "Ảnh món ăn" / "Ảnh thực đơn" / "Ảnh hoá đơn" /
  "Ảnh đã gửi" from the vision type. A user rename (`title_source: 'user'`) is never overwritten. No LLM.
- **Auto new**: when the active conversation's last message is older than `MAM_CONVERSATION_IDLE_HOURS` (default **6**),
  opening the chat shows a new empty thread, and a POST /chat without `conversation_id` starts a new conversation (server
  and client use the same constant; the list response returns `idle_hours`). An explicit `conversation_id` (picked in the
  history) always continues that conversation.
- **Lazy load**: opening = `GET …/messages?limit=30` (latest 30); scrolling to the top (or "↑ Xem tin cũ hơn") loads 30
  older with `before=<seq>`, "Đang tải tin cũ…" meanwhile, reading position kept. The greeting bubble shows only at the
  real beginning. List = `GET /chat/conversations` (id, title, updated_at, created_at, message_count — no content), 20 per
  page with `cursor`, "Xem thêm" in the drawer.
- **Storage (accounts)**: `module_records` (no migration — works in the memory store and Postgres): module `M3`, kind
  **`conversation`**, id `M3-CONV-<12 hex>`, owner = user, data `{title, title_source, message_count, next_seq,
  last_message_at, started_at, turns[≤6 LLM context], messages[≤400 {seq, role user|assistant, text (PII + name
  redacted, ≤900), images (count only), kind, ai_label, ai_source, options[brief: dish/place ids, names, prices],
  quick_replies, vision {type, needs_confirm, items[name_vi, qty, unit, allergy], summary}, dish_ref, suggestions, at}]}`.
  **Never** an image, base64 or data URL (`sanitizeMessage` drops any such string). The confirmed-ingredients answer
  (`POST /chat/ingredients {conversation_id}`) is appended to the same conversation. Kept: **max 50 conversations** and
  **90 days** since the last message per user — the oldest are pruned when one is created and when the list is read.
- **Device**: accounts keep only the 160 px thumbnails, `localStorage["tov_mam_thumbs_v1:<sub>:<conversation id>"] =
  {seq: [thumbs]}`, removed with the conversation. **Guests**: same UI, conversations only on the device —
  `tov_mam_convs_v1:<sub>` (index ≤ **10**, oldest dropped with its thread) + `tov_mam_thread_v2:<sub>:<L-id>` (≤60
  messages each, thumbnails inline). The server has no conversation rows for guests (`GET /chat/conversations` →
  `{items: [], local: true}`); it keeps only the guest's LLM context turns per local id in the session row
  (`guest_ctx`, ≤10) so follow-ups stay inside their conversation. The single thread of the previous version
  (`tov_mam_thread_v1:<sub>`) becomes one local conversation for a guest and is dropped for an account.
- **LLM context**: the `chat_session` row now holds `active_conversation_id`, `active_at` and `turns` = the last
  `MAX_TURNS` (6) turns of the **active** conversation only; switching conversation swaps `turns` (stored back in the
  conversation row / `guest_ctx`). Memory (`mamMemory`, M1-S10 facts) stays global across conversations — also a guest's
  session memory (it is cleared only by the legacy DELETE `/chat/session` / `reset`, or "Xoá trí nhớ").
- **Privacy**: per-user isolation (another user's id → 404 on every route and on POST /chat); conversations are in
  `/me/export` (`modules.M3.conversation`) and removed with the account (owner rows).

| Method | Path | Notes |
|---|---|---|
| GET | `/api/v1/chat/conversations?cursor=&limit=` | 20 per page `{items[{id,title,title_source,updated_at,created_at,message_count}], next_cursor, total, active_conversation_id, local, idle_hours, max_conversations, max_age_days}` (401 anonymous) |
| POST | `/api/v1/chat/conversations` | `{title?}` → 201 `{conversation}` and makes it active (guest: a local id) |
| GET | `/api/v1/chat/conversations/:id` | `{conversation, active}` |
| GET | `/api/v1/chat/conversations/:id/messages?before=<seq>&limit=30` | chronological `{conversation, items[{id, seq, role, text, images, …}], has_more, next_before}` |
| PATCH | `/api/v1/chat/conversations/:id` | `{title}` (≤60, cleaned; empty → 400) |
| DELETE | `/api/v1/chat/conversations/:id` | deletes it (active → next message starts a new one); guest: forgets the local id's context |
| POST | `/api/v1/chat` | + `conversation_id?` / `new_conversation?`; response + `conversation {id, title, updated_at, message_count, created, user_message_id}` (guest: `{id, local: true, created}`) |
| GET / DELETE | `/api/v1/chat/session` | unchanged shape (turns of the active conversation, + `conversation_id`); DELETE clears the context and the active pointer, the conversation stays in the history |

## Endpoints
| Method | Path | Notes |
|---|---|---|
| POST | `/api/v1/chat` | `{query, reset?, images?[≤3 data URLs]}` (images → vision, see above) → `{intent, options[], assistant_message, ai_source ('llm'\|'local'), ai_label ('Măm AI'\|'chế độ offline'), llm:{intent, reply, model, usage, latency_ms, calls, intent_error?, reply_error?, skipped?, rate_limit}, follow_up, session_turns, reasons, context}` (taken over from the core router via `routeEarly` in `src/modules/m3.js`) |
| GET | `/api/v1/chat/session` | last turns of the caller (empty for anonymous): `query, reply, options[brief], kind, images, intent, at` |
| POST | `/api/v1/chat/ingredients` | `{items:[names]}` → `{reply, suggestions[{dish_id, dish_name, img_key, coverage_pct, matched[], missing[], missing_count, prep_minutes, calories, has_recipe}], applied_allergies}` (catalogue only; token required) |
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
| `LLM_VISION_MODEL` | `gemini-2.5-flash-lite` (default) · `LLM_VISION_TIMEOUT_MS` `20000` |
| `MAM_IMAGE_DAILY_LIMIT` | `10` images per account per day (default) |
| `MAM_CONVERSATION_IDLE_HOURS` | `6` (default): idle time after which a new conversation starts |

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
`src/services/llmClient.js` (provider client; per-call `model`/`timeoutMs`) · `src/services/mamAi.js` (orchestrator) · `src/services/mamVision.js` (photos) · `src/services/mamConversations.js` (conversations) · `ui-design/src/mam_chat.js` (thread + history drawer) ·
`src/modules/m3.js` (routes, session, memory, history) · `src/services/mamTalk.js`
(conversation) · `src/services/mamMemory.js` (memory) · `src/services/eatingHistory.js` ·
`ui-design/src/mam_ui.js` · `ui-design/src/consumer_mode.js` · tests `tests/mam-conversations.test.js`, `tests/postgres/mam-conversations.test.js`, `tests/mam-chat-ui.test.js`, `tests/mam-vision.test.js`, `tests/postgres/mam-vision.test.js`, `tests/mam-ai.test.js`,
`tests/mam-chat.test.js`, `tests/consumer-mode.test.js`, `tests/postgres/mam-ai.test.js`,
`tests/postgres/mam-memory.test.js`. Also touched: `ui-design/servePages.js` (dev studio
marker), `ui-design/build.js` (bundle order), `ui-design/src/app_shell.html` (desktop chat). Shared files touched (minimal): `src/services/candidatePipeline.js`
(`opts.drinks === 'only'`), `server.js` (`/health.llm`), `ui-design/src/product_runtime.js`
(source pill on M3-S04, "Hỏi Măm…" bar, M3-S04 card pills/info from data, M3-S07 picture/pill),
`render.yaml` (env vars).

### Măm chat "🧊 Dùng đồ trong tủ" (2026-11-30)
- Chip trong M3-S04 (hàng gợi ý đầu + sau mỗi trả lời) gửi "Dùng đồ trong tủ lạnh"; server nhận ý định bằng `isFridgeIntent` (src/services/fridgeChat.js) hoặc `intent: "use_fridge"`.
- Món: `fridgePicks` → `rankFridgeDishes` (src/modules/m18.js, chung logic khối "⏰ Sắp hết hạn"): catalogue qua `buildCandidates` mode cook (dị ứng cứng, chế độ ăn, an toàn, không đồ uống, có công thức; món chưa có giá đi chợ qua với nhãn), xếp theo đồ sắp hết hạn (≤2 ngày) → đồ dùng được → thiếu ít → nấu nhanh. Tối đa 3 thẻ (`kind: fridge_dishes`, `suggestions`).
- LLM (tối đa 1 lần, tính vào hạn mức giờ) chỉ viết câu "vì sao"; bị loại nếu nêu món khác, giá, link → câu code. Không token / tủ trống: `fridge_empty` + chip "🧊 Mở Tủ lạnh". Tủ chỉ có dữ liệu demo: câu nhắc "dữ liệu demo".
- Đơn vị tủ lạnh: `GET /fridge/inventory` trả `units` (có lon, chai, hộp…), UI M18 dùng danh sách này.

## Hỏi Măm khi nấu (Cooking Mode M2-S06/S07, 2026-12-02)
`POST /api/v1/dishes/:id/recipe/ask` — câu hỏi về bước đang nấu / thay nguyên liệu / lửa / thời gian. Cùng `LLM_RATE_PER_HOUR` với chat; mọi câu trả lời hậu kiểm bằng code (bỏ câu chạm dị ứng/chế độ ăn/link/giá/quán, thêm ⚠️); offline trả lời từ dữ liệu công thức. Chi tiết: `docs/RECIPES_COOKING.md` mục "Hỏi Măm khi nấu", `src/services/cookAsk.js`.
