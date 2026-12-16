---
name: tov-design-system
description: Design system, visual tokens, Vietnamese culinary aesthetic, mascot craft, mobile-native PWA ergonomics, and test-safety guardrails for Taste of Vietnam ("Hôm nay ăn gì"). Load before making any UI/UX changes to ui-design/.
---

# Taste of Vietnam — Design System & UI Engineering Skill

## 1. Visual Identity ("Bếp Việt Hiện Đại")
Taste of Vietnam is a warm, appetizing Vietnamese food discovery & AI meal assistant — **never** a cold generic SaaS dashboard.

### Color Tokens (Light & Dark)
| Role | Token | Light Mode | Dark Mode | Usage |
| :--- | :--- | :---: | :---: | :--- |
| Brand Primary | `--tov-primary` | `#E86F2C` | `#F28444` | Primary CTAs, active tabs, prices, brand accents |
| Brand Primary Hover | `--tov-primary-dark` | `#CC581B` | `#E06D2B` | Pressed/hover states |
| Brand Soft | `--tov-primary-soft` | `#FFF1E6` | `#362318` | Active nav pills, selected chips, AI tint |
| Warm Gold | `--tov-gold` | `#F59E0B` | `#FBBF24` | Highlights, star ratings, Lucky Spin, secondary warm badge |
| Page Canvas | `--bg-page` | `#FAF5EE` | `#141210` | App canvas (warm rice paper / dark roasted charcoal) |
| Card Surface | `--bg-card` | `#FFFFFF` | `#1F1B18` | Cards, bottom sheets, sidebar, modals |
| Elevated Surface | `--bg-elevated` | `#F4ECE2` | `#2A2520` | Inputs, filter pills, subtle tiles, skeletons |
| Espresso Ink | `--text-main` | `#1F1A17` | `#F6F0E8` | Headings, dish titles, prices (WCAG AAA) |
| Muted Sesame | `--text-muted` | `#6E6157` | `#AEA195` | Captions, distances, prep times |
| Ceramic Border | `--border-subtle` | `#EAE0D5` | `rgba(246, 232, 215, 0.12)` | Hairline borders & dividers |
| Herb Safe/Open | `--tov-herb` | `#2E7D52` | `#52B77E` | Open status, healthy/veg tags, allergy safety |
| Allergy Danger | `--tov-danger` | `#C93B32` | `#F06A62` | Hard allergy warnings, closed/error badges |

### Typography (`Be Vietnam Pro`)
- Vietnamese diacritics first: `Be Vietnam Pro` with clean line-heights (`1.3` headings, `1.5` body).
- Use `font-variant-numeric: tabular-nums` on prices (`45.000đ`), calories (`480 kcal`), distances (`400m`), and timers.
- Keep touch-input font sizes legible and avoid cramped `9px` body prose.

### Surface, Radius & Elevation
- Cards: `20px–24px` radius, hairline warm border (`var(--border-subtle)`), soft warm ambient shadow (`0 8px 24px -8px rgba(31, 26, 23, 0.08)`).
- Buttons & inputs: `14px–16px` or `999px` pill for primary CTAs.
- Hero surfaces: Deep warm espresso (`#231B16` → `#33241B` gradient) with subtle terracotta glow — never flat cold `#18181B`.

## 2. Authentic Vietnamese Mascots (`UI_KIT.mascotSVG`)
Every mascot must feel warm, culinary, and charming (no cold cyan robot screens):
- **Măm** (`mam`): Plump warm white rice grain with rosy cheeks, bright dark eyes, warm smile, terracotta chef hat.
- **Miu** (`miu`): Golden tabby explorer cat with terracotta scarf and magnifying glass.
- **Lá** (`la`): Fresh vibrant herb sprout with leaf ears and clean white kitchen apron.
- **Bếp** (`bep`): Traditional Vietnamese terracotta clay pot (`nồi đất`) with gentle aromatic steam curls.

## 3. Mobile-Native PWA & Desktop Web-App Ergonomics
- **Touch targets**: Minimum `40px–44px` interactive targets on mobile bottom bar, headers, and action buttons.
- **Tactile feedback**: `active:scale-[0.97]` micro-spring feedback on cards/buttons; hover lifts gated with `@media (hover: hover)` so mobile never gets stuck hover states.
- **Safe areas**: Respect `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)` in `body.pwa-mobile-mode`.
- **Frosted navigation**: Sticky mobile headers and bottom bar use translucent `backdrop-filter: blur(16px)` over warm surfaces.
- **Desktop (`>=1024px`)**: Clean `256px` warm sidebar (`#web-shell-nav`) with subtle brand header, role groups, collapsible utilities, and theme toggle; airy content stage with soft cards instead of raw mobile frames.
- **Focus & Accessibility**: Visible `2px solid var(--tov-primary)` focus-visible ring; preserve `aria-label`, `aria-current`, `aria-expanded`, `role`.

## 4. Non-Negotiable Taste of Vietnam Guardrails
1. **No new screens**: Enhance all 99 existing screens and shared shell/components; only add compact controls (e.g. theme switcher) inside existing chrome.
2. **Preserve all test contracts & DOM hooks**:
   - Never remove or rename `goScreen('M*-S**')` calls, `data-*` attributes, or element IDs.
   - Keep `app_shell.html` CSS markers expected by `tests/web-shell.test.js` (`Phần 4 wide layouts` block must keep `body.web-app-mode` on every `{` line; keep `#web-shell-nav { display: none; }`, `body.web-app-mode .phone-frame > nav { display: none !important; }`, and `body.web-app-mode .phone-frame { max-width: 960px... }`).
   - Keep `data-app-nav-grid class="flex gap-1 overflow-x-auto` in `app_nav.js`.
   - Keep `consumer_mode.js` last in `build.js` and never expose screen codes on product routes.
3. **Always maintain LF line endings**, run `node ui-design/build.js`, and verify `npm test` (721/721) + visual checks at **430px** and **1400px**.
