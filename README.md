# Celeste’s Travel Journal

Stage 1 is a mobile-first visual preview of the four reference screens. It has no build dependencies, so the look and page flow can be reviewed before building the editor. The welcome heading loads Preahvihear from Google Fonts and falls back to a system sans-serif when offline. Open `outputs/index.html` in a browser.

## Stage 1 scope

- Four linked screens: welcome, photos, notes and stamps, and review.
- The intro uses the supplied high-resolution portrait and all 16 supplied transparent stamp variants (four destinations in black, dark blue, dark green, and dark red).
- Step dots, back/next navigation, edit links, and a small amount of review-page interaction.
- This is a visual prototype. Photo upload, freeform editing, drawing, and saving are not active yet; Finish explains that the contribution is not being saved.

## Proposed application structure

For the full application, use Next.js App Router with React and TypeScript, and split the UI into:

- `GuestbookFlow`: keeps the current step and in-progress contribution state.
- `WelcomeScreen`, `PhotoEditorScreen`, `NotesEditorScreen`, and `ReviewScreen`.
- `ProgressDots`, `ScrapbookPage`, `PhotoCanvas`, `NotesCanvas`, `StampPicker`, and `ContributionFields` as reusable pieces.
- A server-only Supabase module for validation, uploads, guestbook lookup, and submission. Keep admin routes behind Supabase Auth and never expose the service-role key in browser code.

Use `react-konva` for the layered page editor. Photos, text, and stamps remain separate nodes so each can be selected, dragged, resized, rotated, deleted, and reordered. Keep element geometry as normalized page coordinates, so the same composition scales from a phone to a desktop review. Store drawing paths as editable stroke data (including ink, width, and tool) alongside the elements. Render the same composition for the review screen and final page previews.

Use Supabase Postgres for guestbooks and contributions, private Supabase Storage buckets for original photos and generated page previews, and Supabase Auth for Celeste’s admin view. A server-side submission endpoint should validate guestbook IDs, image type and size, rate limits, and a spam challenge before writing files and composition data. Guests should receive no read access to contributions; Celeste’s authenticated admin session can read them through row-level policies. Deploy the Next.js app on Vercel.

## Mobile interaction notes

- Handle canvas input with Pointer Events and pointer capture so finger, mouse, and stylus share one path.
- Set `touch-action: none` on the active canvas only, keeping normal page scrolling available around it.
- Use generous selection handles and minimum touch targets; expose rotate/resize controls without requiring a precise corner gesture.
- Keep the composition in page-relative coordinates and preserve the current draft while moving between steps.
- Treat image upload, canvas editing, server upload, and preview generation as separate stages so each can be reviewed before the next is added.

## Stages

1. Visual screens and navigation — current.
2. Photo upload and freeform photo editing.
3. Notes, crayon drawing, colour selection, and stamp editing.
4. Faithful page previews and the contribution submission flow.
5. Supabase storage, database, admin access, and spam protection.
6. Cross-device verification after the editing and storage behavior is in place.
