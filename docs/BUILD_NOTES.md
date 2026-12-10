# Build notes: what could have broken, and what we did

A running log for the case-study blog. Each entry: the problem, what would have gone wrong,
the fix, and anything still not solved. Newest at the bottom. Add an entry whenever
something nearly broke or needed a real decision.

---

## Typed answers next to voice (Dec 2026)

**Problem:** the first interview was voice-only. Some people can't or won't talk (office, shared room).

**What could break:** the chat endpoint keeps no conversation history. A typed answer like
"Python and SQL" would reach the AI without the question it answers, so it could be
filed under the wrong section.

**What we did:** each typed answer is sent together with the last question
(`You asked: "…" / My answer: …`). No server change, no new storage.

**Still open:** only the last question goes along, not the whole thread. Not yet
tested end to end with a real typed answer, because each one is a paid AI call.

## Auto spacing (Dec 2026)

**Problem:** the builder's default spacing (line height 1.4, 56 px margins) pushed a normal
resume onto two pages, while the same content as a hand-made PDF fit on one.

**What could break, and the fix for each:**
- *Undo history filling with junk.* Every design save makes a history entry, so saving the
  computed spacing each time content changed would bury the person's own edits.
  Fix: spacing is worked out live in the browser and never saved. The PDF prints what is
  on screen, so it still matches.
- *The page jumping while you type.* Re-measuring mid-sentence would move the text under the cursor.
  Fix: it waits until typing stops (about a second), and while the cursor is on the page it keeps waiting.
- *Measuring before fonts load.* Wrong font means wrong height, so the wrong spacing.
  Fix: wait for `document.fonts.ready` before measuring.
- *Our own test measured the wrong thing.* `.resume-paper` first matched a small preview in
  the template gallery, so the test said nothing changed.
  Fix: the test targets `.paper-stage .resume-paper`.
- *Two-page resumes blew up to the roomiest spacing.* The "open up when short" rule fired
  on resumes that were never going to fit on one page.
  Fix: if it needs two pages anyway, keep the template's own spacing.
- *The real resume still didn't fit.* At the first "tightest" setting it was about 25 px over.
  Fix: tightest is now line height 1.1, 28 px margins, text down to 9 pt.
- *People who already set spacing by hand.* Fix: auto spacing only turns on for resumes
  with no hand-set spacing, and moving any slider turns it off.

**Still open:** 9 pt is the floor. A resume that needs smaller text gets two pages, not
an unreadable one. The owner's own resume sits right at that floor.

## Simple tracking (Dec 2026)

**Problem:** no way to know if anyone finishes a resume, keeps AI suggestions, or comes back.

**What could break, and the fix for each:**
- *Resume text leaking into analytics.* Fix: our own table, not a third-party script. The server
  keeps only 5 known event names and props that are a short label or a small number;
  anything else is dropped (tested by sending stray text, which was thrown away).
- *Tracking slowing or breaking the app.* Fix: sent in the background (`keepalive`),
  errors swallowed on both sides; the endpoint always answers 204.
- *Someone flooding the table.* Fix: at most 200 events per browser per day, browser id must look like a random id.
- *Visits counted twice.* React's development mode runs start-up code twice, so every visit
  was logged two times. Fix: one visit per page load, guarded in the tracking helper.
- *Report script never reaching the server.* Deploy ships only `api/`, so a script in
  `scripts/` would not exist there. Fix: the report lives at `api/stats.py`.

**Still open:** "came back next day" counts a browser, not a person; a new device or
cleared storage looks like a new visitor. Browsers with Do Not Track send nothing, so
numbers undercount. No privacy page yet that says this.

## Portfolio tracking (Dec 2026)

**Problem:** no idea who visits ranaparth.in, where they come from, or what they click.

**What could break, and the fix for each:**
- *Opening the API to another site.* Allowing ranaparth.in in CORS would apply to the whole
  API. Fix: the portfolio uses `navigator.sendBeacon`, a plain text post that needs no CORS
  because the answer is never read; the events endpoint reads the body itself.
- *Logged-in lookups for a site with no logins.* Fix: portfolio events (`pf_*`) skip the account lookup.
- *Leaking where people came from.* Fix: only a site name label (linkedin, github, google, direct, other), never the full referrer URL.

## Fit tools inspired by ai-job-search (Dec 2026)

Three ideas borrowed from github.com/ai-job-search-dev/ai-job-search, rebuilt around this app's facts.

**1. What to drop when it can't fit one page.** Auto spacing stops at 9 pt, then gives up.
Now a card under the page ranks bullets by plain rules (off the job's requirements, repeats
another bullet, late in an older entry) and offers one-click removal that keeps the bullet in
the master resume. *Could have broken:* suggesting an entry's only bullet (leaves an empty
entry), so those are never offered. The card's first wording promised one removal would fit;
testing needed four, so it now says to remove until the note goes away.

**2. Echo traps in Tailor.** A tailored line must not copy the posting's phrasing or claim a
posting keyword the facts don't back. Plain-code check (`api/echo_check.py`): 4+ word runs
shared with the posting but not the facts, the posting's voice phrases, unbacked keywords.
One rewrite, then flagged partial, never hidden. *Found on the way:* Tailor read each posting
with the AI twice (analysis, then again to build the resume); it now reuses the first read.

**3. Can hiring software read it?** ATS software reads only PDF text. The PDF is printed
from the page in the browser, so the check reads the page text, not the PDF file: close, not
identical, and the panel says so. On the owner's own resume it found a real issue at once:
the "LinkedIn" link shows a word, not an address. Keyword gaps are shown, never stuffed in.
