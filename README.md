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

## Supabase guestbook submissions

The existing journal uses HTML, CSS and JavaScript. The Node server and Vercel
functions save entries to Supabase without changing the editor or animations.
Photos go into the private `guestbook-photos` Storage bucket. Notes, stamp
placements and photo positions are stored in `guestbook_entries`. Guests
cannot read entries or the private photos through the app.

### Set up Supabase

1. Open your Supabase project, then **SQL Editor → New query**.
2. Paste and run the SQL files in `supabase/migrations/` in numerical order.
   They create the entries table and private bucket, and restrict client access
   even when other Storage policies are present.
3. For local development, copy `.env.example` to `.env.local` and fill in
   `SUPABASE_URL` and `SUPABASE_SECRET_KEY` from the project’s API settings.
   Keep the secret key on the server. Never commit it or put it in browser code.
4. Run `npm start` with Node 20.12 or newer and open
   `http://127.0.0.1:3000`. No package installation is needed.

### Deploy on Vercel

Select **Other** as the framework preset. The included `vercel.json` sets
`outputs` as the static output directory, and `api/` supplies the server
functions. In **Project Settings → Environment Variables**, add
`SUPABASE_URL` and `SUPABASE_SECRET_KEY` for the environments you deploy to,
then redeploy. The publishable key is not needed by this integration.

Finish uploads photos directly to private Storage using short-lived signed
upload URLs. The server verifies uploads before saving the entry. Retries
reuse the entry ID and do not overwrite an existing submission. Each new
memory gets a new ID. View saved metadata in **Table Editor → guestbook_entries**
and photos in **Storage → guestbook-photos**. There is no admin viewer yet.

Opening `outputs/index.html` directly still saves only to the browser’s
IndexedDB. Use the local server or Vercel to save to Supabase. If setup or
upload fails, the editor retains the draft and allows another attempt.

For a public launch, configure rate limiting and spam protection at the
hosting layer. Failed or abandoned uploads can leave unreferenced private
objects; periodically review them before removing them from Storage.
