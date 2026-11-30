# ConvoShelf redesign · November 30, 2026

The working tree contains the rebuilt static site. Static verification passed. Visual sign-off at the two requested viewport sizes is pending.

## Site and editorial work

- Rebuilt the homepage around the real All AIs panel, with a 12,688-byte lossless WebP crop. The feature cards use detail crops from the original folder, search and export captures. The images use fictional conversations from the supplied product demonstrations.
- Applied the shared design to all 94 content pages. The indigo brand, system typography, spacing, color, type, radius and shadow tokens live in `/assets/css/site.css?v=20261130`. The stylesheet is 15,830 bytes. The header uses a native mobile disclosure. Tables have focusable scroll regions, images have dimensions, and the feature videos keep their mobile and desktop media sources and captions.
- Rebuilt the feature library and its 23 task pages, the main comparison and three head-to-heads, the FAQ, privacy and Pro pages, and the six Why ConvoShelf destinations. Each task page has a practical example or verification step. Each Why page has a workflow for its audience. The comparison table drops an anecdotal competitor failure claim and unsupported storage claims. Prices retain the original source dates.
- Grouped the English and Brazilian Portuguese guide indexes by task. All 53 article-schema pages now have author attribution to Howard, a visible updated date, breadcrumbs, contents, related reading and an install section. The four translated guides retain their Portuguese copy and reciprocal language links.
- Expanded all nine URLs flagged by GSC. Each has a link from home and the English hub, plus links from multiple articles. The selective-deletion guide now distinguishes the native account-wide command from ConvoShelf’s confirmed batch operation. The browser guide distinguishes the 1.4.1 Chrome and Firefox listings from the 1.2.0 Edge listing.
- The 34 short destinations and the substantially overlapping pages are inventoried in [THIN-PAGES.md](THIN-PAGES.md). No pages were removed or given a new noindex directive.
- The companion product generator now owns only its nine pages. Its previous sitemap writer would have replaced the site inventory with a short product-only list. The FAQ, main comparison, homepage and sitemap remain directly editable static files. Shared styling has no runtime dependency on Python or a build service.

## Search decisions

The supplied snapshots do not identify a cause for the ranking decline. November 3–30 page exposure guided revisions to device limits (74 impressions), selective ChatGPT deletion (49), Classic retirement (38), Claude backup (27) and chat memory (25). The nine inspection failures received separate, task-specific additions.

The US keyword files supplied “ChatGPT folders extension” (260 monthly searches, KD 0), “export ChatGPT conversation” (480, KD 8), “ChatGPT data export” (210, KD 2), “ChatGPT keyboard shortcuts” (70, KD 5) and “ChatGPT account deactivated” (70, KD 0). The November 30 ConvoShelf ranked export had no keyword rows. [SEO-DATA-USED.md](SEO-DATA-USED.md) records individual targets, dates, metrics, relevant query counts and changes across all 94 content pages.

## Verification

| Check | Result |
|---|---|
| Original HTML files | All 96 present, including both unchanged Google verification documents |
| Original sitemap URLs | All 91 present, including llms.txt. Changed destinations carry November 30 lastmod dates |
| Local static response mapping | Python’s static HTTP handler returned 200 for all 97 distinct HTML and sitemap request paths, exercised in memory |
| Links, fragments, responsive sources and images | 4,197 local references checked, zero missing targets. Original element IDs preserved |
| Reachability | Every content page within two clicks of home. The two machine-verification documents were excluded from navigation |
| JSON-LD | All 210 blocks parse. Home and FAQ-page answers match their visible questions exactly |
| Author and language metadata | 53 Article records match visible authorship and modification dates. Original canonicals and reciprocal hreflang links preserved |
| Store and payment destinations | Original 24 literal store/checkout href spellings preserved, including campaigns and other publishers’ store links. The Pro checkout is assembled on click. Its complete functional script matches the baseline byte-for-byte |
| Analytics and feedback | Original GoatCounter script bytes and click attributes preserved on all 94 previously tracked pages. The existing Pro and uninstall scripts also match the baseline |
| Accessibility and assets | One H1 per content page, skip links and landmarks, named images or empty alt for decorative images, explicit dimensions, visible focus and reduced-motion rules. Primary white-on-indigo text contrast is 6.29:1. All nine new WebPs decode |
| Static generation | Two consecutive builds produced identical HTML and sitemap bytes. A fresh guide and an explicit guide refresh were also checked for duplicate shell elements and repeatability |
| Browser captures | Blocked before render. No viewport PNGs or browser-measured layout, tap-target, accessibility or Core Web Vitals results are available |

The socket policy rejects both loopback TCP and Unix socket binding. The installed Google Chrome and Chromium headless shell also abort during startup on a denied socket operation. [The capture script](shots/render.py) serves the clone locally, requests the home, folders feature, comparison and device-limit guide at 390×844 and 1280×800, and checks each resulting PNG’s dimensions. The supplied product images were inspected directly. They are separate from the pending page renders.

## Local files and commits

The inventory starts at `325f3a2bb4e8dcc2cadf76f20537c82848824ee7`. [baseline.json](baseline.json) and [after.json](after.json) list paths and sitemap URLs. Run `python3 .astra/verify.py` to repeat the offline checks. The audit does not open the IndexNow key. No checkout, form submission, publication, push or deployment was performed.

The clone’s original `.git` is mounted read-only. The small local commits were made in a temporary writable repository inside this directory and exported as [convoshelf-redesign.bundle](convoshelf-redesign.bundle). The bundle contains the branch `astra-redesign-20261130` and requires the baseline commit. The working-tree changes are present separately for inspection. The original untracked owner brief remains outside the commit series.

For a new hand-authored guide, run `python3 tools/site_layout.py path/to/index.html --updated YYYY-MM-DD` after setting its metadata and body. For a copy of an already styled guide, update its metadata and use `--refresh-guide` to rebuild its byline, contents, breadcrumbs and article schema. Regenerate the companion products with `python3 tools/products.py`.
