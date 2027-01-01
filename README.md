# SparkNews™

A static news website. You can add articles in the **online editor** (see below) or by dropping a **CSV file into the `articles/` folder** and pushing to GitHub. A GitHub Action rebuilds and publishes the site automatically.

Live site (after enabling Pages, see below): https://victor-stanovoy.github.io/news/

## Online editor (write and publish on the website)

The editor lives at **https://victor-stanovoy.github.io/news/editor/**. People sign in, write articles in a rich-text editor
(headline, photos, sections, translations, scheduling, live pages) and press **Publish**. The website rebuilds itself and the
article is online about a minute later (after the one-time step *Update the website right after publishing*, below). Articles are stored in a free [Supabase](https://supabase.com) database.

**Roles** (an admin gives these out on the editor's **Team** page):

| Role | Can do |
|---|---|
| Admin | Everything: delete articles, full-HTML / interactive pages, manage the team |
| Editor | Write, edit and publish any article |
| Writer | Write drafts and edit their own drafts. An editor publishes them |
| Admin / Editor / Writer Trainee | Only the training course. No access to anything else until an admin approves them |

Every tool has its own page (`editor/articles.html`, `editor/radio.html`, ...), made by `build.py` from `editor/index.html`.

### Trainees and temporary passwords (one-time setup)

1. Run `supabase/training.sql` in the Supabase SQL Editor (after `schema.sql` and `archive.sql`).
   If you run `schema.sql` again later, run `training.sql` again straight after it: `schema.sql` restores the older Team rules.
2. Deploy `supabase/functions/team-accounts/index.ts` as an Edge Function named `team-accounts`, with **Verify JWT** on.
3. On the **Team** page, add a person with their email, a role and a temporary password, then send or tell it to them.
   They must choose their own password at the first sign-in. An email that already has an account only gets the role.

The course lessons, questions and practice steps are in `assets/training-editor.js`.

### One-time setup (about 15 minutes)

1. **Create the database.** Sign up at supabase.com and create a project (any name, region *Central EU (Frankfurt)*, save the database password).
2. **Create the tables.** In the project open **SQL Editor > New query**, paste the whole file `supabase/schema.sql`, press **Run**. It should say *Success*. It is safe to run again at any time (do this whenever a newer version of the file is published).
3. **Connect the website.** In Supabase open **Project Settings > API**. Copy the **Project URL** and the **anon / publishable key** into `site.json`:
   ```json
   "supabase": { "url": "https://abcdxyz.supabase.co", "anon_key": "eyJ..." }
   ```
   Both values are meant to be public. Never put the *service_role / secret* key in this file.
4. **Allow logins from the editor page.** In Supabase open **Authentication > URL Configuration**. Set **Site URL** to
   `https://victor-stanovoy.github.io/news/editor/` and add the same address under **Redirect URLs**.
5. **Make yourself admin.** Open the editor page, enter your email and press **Email me a login link**, then click the link in the email.
   You will see "No editor access yet". Now in Supabase **SQL Editor** run (with your email):
   ```sql
   insert into public.editors (user_id, role, name)
   select id, 'admin', 'Your Name' from auth.users where email = 'you@example.com';
   ```
   Reload the editor. After this, add everyone else on the **Team** page (see *Trainees and temporary passwords* above).
6. **Copy the existing articles into the database (once).** In GitHub open **Settings > Secrets and variables > Actions > New repository secret**,
   name it `SUPABASE_SERVICE_KEY` and paste the *service_role / secret* key from Supabase **Project Settings > API**.
   Then open the **Actions** tab, choose **Import articles into the database**, press **Run workflow**.
7. **Push `site.json`.** The site rebuilds and from now on shows the database articles. Every article address stays exactly the same.

### Good to know

- **Where articles come from.** Database articles and CSV files in `articles/` are combined. If the same article is in both, the database wins.
  An article you hide in the editor (draft, taken down, scheduled) never reappears from an old CSV.
- **Safe by design.** If the database cannot be reached while the site builds, the build stops and the live site stays as it was.
- **Updating the website.** Publishing saves the article in the database. The website itself is rebuilt when a push happens, once an hour, or when the database tells GitHub to rebuild (set up below). The **Update website** button in the editor does the same by hand. Scheduled articles go live at the next rebuild.
- **Images** uploaded in the editor are stored in Supabase (free plan: 1 GB). Images from other websites can be used by address.
- **Signed-in editors** see an **Edit this article** button on every article page.
- **Slugs.** An article's web address is created when it is first saved and never changes, even if the headline is edited.
- **Backups.** In Supabase, *Database > Backups* (or export the `articles` table as CSV) keeps a copy. A CSV export can be dropped into `articles/` as before.
- **Security.** Articles are cleaned before publishing: scripts and unsafe links are removed. Only admins can create full-HTML pages.
  Visitors can only read published articles. Everything is enforced by rules inside the database, not just by the editor page.
- **"permission denied for table articles"** in a failed build means the database has not got the latest permissions: paste the current `supabase/schema.sql` into the SQL Editor and Run it again, then re-run the failed build in the Actions tab.
- **If a build fails** with "Could not read articles from the database", check that `site.json` has the right URL and key and that the Supabase project is not paused (free projects pause after a week of no use).

### Update the website right after publishing (one-time, about 5 minutes)

Without this, a published article appears on the site only at the next hourly rebuild (GitHub does not always run it on time).

1. Open https://github.com/settings/personal-access-tokens/new. Name: `SparkNews rebuild`. Expiration: 1 year. **Repository access: Only select repositories > news.**
   Under **Repository permissions** add **Actions** and set it to **Read and write**. Leave all else. **Generate token** and copy it (starts with `github_pat_`; shown once).
2. In Supabase **SQL Editor > New query**, paste the whole file `supabase/instant-rebuild.sql` **unchanged** and press **Run** (it must say Success). Also run `supabase/settings.sql` the same way (once).
3. Open the editor, the **Settings** tab, the **Instant website updates** box: paste the token, press **Save token**. (The token is stored where the website and the editor pages cannot read it, and is never shown again.)
4. Open the editor and press **Update website**. It says the update started; the **Actions** tab shows a new run. A minute later refresh the site with Ctrl+Shift+R (GitHub Pages caches for a few minutes).
5. From now on every publish, edit, unpublish or take-down starts a rebuild by itself. Drafts do not. Set a reminder for the token's expiry day: make a new token and paste it in Settings again.

If nothing happens run `select status_code, content from net._http_response order by id desc limit 5;`. 204 = accepted. 401/403/404 = wrong or expired token, or it lacks *Actions: Read and write* on `news`.

## Correspondent Mode (write from your phone)

Open **https://www.sparknews.cc/editor/correspondent/** (or press **Correspondent Mode** in the editor) and sign in with your editor email and password. To put it on your home screen: in Safari press **Share > Add to Home Screen**; in Chrome on Android open the menu and press **Add to Home screen**. No database changes are needed.

* Write and edit headline, standfirst, section, text, cover and in-text photos (camera or gallery), byline, sources and video. Editors and admins can also publish, schedule, unpublish and set the breaking banner. Writers work on their own drafts.
* **Live pages:** type what happened and press **Post live update**. Updates from two reporters are both kept.
* **No signal:** open it once while online, then it also opens offline. What you type is kept on the phone and drafts are sent by themselves when the signal is back (while the app is open). Published articles change only when you press **Update live article**. Photos and publishing need a signal.
* If someone else changed the same part of an article meanwhile, you are asked which version to keep.
* Photos are resized on the phone before upload, which also removes the location data stored in them.
* Text with tables or other special formatting, and full-HTML pages, are read only on the phone so nothing gets lost.
* Signing out deletes the copies kept on that phone.

## Editor windows

The editor has separate windows (tabs): **Articles**, **Radio studio** and **TV studio** (the studios are for admins and editors) and **Settings** (admins).
In **Settings** an admin changes the site name, logo, tagline, footer, menu, homepage sections, tickers and the Live page, and enters the LiveKit and GitHub keys. Run `supabase/settings.sql` once to switch it on. Saved settings win over `site.json` the next time the website is built (it rebuilds by itself when instant updates are set up, otherwise press **Update website**). Only the database address and key stay in `site.json`, because the editor needs them to log in.
In an article press **Focus** for a full-screen writing window: only the line you are typing on stays bright, the rest is dimmed, and the line stays in the middle of the screen (both can be switched off). Press Esc to leave.

## Live radio and live TV (LiveKit)

Editors and admins have two separate studio windows in the editor, the **Radio studio** and **TV studio** tabs. Each has its own title, settings (microphone, camera, video quality, echo and noise filters, saved in that browser), a microphone level meter and a Start / Stop button. The tab shows a red dot while that channel is on air, and you can switch to other windows while broadcasting.
Each studio also has a **Music & jingles** panel: upload songs and jingles (mp3, m4a, wav, ogg, flac; up to 50 MB each), press play, and the music is **mixed with your microphone into the broadcast**. There are volume sliders for the microphone and the music, a mute button, an option that lowers the music while you speak, and automatic play of the next song. Before you go on air, music plays on your speakers only so you can try it. Only admins and editors can see or use the library; visitors only hear the broadcast. One-time setup: run `supabase/music.sql` in the Supabase SQL Editor (same way as the other files). Only upload music you have the right to broadcast.
Visitors open the **Live** page of the website (a menu link that pulses red while something is on air) and press Listen / Watch. No login is needed to watch.
A broadcast goes off air by itself about a minute after the editor page is closed. Streaming goes through [LiveKit Cloud](https://livekit.io) (a free plan exists; check their limits).

One-time setup (about 15 minutes):

1. **LiveKit project.** Sign up at cloud.livekit.io and create a project. In **Settings > Keys** create an API key. Note three values: the **URL** (`wss://....livekit.cloud`), the **API key** and the **API secret**.
2. **Database part.** Supabase **SQL Editor > New query**, paste `supabase/live.sql`, **Run**.
3. **Token function.** Supabase **Edge Functions > Deploy a new function > Via Editor**. Name it exactly `livekit-token`, paste the whole file `supabase/functions/livekit-token/index.ts`, and **turn OFF "Verify JWT"** (the function checks who is asking itself). Deploy.
4. **LiveKit details.** Run `supabase/settings.sql` once (SQL Editor). Then open the editor's **Settings** tab, box **Live radio and TV**, enter the LiveKit address (`wss://...`), API key and API secret, and press **Test connection**. It says *Connected to LiveKit* when all is right. The secret is stored where the website and the editor pages cannot read it; browsers only ever get short-lived tokens (publishing: signed-in admins and editors only; watching: anyone, only while on air). (Alternative: Supabase Edge Functions > Secrets `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`; settings saved in the editor win.)
5. Open the editor, choose the **Radio studio** tab, enter a title, **Start broadcast**, allow the microphone. Then open the website's **Live** page in another tab and press Listen.
6. If you do not want the Live page, untick *Show the Live page and menu link* in Settings.

Tips: use headphones while testing so the radio does not echo into your microphone. Keep the editor page open while broadcasting.

### Free music library and the Live page

The radio studio has a **Find free, royalty-free music** box. It searches Openverse (openverse.org), a free catalogue of openly licensed audio, and only shows tracks that may be used commercially (CC0, public domain, CC BY, CC BY-SA). Press **Add** and the song is copied into your private music library together with its license and credit line.

One-time setup:

1. Run `supabase/music.sql` and `supabase/live.sql` again in the SQL Editor (both were extended).
2. Edge Functions → new function named `music-library` → paste `supabase/functions/music-library/index.ts` → turn **Verify JWT off**.

No account or key is needed. Songs licensed "CC BY" or "CC BY-SA" require credit: while such a song plays, listeners see its credit line under the player on the Live page, which satisfies that. The library shows each song's license so you can check.

The Live page for visitors has a TV player (play, volume, mute, full screen) and a radio player (equalizer, on-air time, the current song), updates every 10 seconds, reconnects after a weak connection, and shows the latest stories when nothing is live. Keyboard: `M` mutes, `F` goes full screen.

### Look and feel

The public site uses a newspaper-style layout: a light masthead with your logo and the date, a sticky section bar, serif headlines, thin dividing rules, and compact story rows on phones. The logo and icons are in `assets/logo.png`, `assets/favicon.png`, `assets/apple-touch-icon.png` and `assets/og-default.png` (shown when a page is shared); replace those files to change them. The colors are the variables at the top of `assets/style.css` (`--head` indigo, `--spark` and `--accent` pink).

### TV studio: pictures, videos, screen and captions

Set **Source** to *Studio* in the TV studio window. You get a program picture (exactly what the audience sees), six scenes (keys 1 to 6): **Camera**, **Picture / video**, **Picture + me** (you in a corner), **Screen**, **Screen + me**, **Black**, and an on-screen **caption** bar. Upload pictures (JPG, PNG, WebP, GIF) and videos (MP4, WebM, MOV; up to 50 MB each) in the same window; press **Show** to put one on screen. The sound of a video goes out to the audience too, mixed with your microphone.

One-time setup: run `supabase/tvmedia.sql` in the Supabase SQL Editor (creates the private picture and video storage).

Tips: keep the studio tab open while you broadcast; switching to another window inside the editor is fine. Browsers can play most MP4 files but not every one: if a video stays black, use an MP4 made with H.264.

#### Jingle pads and mixer (radio and TV)

Upload jingles in *Music & jingles*; they become pads (keys Q W E R A S D F) that play on top of the music and are heard on air. Channel strips show live level meters for the microphone, music and pads, each with a mute button.

### More TV controls

Under the studio picture: a **Starting soon slate** (key 7) with your own title and an optional countdown timer, a **LIVE bug with clock** (key L), a **scrolling ticker** along the bottom with text you type (key T), and **cross-fades** between scenes (key F to turn on or off). Everything is drawn into the broadcast picture, so viewers see exactly what you see.

## Discover (full-screen feed)

**Discover** in the menu (`/feed/`) shows one fact, quote or reading recommendation per screen. It has its own feeds (today's mix, for you, facts, quotes, reads, talked about, liked), topic filters, likes, comments and an age and consent step on the first visit. It follows the site's light/dark looks and the seasonal theme.

* **Reader posts:** "Post" sends an anonymous fact, quote or thought (text only, no links). Nothing shows until an editor presses Approve under "Review". Run `supabase/feed_posts.sql` after `feed_feedback.sql`; until the table exists, "Post" and the Readers tab stay hidden.
* **Stories** are full screen: tap right or left for slides, swipe sideways for topics, swipe down to close, hold to pause, double tap to like.
* **Suggestions:** "More" on any post reports a wrong picture, an error or a dull post, and the bulb sends an idea. Run `supabase/feed_feedback.sql` after `feed.sql`. Editors signed in to the community see a flag button with the queue; "Remove post" or "Remove picture" applies to every reader.
* **SparkNews articles** are every fourth card, with their own tab and daily story. A card shows a picture only when it is of its subject (maps, flags and logos are skipped); others get a designed poster card.
* **Daily habit:** a goal of 10 discoveries, a streak, "Who said it?" quiz cards, and a suggestion to take a break every 30 cards.
* **Stories:** every topic gets a new six-slide story each day. Tap the right side for the next slide, the left for the previous one, hold to pause.
* **Pictures** are free Wikimedia Commons images (credited on each one), copied into the site at build time. Up to 150 seconds per build goes on new ones, so the first builds fill in gradually.
* **Auto curation:** (1) gather articles, the hand-picked library, Wikipedia and RSS; (2) find a picture of each subject; (3) score every post for surprise, concreteness and length; (4) drop near-repeats and the weakest third of the automatic picks; (5) mix so topics do not repeat. On the reader's device, seen items move back and "For you" follows what they read, like and save.
* **Hourly curation, 24-hour stories:** every hourly build re-curates the posts. Automatic stories are made only of fresh finds (never SparkNews articles or the hand-kept library, never repeated), stay for the day and are left out of the posts.
* **Editor:** Create opens `assets/composer.js` in three steps: choose (photos, video, text, quote, question, list, fact), edit (text, any emoji, icons, pictures, filters, background; drag to the bin to delete), share (caption, topic, guidelines). Up to ten slides; slides are drawn to pictures in the browser. Videos need `supabase/community-video.sql` (applied).
* **Profiles and pins:** banner, photo, colour, bio and link are edited on the profile; up to 3 pinned posts, and up to 3 comments pinned by the author (`supabase/community-profile.sql`, applied). Member posts come before the automatic ones in the feed.
* **One community:** Discover is the community's front page (the menu shows a single "Community" link). The `community/` app keeps sign-in, profiles, saved posts and long articles (all moderation is in the editor panel, under Moderation), and its old feed addresses redirect to Discover.
* **Curation is automatic.** At every build (hourly) `feed.py` mixes your newest articles, Wikipedia's daily featured article and "on this day", the RSS feeds listed at the top of `feed.py`, and the library in `data/feed.json`. A source that fails is skipped. The build log shows lines starting with `Discover:`.
* **Add your own** facts, quotes or links in `data/feed.json`.
* **Likes and comments:** run `supabase/feed.sql` once in the Supabase SQL Editor (after `community.sql`). Comments need a community account. Until then likes are kept on the reader's device only.
* Switch it off with `"feed": {"enabled": false}` in `site.json`.

## Importing articles from a CSV file

Admins: **Articles → Import CSV**, choose the file (for example your export), check the summary and press Import. New articles are added; articles that already exist (same id, or same headline when the file has no ids) are updated. Nothing is deleted, and you can run it again safely. Then press **Update website**.

## Newsletter (compose, send, sign-up box)

The **Newsletter** window in the editor lets admins and editors build an email from a template (Daily digest, Top story, Cards, Letter, Alert) or paste your own HTML, preview it on desktop and phone, send a test, and send it to everyone confirmed. The **Design** tab changes colors, font, width, header, buttons, logo, footer and social links for all templates.

You choose the service that delivers the emails in **Settings → Newsletter → Email service**:

| Service | Free plan | What you need |
|---|---|---|
| Resend | about 100 emails a day | API key (resend.com → API Keys, "Sending access"); your own domain verified at resend.com/domains; sender address on that domain |
| Mailjet | about 200 emails a day | API key + secret key; sender address verified in Mailjet |
| Your own mail server (SMTP) | your mailbox's limit (Gmail about 500 a day) | server name, port (587 or 465), user name, password (Gmail needs an "app password") |

One-time setup:

1. Supabase → SQL Editor → run `supabase/newsletter.sql`, and run `supabase/settings.sql` again (it knows the email keys now).
2. Deploy the function: Edge Functions → new function named `newsletter` → paste `supabase/functions/newsletter/index.ts` → turn **Verify JWT off** (the function checks who is calling by itself).
3. Editor → Settings → Newsletter: choose the email service, fill in its details, press **Save and test connection**, tick **Show the sign-up box on the website**, press Save (this also saves your site address, which the confirm and unsubscribe links need).
4. Editor → Newsletter → Design: set the sender name, sender email and your postal address, then Save.

Good to know:

- Sign-up uses double opt-in: people get a confirmation email first. Every email gets an unsubscribe link automatically, even pasted HTML.
- Free plans have a daily limit. A bigger list sends in several rounds; the Send dialog resumes where it stopped and nobody gets it twice.
- Placeholders in your text: `{{name}}`, `{{email}}`, `{{unsubscribe_url}}`.
- Only add people who agreed to receive email (the Add box asks you to confirm this). Keep a real postal address in the footer; many countries require it.
- The keys are stored where the website and the editor pages cannot read them; only the function can.

## Community (reader posts and stories)

The **Community** page lets readers write posts and 24-hour stories, like, comment, reply, follow, save and report. Admins can put a post on the main website, but only if its author ticked the permission box. Editors and admins moderate under **Community > Moderation**.

One-time setup:

1. Supabase > SQL Editor: run `supabase/community.sql` (after `schema.sql` and `settings.sql`; safe to run again).
2. Supabase > Authentication > URL Configuration: add `https://www.sparknews.cc/community/index.html` to **Redirect URLs**, so sign-in links return to the community.
3. Supabase > Authentication > Emails > SMTP Settings: use your own mail service (for example Resend). The built-in one only sends a few emails an hour.
4. Have the text in `community_rules_page()` in `build.py` (rules and privacy notice) checked before you invite people. Change `COMMUNITY_TERMS` when you change it.

To switch the community off, set `"community": {"enabled": false}` in `site.json`.

### Community app and promotion

The community is a standalone app (own top bar, bottom tabs on phones, installable via `community/manifest.webmanifest`). Posts come in five types: article, note, photo, link and question, plus 24-hour stories.

1. Supabase > SQL Editor: run `supabase/community-app.sql` (after `community.sql`; safe to run again). It adds post types and lets Settings store the promotion.
2. Editor > Settings > **Community promotion**: switch it on, pick where it shows (home, articles, sections) and a look, then **Save settings** and **Update website**.
3. "Also add a bar announcement" in the same panel creates an announcement linking to the app. Announcements you edit show again for readers who closed the old one.

Posts on the main website follow **Settings > Privacy**: while author names are hidden, the writer's name is not shown there. A post that its author edits later keeps the old text on the website until an admin presses **Update on website**.

## Adding articles with CSV files

1. Put a `.csv` file in `articles/` (any file name; one file can hold many articles, one per row).
2. Commit and push (or upload through the GitHub web interface: **Add file → Upload files**).
3. Wait about a minute. The site updates itself.

The CSV uses the same columns as your article export. Only these matter for the website right now:

| Column | Required | Meaning |
|---|---|---|
| `title` | yes | Headline |
| `content` | yes | Article body. HTML, or plain text (blank line = new paragraph) |
| `category` | yes | Section the article appears in (a new name creates a new section) |
| `subtitle` | | Standfirst under the headline |
| `image_url` | | Cover image: a web address, or a file name from `articles/images/` |
| `cover_focus_x`, `cover_focus_y` | | 0 to 100, which part of the cover image stays visible when cropped |
| `additional_images` | | JSON list of image URLs, e.g. `["https://a.jpg","https://b.jpg"]` |
| `image_layout` | | `grid` or `carousel` for the additional images |
| `reporter_video_url` | | YouTube link, embedded in the article |
| `author_name`, `author_verified` | | Byline |
| `status` | | `published` shows on the site. `draft` is skipped. `scheduled` goes live at `scheduled_publish_at` |
| `taken_down` | | `true` hides the article |
| `published_at`, `updated_date` | | ISO dates, e.g. `2026-11-04T09:30:00Z` |
| `is_featured` | | `true` makes it the main homepage story |
| `is_breaking`, `breaking_description` | | Red breaking banner on the homepage (hides after 7 days) |
| `is_live_update`, `live_update_label`, `live_updates` | | Live page. `live_updates` is JSON: `[{"timestamp":"...","text":"..."}]` |
| `content_type` | | `html` / `interactive` shows a full HTML page inside the article (quizzes, interactives) |
| `citations` | | Sources and credits, separated by blank lines |
| `series_id`, `series_order` | | Groups articles into a series |
| `views` | | Used for the "Most read" box |

All other columns are accepted and ignored for now (AI review, approvals, logistics, paywall, translations, badges, etc.). They are kept in the CSV so they can be used when those features get built.

### Translations

If the `translations` column holds JSON like
`{"es":{"title":"…","subtitle":"…","content":"<p>…</p>"},"fr":null}`,
the article automatically gets a "Read in" language switcher and one page per language (Arabic is shown right-to-left). Languages with `null` are ignored. Translated titles are searchable too.

### Your own images

Put image files in `articles/images/` and write just the file name in `image_url` (for example `fire-drill.jpg`).

## Site settings

`site.json` holds the site name, tagline, public address, how many sections show in the menu, and so on.

## Tickers

Both tickers show the newest articles automatically and are controlled by the `"ticker"` block in `site.json`:

| Setting | What it does |
|---|---|
| `enabled` | Turns the scrolling bar under the menu on or off |
| `label` | Text on the coloured tag at the left (`LATEST`, `BREAKING`, …) |
| `count` | How many of the newest articles are shown |
| `speed` | Scroll speed in pixels per second (the bar pauses when hovered) |
| `custom` | Your own headlines instead of the newest articles, e.g. `["Plain text", {"text":"With link","url":"a/some-article.html"}]` |
| `tab.enabled` | Turns the tab-title ticker on or off. It starts when a visitor switches to another tab and stops when they come back |
| `tab.mode` | `scroll` (text slides along) or `headline` (one headline at a time) |
| `tab.prefix`, `tab.separator` | Symbols before and between headlines |
| `tab.window_chars`, `tab.step`, `tab.interval_ms` | How much of the title is visible, how far it moves, and how often (scroll mode) |
| `tab.headline_interval_ms` | Seconds per headline in `headline` mode, in milliseconds |

Browsers slow down timers in background tabs, so the tab ticker may move slower than the interval you set.

## Search engines (SEO)

Extras: Google News sitemap (`news-sitemap.xml`), image and last-changed dates in `sitemap.xml`, breadcrumb and website-search structured data, an RSS link in every page, a custom page-title ending and a default share picture.

Settings > **Search engines (SEO)** controls how Google and others see the site. The build writes `robots.txt` and `sitemap.xml` for you, adds `NewsArticle` / organisation structured data, social-card tags and the canonical address of every page. Options: let search engines index the site or hide it completely, a default description, your X handle, Google Search Console and Bing verification codes, and a switch to ask AI training crawlers (GPTBot, CCBot, ClaudeBot and others) to stay away. Set the **Website address** in Settings first, or the sitemap and canonical links cannot be written.

Note: crawlers only read `robots.txt` at the very top of a domain. On a GitHub Pages address like `name.github.io/news` it is ignored, so for the `noindex` switch and the AI-crawler block to be reliable use a custom domain at the root.

## Protecting your team's names (GDPR for authors and editors)

Settings > **Privacy and GDPR** > *Hide author and editor names*. While it is on, every published page, the search data and the structured data credit the **newsroom** (or the name you type) instead of a person. The box *Names to remove from article text too* wipes names that appear inside articles (a sign-off, a photo credit) everywhere on the website, translations included. Authors and editors still see their own names inside the editor.

To also hide the names from the public database (anyone could otherwise read the author column through the Supabase API), run `supabase/privacy.sql` once, after `settings.sql`. Run it again whenever you re-run `schema.sql`. Visitors can then no longer read author names or user ids; only the website build can, through a function that returns nothing while names are hidden.

## Visitor lockdown mode

Settings > **Privacy and GDPR** > *Lockdown mode*. When on, the next website update:

- removes polls, the newsletter box and the Live page (the only features that store or send visitor data),
- adds a browser rule (Content-Security-Policy) so pages cannot contact any outside server or load frames, and sends no referrer,
- turns embedded videos in articles into plain links,
- writes an automatic **Privacy** page (footer link) saying exactly this, with your contact email.

Remaining caveat: pictures hosted on other websites are still fetched by the visitor's browser (that site sees their IP address). Host images yourself to avoid it. This is a technical aid, not legal advice.

## Partners and embeds (white-label copies of the site)

Settings > **Partners and embeds** > *Add partner*. Give each partner a **website name** (anything: it replaces the logo and site name in their copy), a **label** (letters, numbers, dashes), optionally their **own website address** (leave it empty if the partner lives on your website: their stories then go to their copy at `/p/<label>/`; otherwise use `{slug}` where the story's name goes, e.g. `https://partner.com/news/{slug}`), an optional accent colour, and a default for labelled stories. Save and wait for the website to update. Each partner then has a full copy of the site (articles, Live radio/TV, polls, newsletter, search, settings) at `/p/<label>/index.html`. The settings page shows that link and a **Copy embed code** button with a ready `<iframe>`.

**Labelling a story:** in the article editor, *More options > Partner label*, then *On this website*:

| Choice | Main website and other embeds | The partner's embed |
|---|---|---|
| Show in both | normal story | normal story |
| Send visitors to the partner | redirects to the partner's copy on your site (or their own website if you gave one) | normal story |
| Only in the partner embed | story is left out completely | normal story |
| Partner default | whatever you chose for the partner | normal story |

**Labelling a broadcast:** the Radio and TV studios have a *Partner label* box. On the main Live page that broadcast is not played; visitors see "Live now on <partner>" with a link (or nothing at all if the partner is set to hide). Inside that partner's embed it plays normally.

Run `supabase/partners.sql` once for the labels (and `live.sql` again, it now stores the broadcast label). Partner copies are kept out of search engines. Hosting limit: every partner copy duplicates the site's files, so a handful of partners is fine, hundreds is not.

## Visitor polls

Polls tab (admins and editors): write a question and 2 to 8 answers, choose a **card inside the page** or a **full-screen banner**, where it appears (home, articles, every page), when results are shown, optional start and end time, then **Go live**. It appears on the website immediately with no update. Run `supabase/polls.sql` once in the Supabase SQL Editor. One vote per browser (a random code in local storage); clearing browser data allows a second vote, so treat results as a pulse check, not an election. Lockdown mode switches polls off.

## Visitor settings page

Every site has a **Settings** page (link in the footer, `/settings/`). Visitors can turn the browser-tab ticker on or off, choose scrolling text or one headline at a time, pick the speed, and choose light, dark or match-my-device. Choices are saved in the visitor's own browser (nothing is sent to a server). If you turn the tab ticker off in `site.json` (`ticker.tab.enabled`), the option is greyed out for everyone.

**Safari:** the tab ticker is tuned for it: shorter window (Safari shows about 20 characters), non-breaking spaces so Safari does not trim the text, a Web Worker clock because Safari slows normal timers in hidden tabs, and cleanup on `pagehide`. Safari hides tab titles when only one tab is open; that is the browser's behaviour.

## Dark mode

The site follows the visitor's system setting (light or dark) and has a toggle button in the header that remembers their choice. Colours for both modes are variables at the top of `assets/style.css`.

To check the tab ticker without leaving the page, add `?tickertest` to any page address (click the page to stop it).

## If something doesn't work

Add `?debug` to any page address (for example `https://victor-stanovoy.github.io/news/?debug`). A small green panel shows whether the script is running, whether the ticker is animating, the tab title, the theme and any errors. Stylesheet and script links carry a version stamp, so browsers pick up new versions automatically after a deploy.

## Look and feel

All styling is in `assets/style.css`. The colours and fonts are variables at the top of the file. You can replace the whole file with your own stylesheet; the class names used by the pages are `.card`, `.hero`, `.rowc`, `.body`, `.top`, `.menu`, `.foot`, and so on.

## Preview on your computer

```
python build.py
python -m http.server -d _site 8000
```

then open http://localhost:8000. (Needs Python 3.9 or newer, nothing else to install.)

## One-time GitHub setup

Repository **Settings → Pages → Build and deployment → Source: GitHub Actions**. After that every push to `main` publishes the site. The site also rebuilds every hour so scheduled articles go live on time.

## 404 page and partner logos

* `404.html` is a small catch-the-404s game (arrow keys, A/D or drag on a phone). GitHub Pages serves it automatically for unknown addresses.
* Each partner in **Settings > Partners** can have a **logo** (paste an https address or upload an image). It replaces the site name in the header of that partner's embed.
* In the article editor, **Where it appears** is one drop-down: everywhere, main site and a partner, only in a partner (hidden on the main site), or main site sends readers to the partner. No new Supabase steps are needed.

## Staff ID badges

Admins get a **Badges** tab. Add a person (name, job title, employee ID, optional photo) and you get a credit-card-size badge with a QR code.

* **Copy QR code** puts the QR image on the clipboard to paste into your label or design software; **Download QR** saves a PNG; **Copy link** copies the address inside the QR.
* **Print this badge** / **Print all** open the print dialog with 85.6 × 54 mm cards, two per row.
* Scanning the QR opens `/badge/` on your website, which shows the person's name, title, ID and photo and says the badge is valid. **Switch off** makes a lost badge stop verifying; **New link** replaces the secret code.
* One-time setup: run `supabase/badges.sql` in the Supabase SQL Editor. The page is not built in GDPR lockdown mode.

## TV and radio channels, programme library and schedule

One-time setup: run `supabase/channels.sql` in the Supabase SQL Editor (run `supabase/live.sql` again first if you changed it), and **redeploy the `livekit-token` function** (paste the new `supabase/functions/livekit-token/index.ts` over the old one, Verify JWT stays off).

* **Schedule tab > Channels…** (admins): add as many TV and radio channels as you like, each with a name, topic and one-line description. "Live TV" and "Live radio" stay as your first two.
* **TV studio / Radio studio** have a channel picker on top: go live on any channel. One TV channel at a time per browser.
* **Programme library**: add a YouTube link (title and length are found automatically; the video owner must allow embedding) or upload a video or audio file up to 50 MB. Give each a topic.
* **Planner**: drag programmes onto the day, or press Add (it goes after the last programme). Overlaps are pushed to the next free time. Click a block to change its time, repeat it tomorrow or remove it. *Fill the rest of the day* repeats programmes of one topic, *Copy this day* repeats a day for up to a week.
* Visitors see every channel on the Live page. When nobody is live a channel plays what the schedule says, in sync for everyone. A live broadcast always takes over.


## Word count, announcements and maintenance mode

All three are in the editor under **Settings** (admins only). Run `supabase/settings.sql` once so the new settings can be saved.

- **Word count.** The article form shows a live word count. Set a minimum under *Articles*: writers cannot publish shorter pieces, and admins can override with a confirmation. You can also show "N words" in the byline of published articles.
- **Announcements.** Bars or pop-ups with a style, an optional link, a start and end time, and a choice of home page only or every page. Visitors can close them; the choice is remembered on their device.
- **Maintenance mode.** Shows a "back soon" screen to visitors. Anyone who types the bypass password sees the site normally. Only a salted hash of the password is stored. It hides the site from visitors but is not a security lock.

## Search engine optimisation

The build writes, for every page: a title and description, canonical link, Open Graph and X (Twitter) cards, `NewsMediaOrganization`, `WebSite` (with search box), `AboutPage`, `NewsArticle` (with word count, section, modified date, keywords) and `BreadcrumbList` structured data, `hreflang` for translations, a sitemap, a Google News sitemap and `robots.txt`.

- **Per article:** the article form has *Search and sharing* fields (search title, description, keywords). Run `supabase/seo.sql` once to add the columns.
- **Whole site:** `seo` in Settings or `site.json`: `home_title`, `default_description`, `about` (your mission text, also used on the About page), `same_as` (links to your social profiles), `twitter_site`, `google_verification` and `bing_verification`.
- **To rank:** add the site in Google Search Console and Bing Webmaster Tools, paste the verification codes in Settings, and submit `sitemap.xml`. Nobody can guarantee a number one ranking: it also depends on publishing good original articles regularly and on other sites linking to you.


## Cookies, videos and motion

- **Cookie banner.** First-time visitors choose *Accept all*, *Only necessary* or *Customise* (Preferences, Videos). With Preferences off, nothing such as dark mode, volume or closed announcements is written to the device. The choice is stored on the visitor's device and can be changed any time from **Cookie settings** in the footer. The site has no tracking and no ads.
- **YouTube and Vimeo videos** are click-to-play: nothing is loaded from YouTube until the visitor presses play (or has chosen *Always play videos*). Every video shows a credit line: it is hosted by YouTube, we do not own it, it belongs to its creator and is shown with YouTube's official embed player. The Live page shows the same line for scheduled YouTube programmes.
- **Motion.** Cards fade and slide in as you scroll, lift on hover, buttons ripple, articles show a reading-progress bar, and a back-to-top button appears. All of it switches off for visitors who ask their device for reduced motion.
- **All articles page** at `/archive/` (linked in the footer and in the sitemap) and **`/llms.txt`**, a short guide for AI assistants. `llms.txt` is only written while *Block AI crawlers* is off.

## Hiding school copies from Google and locking them

Every school copy (`/p/<label>/`) is always kept out of search: `noindex, nofollow, noarchive, nosnippet, noimageindex`, blocked in `robots.txt`, left out of the sitemap, and never linked from your public pages.

**Password protection.** In **Settings > Partners**, set *Access* to *Password protected*. When the site is built, every page of that school's copy is encrypted (AES-256-GCM, key from the password with PBKDF2, 200,000 rounds). Visitors see only an unlock screen. Without the password the stories cannot be read, by Google or anyone. The school's stories are also hidden on your public site.
1. Choose a long password (10+ characters) and give it to the school.
2. In GitHub: **Settings > Secrets and variables > Actions > New repository secret**. Name: `SPARK_PARTNER_PASSWORDS`. Value: `{"north-school":"a long password"}` (the label, then the password; add more schools with commas).
3. Save the partner in the editor and wait for the rebuild.

The password is deliberately not stored in the editor settings, because those are public. A school marked as protected but without a password in the secret is **not published at all**. To change a password, change the secret and rebuild (run *Build and deploy site* in GitHub Actions).

Limits to know: the unlock is one shared password per school (not personal accounts), pictures that live at their own web addresses are not encrypted, and search inside a locked copy is switched off. It is strong for keeping stories private, but it is not a replacement for personal logins.

**Other ways to protect a school, if you need more**
* **Personal logins (Google / Microsoft school accounts):** put the school's domain behind Cloudflare Access (Cloudflare Zero Trust, free for up to 50 users). Visitors sign in with their school email, and you choose who is allowed. This is the strongest option and needs no code here.
* **Who can publish:** the editor already has admin, editor and writer roles with Supabase sign-in; give school staff the writer role.
* **The school's own website:** if a school hosts its own copy, its own hosting's login or password options apply.


## Automatic translation

In the article editor, open **Translations**, tell it which language the article is written in, add a language and press **Translate for me**. It translates the headline, the summary and the whole article, keeping paragraphs, links and pictures as they are, and ticks "Translations were made automatically". It uses the free MyMemory service: no account or key, but about 5,000 characters a day per internet connection (a long article in several languages may need a second day). The result is good enough to read but not perfect, so have someone check it before you publish.

## Language, looks, country and school passwords

- **Interface language** (editor → Settings → Language and look): buttons and labels in the six UN languages (Arabic with right-to-left, Chinese, English, French, Russian, Spanish) plus German. Automatic follows the visitor's browser; visitors can switch in the footer or on the Settings page. Articles keep their own language; use the translation box in each article.
- **Looks**: light, dark, sepia, midnight, high contrast, forest. You choose the first look for new visitors; visitors can pick their own.
- **Country** (Settings → Security: country): only these / all except these. It runs in the browser, so it is a soft lock (a VPN gets round it; crawlers and link previews are let through; a failed lookup lets people in). For a hard lock use Cloudflare country rules.
- **School passwords**: set them in Settings → Partners → Password protected. They are stored write-only (nobody can read them back). Run `supabase/settings.sql` once, and add the GitHub Actions secret `SUPABASE_SERVICE_KEY` (Supabase → Project Settings → API Keys → service_role) so the build can read them. The older `SPARK_PARTNER_PASSWORDS` secret still works.
- **Read aloud**: a small speaker button at the bottom left of every article. It expands into a slim control bar (play, skip, progress, voice and speed under "⋯") and steps aside when the article is off screen.

## TV guests (QR code invites)

In the **TV studio** window, the **Guests** panel lets you invite people onto the show from their own phone or computer.

1. Press **Create invite** (optionally name it, choose how long it works and how many devices may use it). You get a **QR code** and a link: copy the link, or download or copy the QR, and send or show it to your guests.
2. A guest opens it, types their name and presses **Join with camera and microphone**. They can also **Share my screen**, mute themselves or turn the camera off. One invite works on several devices (up to the number you chose): a guest's camera, microphone and screen are separate sources.
3. Press **Open guest room** to see and hear them. They wait in a private room: **nothing is broadcast until you pick it.** Guests hear you and each other (use headphones, both sides).
4. Put guests on air with the buttons under each picture (**Full screen**, **With me** = split screen, **+ Grid** for a grid of up to four), or the scenes **Guest** (key 8), **Guest + me** (9) and **Guests grid** (0). Guests' voices are mixed into the broadcast; mute or lower any guest in the list.
5. **Switch off** an invite and nobody new can join with it. Guests already in the room stay until they leave or you close the room.

The guest page is not indexed by search engines. One-time setup (already done for the SparkNews project): run `supabase/guests.sql` and deploy the current `supabase/functions/livekit-token`.

**Keeping a broadcast alive.** The studio tab sends a "still live" signal every 20 seconds, and a channel counts as live for 5 minutes after the last one. The signals and the studio picture run on timers that browsers cannot slow down in a background tab, and the studio asks the browser to keep the screen awake while you are on air. Still, keep the studio tab open, keep the computer plugged in and awake, and do not close the lid. Viewers keep playing through short gaps.

**Finding your way around the studios.** A bar stays at the top of the Radio and TV studios while you scroll: the channel picker, the on-air state and time, and a Start / Stop broadcast button, so going live is always one click away. Under it, jump buttons (Broadcast, Settings, Studio, Guests, Music …) scroll straight to a section. Press the little arrow in any section heading to fold it away; the studios remember what you folded.

## Small comforts on the website

Everything is flat colour: no gradients anywhere (the old ones were replaced). New touches: a **Text size** choice (smaller, standard, larger) on the Settings page; a **Copy link** button next to the share links; the section bar tucks away while you read down and returns when you scroll up; press **/** to jump to search; links to other websites get a small arrow; the browser's address bar takes the colour of the chosen look; a tidy **print** layout (just the article); sharper focus outlines for keyboard users, brand-coloured selection and form controls; and reading text that wraps more evenly.

## Translated About and Privacy pages
When the site is built, the About and Privacy pages are machine-translated into Arabic, Chinese, French, Russian, Spanish and German and stored hidden in the page. Visitors who pick one of those languages see the translated copy with a "Read the original" link. Translations are cached in `data/translations.json` (kept between builds by the workflow's cache step), so only changed text is translated again. Set `SPARK_NO_TRANSLATE=1` to skip this.

## Saved articles
Every article has a Save button next to Share. Saved articles are listed in Settings, under "Saved articles", and can be removed there. They are stored only in the reader's browser (when the Preferences choice in the cookie banner allows it).

## Sparks (quick reads)
In the editor, the Publishing box has a **Format** choice: Article or **Spark** (a short read). A Spark keeps its section, but it never becomes the featured or latest story, has its own page at `/sparks/`, and shows in the home page's "Sparks" widget with a small tag. The All articles page has All / Articles / Sparks filter buttons. Run `supabase/sparks.sql` once (already applied to the live project). The name can be changed with `"quick_name"` in `site.json`.

## Impressum
`/impressum/` is the legal notice (Austria: ECG, MedienG, UGB), linked in the footer. Fill in your details in `site.json` under `"impressum"` (`owner`, `legal_form`, `address`, `email`, `phone`, `uid`, `register`, `responsible`, `supervisory`, `purpose`, `extra`). Empty lines are left out.

## Series (playlists)
Open the editor's **Series** tab to create series: give it a title and description, add articles from a list, and put them in reading order with the arrows. In an article's own editor page, the **Series** box lets you pick a series and a part number. On the website each series gets a playlist page at `/series/<name>.html` (numbered parts, total reading time, "Start with part 1"), an overview at `/series/`, a "Series" widget on the home page, and each article in a series shows its place with Previous / Next buttons. Run `supabase/series.sql` once (it is already applied to the live project). Series that already existed on articles keep working: use "Name it" in the Series tab to give them a title.

## Newsletter troubleshooting
If sign-up or sending does nothing, the `newsletter` function almost always has **Verify JWT** switched on. In Supabase open Edge Functions > newsletter > Details and switch **Verify JWT** off (the function checks who is calling itself). The editor now says this when it sees that error. Also check, in the editor: Settings > Newsletter > **Show the sign-up box on the website** is ticked and saved, and Newsletter > Design has a sender name, sender email (verified with your email service) and your postal address.

Site keywords (Settings > Search engines) accept hundreds of keywords, separated by commas or one per line.

## About page, official languages, Portfolio (Settings in the editor)
Settings now has three more panels (admins only):
- **About page**: your own headline, picture and text (blank line = paragraph, `## ` heading, `- ` list, `**bold**`, `[words](https://link)`). Leave the text empty to keep the standard About page. It is still translated automatically for visitors in other languages.
- **Our official languages**: add the languages your organisation works in (one-click buttons for English, German, French, Spanish, Arabic, Chinese, Russian). They show on the About page and as a moving band on the Portfolio page.
- **Portfolio page**: tick "Show the Portfolio page" and it appears at `/portfolio/` with a footer link. You edit the title, short line, introduction, **numbers that count up** (typed, or automatic: articles, sections, series, languages, public archive items), highlight cards with pictures and links, a milestone timeline and a button. Motion is switched off for visitors who ask their device for less motion.

Run `supabase/settings.sql` again if you ever rebuild the database (already applied to the live project).

## Archives: public and staff-only
`supabase/archive.sql` (already applied to the live project) adds the **Archive** window in the editor with two archives:
- **Public archive**: shown to everyone at `/library/` ("Public archive" in the footer), grouped by year with type filters. The page updates after the next rebuild (automatically if instant updates are set up).
- **Staff archive**: private. It is protected by the database itself: people without access are never sent the items, and it is never part of the website. Admins choose who has access in the same window ("Who can open the staff archive"). Editors and admins add, change, move (public/private) and delete items; others can only read.

Items are links to files (Google Drive, Dropbox, Cloudinary, your own site), plus title, type, year, tags and description. For the staff archive, use links that only your team can open.

## Extra pictures: grid or slideshow, expandable, credited
In an article's editor, **Extra images** (one per line) now show **right under the cover picture**, and every picture keeps its own shape (nothing is cropped). Choose **Grid** (all pictures at once) or **Slideshow** (one at a time, with arrows and swipe) under "Extra images layout". Clicking the cover or any extra picture opens it full screen with arrows, swipe, arrow keys and Escape.

Every picture is credited automatically: under the picture, in the viewer, and in the "Sources & credits" box at the bottom. The credit is worked out from where the picture is hosted (Unsplash, Pexels, Wikimedia Commons, NASA… or the website address; pictures you upload yourself are credited to the site). To give a caption and the real photographer, write the line as `https://…/photo.jpg | Caption | Photographer or source` (caption and source are optional).

## Buttons and partner sites

All buttons (share bar, Save, Copy link, language chips, filters, Settings) use one flat style: square corners, 40px height, outlined, inverting on hover, with a visible focus ring. Primary actions use the accent colour.

Partner copies now derive a dark shade from the partner's `accent` for the top rule, LATEST label and footer, show a slim "Student media, powered by SparkNews" bar linking back to the main site, and a "Powered by SparkNews" footer line. Old series with only a hash id stay hidden until you name them in the Series tab.

## Translate everything (Settings)

Settings > "Translate everything" has two buttons. **Translate all site text** translates the tagline, footer, announcements, About, Portfolio, newsletter box, section names and similar texts into Arabic, Chinese, French, Russian, Spanish and German, and saves them (`site_i18n` in the settings; a visitor who picks a language sees them wherever a text matches exactly). **Translate all articles** translates headline, standfirst and text of every article that lacks a translation and saves each one in the article; press it again to continue after a stop. Both show progress and have a Stop button. Run `supabase/settings.sql` once (already applied to the live database).

## Automatic language for visitors

When a visitor picks a language (top-right menu, or their browser language): an article that has a translation opens in that language by itself, article lists and cards show the translated headline and link to the translated article, and section names are translated (automatically at build time, cached in `data/translations.json`; you can override any of them with "Translate all site text" in Settings). Choosing English / "Original" goes back to the original article. Articles without a translation stay in their language with the rest of the page translated.

Partner sites follow light and dark mode: the partner's accent is darkened for light pages and lightened for dark pages (so text stays readable), button text switches between white and black as needed, and the header/footer tint is derived per mode.

## School access (verified school email)

Turn it on in **Settings > School access**: list the allowed school domains (for example `schule.at`) and, optionally, address starts (for example `teacher.`). Tick **School only** in an article's Publishing panel, or add items to the **School archive** (Archive tab). Readers type their school email, receive a six-digit code (valid 10 minutes, 3 requests per 10 minutes, 5 tries) and then stay signed in for 30 days on that device. The text of school-only articles is never in the public pages and cannot be read with the public key; it is fetched only with a valid session. The email goes through the newsletter email service, so its sender domain must be verified (Newsletter > Design > check connection). One-time SQL: `supabase/school.sql` (already applied on the live project) and the updated `supabase/settings.sql`.

## Policy Book editor

Admins: **Policy book** tab in the editor. Every section of `/policy-book/` is listed by chapter. Press **Edit**, click into the text on the preview and type (bold, italic, links, add or delete a paragraph), or switch to **HTML (advanced)** for tables and boxes. You can **add a section** to a chapter, **remove** one (it can be brought back), or **undo all edits** of a section. Changes are stored in the `policy_sections` table (run `supabase/policybook.sql` once) and laid over `policy-book/index.html` whenever the website is built, so they show on the public page after "Update website". The original text in the repository file is never overwritten. Scripts are stripped and a broken section is skipped with a warning instead of breaking the page. The side contents and the quick-start cards are fixed; a new section appears inside its chapter.

## How fast changes appear

Saving an article, a series, an archive item, a policy-book section or a setting asks GitHub to rebuild the website within seconds (instant-rebuild.sql). A rebuild takes about one minute. Builds are no longer cancelled by newer edits (that used to starve the site during bursts of editing): the running build finishes and one newer build follows. Every page also checks `/rev.json` when it opens; if a newer build exists, the page refreshes itself once, so readers do not keep seeing a cached copy. Drafts never trigger a rebuild. Run `supabase/run-once-policy-and-series.sql` once (policy book table plus the series trigger).

## Advertising

**Settings > Advertising** (admins; run `supabase/run-once-ads.sql` once so the editor may save it). Add banners of four types: image, GIF or video (silent, looping, no controls), text, or Google AdSense (publisher ID and slot ID). For each ad choose where it sits (top of the page, home page below the first block, under the article, bottom of the page), the size (large 970 x 250, slim, square), the look (bold: strong accent frame that pulses gently, or plain), the label ("Advertisement" or "Sponsored"), an optional start and end date, and **where it shows: the main website, one or several partner sites, or all**. Ads are always labelled, sit in the page (no pop-ups, no layout jumps) and are off until you tick "Show ads". One ad per place is shown (the first matching one in the list).

**Visitors can turn ads off for the week:** every ad has a "Turn off ads" link. It opens five riddles drawn at random from a bank (`data/riddles.json`, about 60, each with accepted answers). Five right answers in a row switch ads off on that device until next Monday 00:00. A wrong answer draws a completely new set. Only salted hashes of the answers are published (`assets/riddles.js` is generated at build time), so answers are not readable in the page, but this is a gate for readers, not secret-proof. To change or add riddles edit `data/riddles.json` (`{"q": "...", "a": ["accepted answer", "other spelling"]}`; capitals, accents, spaces, punctuation and a leading a/an/the do not matter).

Google AdSense loads only after the visitor allows "Advertising" in the privacy choices (the box appears only when an AdSense ad exists) and the privacy page describes it. The older ads work on the `parked-ads-sitemap` branch is not used and was not touched.

### Google AdSense units inside articles

**Settings > Advertising > Google AdSense units inside articles:** enter your publisher ID, then add each ad unit from your AdSense account (name, slot ID, format; a unit may have its own publisher ID). In the article editor press **+ Insert ad here**, choose a unit and it is placed at the cursor; use as many as you like. Optionally pick one unit to be placed **automatically** after paragraph N of every article that has no ad inserted by hand (short articles get none). Articles that already contain an ad block without a chosen unit keep working: they use the first unit, or the site's original in-article unit while advertising has never been configured.

In-article units follow the same rules as all ads: they show only when "Show ads" is on, only after the visitor allowed "Advertising" (Google is asked for an ad only then), never to readers who turned ads off with the riddles, are hidden when Google has no ad to show, and appear labelled "Advertisement". The Google script tag in each page head (needed for AdSense to verify the site) is unchanged and requests no ads by itself.


**ads.txt:** the main site publishes `/ads.txt` automatically (`google.com, pub-…, DIRECT, f08c47fec0942fa0`), using the publisher ID from Settings > Advertising, or the site's original one.

## Easter eggs

For curious readers (nothing stores or tracks anything; reduced-motion visitors get no animation). **/secrets/** lists them all.
- **/teapot/** (HTTP 418, pour tea, the cup overflows), **/coffee/** (brews, then fails to the teapot), **/xyzzy/** (a tiny text adventure; the goal is to get the sleeping editor something hot).
- **/typo-hunt/**: ten headlines, one misspelled word each, nine seconds apiece, with a rank at the end. **/headline-machine/**: a three-reel slot machine that writes headlines (hold reels, print and copy, jackpot on three of a kind). **/stop-the-presses/**: a timing game; the deadline zone shrinks each edition.
- **/humans.txt** is generated from **Settings > Easter eggs** (opening line, team members with role and fun fact, thanks). The same panel holds your own "extra" headlines and secret words (type a word anywhere, get your message, optionally a link). It also has the master switch: off removes every hidden page and script.
- Konami code (secret edition shower), typing "extra", "secrets", "typos", "slots", "presses", "coffee", "teapot" and a few others (small message that fades after about three seconds; click it to dismiss), five quick clicks on the logo, three on the trademark sign. Nothing pops up by itself: the earlier idle pigeon, tab-title changes, welcome-back and late-night messages were removed to keep the site calm.
- Run `supabase/run-once-ads.sql` again once so the editor may save the `eggs` setting.
- The hidden pages are not linked, not in the sitemap and noindex. Code: `assets/eggs.js`, `assets/egg-*.js`, `assets/eggs-editor.js`, `Site.egg_pages()` in `build.py`.

**Advertising in the cookie banner is required.** The Advertising row is always on and cannot be switched off (when the site has AdSense); "Required only" and "Save choices" keep it on. The consent version was raised to 2, so every visitor sees the banner again and must choose once more. Visitors can still pause ads for a week by solving the riddles.

## Partner websites

Each partner has its own website at `/p/<slug>/` with its own design, pages, menu, front page, stories and staff.
Manage them in the editor under **Manage → Partner sites**.

To switch it on:
1. Run `supabase/partner-sites.sql` in the Supabase SQL Editor (after `schema.sql`, `partners.sql`, `settings.sql` and `training.sql`). If you run `training.sql` again later, run `partner-sites.sql` again after it.
2. Redeploy the `team-accounts` function.

Website staff (manager, editor, writer) see only their own website. Only SparkNews admins can create new accounts or reset passwords.

## Research Lab

`research/index.html` is a multi-window research desk (search, reader, sources, notes, evidence board, fact check, timeline, trends, writer) with a guided tour. Work is saved in the visitor's browser; Export makes a file.

Every partner also has its own editor at `/p/<slug>/editor/`, limited to that website. Its staff are sent there when they sign in.
