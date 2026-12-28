# Celeste’s Travel Journal

The journal is a mobile-first scrapbook with photo and stamp editing, handwritten notes, a final preview, and a closing screen. It has no build dependencies. Open `outputs/index.html` for the standalone version, or use the server described below for shared submissions.

## Typography

Preahvihear is bundled as local WOFF2 files with its SIL Open Font License in `outputs/assets/fonts`. The heading and button styles use this font. Notes use the Bradley Hand font stack, and general interface text uses the Avenir Next stack. Those two reference fonts are currently supplied by the operating system where available, so their fallbacks can differ across devices.

For matching typography across platforms, supply webfont licenses and files for the exact Bradley Hand and Avenir Next faces used on the Mac. The font vendors offer [Bradley Hand webfonts](https://www.myfonts.com/collections/bradley-hand-font-itc/) and [Avenir Next webfonts](https://www.myfonts.com/collections/avenir-next-pro-font-linotype/). Follow the license terms for hosting and repository access. The optional declarations in `outputs/assets/fonts/licensed-fonts.css` show where to register the files. Use the matching reference weight, and add additional faces if your license and design require them. The journal waits for registered webfonts before starting a page transition. The server serves WOFF2 files as `font/woff2`.

## Current experience

- Four linked screens: welcome, photos, notes and stamps, and review.
- The intro uses the supplied high-resolution portrait and all 16 supplied transparent stamp variants (four destinations in black, dark blue, dark green, and dark red).
- Step dots, back/next navigation, edit links, and a small amount of review-page interaction.
- Guests can arrange photos and stamps, write a note, preview the spread, and finish with a saved entry.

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

## Guestbook submissions

Run `node server.js` (Node.js 18 or newer), then open
`http://127.0.0.1:3000`. Finish saves the entry to a private JSON file in
`guestbook-data/`. This folder is excluded from Git and is never served by
the web server. Set `GUESTBOOK_DATA_DIR`, `PORT`, and `HOST` to override the
storage location and listening address.

Opening `outputs/index.html` directly, or using a static-only host, saves
entries in the current browser's IndexedDB instead. The thank-you screen
labels these entries as saved on the device. They are not sent to Celeste.
Use the Node server for shared submissions. For public deployment, use HTTPS,
persistent private storage, authentication for any future entry viewer, and
appropriate rate limiting and spam protection.
