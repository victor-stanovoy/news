#!/usr/bin/env python3
"""
Static news site generator. Python 3.9+, standard library only.

    python build.py            # builds the site into ./_site
    python -m http.server -d _site 8000   # preview at http://localhost:8000

Drop article CSV files into ./articles/ (any file name, any number of rows).
See README.md for the column format.
"""
import copy
from urllib.parse import urlsplit
import csv
import hashlib
import html
import json
import urllib.parse
import urllib.request
from html.parser import HTMLParser
import os
import time
import unicodedata
import urllib.error
import urllib.request
import re
import shutil
import sys
from datetime import datetime, timezone, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import feed  # noqa: E402  (the Discover feed curator)

ROOT = Path(__file__).resolve().parent
ARTICLES_DIR = ROOT / "articles"
ASSETS_DIR = ROOT / "assets"
OUT = ROOT / "_site"

csv.field_size_limit(10 ** 9)


def asset_ver(name):
    """Short content hash, appended to asset links so browsers never use a stale cached copy."""
    p = ASSETS_DIR / name
    return hashlib.md5(p.read_bytes()).hexdigest()[:8] if p.exists() else "0"

LANG_NAMES = {"en": "English", "de": "Deutsch", "fr": "Français", "es": "Español", "it": "Italiano",
              "pt": "Português", "ru": "Русский", "zh": "中文", "ja": "日本語", "ko": "한국어",
              "ar": "العربية", "tr": "Türkçe", "pl": "Polski", "nl": "Nederlands", "uk": "Українська",
              "hi": "हिन्दी", "he": "עברית", "fa": "فارسی", "ur": "اردو"}
RTL_LANGS = {"ar", "he", "fa", "ur"}
UI_LANGS = ("en", "ar", "zh", "fr", "ru", "es", "de")
THEMES = ("auto", "light", "dark", "sepia", "midnight", "contrast", "forest")
SPARK_PATH = "M12 0C13 7 17 11 24 12C17 13 13 17 12 24C11 17 7 13 0 12C7 11 11 7 12 0Z"

COMMUNITY_TERMS = "2026-12"   # version of the community rules; stored with each member's consent
COMMUNITY_PROMO_DEFAULT = {"enabled": False, "where": ["home", "article"], "style": "night", "phone": True, "badge": "New",
    "headline": "Your story deserves more than a comment section.",
    "text": "Write posts, share 24-hour stories, follow writers you like and join the conversation. The best posts are published right here on the main website.",
    "button": "Open the community app"}
DEFAULT_CONFIG = {
    "research": {"enabled": True, "email": ""},   # SparkSearch (research papers on the search page). email is optional: the free databases like polite apps to give a contact address
    "site_name": "SparkNews™",
    "logo_left": "Spark",           # logo is drawn as  <spark icon> Spark News ™
    "logo_right": "News",
    "tagline": "Inspire Greatness",
    "language": "en",
    "base_url": "",                 # e.g. https://victor-stanovoy.github.io/news  (used for social tags)
    "breaking_max_age_days": 7,     # breaking banner hides after this many days (0 = never hide)
    "most_read_count": 5,
    "quick_name": "Sparks",
    "feed": {"enabled": True},   # "Discover": the full-screen feed of facts, quotes and reading tips (supabase/feed.sql adds likes and comments)
    # editable pages (Settings in the editor)
    "about_page": {"lead": "", "body": "", "image": ""},
    "official_languages": [],          # [{"name": "English", "native": "English"}]: the languages the organisation officially works in
    "school_access": {"enabled": False, "domains": [], "prefixes": []},   # who may open "School only" articles and the school archive (a code is emailed to the address)
    "eggs": {"enabled": True, "humans": {"intro": "We are a small newsroom with a large teapot.", "thanks": ["Everyone who read the terms and conditions.", "The pigeon, who denies everything.", "Whoever keeps refilling the good tea."],
                                          "team": [{"name": "The Teapot", "role": "Chief Executive Beverage Officer", "fun": "Has refused coffee since 1998."},
                                                   {"name": "The Pigeon", "role": "Head of Denials", "fun": "Denies everything, on principle and on the record."}]},
             "headlines": [], "words": []},   # easter eggs; the team list and your own secret words are edited in Settings > Easter eggs
    "community_promo": COMMUNITY_PROMO_DEFAULT,
    "ads": {"enabled": False, "items": [], "units": [], "auto": {"unit": "", "after": 3}},   # advertising banners (image, GIF/video, text, Google AdSense); off by default (editor, Settings > Advertising)
    "site_i18n": {},                   # {"English text": [ar, zh, fr, ru, es, de]}: texts translated from Settings > Translate everything
    "portfolio": {"enabled": False, "title": "", "tagline": "", "intro": "", "stats": [], "highlights": [], "milestones": [], "cta_text": "", "cta_link": ""},
    # Impressum (legal notice, required for Austrian/German websites). Fill in site.json; empty lines are left out.
    "impressum": {"owner": "", "legal_form": "", "address": "", "email": "", "phone": "", "uid": "", "register": "",
                  "responsible": "", "purpose": "Independent news, analysis and features", "supervisory": "", "extra": ""},
    "home_category_sections": 6,    # how many category blocks on the homepage
    "nav_max": 8,                   # sections shown in the menu; the rest go under "More"
    "nav_order": [],                # optional: categories listed first in the menu
    "footer_text": "",
    "newsletter": {"enabled": False,            # subscribe box in the footer and the /newsletter/ page (set up in the editor first)
                   "title": "Get the newsletter", "blurb": "The best of our reporting in your inbox. Free, and you can leave at any time."},
    "seo": {
        "indexing": True,           # False = ask search engines to stay away from the whole site (robots.txt + noindex)
        "twitter_site": "",         # your X/Twitter handle, e.g. @sparknews
        "default_description": "SparkNews is an independent media organisation: original journalism on science, technology, society and culture, and a partner that helps schools run their own student media.",  # shown in search results when a page has no summary
        "home_title": "SparkNews™ | Independent Journalism. Real Opportunities.",   # the home page's title in search results
        "about": "SparkNews is an independent media organisation built around curiosity, creativity and the power of journalism. Our mission is to make journalism more accessible, encourage independent thinking and give new voices the opportunity to be heard. We publish articles on science, technology, society and culture, and partner with schools to establish and power their own student media platforms: writing, interviews, radio, television and digital publishing.",
        "same_as": [],              # your profiles (X, Instagram, YouTube, LinkedIn...): full https:// addresses, helps Google link them to you
        "google_verification": "",  # the code from Google Search Console ("HTML tag" method)
        "bing_verification": "",    # the code from Bing Webmaster Tools
        "title_suffix": "",         # text after every page title, e.g. " | SparkNews" (empty = site name)
        "default_image": "",        # picture used in social shares when an article has none (full https:// address)
        "news_sitemap": True,       # also write news-sitemap.xml for Google News (articles of the last 2 days)
        "block_ai_crawlers": False, # ask AI training crawlers (GPTBot, CCBot, ...) not to read the site
        "keywords": "",             # site-wide keywords, comma separated (meta keywords + structured data on every page)
        "logo": "",                 # publisher logo for search results, full https:// address (empty = assets/logo.png)
        "same_as": [],              # your official profiles (Instagram, LinkedIn, X ...), one https:// address each
        "locale": "",               # e.g. en_GB or de_AT, used for og:locale (empty = from the site language)
    },
    "privacy": {
        "hide_authors": False,      # leave out the names of authors and editors on every published page, feed and data file
        "redact": [],               # names to wipe from article text, titles and data too (a sign-off, a photo credit); used while names are hidden
        "byline": "",               # what to print instead of a name (empty = the site name)
        "lockdown": False,          # GDPR lockdown: no visitor data is collected or sent anywhere (see the Privacy page)
        "contact": "",              # email shown on the Privacy page for questions about personal data
    },
    "partners": [],                 # white-label embeds: [{"slug","name","url","main":"redirect|hide","accent"}] (set up in the editor, Settings)
    "editorial": {"min_words": 0, "show_wordcount": False, "admin_override": True},   # minimum article length (enforced in the editor) and word count on articles
    "announcements": [],            # notices for visitors: bar or pop-up, with start and end (editor, Announcements)
    "custom_pages": [],             # administrator-created standalone pages
    "doodles": [],                   # scheduled editorial Doodles and designed banners
    "maintenance": {"enabled": False, "title": "", "message": "", "eta": "", "salt": "", "hash": "", "iter": 150000},   # "be right back" page with a password bypass
    "ui_language": "auto",          # language of the buttons and labels: auto = the visitor's browser language, or ar, zh, en, fr, ru, es, de; "off" = no translation
    "theme": "auto",                # first look for new visitors: auto (their device), light, dark, sepia, midnight, contrast, forest
    "seasonal_theme": {"enabled": False, "theme": "off", "start": "", "end": ""},  # admin-selected, date-limited festive theme
    "listen": {"enabled": True, "position": "left"},     # the read-aloud button on articles: on/off and which side (left | right)
    "security": {"geo_mode": "off", "geo_countries": []},   # who may open the site by country: off | only (these) | except (these). A soft lock, see README
    "polls": {"enabled": True},     # visitor polls: card or full-screen banner (set up in the editor first, needs supabase/polls.sql)
    "live": {"enabled": True, "banner": False},      # "Live" page for live radio and TV (needs the database and supabase/live.sql); banner = "We are live" bar on every page while something is on air
    "supabase": {"url": "", "anon_key": ""},   # the editor and database; both values are safe to publish
    "ticker": {
        "enabled": True,            # scrolling headline bar under the menu
        "label": "LATEST",          # text on the coloured tag at the left
        "count": 10,                # how many of the newest articles to show
        "speed": 60,                # scroll speed in pixels per second
        "custom": [],               # your own headlines instead of the newest articles:
                                    #   ["Plain text", {"text": "With link", "url": "a/some-article.html"}]
        "tab": {
            "enabled": True,        # turn the browser tab title into a ticker when the visitor leaves the page
            "mode": "scroll",       # "scroll" = text slides along, "headline" = one headline at a time
            "prefix": "\u26a1 ",     # shown before the headlines
            "separator": "  \u25cf  ",
            "window_chars": 34,     # how many characters of the title are visible at once
            "step": 2,              # characters moved per tick
            "interval_ms": 350,     # time between ticks (scroll mode)
            "headline_interval_ms": 3000,   # time per headline (headline mode)
        },
    },
}


# --------------------------------------------------------------------------- helpers
def _riddle_norm(t):
    t = unicodedata.normalize("NFKD", str(t).lower())
    t = "".join(c for c in t if not unicodedata.combining(c))
    t = re.sub(r"^(the|a|an)\s+", "", t.strip())
    return re.sub(r"[^a-z0-9]", "", t)


def write_riddles(path):
    """The ad opt-out riddles. Only salted hashes of the accepted answers are published, never the answers themselves.
    Questions and answers live in data/riddles.json; the same normalising (and hash) is done in assets/ads.js."""
    src = ROOT / "data" / "riddles.json"
    try:
        bank = json.loads(src.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        bank = []
    out = []
    for r in bank:
        if not isinstance(r, dict) or not r.get("q") or not r.get("a"):
            continue
        hs = sorted({hashlib.sha256(("sparknews:" + _riddle_norm(a)).encode()).hexdigest() for a in r["a"] if _riddle_norm(a)})
        if hs:
            out.append({"q": str(r["q"]), "h": hs})
    path.write_text("window.SparkRiddles=" + json.dumps(out, ensure_ascii=False) + ";", encoding="utf-8")


def esc(s):
    return html.escape(s or "", quote=True)


def truthy(v):
    return str(v).strip().lower() in ("true", "1", "yes", "y")


def slugify(s):
    s = re.sub(r"[^\w\s-]", "", (s or "").lower(), flags=re.UNICODE)
    s = re.sub(r"[\s_-]+", "-", s).strip("-")
    return s[:80] or "article"


def parse_dt(v):
    v = (v or "").strip()
    if not v:
        return None
    try:
        d = datetime.fromisoformat(v.replace("Z", "+00:00"))
    except ValueError:
        for fmt in ("%Y-%m-%d %H:%M", "%Y-%m-%d", "%d.%m.%Y", "%d/%m/%Y"):
            try:
                d = datetime.strptime(v, fmt)
                break
            except ValueError:
                d = None
        if d is None:
            return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    return d


def fmt_date(d):
    return f"{d.day} {d.strftime('%B %Y')}" if d else ""


def fmt_datetime(d):
    return f"{d.day} {d.strftime('%B %Y, %H:%M')} UTC" if d else ""


def to_int(v, default=0):
    try:
        return int(float(str(v).strip()))
    except (ValueError, TypeError):
        return default


def json_list(v):
    v = (v or "").strip()
    if not v:
        return []
    try:
        data = json.loads(v)
        return data if isinstance(data, list) else []
    except ValueError:
        return [x.strip() for x in re.split(r"[\n,]", v) if x.strip()]


def strip_tags(h):
    h = re.sub(r"(?is)<(script|style).*?</\1>", " ", h or "")
    h = re.sub(r"(?s)<[^>]+>", " ", h)
    return re.sub(r"\s+", " ", html.unescape(h)).strip()


def md_text(h):
    """Article HTML -> plain Markdown-ish text (headings, lists, paragraphs) for AI assistants."""
    h = re.sub(r"(?is)<(script|style).*?</\1>", " ", h or "")
    h = re.sub(r"(?i)<h([1-6])[^>]*>", lambda m: "\n\n" + "#" * max(2, int(m.group(1))) + " ", h)
    h = re.sub(r"(?i)<li[^>]*>", "\n- ", h)
    h = re.sub(r"(?i)</(p|div|h[1-6]|ul|ol|blockquote|figure|tr)>|<br\s*/?>", "\n\n", h)
    h = html.unescape(re.sub(r"(?s)<[^>]+>", "", h))
    return re.sub(r"\n{3,}", "\n\n", re.sub(r"[ \t]+", " ", h)).strip()


def clean_title(t):
    return (t or "").strip().strip("*").strip()


_OK_TAGS = {"a", "abbr", "b", "blockquote", "br", "caption", "cite", "code", "col", "colgroup", "dd", "del", "details",
            "div", "dl", "dt", "em", "figcaption", "figure", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "i", "iframe", "img",
            "ins", "li", "mark", "ol", "p", "pre", "q", "s", "small", "span", "strike", "strong", "sub", "summary", "sup",
            "table", "tbody", "td", "tfoot", "th", "thead", "tr", "u", "ul"}
_VOID = {"br", "hr", "img", "col"}
_DROP_WITH_CONTENT = {"script", "style", "noscript", "template", "textarea", "object", "embed", "applet", "title", "head"}
_OK_ATTRS = {"*": {"class", "title", "lang", "dir"}, "a": {"href", "target", "rel"},
             "img": {"src", "alt", "width", "height"}, "td": {"colspan", "rowspan", "align"}, "th": {"colspan", "rowspan", "align"},
             "ol": {"start", "type"}, "div": {"data-unit"}, "iframe": {"src", "width", "height", "allowfullscreen", "title"}, "details": {"open"}}
_OK_CSS = {"color", "background-color", "text-align", "font-weight", "font-style", "text-decoration"}
_VIDEO_HOSTS = {"www.youtube.com", "www.youtube-nocookie.com", "player.vimeo.com"}


def _safe_url(u, kind):
    """Return the URL if it is harmless, else None. Control characters are removed first so that
    tricks like 'java\tscript:' cannot sneak through."""
    u = html.unescape(u or "").strip()
    flat = re.sub(r"[\x00-\x20\x7f]+", "", u).lower()
    if not flat:
        return None
    if flat.startswith("#"):
        return u
    if flat.startswith("//"):
        flat = "https:" + flat
    m = re.match(r"^([a-z][a-z0-9+.-]*):", flat)
    if not m:
        return u                                    # relative link
    scheme = m.group(1)
    if kind == "href" and scheme in ("http", "https", "mailto", "tel"):
        return u
    if kind == "img" and (scheme in ("http", "https") or re.match(r"^data:image/(png|jpe?g|gif|webp);base64,", flat)):
        return u
    if kind == "frame" and scheme == "https":
        host = (urllib.parse.urlsplit(flat).hostname or "")
        return u if host in _VIDEO_HOSTS else None
    return None


def _safe_css(v):
    out = []
    for decl in (v or "").split(";"):
        if ":" not in decl:
            continue
        k, val = decl.split(":", 1)
        k, val = k.strip().lower(), val.strip()
        if k in _OK_CSS and re.match(r"^[#\w\s%.,()-]+$", val) and "url(" not in val.lower() and "expression" not in val.lower():
            out.append(f"{k}:{val}")
    return ";".join(out)


class _Cleaner(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.out, self.stack, self.skip = [], [], 0

    def handle_starttag(self, tag, attrs):
        if tag in _DROP_WITH_CONTENT:
            self.skip += 1
            return
        if self.skip or tag not in _OK_TAGS:
            return
        keep = []
        allowed = _OK_ATTRS["*"] | _OK_ATTRS.get(tag, set())
        for k, v in attrs:
            k = (k or "").lower()
            v = v if v is not None else ""
            if k == "style":
                v = _safe_css(v)
                if v:
                    keep.append(("style", v))
                continue
            if k not in allowed:
                continue
            if k == "data-unit" and not re.fullmatch(r"[a-z0-9]{1,16}", v or ""):
                continue
            if tag == "a" and k == "href":
                v = _safe_url(v, "href")
            elif tag == "img" and k == "src":
                v = _safe_url(v, "img")
            elif tag == "iframe" and k == "src":
                v = _safe_url(v, "frame")
            if v is None:
                if tag in ("img", "iframe") and k == "src":
                    return                          # no safe source: drop the whole element
                continue
            keep.append((k, v))
        if tag == "iframe" and not any(k == "src" for k, _ in keep):
            return
        if tag == "a":
            keep = [(k, v) for k, v in keep if k not in ("rel", "target")]
            if any(k == "href" for k, _ in keep) and not any(v.startswith("#") for k, v in keep if k == "href"):
                keep += [("target", "_blank"), ("rel", "noopener noreferrer")]
        attr = "".join(f' {k}="{html.escape(v, quote=True)}"' if v != "" or k not in ("allowfullscreen", "open") else f" {k}" for k, v in keep)
        self.out.append(f"<{tag}{attr}>")
        if tag not in _VOID:
            self.stack.append(tag)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in _VOID and tag in self.stack and tag in _OK_TAGS and not self.skip:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        if tag in _DROP_WITH_CONTENT:
            self.skip = max(0, self.skip - 1)
            return
        if self.skip or tag not in _OK_TAGS or tag in _VOID or tag not in self.stack:
            return
        while self.stack:
            t = self.stack.pop()
            self.out.append(f"</{t}>")
            if t == tag:
                break

    def handle_data(self, d):
        if not self.skip:
            self.out.append(html.escape(d, quote=False))

    def handle_entityref(self, n):
        if not self.skip:
            self.out.append(f"&{n};")

    def handle_charref(self, n):
        if not self.skip:
            self.out.append(f"&#{n};")

    def result(self):
        while self.stack:
            self.out.append(f"</{self.stack.pop()}>")
        return "".join(self.out)


def sanitize(h):
    """Keep ordinary article markup, remove everything that could run code or hijack the page."""
    c = _Cleaner()
    c.feed(h or "")
    c.close()
    return c.result()


def plain_to_html(t):
    paras = [p.strip() for p in re.split(r"\n\s*\n", t.strip()) if p.strip()]
    return "".join(f"<p>{esc(p).replace(chr(10), '<br>')}</p>" for p in paras)


def linkify(escaped):
    return re.sub(r"(https?://[^\s<]+)", r'<a href="\1" rel="noopener" target="_blank">\1</a>', escaped)


def cat_hue(name):
    return int(hashlib.md5(name.encode()).hexdigest()[:4], 16) % 360


# Full-screen shell for HTML (interactive) articles: the page fills the browser window, with one slim bar to get back.
FS_CSS = ('<style>.top,.navbar,.ticker,.foot,.nlbox,.breaking{display:none!important}'
          'html,body{height:100%;margin:0}main#main{padding:0;margin:0;max-width:none}'
          '.fsx{position:fixed;inset:0;display:flex;flex-direction:column;background:#000;z-index:50}'
          '.fsbar{flex:none;display:flex;align-items:center;gap:12px;padding:8px 14px;background:#110c4a;color:#fff;font:600 14px/1.2 system-ui,sans-serif}'
          '.fsbar a{color:#fff;text-decoration:none;white-space:nowrap}'
          '.fsbar .t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:.85;font-weight:500}'
          '.fsx iframe{flex:1;width:100%;border:0;background:#fff}</style>')


# --------------------------------------------------------------------------- loading
class Article:
    pass


def clean_db_url(u):
    """Accept the project address however it was copied: with or without a trailing slash or /rest/v1."""
    u = (u or "").strip().rstrip("/")
    u = re.sub(r"/(rest|auth|storage)/v1$", "", u, flags=re.I)
    return u.rstrip("/")


def db_settings(cfg):
    sbc = cfg.get("supabase") or {}
    url = clean_db_url(os.environ.get("SUPABASE_URL") or sbc.get("url"))
    key = (os.environ.get("SUPABASE_ANON_KEY") or sbc.get("anon_key") or "").strip()
    return url, key


def db_get(url, key, path, method="GET", body=None, extra=None, optional=False):
    """One request to the Supabase REST API, with a few retries. Any failure stops the build on purpose:
    the previous version of the website then stays online instead of being replaced by one with articles missing."""
    headers = {"apikey": key, "Accept": "application/json"}
    if key.startswith("eyJ"):                       # classic keys are JWTs; newer "sb_..." keys go in apikey only
        headers["Authorization"] = f"Bearer {key}"
    if body is not None:
        headers["Content-Type"] = "application/json"
    headers.update(extra or {})
    last = None
    for attempt in range(4):
        try:
            req = urllib.request.Request(url + path, method=method, headers=headers,
                                         data=None if body is None else json.dumps(body).encode())
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read().decode("utf-8") or "null")
        except urllib.error.HTTPError as e:
            last = f"HTTP {e.code}: {e.read().decode('utf-8', 'replace')[:300]}"
            if e.code < 500 and e.code != 429:
                break
        except (urllib.error.URLError, TimeoutError, ValueError) as e:
            last = str(e)
        time.sleep(2 * (attempt + 1))
    if optional and any(x in str(last) for x in ("PGRST205", "42P01", "HTTP 404", "42703", "does not exist")):
        return None                                  # an optional table that has not been created yet
    hint = ""
    if "404" in str(last):
        hint = ("\nHint: HTTP 404 usually means the address in site.json is wrong (it should look like https://abcdxyz.supabase.co) "
                "or the tables are missing (run supabase/schema.sql in the Supabase SQL Editor).")
    elif "42501" in str(last) or "permission denied" in str(last):
        hint = ("\nHint: the database refused access. Run the latest supabase/schema.sql again in the Supabase SQL Editor "
                "(it contains the permissions this needs). The key and address are fine.")
    elif "401" in str(last) or "403" in str(last):
        hint = "\nHint: the key in site.json is not accepted. Use the Publishable (anon) key, not the Secret key."
    sys.exit(f"Could not read articles from the database ({path}): {last}{hint}\n"
             f"Build stopped so the live site is not replaced by an incomplete one.")


def fetch_db(cfg):
    """Published articles and the ids of every article in the database. Empty when no database is set up."""
    url, key = db_settings(cfg)
    if not url or not key:
        return [], set()
    rows, start, page = [], 0, 1000
    cols_nolabel = "id,slug,title,subtitle,content,content_type,category,image_url,cover_focus_x,cover_focus_y,additional_images,image_layout,reporter_video_url,status,taken_down,is_breaking,breaking_description,published_at,scheduled_publish_at,is_ai_translated,is_featured,views,is_live_update,live_update_label,live_updates,citations,series_id,series_order,translations,created_at,updated_at"        # never ask for created_by / updated_by: nothing public needs them
    # optional columns: partners.sql adds the first two, seo.sql the next three. Older databases work without them.
    tiers = [cols_nolabel + ",partner_label,partner_mode,seo_title,seo_description,seo_keywords,article_format",
             cols_nolabel + ",partner_label,partner_mode,seo_title,seo_description,seo_keywords",
             cols_nolabel + ",partner_label,partner_mode",
             cols_nolabel]
    cols = tiers[0]
    while True:
        chunk = db_get(url, key, "/rest/v1/articles?select=" + cols + "&order=id", optional=(cols != cols_nolabel),
                       extra={"Range-Unit": "items", "Range": f"{start}-{start + page - 1}"})
        if chunk is None:
            tiers = tiers[1:] if len(tiers) > 1 else tiers
            cols = tiers[0]
            continue
        rows += chunk or []
        if not chunk or len(chunk) < page:
            break
        start += page
    # "School only" articles are hidden from the public key; their headlines come through school_teasers() (no text), see supabase/school.sql
    tz = db_get(url, key, "/rest/v1/rpc/school_teasers", method="POST", body={}, optional=True) or []
    have = {str(r.get("id")) for r in rows}
    for t in tz:
        if isinstance(t, dict) and t.get("title") and str(t.get("id")) not in have:
            t["school_only"] = True
            t["content"] = ""
            rows.append(t)
    ids = db_get(url, key, "/rest/v1/rpc/known_article_ids", method="POST", body={}) or []
    # author names come through article_authors(), which is empty when authors are hidden (supabase/privacy.sql);
    # without privacy.sql installed, fall back to the old open columns
    auth = db_get(url, key, "/rest/v1/rpc/article_authors", method="POST", body={}, optional=True)
    if auth is None:
        got = db_get(url, key, "/rest/v1/articles?select=id,author_name,author_verified&author_name=not.is.null", optional=True) or []
        auth = {str(r["id"]): {"name": r.get("author_name"), "verified": r.get("author_verified")} for r in got}
    for r in rows:
        x = (auth or {}).get(str(r.get("id")))
        if x:
            r["author_name"], r["author_verified"] = x.get("name"), x.get("verified")
    print(f"Database: {len(rows)} live articles ({len(ids)} in total)")
    return rows, set(map(str, ids)) | {str(r.get("id")) for r in rows}


ARCHIVE_PUBLIC = []   # public archive items (archive.sql); empty if not set up


def fetch_archive(cfg):
    url, key = db_settings(cfg)
    if not url or not key:
        return []
    rows = db_get(url, key, "/rest/v1/archive_items?select=id,title,description,url,kind,year,tags,created_at&scope=eq.public&order=year.desc.nullslast,created_at.desc&limit=2000", optional=True) or []
    return [r for r in rows if isinstance(r, dict) and r.get("title")]


# ---------------------------------------------------------------- Policy Book: sections edited in the editor are laid over policy-book/index.html
def fetch_policy(cfg):
    url, key = db_settings(cfg)
    if not url or not key:
        return []
    rows = db_get(url, key, "/rest/v1/policy_sections?select=id,group_id,html,deleted&order=updated_at", optional=True) or []
    return [r for r in rows if isinstance(r, dict) and r.get("id")]


_SEC_TOK = re.compile(r"<section\b|</section\s*>", re.I)


def _sec_end(html, start):
    """Index just after the </section> that closes the <section> opening at `start` (None if unbalanced)."""
    depth = 0
    for m in _SEC_TOK.finditer(html, start):
        depth += 1 if m.group(0)[1] != "/" else -1
        if depth == 0:
            return m.end()
    return None


def _clean_policy_html(h):
    h = re.sub(r"<script\b[\s\S]*?</script\s*>", "", h or "", flags=re.I)
    h = re.sub(r"\son[a-z]+\s*=\s*(\"[^\"]*\"|'[^']*'|[^\s>]+)", "", h, flags=re.I)
    return re.sub(r"(href|src)\s*=\s*([\"'])\s*javascript:[^\"']*\2", r"\1=\2#\2", h, flags=re.I)


def apply_policy(html, rows):
    """Replace, remove or add sections of the policy book from database rows. A broken row is skipped, never breaks the page."""
    for r in rows:
        sid = str(r.get("id") or "")
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,60}", sid):
            continue
        m = re.search(r'<section\b[^>]*\bid="' + re.escape(sid) + r'"', html)
        new = _clean_policy_html(r.get("html"))
        if not r.get("deleted"):
            if not re.match(r"\s*<section\b", new) or len(_SEC_TOK.findall(new)) % 2 or _sec_end(new, new.find("<section")) != len(new.rstrip()):
                print(f"WARNING: policy book section '{sid}' is not valid HTML and was skipped.")
                continue
            new = new.strip()
        if m:
            end = _sec_end(html, m.start())
            if end is None:
                continue
            html = html[:m.start()] + ("" if r.get("deleted") else new) + html[end:]
        elif not r.get("deleted") and r.get("group_id"):
            g = re.search(r'<section\b[^>]*\bid="' + re.escape(str(r["group_id"])) + r'"', html)
            end = _sec_end(html, g.start()) if g else None
            if end:
                close = end - len("</section>")
                html = html[:close] + "\n" + new + "\n" + html[close:]
    return html


BUILD_REV = str(int(time.time()))   # identifies this build: open pages compare it with /rev.json to pick up a newer deploy at once
MAIN_NAME = "SparkNews"   # the name of the main site, shown on partner copies
POLICY_ROWS = []      # edited sections of the policy book (policybook.sql); empty if not set up
SERIES_META = {}      # slug -> {"title", "description"}, from the article_series table (series.sql); empty if not set up


def fetch_series(cfg):
    url, key = db_settings(cfg)
    if not url or not key:
        return {}
    rows = db_get(url, key, "/rest/v1/article_series?select=slug,title,description,position&order=position,created_at", optional=True) or []
    return {r["slug"]: {"title": r.get("title") or r["slug"], "description": r.get("description") or ""} for r in rows if r.get("slug")}


def normalize_db_row(r):
    """Make a database row look like a CSV row, so one code path builds articles from both."""
    out = {}
    for k, v in r.items():
        if v is None:
            out[k] = ""
        elif isinstance(v, bool):
            out[k] = "true" if v else "false"
        elif isinstance(v, (dict, list)):
            out[k] = json.dumps(v, ensure_ascii=False)
        else:
            out[k] = str(v)
    out["created_date"] = out.get("created_at", "")
    out["updated_date"] = out.get("updated_at", "")
    return out


def load_config():
    cfg = dict(DEFAULT_CONFIG)
    p = ROOT / "site.json"
    if p.exists():
        def merge(base, new):
            for k, v in new.items():
                if isinstance(v, dict) and isinstance(base.get(k), dict):
                    merge(base[k], v)
                else:
                    base[k] = v
        cfg = json.loads(json.dumps(cfg))
        merge(cfg, json.loads(p.read_text(encoding="utf-8")))
    return cfg


def _int(v, lo, hi, default):
    try:
        return max(lo, min(hi, int(float(v))))
    except (TypeError, ValueError):
        return default


def _str(v, n, default=""):
    return v.strip()[:n] if isinstance(v, str) else default


def clean_keywords(v, limit=20):
    """Keywords typed as 'a, b, c' (or one per line) -> a short list without duplicates."""
    if isinstance(v, list):
        v = ",".join(x for x in v if isinstance(x, str))
    out, seen = [], set()
    for k in re.split(r"[,\n;]+", v if isinstance(v, str) else ""):
        k = re.sub(r"\s+", " ", k).strip()[:60]
        if k and k.lower() not in seen:
            seen.add(k.lower()); out.append(k)
    return out[:limit]


def _https(v):
    v = v.strip() if isinstance(v, str) else ""
    return v[:400] if re.match(r"^https?://[^\s\"'<>]+$", v) else ""


_OWN_IMG_HOSTS = ("cloudinary.com", "supabase.co", "supabase.in")
_KNOWN_IMG = {"unsplash.com": "Unsplash", "images.unsplash.com": "Unsplash", "pexels.com": "Pexels", "images.pexels.com": "Pexels", "pixabay.com": "Pixabay",
              "cdn.pixabay.com": "Pixabay", "upload.wikimedia.org": "Wikimedia Commons", "commons.wikimedia.org": "Wikimedia Commons",
              "flickr.com": "Flickr", "staticflickr.com": "Flickr", "nasa.gov": "NASA", "images-assets.nasa.gov": "NASA", "wikipedia.org": "Wikipedia",
              "gettyimages.com": "Getty Images", "media.gettyimages.com": "Getty Images", "apnews.com": "AP", "reuters.com": "Reuters"}


def image_credit(url, site_name, base_url=""):
    """Who to credit for a picture, worked out from where it is hosted. Our own storage is credited to the site itself."""
    host = (re.sub(r"^https?://", "", str(url or "").strip(), flags=re.I).split("/")[0].split(":")[0] or "").lower()
    host = host[4:] if host.startswith("www.") else host
    if not host:
        return site_name
    mine = re.sub(r"^https?://(www\.)?", "", base_url or "", flags=re.I).split("/")[0].lower()
    if (mine and host == mine) or any(host == h or host.endswith("." + h) for h in _OWN_IMG_HOSTS):
        return site_name
    for k, v in _KNOWN_IMG.items():
        if host == k or host.endswith("." + k):
            return v
    return host


def split_image_line(entry):
    """'address | caption | credit' (caption and credit optional) -> (address, caption, credit)."""
    p = [x.strip() for x in str(entry).split(" | ")]
    return p[0], (p[1] if len(p) > 1 else ""), (p[2] if len(p) > 2 else "")


def mini_md(text):
    """Plain text from the editor to safe HTML: blank line = new paragraph, '## ' heading, '- ' list, **bold**, [text](https://link)."""
    def inline(t):
        t = esc(t)
        t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
        return re.sub(r"\[([^\]]{1,120})\]\((https?://[^\s)\"'<>]+)\)", r'<a href="\2">\1</a>', t)
    out = []
    for blk in re.split(r"\n\s*\n", (text or "").replace("\r", "").strip()):
        lines = [l for l in blk.split("\n") if l.strip()]
        if not lines:
            continue
        if all(l.lstrip().startswith("- ") for l in lines):
            out.append("<ul>" + "".join(f"<li>{inline(l.lstrip()[2:])}</li>" for l in lines) + "</ul>")
        elif lines[0].startswith("## "):
            out.append(f"<h2>{inline(lines[0][3:])}</h2>")
            if lines[1:]:
                out.append(f"<p>{inline(' '.join(l.strip() for l in lines[1:]))}</p>")
        else:
            out.append(f"<p>{inline(' '.join(l.strip() for l in lines))}</p>")
    return "".join(out)


def clean_partner_site(x):
    """What makes a partner's copy a website of its own (set in the editor, Partner sites). Plain text and https links only."""
    def link(v):
        v = str(v or "").strip()[:400]
        return v if re.match(r"^(https://|mailto:)[^\s\"'<>]+$", v) else ""

    def obj(k):
        return x.get(k) if isinstance(x.get(k), dict) else {}

    def rows(k, n):
        return [r for r in (x.get(k) if isinstance(x.get(k), list) else [])[:n] if isinstance(r, dict)]

    w_, n_, s_ = obj("welcome"), obj("notice"), obj("social")
    pages, seen = [], set()
    for r in rows("pages", 12):
        sl = re.sub(r"[^a-z0-9-]+", "-", str(r.get("slug") or r.get("title") or "").lower()).strip("-")[:40]
        if sl and sl not in seen and _str(r.get("title"), 80):
            seen.add(sl)
            pages.append({"slug": sl, "title": _str(r.get("title"), 80), "body": _str(r.get("body"), 12000)})
    hs = x.get("home_sections")
    return {"tagline": _str(x.get("tagline"), 120), "about": _str(x.get("about"), 6000), "footer": _str(x.get("footer"), 400),
            "contact": link(x.get("contact")), "font": x.get("font") if x.get("font") in ("serif", "rounded", "mono") else "",
            "header": "solid" if x.get("header") == "solid" else "",
            "welcome": {"title": _str(w_.get("title"), 120), "text": _str(w_.get("text"), 600), "image": link(w_.get("image")),
                        "button": _str(w_.get("button"), 40), "link": link(w_.get("link"))},
            "notice": {"text": _str(n_.get("text"), 240), "link": link(n_.get("link"))},
            "menu": [{"label": _str(r.get("label"), 40), "url": link(r.get("url"))} for r in rows("menu", 8) if _str(r.get("label"), 40) and link(r.get("url"))],
            "pages": pages,
            "sections": [_str(v, 80) for v in (x.get("sections") if isinstance(x.get("sections"), list) else [])[:30] if isinstance(v, str) and v.strip()],
            "home_sections": hs if isinstance(hs, int) and 0 <= hs <= 20 else None,
            "social": {k: link(s_.get(k)) for k in ("instagram", "youtube", "tiktok", "website") if link(s_.get(k))},
            "content": "own" if x.get("content") == "own" else "all",
            "powered": x.get("powered") is not False}


def clean_settings(d):
    """Settings saved in the editor, reduced to known keys with safe types. Anything else is ignored."""
    out = {}
    if not isinstance(d, dict):
        return out
    for k, n in (("site_name", 80), ("logo_left", 40), ("logo_right", 40), ("tagline", 200), ("language", 10),
                 ("base_url", 200), ("footer_text", 400)):
        if isinstance(d.get(k), str):
            out[k] = _str(d[k], n)
    for k, lo, hi in (("nav_max", 1, 20), ("home_category_sections", 0, 20), ("most_read_count", 1, 20), ("breaking_max_age_days", 0, 365)):
        if k in d:
            out[k] = _int(d[k], lo, hi, DEFAULT_CONFIG[k])
    if isinstance(d.get("about_page"), dict):
        ap = d["about_page"]
        out["about_page"] = {"lead": _str(ap.get("lead"), 300), "body": _str(ap.get("body"), 12000), "image": _https(ap.get("image"))}
    if isinstance(d.get("official_languages"), list):
        out["official_languages"] = [{"name": _str(x.get("name"), 40), "native": _str(x.get("native"), 40)}
                                     for x in d["official_languages"][:40] if isinstance(x, dict) and _str(x.get("name"), 40)]
    if isinstance(d.get("eggs"), dict):
        e = d["eggs"]; hm = e.get("humans") if isinstance(e.get("humans"), dict) else {}
        team = [{"name": _str(x.get("name") or "", 60), "role": _str(x.get("role") or "", 80), "fun": _str(x.get("fun") or "", 200)}
                for x in (hm.get("team") if isinstance(hm.get("team"), list) else [])[:40] if isinstance(x, dict) and (x.get("name") or "").strip()]
        thanks = [_str(x, 160) for x in (hm.get("thanks") if isinstance(hm.get("thanks"), list) else [])[:40] if isinstance(x, str) and x.strip()]
        words = []
        for x in (e.get("words") if isinstance(e.get("words"), list) else [])[:40]:
            if not isinstance(x, dict): continue
            w = re.sub(r"[^a-z0-9]", "", str(x.get("word") or "").lower())[:16]; rp = _str(x.get("reply") or "", 220); lk = _str(x.get("link") or "", 200)
            if len(w) >= 3 and rp: words.append({"word": w, "reply": rp, "link": lk if re.fullmatch(r"(https://[^\s\"'<>]+|[a-z0-9][a-z0-9/_-]*/?)", lk) else ""})
        out["eggs"] = {"enabled": e.get("enabled") is not False, "humans": {"intro": _str(hm.get("intro") or "", 300), "team": team, "thanks": thanks},
                       "headlines": [_str(x, 140) for x in (e.get("headlines") if isinstance(e.get("headlines"), list) else [])[:80] if isinstance(x, str) and x.strip()], "words": words}
    if isinstance(d.get("community_promo"), dict):
        c = d["community_promo"]; o = {}
        if "enabled" in c: o["enabled"] = bool(c["enabled"])
        if isinstance(c.get("where"), list): o["where"] = [w for w in ("home", "article", "section") if w in c["where"]]
        if c.get("style") in ("night", "spark", "paper"): o["style"] = c["style"]
        if "phone" in c: o["phone"] = bool(c["phone"])
        for k, n in (("badge", 24), ("headline", 90), ("text", 260), ("button", 40)):
            if isinstance(c.get(k), str): o[k] = _str(c[k], n)
        out["community_promo"] = o
    if isinstance(d.get("ads"), dict):
        items = []
        for x in (d["ads"].get("items") if isinstance(d["ads"].get("items"), list) else [])[:30]:
            if not isinstance(x, dict): continue
            kind = x.get("kind") if x.get("kind") in ("image", "media", "text", "adsense") else "image"
            sites = [str(v) for v in (x.get("sites") if isinstance(x.get("sites"), list) else ["main"]) if isinstance(v, str) and re.fullmatch(r"main|all|[a-z0-9][a-z0-9-]{0,40}", v)][:40] or ["main"]
            it = {"id": re.sub(r"[^a-z0-9]", "", str(x.get("id") or "").lower())[:16] or "ad%d" % len(items), "kind": kind,
                  "name": _str(x.get("name") or "", 60), "where": x.get("where") if x.get("where") in ("top", "home", "article", "strip") else "top",
                  "look": x.get("look") if x.get("look") in ("bold", "plain") else "bold",
                  "label": "Sponsored" if x.get("label") == "Sponsored" else "Advertisement", "enabled": x.get("enabled") is not False,
                  "size": x.get("size") if x.get("size") in ("wide", "box", "slim") else "wide", "sites": sites}
            lk = _str(x.get("link") or "", 400)
            it["link"] = lk if re.match(r"https?://[^\s\"'<>]+$", lk) else ""
            for k in ("image", "poster"):
                v = _str(x.get(k) or "", 500)
                it[k] = v if re.match(r"https://[^\s\"'<>]+$", v) else ""
            it["alt"] = _str(x.get("alt") or "", 140)
            it["headline"] = _str(x.get("headline") or "", 90); it["text"] = _str(x.get("text") or "", 220); it["cta"] = _str(x.get("cta") or "", 30)
            cl = str(x.get("client") or "").strip(); sl = str(x.get("slot") or "").strip()
            it["client"] = cl if re.fullmatch(r"ca-pub-\d{8,20}", cl) else ""; it["slot"] = sl if re.fullmatch(r"\d{5,20}", sl) else ""
            for k in ("start", "end"):
                v = x.get(k)
                if isinstance(v, str) and re.match(r"\d{4}-\d\d-\d\dT", v): it[k] = v[:30]
            if kind in ("image", "media") and not it["image"]: continue
            if kind == "text" and not it["headline"]: continue
            if kind == "adsense" and not (it["client"] and it["slot"]): continue
            items.append(it)
        units = []
        for x in (d["ads"].get("units") if isinstance(d["ads"].get("units"), list) else [])[:20]:
            if not isinstance(x, dict): continue
            cl = str(x.get("client") or "").strip(); sl = str(x.get("slot") or "").strip()
            if not re.fullmatch(r"\d{5,20}", sl): continue
            units.append({"id": re.sub(r"[^a-z0-9]", "", str(x.get("id") or "").lower())[:16] or "u%d" % len(units),
                          "name": _str(x.get("name") or "", 60), "slot": sl, "client": cl if re.fullmatch(r"ca-pub-\d{8,20}", cl) else "",
                          "format": x.get("format") if x.get("format") in ("inarticle", "auto", "horizontal", "rectangle") else "inarticle"})
        au = d["ads"].get("auto") if isinstance(d["ads"].get("auto"), dict) else {}
        try: after = max(1, min(30, int(au.get("after") or 3)))
        except (TypeError, ValueError): after = 3
        out["ads"] = {"enabled": bool(d["ads"].get("enabled")), "items": items, "units": units,
                      "client": d["ads"].get("client") if re.fullmatch(r"ca-pub-\d{8,20}", str(d["ads"].get("client") or "")) else "",
                      "auto": {"unit": re.sub(r"[^a-z0-9]", "", str(au.get("unit") or "").lower())[:16], "after": after}}
    if isinstance(d.get("school_access"), dict):
        sa = d["school_access"]
        doms = [x.strip().lower().lstrip("@") for x in (sa.get("domains") or []) if isinstance(x, str)]
        pres = [x.strip().lower() for x in (sa.get("prefixes") or []) if isinstance(x, str)]
        out["school_access"] = {"enabled": bool(sa.get("enabled")),
                                "domains": [x for x in doms if re.fullmatch(r"[a-z0-9][a-z0-9.-]*\.[a-z]{2,}", x)][:20],
                                "prefixes": [x for x in pres if re.fullmatch(r"[a-z0-9._-]{1,30}", x)][:20]}
    if isinstance(d.get("site_i18n"), dict):
        t = {}
        for k, v in list(d["site_i18n"].items())[:600]:
            if isinstance(k, str) and 1 < len(k) <= 300 and isinstance(v, list):
                row = [_str(x, 600) if isinstance(x, str) else "" for x in (v + [""] * 6)[:6]]
                if any(row):
                    t[k.strip()] = row
        out["site_i18n"] = t
    if isinstance(d.get("portfolio"), dict):
        pf = d["portfolio"]
        out["portfolio"] = {
            "enabled": bool(pf.get("enabled")), "title": _str(pf.get("title"), 100), "tagline": _str(pf.get("tagline"), 200), "intro": _str(pf.get("intro"), 4000),
            "stats": [{"source": x.get("source") if x.get("source") in ("fixed", "articles", "sections", "series", "languages", "archive") else "fixed",
                       "value": _int(x.get("value"), 0, 10**9, 0), "prefix": _str(x.get("prefix"), 6), "suffix": _str(x.get("suffix"), 8), "label": _str(x.get("label"), 60)}
                      for x in (pf.get("stats") or [])[:8] if isinstance(x, dict) and _str(x.get("label"), 60)],
            "highlights": [{"title": _str(x.get("title"), 100), "text": _str(x.get("text"), 400), "image": _https(x.get("image")), "link": _https(x.get("link"))}
                           for x in (pf.get("highlights") or [])[:12] if isinstance(x, dict) and _str(x.get("title"), 100)],
            "milestones": [{"year": _str(x.get("year"), 12), "text": _str(x.get("text"), 240)}
                           for x in (pf.get("milestones") or [])[:16] if isinstance(x, dict) and _str(x.get("text"), 240)],
            "cta_text": _str(pf.get("cta_text"), 40), "cta_link": _https(pf.get("cta_link")) or (_str(pf.get("cta_link"), 80) if _str(pf.get("cta_link"), 80).startswith("/") else "")}
    if isinstance(d.get("nav_order"), list):
        out["nav_order"] = [_str(x, 80) for x in d["nav_order"][:40] if isinstance(x, str) and x.strip()]
    if isinstance(d.get("newsletter"), dict):
        nl = d["newsletter"]; o = {}
        if "enabled" in nl: o["enabled"] = bool(nl["enabled"])
        if isinstance(nl.get("title"), str) and nl["title"].strip(): o["title"] = _str(nl["title"], 80)
        if isinstance(nl.get("blurb"), str): o["blurb"] = _str(nl["blurb"], 240)
        out["newsletter"] = o
    if isinstance(d.get("seo"), dict):
        s = d["seo"]; o = {}
        for k in ("indexing", "block_ai_crawlers"):
            if k in s: o[k] = bool(s[k])
        if "news_sitemap" in s: o["news_sitemap"] = bool(s["news_sitemap"])
        for k, n in (("title_suffix", 60), ("default_image", 300), ("twitter_site", 40), ("default_description", 200), ("home_title", 90), ("about", 700), ("google_verification", 120), ("bing_verification", 120)):
            if isinstance(s.get(k), str): o[k] = _str(s[k], n)
        if isinstance(s.get("keywords"), str):
            o["keywords"] = ", ".join(clean_keywords(s["keywords"], 500))[:15000]
        if isinstance(s.get("logo"), str):
            o["logo"] = s["logo"].strip()[:300] if re.match(r"^https://[^\s\"'<>]+$", s["logo"].strip()) else ""
        if isinstance(s.get("same_as"), list):
            o["same_as"] = [x.strip()[:300] for x in s["same_as"] if isinstance(x, str) and re.match(r"^https://[^\s\"'<>]+$", x.strip())][:12]
        if isinstance(s.get("locale"), str):
            o["locale"] = s["locale"].strip()[:10] if re.match(r"^[a-z]{2}([_-][A-Za-z]{2})?$", s["locale"].strip()) else ""
        out["seo"] = o
    if isinstance(d.get("privacy"), dict):
        s = d["privacy"]; o = {}
        if "lockdown" in s: o["lockdown"] = bool(s["lockdown"])
        if "hide_authors" in s: o["hide_authors"] = bool(s["hide_authors"])
        if isinstance(s.get("byline"), str): o["byline"] = _str(s["byline"], 60)
        if isinstance(s.get("redact"), list): o["redact"] = [_str(x, 80) for x in s["redact"] if isinstance(x, str) and len(x.strip()) >= 3][:200]
        if isinstance(s.get("contact"), str): o["contact"] = _str(s["contact"], 120)
        out["privacy"] = o
    if isinstance(d.get("editorial"), dict):
        s = d["editorial"]; o = {}
        try: o["min_words"] = max(0, min(5000, int(s.get("min_words") or 0)))
        except (TypeError, ValueError): pass
        for k in ("show_wordcount", "admin_override"):
            if k in s: o[k] = bool(s[k])
        out["editorial"] = o
    if isinstance(d.get("maintenance"), dict):
        s = d["maintenance"]; o = {}
        if "enabled" in s: o["enabled"] = bool(s["enabled"])
        for k, n in (("title", 100), ("message", 400), ("eta", 80)):
            if isinstance(s.get(k), str): o[k] = _str(s[k], n)
        if isinstance(s.get("salt"), str) and re.fullmatch(r"[0-9a-f]{32}", s["salt"]): o["salt"] = s["salt"]
        if isinstance(s.get("hash"), str) and re.fullmatch(r"[0-9a-f]{64}", s["hash"]): o["hash"] = s["hash"]
        try: o["iter"] = max(10000, min(1000000, int(s.get("iter") or 150000)))
        except (TypeError, ValueError): pass
        out["maintenance"] = o
    if isinstance(d.get("ui_language"), str):
        v = d["ui_language"].strip().lower()
        out["ui_language"] = v if v in UI_LANGS or v in ("auto", "off") else "auto"
    if isinstance(d.get("theme"), str):
        out["theme"] = d["theme"].strip().lower() if d["theme"].strip().lower() in THEMES else "auto"
    if isinstance(d.get("seasonal_theme"), dict):
        st = d["seasonal_theme"]
        allowed_seasons = {"off", "christmas", "newyear", "lunarnewyear", "ramadan", "easter", "diwali", "hanukkah", "halloween", "pride", "earthday", "spring", "summer", "autumn", "winter", "valentine", "womensday", "stpatricks"}
        season = str(st.get("theme") or "off").strip().lower()
        start = str(st.get("start") or "").strip()
        end = str(st.get("end") or "").strip()
        valid_date = lambda v: bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", v))
        out["seasonal_theme"] = {"enabled": bool(st.get("enabled")), "theme": season if season in allowed_seasons else "off",
                                 "start": start if valid_date(start) else "", "end": end if valid_date(end) else ""}
    if isinstance(d.get("listen"), dict):
        o = d["listen"]
        out["listen"] = {"enabled": o.get("enabled") is not False, "position": o.get("position") if o.get("position") in ("left", "right") else "left"}
    if isinstance(d.get("security"), dict):
        s = d["security"]; o = {}
        o["geo_mode"] = s.get("geo_mode") if s.get("geo_mode") in ("off", "only", "except") else "off"
        cs = s.get("geo_countries"); cs = re.split(r"[\s,;]+", cs) if isinstance(cs, str) else (cs if isinstance(cs, list) else [])
        o["geo_countries"] = sorted({c.strip().upper() for c in cs if isinstance(c, str) and re.fullmatch(r"[A-Za-z]{2}", c.strip())})[:260]
        out["security"] = o
    if isinstance(d.get("announcements"), list):
        al = []
        for x in d["announcements"][:30]:
            if not isinstance(x, dict) or not isinstance(x.get("text"), str) or not x["text"].strip(): continue
            a = {"id": re.sub(r"[^a-z0-9]", "", str(x.get("id") or "").lower())[:16] or "a%d" % len(al),
                 "text": _str(x["text"], 300), "style": x.get("style") if x.get("style") in ("info", "good", "warn", "urgent") else "info",
                 "mode": "popup" if x.get("mode") == "popup" else "bar", "where": "home" if x.get("where") == "home" else "all",
                 "enabled": x.get("enabled") is not False, "dismissible": x.get("dismissible") is not False}
            lk = _str(x.get("link") or "", 300)
            if lk and (re.match(r"https?://", lk, re.I) or re.fullmatch(r"mailto:[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", lk, re.I) or re.fullmatch(r"tel:\+?[0-9(). -]{3,30}", lk, re.I) or re.fullmatch(r"[A-Za-z0-9_./#?=&%~+-]+", lk)): a["link"] = lk; a["link_label"] = _str(x.get("link_label") or "", 40) or "Read more"
            for k in ("start", "end"):
                v = x.get(k)
                if isinstance(v, str) and re.match(r"\d{4}-\d\d-\d\dT", v): a[k] = v[:30]
            al.append(a)
        out["announcements"] = al
    if isinstance(d.get("custom_pages"), list):
        pages, seen_slugs = [], set()
        allowed_tags = {"p","br","h1","h2","h3","h4","ul","ol","li","blockquote","strong","b","em","i","u","s","a","hr","pre","code"}
        def safe_page_html(raw):
            raw = _str(raw, 100000)
            raw = re.sub(r"(?is)<(script|style|iframe|object|embed|form|input|button|textarea|svg|math)\b[^>]*>.*?</\1\s*>", "", raw)
            raw = re.sub(r"(?is)<!--.*?-->", "", raw)
            def tag(m):
                closing, name, attrs = m.group(1), m.group(2).lower(), m.group(3) or ""
                if name not in allowed_tags: return ""
                if closing: return f"</{name}>"
                if name == "a":
                    href = re.search(r"""href\s*=\s*["']([^"']+)["']""", attrs, re.I)
                    url = href.group(1).strip() if href else ""
                    if not (url.startswith("https://") or url.startswith("http://") or url.startswith("/") or url.startswith("#") or re.match(r"^[A-Za-z0-9._/-]+$", url) or re.fullmatch(r"mailto:[^\s<>]+", url, re.I) or re.fullmatch(r"tel:\+?[0-9(). -]{3,30}", url, re.I)): url = ""
                    return f'<a href="{esc(url)}" rel="noopener noreferrer">'
                return "<br>" if name == "br" else f"<{name}>"
            return re.sub(r"<(/?)([a-zA-Z0-9]+)([^>]*)>", tag, raw)
        for x in d["custom_pages"][:100]:
            if not isinstance(x, dict): continue
            slug = re.sub(r"[^a-z0-9-]+", "-", str(x.get("slug") or "").lower()).strip("-")[:70]
            title = _str(x.get("title"), 120)
            if not slug or slug in seen_slugs or not title: continue
            seen_slugs.add(slug)
            row = {"id": _str(x.get("id"), 24) or slug, "slug": slug, "title": title,
                   "summary": _str(x.get("summary"), 300), "content": (safe_page_html(x.get("content") or "") if "safe_page_html" in locals() else esc(_str(x.get("content") or "", 100000)).replace("\\n", "<br>")),
                   "status": "published" if x.get("status") == "published" else "draft"}
            for k in ("start", "end"):
                v = x.get(k)
                if isinstance(v, str) and re.match(r"^\d{4}-\d\d-\d\dT", v): row[k] = v[:30]
            pages.append(row)
        out["custom_pages"] = pages
    if isinstance(d.get("doodles"), list):
        doodles, seen_doodles = [], set()
        for x in d["doodles"][:50]:
            if not isinstance(x, dict): continue
            slug = re.sub(r"[^a-z0-9-]+", "-", str(x.get("slug") or "").lower()).strip("-")[:70]
            title = _str(x.get("title"), 120)
            if not slug or slug in seen_doodles or not title: continue
            seen_doodles.add(slug)
            image = str(x.get("banner_image") or "").strip()[:1000]
            if image and not re.fullmatch(r"https://[^\s<>]+", image, re.I): image = ""
            def hex_colour(value, fallback):
                return value if re.fullmatch(r"#[0-9a-fA-F]{6}", str(value or "")) else fallback
            # Doodle HTML is deliberately kept intact: it is rendered only inside a sandboxed iframe
            # with scripts enabled and same-origin access disabled. It cannot reach the SparkNews DOM or session.
            raw_html = _str(x.get("html") or x.get("content") or "", 100000)
            row = {"id": _str(x.get("id"), 24) or slug, "slug": slug, "title": title,
                   "summary": _str(x.get("summary"), 300), "html": raw_html,
                   "status": "published" if x.get("status") == "published" else "draft",
                   "banner_kicker": _str(x.get("banner_kicker"), 60) or "SPARKNEWS DOODLE",
                   "banner_title": _str(x.get("banner_title"), 120) or title,
                   "banner_text": _str(x.get("banner_text"), 240), "banner_button": _str(x.get("banner_button"), 40) or "Play now",
                   "banner_image": image, "banner_html": _str(x.get("banner_html"), 100000),
                   "banner_bg": hex_colour(x.get("banner_bg"), "#17104a"),
                   "banner_fg": hex_colour(x.get("banner_fg"), "#ffffff")}
            for k in ("start", "end"):
                v = x.get(k)
                if isinstance(v, str) and re.match(r"^\d{4}-\d\d-\d\dT", v): row[k] = v[:30]
            doodles.append(row)
        out["doodles"] = doodles
    if isinstance(d.get("partners"), list):
        ps, seen = [], set()
        for x in d["partners"][:30]:
            if not isinstance(x, dict): continue
            slug = re.sub(r"[^a-z0-9-]+", "-", str(x.get("slug", "")).lower()).strip("-")[:40]
            url = str(x.get("url", "")).strip()[:300]
            if not slug or slug in seen: continue
            if url and not re.match(r"^https?://[^\s]+$", url): url = ""      # empty = the partner is hosted here, on this website
            seen.add(slug)
            acc = str(x.get("accent", "")).strip()
            ps.append({"slug": slug, "name": _str(x.get("name") or slug, 80), "url": url,
                       "main": "hide" if x.get("main") == "hide" else "redirect",
                       "protect": "password" if x.get("protect") == "password" else "",
                       "accent": acc if re.match(r"^#[0-9a-fA-F]{6}$", acc) else "",
                       "logo": str(x.get("logo", "")).strip()[:400] if re.match(r"^https://[^\s\"'<>]+$", str(x.get("logo", "")).strip()) else "",
                       **clean_partner_site(x)})
        out["partners"] = ps
    if isinstance(d.get("polls"), dict) and "enabled" in d["polls"]:
        out["polls"] = {"enabled": bool(d["polls"]["enabled"])}
    if isinstance(d.get("live"), dict) and ("enabled" in d["live"] or "banner" in d["live"]):
        out["live"] = {k: bool(d["live"][k]) for k in ("enabled", "banner") if k in d["live"]}
    t = d.get("ticker")
    if isinstance(t, dict):
        o = {}
        if "enabled" in t: o["enabled"] = bool(t["enabled"])
        if isinstance(t.get("label"), str): o["label"] = _str(t["label"], 30)
        if "count" in t: o["count"] = _int(t["count"], 1, 30, 10)
        if "speed" in t: o["speed"] = _int(t["speed"], 10, 300, 60)
        if isinstance(t.get("custom"), list):
            cust = []
            for it in t["custom"][:30]:
                if isinstance(it, str) and it.strip():
                    cust.append(_str(it, 200))
                elif isinstance(it, dict) and isinstance(it.get("text"), str) and it["text"].strip():
                    cust.append({"text": _str(it["text"], 200), "url": _str(it.get("url"), 300)})
            o["custom"] = cust
        tb = t.get("tab")
        if isinstance(tb, dict):
            q = {}
            if "enabled" in tb: q["enabled"] = bool(tb["enabled"])
            if tb.get("mode") in ("scroll", "headline"): q["mode"] = tb["mode"]
            if isinstance(tb.get("prefix"), str): q["prefix"] = tb["prefix"][:10]
            if isinstance(tb.get("separator"), str): q["separator"] = tb["separator"][:20]
            for k, lo, hi in (("window_chars", 10, 80), ("step", 1, 6), ("interval_ms", 100, 3000), ("headline_interval_ms", 1000, 20000)):
                if k in tb: q[k] = _int(tb[k], lo, hi, DEFAULT_CONFIG["ticker"]["tab"][k])
            o["tab"] = q
        out["ticker"] = o
    return out


def apply_db_settings(cfg):
    """Settings changed in the editor's Settings panel win over site.json (which keeps the database address)."""
    url, key = db_settings(cfg)
    if not url or not key:
        return
    rows = db_get(url, key, "/rest/v1/site_settings?select=data&id=eq.1", optional=True)
    data = clean_settings(rows[0].get("data") if rows else None)
    def merge(base, new):
        for k, v in new.items():
            if isinstance(v, dict) and isinstance(base.get(k), dict):
                merge(base[k], v)
            else:
                base[k] = v
    merge(cfg, data)
    if data:
        print(f"Settings: {len(data)} saved in the editor override site.json")


def load_articles(cfg, now):
    files = sorted(p for p in ARTICLES_DIR.rglob("*.csv") if "images" not in p.relative_to(ARTICLES_DIR).parts)

    def iter_rows(cfg):
        # Database articles first, so they win over a CSV row with the same id.
        db_rows, known_ids = fetch_db(cfg)
        for r in db_rows:
            yield "database", normalize_db_row(r)
        for f in files:
            with open(f, encoding="utf-8-sig", newline="") as fh:
                for row in csv.DictReader(fh):
                    # An article that lives in the database but is currently hidden there (draft,
                    # taken down, scheduled for later) must not come back from an old CSV copy.
                    if (row.get("id") or "").strip() in known_ids:
                        continue
                    yield f.name, row

    arts, skipped = [], {"draft": 0, "taken_down": 0, "scheduled": 0, "no_title": 0}
    seen_ids = set()
    for srcname, row in iter_rows(cfg):
        g = lambda k: (row.get(k) or "").strip()
        title = clean_title(g("title"))
        if not title:
            skipped["no_title"] += 1
            continue
        if truthy(g("taken_down")):
            skipped["taken_down"] += 1
            continue
        status = g("status").lower() or "published"
        sched = parse_dt(g("scheduled_publish_at"))
        if status == "scheduled":
            if not sched or sched > now:
                skipped["scheduled"] += 1
                continue
        elif status != "published":
            skipped["draft"] += 1
            continue
        rid = g("id")
        if rid and rid in seen_ids:
            continue
        seen_ids.add(rid)

        a = Article()
        a.src = srcname
        a.from_db = srcname == "database"
        a.fixed_slug = slugify(g("slug")) if g("slug") else ""
        a.id = rid
        a.title = title
        a.subtitle = g("subtitle")
        a.category = g("category") or "News"
        a.author = g("author_name")
        a.date = parse_dt(g("published_at")) or sched or parse_dt(g("created_date")) or now
        a.updated = parse_dt(g("updated_date"))
        a.image_raw = g("image_url")
        a.fx = min(100, max(0, to_int(g("cover_focus_x"), 50)))
        a.fy = min(100, max(0, to_int(g("cover_focus_y"), 50)))
        a.extra_images = [u for u in json_list(g("additional_images")) if isinstance(u, str) and u.strip()]
        a.layout = g("image_layout") or "grid"
        a.video = g("reporter_video_url")
        a.breaking = truthy(g("is_breaking"))
        a.breaking_text = g("breaking_description") or title
        a.featured = truthy(g("is_featured"))
        a.quick = g("article_format").lower() == "quick"      # a "Spark": a short read, kept off the featured and latest lists
        a.views = to_int(g("views"))
        a.is_live = truthy(g("is_live_update"))
        a.live_label = g("live_update_label") or "LIVE"
        a.live_updates = [u for u in json_list(g("live_updates")) if isinstance(u, dict)]
        a.citations = row.get("citations") or ""
        a.ai_translated = truthy(g("is_ai_translated"))
        a.translations = {}
        try:
            tdata = json.loads(g("translations") or "{}")
        except ValueError:
            tdata = {}
        if isinstance(tdata, dict):
            for lang, v in tdata.items():
                if isinstance(v, dict) and (v.get("content") or v.get("title")):
                    a.translations[lang.lower()] = v
        a.seo_title = g("seo_title")[:70]
        a.seo_description = g("seo_description")[:300]
        a.seo_keywords = clean_keywords(g("seo_keywords"), 60)
        a.label = g("partner_label").lower()
        a.pmode = g("partner_mode").lower()       # redirect | hide | show (empty = the partner's default)
        a.school = truthy(g("school_only"))
        a.series_id = g("series_id")
        a.series_order = to_int(g("series_order"))
        a.verified = truthy(g("author_verified"))
        ctype = g("content_type").lower()
        content = row.get("content") or ""
        a.raw_content = content
        # Full-HTML pages run their own scripts, so for database articles only the admin-controlled
        # content_type may switch that on. A "normal" article is never promoted by what its text looks like.
        a.is_embed = ctype in ("html", "interactive") or (
            not a.from_db and bool(re.match(r"\s*<!doctype|\s*<html", content, re.I)))
        if not a.is_embed and not re.search(r"<\w+[^>]*>", content):
            content = plain_to_html(content)
        a.body_html = "" if a.is_embed else sanitize(content)
        if not a.is_embed:
            # the editor's "Insert ad" block becomes an empty marker here; the ad itself is built per page (it depends on the settings)
            a.body_html = re.sub(r"""<div\b[^>]*class=['"][^'"]*\bsn-ad-editor\b[^'"]*['"][^>]*>.*?</div>""",
                                 lambda m: '<div class="sn-ad-slot"' + (' data-unit="%s"' % u.group(1) if (u := re.search(r'data-unit=["\']([a-z0-9]{1,16})', m.group(0))) else "") + "></div>",
                                 a.body_html, flags=re.I | re.S)
        content = re.sub(r"""<div\b[^>]*class=['"][^'"]*\bsn-ad-editor\b[^'"]*['"][^>]*>.*?</div>""", "", content, flags=re.I | re.S) if not a.is_embed else content
        text = strip_tags(content) if not a.is_embed else strip_tags(re.sub(r"(?is)<head.*?</head>", "", content))
        a.words = len(text.split())
        a.read_min = max(1, round(a.words / 220))
        ex = a.subtitle or text
        a.excerpt = ex if len(ex) <= 170 else ex[:167].rsplit(" ", 1)[0] + "…"
        a.cat_slug = slugify(a.category)
        arts.append(a)

    arts.sort(key=lambda a: a.date, reverse=True)
    # Articles saved by the editor keep their slug forever (links never break when a headline changes).
    taken = {a.fixed_slug for a in arts if a.fixed_slug}
    used = {}
    for a in arts:
        if a.fixed_slug:
            a.slug = a.fixed_slug
            continue
        base = slugify(a.title)
        n = used.get(base, 0)
        while True:
            cand = base if n == 0 else f"{base}-{n + 1}"
            n += 1
            if cand not in taken:
                break
        used[base] = n
        taken.add(cand)
        a.slug = cand
    return arts, skipped


# --------------------------------------------------------------------------- rendering
# ---- share previews (the picture shown when a link is pasted into WhatsApp, Slack, X, Facebook, iMessage...) --------------
# Home and section pages get a collage of their newest stories, other pages a branded card. Needs Pillow (the workflow installs it);
# without it everything simply keeps the default picture.
_FONT_FILES = ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
               "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf", "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf"]
_COVERS = {}
_COVER_DEADLINE = [0.0]       # the whole picture-fetching step gets 75 seconds at most, however slow other sites are


def name_variants(name):
    """All the ways people write a site name: SparkNews, Spark News, sparknews, Spark-News, SparkNews(TM)..."""
    base = re.sub(r"[™®©]", "", name).strip()
    spaced = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", " ", base)
    out = []
    for v in (base, spaced, spaced.replace(" ", "-"), base.lower(), spaced.lower(), base.upper(), spaced.upper(), spaced.title(), base + "™", spaced + "™"):
        if v and v not in out: out.append(v)
    return out


def _fetch_cover(url):
    from PIL import Image
    import io
    if url in _COVERS: return _COVERS[url]
    im = None
    if os.environ.get("SPARK_PREVIEW_OFFLINE") or (_COVER_DEADLINE[0] and time.monotonic() > _COVER_DEADLINE[0]):
        _COVERS[url] = None; return None
    try:
        if url.startswith("data:image"):
            import base64
            im = Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1])))
        else:
            rq = urllib.request.Request(url, headers={"User-Agent": "SparkNewsBuild/1.0 (+preview images)"})
            with urllib.request.urlopen(rq, timeout=6) as r:
                data = r.read(8_000_000)
            im = Image.open(io.BytesIO(data))
        im = im.convert("RGB"); im.thumbnail((1400, 1400))
    except Exception:
        im = None
    _COVERS[url] = im
    return im


def _can_draw(text):
    return all(ord(c) < 0x530 or 0x2000 <= ord(c) <= 0x206F or c in "™€" for c in text)


def make_preview(dest, title, kicker, cover_urls, brand, tagline=""):
    """Write a 1200x630 JPEG. Returns True when written."""
    try:
        from PIL import Image, ImageDraw, ImageFont
    except ImportError:
        return False
    W, H = 1200, 630
    def font(sz):
        for f in _FONT_FILES:
            try: return ImageFont.truetype(f, sz)
            except Exception: pass
        try: return ImageFont.load_default(sz)
        except Exception: return ImageFont.load_default()
    img = Image.new("RGB", (W, H), (17, 12, 74))
    covers = [c for c in (_fetch_cover(u) for u in cover_urls) if c is not None][:4]
    def fit(im, w, h):
        r = max(w / im.width, h / im.height); im = im.resize((max(w, round(im.width * r)), max(h, round(im.height * r))))
        x, y = (im.width - w) // 2, (im.height - h) // 3
        return im.crop((x, max(0, y), x + w, max(0, y) + h))
    if covers:
        n = len(covers)
        cells = {1: [(0, 0, W, H)], 2: [(0, 0, W // 2, H), (W // 2, 0, W // 2, H)],
                 3: [(0, 0, W * 3 // 5, H), (W * 3 // 5, 0, W * 2 // 5, H // 2), (W * 3 // 5, H // 2, W * 2 // 5, H // 2)],
                 4: [(0, 0, W // 2, H // 2), (W // 2, 0, W // 2, H // 2), (0, H // 2, W // 2, H // 2), (W // 2, H // 2, W // 2, H // 2)]}[n]
        for im, (x, y, w, h) in zip(covers, cells):
            img.paste(fit(im, w, h), (x, y))
        d = ImageDraw.Draw(img)
        for (x, y, w, h) in cells[1:]:      # thin gutters between pictures
            d.rectangle((x - 2, y - 2, x + 1, y + h), fill=(17, 12, 74)); d.rectangle((x, y - 2, x + w, y + 1), fill=(17, 12, 74))
    else:
        d = ImageDraw.Draw(img)
        d.rectangle((0, 0, W, H), fill=(17, 12, 74))      # flat brand colour
    shade = Image.new("RGBA", (W, H), (0, 0, 0, 0)); sd = ImageDraw.Draw(shade)
    sd.rectangle((0, H - 330, W, H), fill=(10, 7, 45, 222))     # a flat dark band at the bottom so the text always reads
    img = Image.alpha_composite(img.convert("RGBA"), shade).convert("RGB"); d = ImageDraw.Draw(img)
    d.rectangle((0, 0, 14, H), fill=(254, 44, 85))
    x0 = 56
    if title and _can_draw(title):
        if kicker and _can_draw(kicker):
            d.text((x0, H - 262), kicker.upper(), font=font(26), fill=(255, 120, 150))
        f = font(64); lines, cur = [], ""
        for wd in title.split():
            if d.textlength((cur + " " + wd).strip(), font=f) <= W - 2 * x0: cur = (cur + " " + wd).strip()
            else: lines.append(cur); cur = wd
        lines.append(cur)
        if len(lines) > 2:
            lines = lines[:2]; lines[1] = lines[1].rstrip(" .,;:") + "…"
        y = H - 222
        for ln in lines:
            d.text((x0, y), ln, font=f, fill=(255, 255, 255)); y += 76
    d.text((x0, H - 62), brand, font=font(30), fill=(255, 255, 255))
    if tagline and _can_draw(tagline):
        d.text((x0 + d.textlength(brand, font=font(30)) + 22, H - 58), tagline, font=font(22), fill=(200, 196, 235))
    dest.parent.mkdir(parents=True, exist_ok=True)
    img.save(dest, "JPEG", quality=84, optimize=True, progressive=True)
    return True


def build_previews(site, out):
    """Fill site.previews = {page path: 'og/file.jpg'}."""
    site.previews = {}
    base = site.cfg["base_url"].rstrip("/")
    if not base or site.embed or site.locked():
        return
    try:
        import PIL  # noqa: F401
    except ImportError:
        print("Share previews skipped (Pillow is not installed)")
        return
    from concurrent.futures import ThreadPoolExecutor
    cfg = site.cfg; brand = re.sub(r"™", "", cfg["site_name"]) + "™"
    arts = sorted([a for a in site.arts if not a.is_embed], key=lambda a: a.date, reverse=True)
    def covers_of(items):
        urls = []
        for a in items:
            u = site.img(a.image_raw, "")
            if u and (u.startswith("http") or u.startswith("data:")) and u not in urls: urls.append(u)
            if len(urls) == 4: break
        return urls
    jobs = [("index.html", "og/home.jpg", cfg["tagline"], "Latest stories", covers_of(arts))]
    for sl, c in site.cats.items():
        items = sorted([a for a in c["items"] if not a.is_embed], key=lambda a: a.date, reverse=True)
        jobs.append((f"c/{sl}.html", f"og/c-{sl}.jpg", c["name"], "Latest stories", covers_of(items)))
    wanted = {u for j in jobs for u in j[4]}
    _COVER_DEADLINE[0] = time.monotonic() + 75
    with ThreadPoolExecutor(8) as ex: list(ex.map(_fetch_cover, wanted))
    for path, fn, title, kicker, urls in jobs:
        if make_preview(out / fn, title, kicker, urls, brand, "" if path == "index.html" else cfg["tagline"]):
            site.previews[path] = fn
    if make_preview(out / "og/site.jpg", cfg["tagline"], "", [], brand):
        site.previews["*"] = "og/site.jpg"
    n = 0
    for a in arts:                           # a story with no picture of its own gets a card with its headline
        if not site.img(a.image_raw, "") and n < 400:
            if make_preview(out / f"og/a-{a.slug}.jpg", a.title, a.category, [], brand, cfg["tagline"]):
                site.previews[f"a/{a.slug}.html"] = f"og/a-{a.slug}.jpg"; n += 1
    print(f"Share previews: {len(site.previews)} pictures")


# ---------- translated copies of the fixed pages (About, Privacy), made at build time ----------
# Each paragraph is translated once and remembered in data/translations.json (GitHub keeps that file between builds), so a normal build makes no requests.
# The visitor's browser never contacts a translation service. The English page is always the original.
PAGE_LANGS = ("ar", "zh", "fr", "ru", "es", "de")
_TR = {"data": None, "t0": None, "dead": False}
_TR_FILE = ROOT / "data" / "translations.json"
_TR_LANGCODE = {"zh": "zh-CN"}


def _tr_get(text, lang):
    if _TR["data"] is None:
        try:
            _TR["data"] = json.loads(_TR_FILE.read_text(encoding="utf-8"))
        except Exception:
            _TR["data"] = {}
    key = hashlib.sha1((lang + "\n" + text).encode("utf-8")).hexdigest()[:20]
    if key in _TR["data"]:
        return _TR["data"][key]
    if os.environ.get("SPARK_NO_TRANSLATE") or os.environ.get("SPARK_PREVIEW_OFFLINE"):
        return None
    st = _TR.setdefault("lang", {}).setdefault(lang, {"spent": 0.0, "fails": 0})   # each language has its own time budget and failure count, so the last one (German) is never starved
    if st["fails"] >= 6 or st["spent"] > 150:
        return None
    out = None
    t_start = time.time()
    if os.environ.get("SPARK_FAKE_TRANSLATE"):
        out = "[%s] %s" % (lang, text)
    else:
        code = _TR_LANGCODE.get(lang, lang)
        for attempt in range(3):
            try:
                time.sleep(0.2)                                     # the free service blocks clients that go too fast
                url = "https://translate.googleapis.com/translate_a/single?client=gtx&dt=t&sl=en&tl=%s" % code
                req = urllib.request.Request(url, data=("q=" + urllib.parse.quote(text)).encode("utf-8"), headers={"User-Agent": "Mozilla/5.0", "Content-Type": "application/x-www-form-urlencoded"})
                with urllib.request.urlopen(req, timeout=10) as r:
                    j = json.loads(r.read().decode("utf-8"))
                out = "".join(seg[0] for seg in j[0] if seg and seg[0])
                break
            except Exception:
                time.sleep(1.5 * (attempt + 1))
        if not out:
            try:
                url = "https://api.mymemory.translated.net/get?q=%s&langpair=en|%s" % (urllib.parse.quote(text[:480]), code)
                with urllib.request.urlopen(url, timeout=10) as r:
                    j = json.loads(r.read().decode("utf-8"))
                if int(j.get("responseStatus", 0)) == 200:
                    out = html.unescape(j["responseData"]["translatedText"])
            except Exception:
                out = None
        if not out:
            st["fails"] += 1
            st["spent"] += time.time() - t_start
            return None
    st["spent"] += time.time() - t_start
    _TR["data"][key] = out
    return out


def _tr_save():
    if _TR["data"]:
        try:
            _TR_FILE.parent.mkdir(exist_ok=True)
            _TR_FILE.write_text(json.dumps(_TR["data"], ensure_ascii=False, indent=0, sort_keys=True), encoding="utf-8")
        except Exception:
            pass


def _tr_block(inner, lang):
    """Translate one paragraph that may hold <b> or <a> tags: the tags travel as numbered markers and must all come back, or the block stays English."""
    parts = re.split(r"(</?[a-zA-Z][^>]*>)", inner)
    tags, stack, text, n = {}, [], "", 0
    for part in parts:
        if re.match(r"</[a-zA-Z]", part):
            i = stack.pop() if stack else 0
            text += "[[/%d]]" % i
        elif re.match(r"<[a-zA-Z]", part):
            n += 1; tags[n] = part; stack.append(n); text += "[[%d]]" % n
        else:
            text += html.unescape(part)
    if not text.strip():
        return inner
    t = _tr_get(text, lang)
    if not t:
        return None
    for i in range(1, n + 1):
        if t.count("[[%d]]" % i) != 1 or t.count("[[/%d]]" % i) != 1:
            return None
    pieces = re.split(r"(\[\[\s*/?\s*\d+\s*\]\])", t)
    out = []
    for k, part in enumerate(pieces):
        if k % 2 == 0:
            out.append(html.escape(part, quote=False))
        else:
            d = int(re.search(r"\d+", part).group())
            tag = tags.get(d, "")
            out.append(tag if "/" not in part else "</%s>" % (re.match(r"<([a-zA-Z0-9]+)", tag).group(1) if tag else "span"))
    return "".join(out)


def translated_page(body_html, root_note=""):
    """Wrap a page's content: the English original plus one hidden translated copy per language; assets/i18n.js shows the visitor's language."""
    if os.environ.get("SPARK_NO_TRANSLATE"):
        return body_html
    copies = []
    for lang in PAGE_LANGS:
        ok = [0, 0]

        def one(m):
            ok[1] += 1
            r = _tr_block(m.group(3), lang)
            if r is None:
                return m.group(0)
            ok[0] += 1
            return "<%s%s>%s</%s>" % (m.group(1), m.group(2), r, m.group(1))
        t = re.sub(r"<(h[1-6]|p|li)((?:\s[^>]*)?)>(.*?)</\1>", one, body_html, flags=re.S)
        if ok[1] and ok[0] / ok[1] >= 0.7:                 # mostly translated: worth offering
            copies.append('<div data-tr="%s" lang="%s"%s hidden>%s</div>' % (lang, lang, ' dir="rtl"' if lang == "ar" else "", t))
    if not copies:
        return body_html
    return '<div data-orig>%s</div>%s' % (body_html, "".join(copies))


class Site:
    def __init__(self, cfg, arts, now):
        self.cfg, self.arts, self.now = cfg, arts, now
        self.previews = {}
        self.embed = cfg.get("_embed") or ""            # slug of the partner this copy of the site is made for
        cats = {}
        for a in arts:
            cats.setdefault(a.cat_slug, {"name": a.category, "items": []})["items"].append(a)
        order = [slugify(n) for n in cfg["nav_order"]]
        self.cats = dict(sorted(cats.items(), key=lambda kv: (
            order.index(kv[0]) if kv[0] in order else 999, -len(kv[1]["items"]), kv[1]["name"])))

    def series_map(self):
        """slug -> {title, description, items (in playing order)} for every series that has a published article."""
        out = {}
        for a in self.arts:
            if a.series_id and (a.series_id in SERIES_META or not re.fullmatch(r"[0-9a-f]{16,}", a.series_id.lower())):   # old unnamed ids stay hidden until named in the editor
                out.setdefault(a.series_id, []).append(a)
        res = {}
        for sl, items in out.items():
            m = SERIES_META.get(sl, {})
            items.sort(key=lambda x: (x.series_order if x.series_order is not None else 10**6, x.date))
            res[sl] = {"title": m.get("title") or sl.replace("-", " ").title(), "description": m.get("description", ""), "items": items}
        return res

    # -- urls / media
    def url(self, a, root):
        return f"{root}a/{a.slug}.html"

    def img(self, raw, root):
        raw = (raw or "").strip()
        if not raw:
            return ""
        if raw.startswith("/9j/"):
            return "data:image/jpeg;base64," + raw
        if re.match(r"^(https?:)?//|^data:", raw):
            return raw
        raw = raw.lstrip("./")
        if raw.startswith("images/"):
            raw = raw[len("images/"):]
        return f"{root}images/{raw}"

    def picture(self, a, root, cls="", lazy=True):
        src = self.img(a.image_raw, root)
        if not src:
            h = cat_hue(a.category)
            return (f'<div class="ph {cls}" style="--h:{h}" aria-hidden="true">'
                    f'<span>{esc(a.category[:1].upper())}</span></div>')
        return (f'<img class="{cls}" src="{esc(src)}" alt="" '
                f'style="object-position:{a.fx}% {a.fy}%" referrerpolicy="no-referrer" onerror="this.remove()" decoding=async'
                f'{" loading=lazy fetchpriority=low" if lazy else ""}>')

    # -- chrome
    def head(self, title, root, desc="", image="", path="", kind="website", alts=None, ld=None, seo_title="", keywords=None, meta=""):
        cfg = self.cfg
        seo = cfg["seo"]
        suf = seo.get("title_suffix")
        shown = seo_title or title
        home_t = seo.get("home_title") or f"{cfg['site_name']} – {cfg['tagline']}"
        full = (shown + (suf if suf else f" | {cfg['site_name']}")) if title else home_t
        desc = desc or seo.get("default_description") or cfg["tagline"]
        base = cfg["base_url"].rstrip("/")
        og = f'<meta property="og:title" content="{esc(shown or home_t)}">' \
             f'<meta property="og:description" content="{esc(desc)}">' \
             f'<meta property="og:type" content="{kind}">' \
             f'<meta property="og:site_name" content="{esc(cfg["site_name"])}">'
        pv = self.previews.get(path) if path else None
        if pv and (path == "index.html" or path.startswith("c/") or not (image and image.startswith("http"))):
            image = f"{base}/{pv}"              # a collage of the newest stories (home, sections) or a headline card (stories with no picture)
        elif not (image and image.startswith("http")) and self.previews.get("*") and not str(seo.get("default_image", "")).startswith("https://"):
            image = f"{base}/{self.previews['*']}"
        if image and image.startswith("http"):
            og += (f'<meta property="og:image" content="{esc(image)}"><meta property="og:image:alt" content="{esc((shown or home_t)[:120])}">'
                   f'<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="{esc(image)}">')
            if image.endswith(".jpg") and "/og/" in image:
                og += '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:type" content="image/jpeg">'
        if base and path:
            canon = base + "/" + ("" if path == "index.html" else path)
            og += f'<link rel="canonical" href="{esc(canon)}"><meta property="og:url" content="{esc(canon)}">'
        alt = "".join(f'<link rel="alternate" hreflang="{l}" href="{esc(base + "/" + u if base else u)}">' for l, u in (alts or []))
        icon = (f'<link rel="icon" type="image/png" sizes="64x64" href="{root}assets/favicon.png?v={asset_ver("favicon.png")}">'
                f'<link rel="apple-touch-icon" href="{root}assets/apple-touch-icon.png?v={asset_ver("apple-touch-icon.png")}">'
                f'<meta name="theme-color" content="#110c4a">')
        dimg = seo.get("default_image") if str(seo.get("default_image", "")).startswith("https://") else (base + "/assets/og-default.png" if base else "")
        if dimg and not (image and image.startswith("http")):     # nothing better available: the default picture
            og += f'<meta property="og:image" content="{esc(dimg)}"><meta name="twitter:card" content="summary_large_image">'
        og += f'<meta name="twitter:title" content="{esc((shown or home_t)[:70])}"><meta name="twitter:description" content="{esc(desc[:200])}">' + meta
        og += f'<link rel="alternate" type="application/rss+xml" title="{esc(cfg["site_name"])}" href="{root}feed.xml">'
        kws = clean_keywords(list(keywords or []) + clean_keywords(seo.get("keywords", ""), 500), 120)
        if kws and seo.get("indexing"):
            og += f'<meta name="keywords" content="{esc(", ".join(kws))}">'
        loc = seo.get("locale") or {"en": "en_GB", "de": "de_AT"}.get(cfg["language"][:2], "")
        if loc:
            og += f'<meta property="og:locale" content="{esc(loc.replace("-", "_"))}">'
        dtheme = json.dumps(cfg.get("theme") if cfg.get("theme") not in (None, "auto") else "")
        return (f'<!doctype html><html lang="{esc(cfg["language"])}"><head><meta charset="utf-8">'
                f'<meta name="viewport" content="width=device-width,initial-scale=1">{self.seo_tags(ld)}'
                f'<meta name="color-scheme" content="light dark">'
                f'<script>try{{var th=localStorage.getItem("spark-theme")||{dtheme};if(th)document.documentElement.dataset.theme=th;var sz=localStorage.getItem("spark-size");if(sz)document.documentElement.dataset.size=sz}}catch(e){{}}</script>{self.geo_gate()}'
                f'<title>{esc(full)}</title><meta name="description" content="{esc(desc)}">{og}{alt}{icon}'
                f'<link rel="stylesheet" href="{root}assets/style.css?v={asset_ver("style.css")}"><link rel="stylesheet" href="{root}assets/redesign.css?v={asset_ver("redesign.css")}">{self.accent_css()}'
                f'<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9268583283616443" crossorigin="anonymous"></script></head>')

    def geo_gate(self):
        """Country restriction. It runs in the visitor's browser (a static site has no server to refuse anyone), so it keeps out ordinary visitors
        but not someone determined: a VPN gets round it. It fails open, so a failed lookup never locks everybody out."""
        g = self.cfg.get("security") or {}
        if g.get("geo_mode") not in ("only", "except") or not g.get("geo_countries"):
            return ""
        conf = json.dumps({"m": g["geo_mode"], "c": g["geo_countries"], "n": self.cfg["site_name"]}, ensure_ascii=False).replace("</", "<\\/")
        return ('<style>html.geo-wait body{visibility:hidden}</style><script>(function(){var C=' + conf + ';var d=document.documentElement;'
                'try{if(sessionStorage.getItem("spark-geo")==="ok")return}catch(e){}'
                'if(/bot|crawl|spider|slurp|bing|google|facebookexternalhit|twitterbot|linkedin|whatsapp|telegram|discord|preview/i.test(navigator.userAgent))return;'
                'd.classList.add("geo-wait");var done=false;function ok(){if(done)return;done=true;d.classList.remove("geo-wait");try{sessionStorage.setItem("spark-geo","ok")}catch(e){}}'
                'function no(cc){if(done)return;done=true;d.classList.remove("geo-wait");var s=document.createElement("style");s.textContent="body>*{display:none!important}body{background:#0b0833;color:#fff;font:18px/1.5 system-ui,sans-serif}.geo{display:block!important;max-width:30em;margin:18vh auto;padding:0 24px}.geo h1{font-size:28px;margin:0 0 12px}";'
                'document.head.appendChild(s);var b=document.createElement("div");b.className="geo";var h=document.createElement("h1");h.textContent=C.n;var p=document.createElement("p");p.textContent="Sorry, this website is not available in your country ("+cc+").";b.appendChild(h);b.appendChild(p);document.body.appendChild(b)}'
                'var t=setTimeout(ok,4000);fetch("https://api.country.is/",{cache:"no-store"}).then(function(r){return r.json()}).then(function(j){clearTimeout(t);var cc=String(j&&j.country||"").toUpperCase();if(!cc)return ok();var inl=C.c.indexOf(cc)>=0;(C.m==="only"?inl:!inl)?ok():no(cc)}).catch(function(){clearTimeout(t);ok()});})();</script>')

    def ad_visible(self, it):
        sites = it.get("sites") or ["main"]
        if "all" not in sites and (self.embed or "main") not in sites:
            return False
        now = self.now.isoformat()[:19]
        if not it.get("enabled", True) or (it.get("start") and it["start"][:19] > now) or (it.get("end") and it["end"][:19] < now):
            return False
        return True

    def ads_on(self):
        a = self.cfg.get("ads") or {}
        return bool(a.get("enabled") and not self.locked() and not (self.cfg.get("maintenance") or {}).get("enabled")
                    and any(self.ad_visible(it) for it in a.get("items", [])))

    def ads_html(self, where):
        """One clearly labelled, in-flow ad for a slot (top, home, article or strip). Never a pop-up; its size is reserved so the page does not jump."""
        if not self.ads_on():
            return ""
        rel = 'rel="sponsored nofollow noopener noreferrer" target="_blank"'
        for it in self.cfg["ads"]["items"]:
            if it["where"] != where or not self.ad_visible(it): continue
            lab = esc(it["label"])
            if it["kind"] in ("image", "media"):
                src = it["image"]
                if it["kind"] == "media" and re.search(r"\.(mp4|webm|m4v)(\?|$)", src, re.I):
                    poster = f' poster="{esc(it["poster"])}"' if it["poster"] else ""
                    img = (f'<video src="{esc(src)}"{poster} muted loop playsinline autoplay preload="metadata" disablepictureinpicture disableremoteplayback '
                           f'controlslist="nodownload nofullscreen noremoteplayback" tabindex="-1" aria-label="{esc(it["alt"])}"></video>')
                else:
                    img = f'<img src="{esc(src)}" alt="{esc(it["alt"])}" loading="lazy" referrerpolicy="no-referrer">'
                core = f'<a class="ad-media" href="{esc(it["link"])}" {rel}>{img}</a>' if it["link"] else f'<div class="ad-media">{img}</div>'
            elif it["kind"] == "text":
                head = f'<a href="{esc(it["link"])}" {rel}>{esc(it["headline"])}</a>' if it["link"] else esc(it["headline"])
                cta = f' <a class="ad-cta" href="{esc(it["link"])}" {rel}>{esc(it["cta"])} &rsaquo;</a>' if it["link"] and it["cta"] else ""
                core = f'<p class="ad-h">{head}</p><p class="ad-t">{esc(it["text"])}{cta}</p>'
            else:
                core = (f'<div class="ad-media"><ins class="adsbygoogle" style="display:block" data-ad-client="{it["client"]}" data-ad-slot="{it["slot"]}" '
                        f'data-ad-format="auto" data-full-width-responsive="true"></ins></div>')
            hidden = " hidden" if it["kind"] == "adsense" else ""
            return (f'<aside class="ad ad-{where} ad-{it["kind"]} ad-{it["size"]} ad-{it["look"]}" data-ad="{it["id"]}" aria-label="{lab}"{hidden}><div class="ad-in">'
                    f'<span class="ad-tag">{lab}</span><button type="button" class="ad-x" aria-label="Turn off ads">Turn off ads</button>{core}</div></aside>')
        return ""

    LEGACY_UNIT = {"id": "legacy", "client": "ca-pub-9268583283616443", "slot": "4232552063", "format": "inarticle"}

    def inart_mode(self):
        """'on', 'off', or 'legacy' (ads never configured: keep the one in-article unit the site already used)."""
        a = self.cfg.get("ads") or {}
        if self.locked() or (self.cfg.get("maintenance") or {}).get("enabled"):
            return "off"
        if a.get("enabled"):
            return "on"
        return "legacy" if not (a.get("items") or a.get("units") or a.get("client")) else "off"

    def unit_html(self, uid, mode):
        a = self.cfg.get("ads") or {}
        units = a.get("units") or []
        u = next((x for x in units if x["id"] == uid), None) or (units[0] if units else self.LEGACY_UNIT)
        client = u.get("client") or a.get("client") or self.LEGACY_UNIT["client"]
        fmt = u.get("format", "inarticle")
        attrs = ('data-ad-layout="in-article" data-ad-format="fluid"' if fmt == "inarticle" else
                 'data-ad-format="horizontal"' if fmt == "horizontal" else 'data-ad-format="rectangle"' if fmt == "rectangle" else
                 'data-ad-format="auto" data-full-width-responsive="true"')
        return (f'<aside class="ad ad-inarticle ad-adsense ad-plain ad-wide" data-ad="{esc(u["id"])}" aria-label="Advertisement" hidden><div class="ad-in">'
                f'<span class="ad-tag">Advertisement</span><button type="button" class="ad-x" aria-label="Turn off ads">Turn off ads</button>'
                f'<div class="ad-media"><ins class="adsbygoogle" style="display:block;text-align:center" {attrs} data-ad-client="{esc(client)}" data-ad-slot="{esc(u["slot"])}"></ins></div></div></aside>')

    def fill_ads(self, html, a=None):
        """Turn the ad markers inside an article into AdSense units (or remove them), and place the automatic unit if one is set."""
        mode = self.inart_mode()
        pat = re.compile(r"""<div\b[^>]*class=['"][^'"]*\bsn-ad-(?:slot|editor)\b[^'"]*['"][^>]*>(?:(?!</div>).)*</div>""", re.I | re.S)
        found = []

        def one(m):
            found.append(1)
            if mode == "off":
                return ""
            u = re.search(r'data-unit=["\']([a-z0-9]{1,16})', m.group(0))
            return self.unit_html(u.group(1) if u else "", mode)
        html = pat.sub(one, html)
        au = (self.cfg.get("ads") or {}).get("auto") or {}
        if mode == "on" and not found and au.get("unit") and not (a is not None and a.is_embed):
            n, pos = int(au.get("after") or 3), 0
            for _ in range(n):
                i = html.find("</p>", pos)
                if i < 0:
                    return html                      # a short article gets no automatic ad
                pos = i + 4
            if html.find("</p>", pos) >= 0:          # and never straight after the last paragraph
                html = html[:pos] + self.unit_html(au["unit"], mode) + html[pos:]
        return html

    def egg_pages(self):
        """Hidden pages for curious people (not linked, not in the sitemap, noindex): /teapot/, /coffee/, /xyzzy/."""
        def hid(title, body):
            return self.page(title, body, "../").replace("<head>", '<head><meta name="robots" content="noindex,nofollow,noarchive">', 1)

        def js(name):
            return f'<script src="../assets/{name}?v={asset_ver(name)}" defer></script>'
        teapot = (
            '<main class="wrap eggpage" id="main"><p class="egg-code" id="code" aria-hidden="true">418</p>'
            '<h1>I&rsquo;m a teapot.</h1>'
            '<p class="egg-lead">You asked this server for coffee. It refuses, politely and permanently, as is its right under RFC&nbsp;2324. Short and stout. Click the pot.</p>'
            '<svg class="egg-svg" viewBox="0 0 380 250" role="img" aria-label="A square teapot beside a cup. The teapot can pour tea into the cup.">'
            '<g class="steam" aria-hidden="true"><rect x="76" y="40" width="7" height="7"/><rect x="95" y="28" width="7" height="7"/><rect x="112" y="40" width="7" height="7"/></g>'
            '<g id="pot"><rect class="pot-lid" x="70" y="86" width="72" height="16"/><rect class="pot-lid" x="97" y="70" width="18" height="16"/>'
            '<rect class="pot-body" x="46" y="102" width="124" height="104"/><polygon class="pot-body" points="170,122 214,94 228,100 170,156"/>'
            '<path class="pot-handle" d="M46 120 H16 V182 H46" fill="none"/><rect class="pot-lid" x="62" y="206" width="20" height="10"/><rect class="pot-lid" x="134" y="206" width="20" height="10"/></g>'
            '<rect id="tea" class="tea" x="244" y="128" width="7" height="70"/>'
            '<rect class="cup-wall" x="226" y="120" width="86" height="80" fill="none"/><path class="cup-wall" d="M312 134 H336 V172 H312" fill="none"/>'
            '<rect id="cupfill" class="cup-fill" x="229" y="197" width="80" height="0"/><rect class="cup-wall" x="214" y="200" width="110" height="8"/>'
            '<g id="stamp" hidden><rect class="stamp-box" x="217" y="143" width="104" height="34" transform="rotate(-8 269 160)"/><text class="stamp-txt" x="269" y="166" text-anchor="middle" transform="rotate(-8 269 160)">SPILLED</text></g></svg>'
            '<div class="egg-btns"><button type="button" class="egg-btn primary" id="pour">Pour a cup</button><button type="button" class="egg-btn" id="order">Order a coffee instead</button>'
            '<button type="button" class="egg-btn" id="mop" hidden>Mop</button></div>'
            '<p class="egg-say" id="say" role="status">Press the button. The pot has been waiting since 1998.</p>'
            '<p class="egg-meta">Cups served: <b id="cups">0</b> &middot; Status: <b>418</b> &middot; <a href="../index.html">Back to the news</a></p></main>' + js("egg-teapot.js"))
        coffee = (
            '<main class="wrap eggpage" id="main"><h1>Brewing your coffee&hellip;</h1><div class="egg-bar" aria-hidden="true"><i id="bar"></i></div>'
            '<p class="egg-lead" id="cmsg" role="status">Grinding beans&hellip; heating water&hellip;</p>'
            '<p class="egg-meta"><a href="../teapot/">Skip to the part where it fails</a></p></main>'
            '<script>(function(){var b=document.getElementById("bar"),m=document.getElementById("cmsg"),n=0,t=["Grinding beans\u2026 heating water\u2026","Frothing the milk\u2026 judging your order\u2026","99%\u2026","418 I\u2019m a teapot. Redirecting you to the one who can help."];'
            'var r=matchMedia("(prefers-reduced-motion: reduce)").matches;function step(){n++;b.style.width=Math.min(99,n*33)+"%";m.textContent=t[Math.min(n,3)];'
            'if(n>=3){setTimeout(function(){location.href="../teapot/"},r?600:1500)}else setTimeout(step,r?400:1100)}setTimeout(step,500)})()</script>')
        xyzzy = (
            '<main class="wrap eggpage" id="main"><h1>xyzzy</h1><p class="egg-lead">A hollow voice says &ldquo;Fool.&rdquo; Then it hands you a very small adventure.</p>'
            '<div class="egg-term" id="term" aria-live="polite"></div>'
            '<form id="cmdform" class="egg-cmd" autocomplete="off"><label for="cmd">&gt;</label><input id="cmd" type="text" maxlength="60" autocapitalize="off" spellcheck="false" aria-label="Type a command"><button class="egg-btn primary" type="submit">Go</button></form>'
            '<p class="egg-meta"><a href="../index.html">Back to the news</a></p></main>' + js("egg-xyzzy.js"))
        typo = ('<main class="wrap eggpage" id="main"><h1>Typo Hunt</h1><p class="egg-lead">Every headline hides exactly one misspelled word. Click it before the presses roll. Ten headlines, nine seconds each.</p>'
                '<div class="egg-btns"><button type="button" class="egg-btn primary" id="typo-go">Start the hunt</button></div><div id="typo" class="typo" aria-live="polite"></div>'
                '<p class="egg-meta"><a href="../secrets/">All secrets</a> &middot; <a href="../index.html">Back to the news</a></p></main>' + js("egg-typo.js"))
        slot = ('<main class="wrap eggpage" id="main"><h1>The Headline Machine</h1><p class="egg-lead">Pull the lever. Three reels write the news. Hold the reels you like, spin the rest, then print.</p>'
                '<div class="slot"><div class="reel" id="reel0" aria-live="off"></div><div class="reel" id="reel1" aria-live="off"></div><div class="reel" id="reel2" aria-live="off"></div></div>'
                '<div class="egg-btns"><button type="button" class="egg-btn" id="hold0" aria-pressed="false">Hold 1</button><button type="button" class="egg-btn" id="hold1" aria-pressed="false">Hold 2</button><button type="button" class="egg-btn" id="hold2" aria-pressed="false">Hold 3</button></div>'
                '<p class="slot-out" id="slotout" aria-live="polite"></p>'
                '<div class="egg-btns"><button type="button" class="egg-btn primary" id="spin">Spin</button><button type="button" class="egg-btn" id="print">Print and copy</button></div>'
                '<p class="egg-say" id="slotmsg" role="status">Three of a kind wins. It almost never does.</p>'
                '<p class="egg-meta"><a href="../secrets/">All secrets</a> &middot; <a href="../index.html">Back to the news</a></p></main>' + js("egg-slot.js"))
        press = ('<main class="wrap eggpage" id="main"><h1>Stop the Presses</h1><p class="egg-lead">A marker slides across the page. Stop it inside the red deadline zone, with the button or the space bar. Six editions; the zone shrinks and the marker speeds up.</p>'
                 '<div class="ptrack" id="track" aria-hidden="true"><i class="zone" id="zone"></i><i class="mark" id="mark"></i></div>'
                 '<p class="egg-meta" id="pinfo">Ready when you are.</p>'
                 '<div class="egg-btns"><button type="button" class="egg-btn primary" id="stop">Start the first edition</button></div>'
                 '<p class="egg-say" id="pmsg" role="status">Timing is everything. Also deadlines.</p>'
                 '<p class="egg-meta"><a href="../secrets/">All secrets</a> &middot; <a href="../index.html">Back to the news</a></p></main>' + js("egg-presses.js"))
        cards = [("teapot/", "The Teapot", "Error 418. Pour a cup. Mop up."), ("xyzzy/", "xyzzy", "A tiny text adventure in the newsroom at 3 a.m."),
                 ("typo-hunt/", "Typo Hunt", "Find the misspelled word before the presses roll."), ("headline-machine/", "The Headline Machine", "A slot machine that writes the news."),
                 ("stop-the-presses/", "Stop the Presses", "A timing game with ranks and a deadline."), ("coffee/", "Coffee", "Please wait while we brew. (We will fail.)"),
                 ("humans.txt", "humans.txt", "The people behind the site, as a plain text file.")]
        hub = ('<main class="wrap eggpage" id="main"><h1>The secrets page</h1><p class="egg-lead">You found it. There is no map, only this list. Other tricks exist: try the Konami code, five fast clicks on the logo, or typing certain words anywhere. Nothing here is tracked or stored.</p>'
               '<ul class="egg-hub">' + "".join(f'<li><a href="../{u}"><b>{esc(t)}</b><span>{esc(d)}</span></a></li>' for u, t, d in cards) + '</ul>'
               '<p class="egg-meta"><a href="../index.html">Back to the news</a></p></main>')
        return {"teapot/index.html": hid("418 I'm a teapot", teapot), "coffee/index.html": hid("Brewing coffee", coffee), "xyzzy/index.html": hid("xyzzy", xyzzy),
                "typo-hunt/index.html": hid("Typo Hunt", typo), "headline-machine/index.html": hid("The Headline Machine", slot), "stop-the-presses/index.html": hid("Stop the Presses", press),
                "secrets/index.html": hid("Secrets", hub), "humans.txt": self.humans_txt(),
                "assets/eggs-data.json": json.dumps({"headlines": self.cfg["eggs"]["headlines"], "words": self.cfg["eggs"]["words"]}, ensure_ascii=False)}

    def humans_txt(self):
        e = self.cfg["eggs"]; h = e["humans"]; name = self.cfg.get("site_name") or "SparkNews"
        out = ["/* TEAM */"]
        for m in h["team"]:
            out.append(f'{m["role"] + ": " if m["role"] else ""}{m["name"]}')
            if m["fun"]: out.append(f'Fun fact: {m["fun"]}')
            out.append("")
        if not h["team"]: out += [f"The {name} newsroom", ""]
        if h["intro"]: out = [h["intro"], ""] + out
        if h["thanks"]: out += ["/* THANKS */"] + h["thanks"] + [""]
        out += ["/* SITE */", "Built by hand, one tiny static page at a time.", "Powered by tea. Nothing here is tracked.", "Secrets: /secrets/ (shh)"]
        return "\n".join(out) + "\n"

    def school_on(self):
        sa = self.cfg.get("school_access") or {}
        return not self.locked() and bool(sa.get("enabled")) and bool(sa.get("domains")) and bool(db_settings(self.cfg)[0])

    def nl_on(self):
        return not self.locked() and bool(self.cfg["newsletter"].get("enabled")) and bool(db_settings(self.cfg)[0])

    def nlbox(self, root):
        if not self.nl_on():
            return ""
        n = self.cfg["newsletter"]
        return (f'<section class="nlbox" aria-labelledby="nl-h"><div class="wrap nlin"><div><h2 id="nl-h">{esc(n["title"])}</h2><p>{esc(n["blurb"])}</p></div>'
                f'<form class="nlform" data-nl novalidate><label class="sr" for="nl-mail">Email address</label>'
                f'<input id="nl-mail" type="email" name="email" placeholder="you@example.com" autocomplete="email" required>'
                f'<input class="hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">'
                f'<button type="submit">Subscribe</button><p class="nlmsg" role="status"></p></form></div></section>')

    def newsletter_page(self):
        n = self.cfg["newsletter"]
        body = (f'<div class="wrap nlpage"><h1>{esc(n["title"])}</h1><div id="nl-state"><p class="lead">{esc(n["blurb"])}</p>'
                f'<form class="nlform big" data-nl novalidate><label class="sr" for="nl-mail2">Email address</label>'
                f'<input id="nl-mail2" type="email" name="email" placeholder="you@example.com" autocomplete="email" required>'
                f'<input class="hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">'
                f'<button type="submit">Subscribe</button><p class="nlmsg" role="status"></p></form>'
                f'<p class="small">We send a confirmation email first. Every email has an unsubscribe link.</p></div></div>')
        return self.page("Newsletter", body, "../")

    def settings_page(self):
        def radios(name, opts):
            return "".join(f'<label class="opt"><input type="radio" name="{name}" value="{v}"><span>{l}</span></label>' for v, l in opts)
        body = ('<div class="wrap prefspage"><h1>Settings</h1><p class="lead">These choices are saved in this browser only. We do not collect them.</p>'
                '<form id="prefs" novalidate>'
                '<fieldset><legend>Saved articles</legend><p class="small">Articles you saved with the Save button, kept on this device only.</p>'
                '<ul id="saved-list" class="savedlist"></ul><p id="saved-none" class="small">Nothing saved yet.</p></fieldset>'
                '<fieldset><legend>Browser tab ticker</legend>'
                '<p class="small">When you switch to another tab or window, the title of this tab can scroll the latest headlines.</p>'
                '<label class="switch"><input type="checkbox" name="tab"><span>Show headlines in the tab title while I am away</span></label>'
                '<p id="prefs-off" class="small" hidden>The tab ticker is turned off for this site.</p>'
                '<div class="sub"><p class="h">Style</p>' + radios("mode", [("scroll", "Scrolling text"), ("headline", "One headline at a time")]) + '</div>'
                '<div class="sub"><p class="h">Speed</p>' + radios("speed", [("slow", "Slow"), ("normal", "Normal"), ("fast", "Fast")]) + '</div>'
                '<p><button type="button" id="prefs-preview">Preview in this tab</button></p>'
                '<p id="prefs-safari" class="small" hidden>Safari shows only about 20 characters of a tab title, and hides titles when there is just one tab open, so the ticker is shortened there.</p>'
                '</fieldset>'
                '<fieldset><legend>Appearance</legend><p class="small">Choose the base appearance for this browser.</p>' + radios("theme", [("auto", "Match my device"), ("light", "Light"), ("dark", "Dark"), ("sepia", "Sepia"), ("midnight", "Midnight"), ("contrast", "High contrast"), ("forest", "Forest")]) + '</fieldset>'
                '<fieldset><legend>Text size</legend>' + radios("size", [("small", "Smaller"), ("", "Standard"), ("large", "Larger")]) + '</fieldset>'
                '<fieldset><legend>Language</legend><p class="small">Buttons and labels. Articles stay in the language they were written in unless a translation is offered.</p><select id="ui-lang-pref" name="uilang" aria-label="Language"><option value="auto">Automatic (my browser)</option><option value="en">English</option><option value="ar">العربية</option><option value="zh">中文</option><option value="fr">Français</option><option value="ru">Русский</option><option value="es">Español</option><option value="de">Deutsch</option></select></fieldset>'
                '<fieldset><legend>Read aloud</legend><label class="switch"><input type="checkbox" name="listen" id="listen-pref"><span>Show the read-aloud button on articles</span></label></fieldset>'
                '<p id="prefs-msg" class="small" role="status"></p></form></div>')
        return self.page("Settings", body, "../")

    def redact(self, text):
        """While names are hidden: replace every listed name (and the authors we still know about) with the byline."""
        if not self.hide_names():
            return text
        if not hasattr(self, "_redact_re"):
            names = {n.strip() for n in self.cfg["privacy"].get("redact", []) if n.strip()} | {a.author.strip() for a in self.arts if a.author and len(a.author.strip()) >= 4}
            who = self.cfg["privacy"].get("byline") or self.cfg["site_name"]
            self._redact_re = (re.compile(r"(?<!\w)(?:" + "|".join(re.escape(n) for n in sorted(names, key=len, reverse=True)) + r")(?!\w)", re.I), who) if names else None
        r = self._redact_re
        return r[0].sub(lambda m: r[1], text) if r else text

    def hide_names(self):
        return bool(self.cfg["privacy"].get("hide_authors")) or self.locked()

    def locked(self):
        return bool(self.cfg["privacy"].get("lockdown"))

    def partner(self, slug):
        return next((p for p in self.cfg.get("partners", []) if p["slug"] == slug), None)

    def accent_css(self):
        """A partner's colour, adapted to every theme: darker for light pages, lighter for dark pages (so text stays readable), with matching button text colour."""
        p = self.partner(self.embed) if self.embed else None
        if not p:
            return ""
        family = {"serif": "Georgia,'Times New Roman',serif", "rounded": "ui-rounded,'Trebuchet MS',Verdana,sans-serif",
                  "mono": "ui-monospace,Menlo,Consolas,monospace"}.get(p.get("font"))
        style = f"<style>body,h1,h2,h3,h4{{font-family:{family}!important}}</style>" if family else ""
        if not re.match(r"^#[0-9a-fA-F]{6}$", p.get("accent") or ""):
            return style
        if p.get("header") == "solid":
            style += f'<style>header.top{{border-bottom:8px solid {p["accent"]};background:color-mix(in srgb,{p["accent"]} 22%,transparent)}}</style>'
        rgb = [int(p["accent"][k:k + 2], 16) for k in (1, 3, 5)]

        def lum(c):
            f = [(x / 255) / 12.92 if x / 255 <= .03928 else (((x / 255) + .055) / 1.055) ** 2.4 for x in c]
            return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]

        def contrast(a, b):
            la, lb = lum(a), lum(b)
            return (max(la, lb) + .05) / (min(la, lb) + .05)

        def mix(a, b, t):                      # t = share of b
            return [round(a[n] * (1 - t) + b[n] * t) for n in range(3)]

        def hx(c):
            return "#%02x%02x%02x" % tuple(c)

        def fit(c, bg, toward):                # move the colour toward black/white until it reads on bg
            t = 0.0
            while contrast(mix(c, toward, t), bg) < 4.5 and t < 1:
                t += .04
            return mix(c, toward, t)

        light = fit(rgb, [255, 255, 255], [0, 0, 0])
        dark = fit(rgb, [11, 8, 51], [255, 255, 255])
        head_l = mix(rgb, [0, 0, 0], .68)
        head_d = mix([11, 8, 51], rgb, .16)

        def on(c):
            return "#ffffff" if contrast(c, [255, 255, 255]) >= contrast(c, [17, 17, 17]) else "#111111"

        L = f"--accent:{hx(light)};--spark:{hx(rgb)};--head:{hx(head_l)};--on-accent:{on(light)}"
        D = f"--accent:{hx(dark)};--spark:{hx(dark)};--head:{hx(head_d)};--on-accent:{on(dark)}"
        return (style + "<style>:root{" + L + "}"
                ":root[data-theme=dark],:root[data-theme=midnight],:root[data-theme=forest]{" + D + "}"
                "@media (prefers-color-scheme:dark){:root:not([data-theme=light]):not([data-theme=sepia]){" + D + "}}"
                ":root[data-theme=sepia]{" + L + "}</style>")

    def seo_tags(self, ld=None):
        cfg = self.cfg; seo = cfg["seo"]; o = ""
        if seo.get("indexing"):
            o += '<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1">'
        else:       # hidden copies (schools, partners): no listing, no cached copy, no snippet, no image search, no following links
            o += '<meta name="robots" content="noindex,nofollow,noarchive,nosnippet,noimageindex"><meta name="googlebot" content="noindex,nofollow,noarchive,nosnippet,noimageindex">'
            o += '<meta name="referrer" content="no-referrer">' if self.embed else ""
        if seo.get("twitter_site"):
            o += f'<meta name="twitter:site" content="{esc(seo["twitter_site"])}">'
        if seo.get("google_verification"):
            o += f'<meta name="google-site-verification" content="{esc(seo["google_verification"])}">'
        if seo.get("bing_verification"):
            o += f'<meta name="msvalidate.01" content="{esc(seo["bing_verification"])}">'
        if self.locked():
            o += ('<meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src \'self\'; '
                  "img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; "
                  "frame-src 'none'; form-action 'self'; base-uri 'self'\">")
        if ld and seo.get("indexing"):
            o += '<script type="application/ld+json">' + json.dumps(ld, ensure_ascii=False).replace("</", "<\\/") + "</script>"
        return o

    def robots(self):
        seo = self.cfg["seo"]; base = self.cfg["base_url"].rstrip("/")
        if not seo.get("indexing"):
            return "User-agent: *\nDisallow: /\n"
        pre = urlsplit(base).path.rstrip("/") if base else ""      # a site at example.com/news keeps its pages under /news
        out = f"User-agent: *\nAllow: /\nDisallow: {pre}/editor/\nDisallow: {pre}/settings/\nDisallow: {pre}/badge/\nDisallow: {pre}/guest/\nDisallow: {pre}/search.html\nDisallow: {pre}/p/\nDisallow: {pre}/*-embed.html\n"
        out += "".join(f"Disallow: {pre}{x}\n" for x in seo.get("disallow", []) if isinstance(x, str) and x.startswith("/"))
        if seo.get("block_ai_crawlers"):
            for bot in ("GPTBot", "ChatGPT-User", "OAI-SearchBot", "CCBot", "ClaudeBot", "anthropic-ai", "Google-Extended", "PerplexityBot",
                        "Bytespider", "Amazonbot", "Applebot-Extended", "FacebookBot", "cohere-ai"):
                out += f"\nUser-agent: {bot}\nDisallow: /\n"
        if base:
            out += f"\nSitemap: {base}/sitemap.xml\n"
            if seo.get("news_sitemap") and self.news_sitemap():
                out += f"Sitemap: {base}/news-sitemap.xml\n"
        return out

    def lang_chips(self, root=""):
        ls = self.cfg.get("official_languages") or []
        if not ls:
            return ""
        chips = "".join(f'<li><b>{esc(x["name"])}</b>{"<span>" + esc(x["native"]) + "</span>" if x.get("native") and x["native"] != x["name"] else ""}</li>' for x in ls)
        return f'<h2>Our official languages</h2><ul class="langchips">{chips}</ul>'

    def about_page(self):
        cfg = self.cfg; seo = cfg["seo"]; base = cfg["base_url"].rstrip("/"); ap = cfg.get("about_page") or {}
        lead = ap.get("lead") or "Independent Journalism. Real Opportunities."
        if ap.get("body"):
            main = (f'<h1>About {esc(cfg["site_name"])}</h1><p class="lead"><b>{esc(lead)}</b></p>'
                    + (f'<p><img class="aboutimg" src="{esc(ap["image"])}" alt="" loading="lazy"></p>' if ap.get("image") else "")
                    + mini_md(ap["body"]))
        else:
            main = (f'<h1>About {esc(cfg["site_name"])}</h1><p class="lead"><b>{esc(lead)}</b></p>'
                    + (f'<p><img class="aboutimg" src="{esc(ap["image"])}" alt="" loading="lazy"></p>' if ap.get("image") else "")
                    + f'<p>{esc(seo.get("about") or cfg["tagline"])}</p>'
                    '<h2>Our main publication</h2><p>Our news platform publishes articles on science, technology, society, culture and other subjects that spark ideas, encourage curiosity and inspire readers to look at the world differently.</p>'
                    '<h2>School media partners</h2><p>Beyond our main publication, we partner with schools to establish and power their own student media platforms. Students write articles, conduct interviews, report on school life and publish their work to a real audience.</p>'
                    '<h2>Our mission</h2><p>To make journalism more accessible, encourage independent thinking and give new voices the opportunity to be heard.</p>')
        main += self.lang_chips() + '<p><a href="../index.html">Read the latest stories &rarr;</a></p>'
        body = '<div class="wrap narrow aboutpage">' + translated_page(main) + '</div>'
        ld = {"@context": "https://schema.org", "@type": "AboutPage", "name": f"About {cfg['site_name']}", "url": f"{base}/about/" if base else None,
              "mainEntity": {"@id": f"{base}/#org"} if base else None}
        return self.page("About", body, "../", desc=(seo.get("about") or cfg["tagline"])[:200], path="about/index.html", ld={k: v for k, v in ld.items() if v})

    def portfolio_page(self):
        cfg = self.cfg; pf = cfg["portfolio"]; sm = self.series_map()
        auto = {"articles": len([a for a in self.arts if not a.is_embed]), "sections": len(self.cats), "series": len(sm),
                "languages": len(cfg.get("official_languages") or []), "archive": len(ARCHIVE_PUBLIC)}
        stats = ""
        for st in pf["stats"]:
            n = auto.get(st["source"], 0) if st["source"] != "fixed" else st["value"]
            stats += (f'<div class="pf-stat rv"><p class="pf-num"><span>{esc(st["prefix"])}</span><b class="pfn" data-to="{n}">{n:,}</b><span>{esc(st["suffix"])}</span></p>'
                      f'<p class="pf-lab">{esc(st["label"])}</p></div>')
        cards = ""
        for k, hi in enumerate(pf["highlights"]):
            img = f'<div class="pf-img"><img src="{esc(hi["image"])}" alt="" loading="lazy"></div>' if hi["image"] else f'<div class="pf-img pf-ph"><span>{k + 1:02d}</span></div>'
            inner = f'{img}<div class="pf-ct"><h3>{esc(hi["title"])}</h3>{"<p>" + esc(hi["text"]) + "</p>" if hi["text"] else ""}</div>'
            cards += (f'<a class="pf-card rv" href="{esc(hi["link"])}">{inner}</a>' if hi["link"] else f'<div class="pf-card rv">{inner}</div>')
        ls = cfg.get("official_languages") or []
        marq = "".join(f'<span>{esc(x["name"])}</span>' for x in ls)
        tl = "".join(f'<li class="rv"><b>{esc(m["year"])}</b><p>{esc(m["text"])}</p></li>' for m in pf["milestones"])
        cta = (f'<section class="pf-cta rv"><a class="btn-start" href="{esc(pf["cta_link"])}">{esc(pf["cta_text"] or "Get in touch")} &rsaquo;</a></section>' if pf["cta_link"] else "")
        title = pf["title"] or "Our portfolio"
        body = (f'<div class="pf"><header class="pf-hero"><div class="wrap"><p class="pf-kick">{esc(cfg["site_name"])}</p><h1>{esc(title)}</h1>'
                f'{"<p class=pf-tag>" + esc(pf["tagline"]) + "</p>" if pf["tagline"] else ""}</div></header>'
                + (f'<section class="wrap pf-stats">{stats}</section>' if stats else "")
                + (f'<section class="wrap narrow pf-intro rv">{mini_md(pf["intro"])}</section>' if pf["intro"] else "")
                + (f'<section class="wrap"><h2 class="pf-h rv">Highlights</h2><div class="pf-grid">{cards}</div></section>' if cards else "")
                + (f'<section class="pf-marq" aria-label="Our official languages"><div class="pf-track">{marq}{marq}</div></section>' if marq else "")
                + (f'<section class="wrap narrow"><h2 class="pf-h rv">Milestones</h2><ol class="pf-tl">{tl}</ol></section>' if tl else "")
                + cta + '</div>'
                '<script>(function(){var r=matchMedia("(prefers-reduced-motion: reduce)").matches,els=document.querySelectorAll(".pf .rv"),cs=document.querySelectorAll(".pf .pfn");'
                'if(r||!("IntersectionObserver" in window)){els.forEach(function(e){e.classList.add("in")});return}'
                'document.querySelector(".pf").classList.add("pfjs");cs.forEach(function(c){c.textContent="0"});var f=function(c){var to=+c.dataset.to,t0=null;(function s(t){if(!t0)t0=t;var p=Math.min(1,(t-t0)/1600),e=1-Math.pow(1-p,3);'
                'c.textContent=Math.round(to*e).toLocaleString();if(p<1)requestAnimationFrame(s)})(performance.now())};'
                'var io=new IntersectionObserver(function(es){es.forEach(function(x){if(!x.isIntersecting)return;x.target.classList.add("in");x.target.querySelectorAll(".pfn").forEach(f);io.unobserve(x.target)})},{threshold:.2});'
                'els.forEach(function(e){io.observe(e)})})()</script>')
        return self.page(title, body, "../", desc=(pf["tagline"] or f"{title}: {cfg['site_name']}")[:200], path="portfolio/index.html")

    def library_page(self):
        cfg = self.cfg; items = ARCHIVE_PUBLIC
        kinds = {"document": "Documents", "issue": "Issues", "photo": "Photos", "video": "Video", "audio": "Audio", "other": "Other"}
        used = [k for k in kinds if any(i.get("kind") == k for i in items)]
        chips = ('<div class="afilter" role="group" aria-label="Show"><button type="button" data-f="" class="on">All</button>'
                 + "".join(f'<button type="button" data-f="{k}">{kinds[k]}</button>' for k in used) + "</div>") if len(used) > 1 else ""
        groups = {}
        for i in items:
            groups.setdefault(i.get("year") or 0, []).append(i)
        out = ""
        for y in sorted(groups, reverse=True):
            lis = ""
            for i in groups[y]:
                t = esc(i["title"]); link = f'<a href="{esc(i["url"])}" rel="noopener">{t}</a>' if i.get("url") else f"<b>{t}</b>"
                lis += (f'<li data-k="{esc(i.get("kind") or "document")}">{link}<small>{esc(kinds.get(i.get("kind"), "Other"))}'
                        f'{" &middot; " + esc(i["tags"]) if i.get("tags") else ""}</small>{"<p>" + esc(i["description"]) + "</p>" if i.get("description") else ""}</li>')
            out += f'<h2>{y or "Undated"}</h2><ul class="liblist">{lis}</ul>'
        body = (f'<div class="wrap narrow archive"><h1>Public archive</h1><p class="lead">Documents, issues, photos and recordings from {esc(cfg["site_name"])}, open to everyone.</p>'
                f'<p><a href="../archive/index.html">Looking for an article? See all articles &rsaquo;</a></p>{chips}'
                f'<div id="lib">{out or "<p class=count>Nothing here yet.</p>"}</div>'
                + ('<section class="schoolarch" id="schoolarch"><h2>School archive</h2><p>Documents for members of our school. Sign in with your school email address.</p></section>' if self.school_on() else "")
                + '</div>'
                '<script>document.querySelectorAll(".afilter button").forEach(function(b){b.onclick=function(){var f=b.dataset.f;'
                'document.querySelectorAll(".afilter button").forEach(function(x){x.classList.toggle("on",x===b)});'
                'document.querySelectorAll("#lib li").forEach(function(li){li.hidden=f&&li.dataset.k!==f});'
                'document.querySelectorAll("#lib h2").forEach(function(h){h.hidden=!h.nextElementSibling.querySelector("li:not([hidden])")})}})</script>')
        return self.page("Public archive", body, "../", desc=f"Public archive of {cfg['site_name']}: documents, issues, photos and recordings.", path="library/index.html")

    def archive_page(self, skip=()):
        """Every article on one plain page, newest first, grouped by month: the easiest thing for crawlers (and people) to follow."""
        cfg = self.cfg; base = cfg["base_url"].rstrip("/")
        months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
        groups = {}
        for a in self.arts:
            if a.slug not in skip and not a.is_embed:
                groups.setdefault((a.date.year, a.date.month), []).append(a)
        keys = sorted(groups, reverse=True)
        jump = "".join(f'<a href="#m{y}-{m}">{months[m-1][:3]} {y}</a>' for y, m in keys[:36])
        body = "".join(
            f'<h2 id="m{y}-{m}">{months[m-1]} {y}</h2><ul>' + "".join(
                f'<li{" data-q=1" if a.quick else ""}><time datetime="{a.date.isoformat()}">{esc(fmt_date(a.date))} &middot; {esc(a.category)}{" &middot; " + esc(self.cfg.get("quick_name") or "Sparks") if a.quick else ""}</time><a href="../a/{a.slug}.html">{esc(a.title)}</a></li>'
                for a in groups[(y, m)]) + "</ul>" for y, m in keys)
        n = sum(len(v) for v in groups.values())
        html_ = (f'<div class="wrap narrow archive"><h1>All articles</h1><p class="lead">Every story published on {esc(cfg["site_name"])}: {n} articles, newest first.</p>'
                 f'<div class="afilter" role="group" aria-label="Show"><button type="button" data-f="" class="on">All</button><button type="button" data-f="a">Articles</button>'
                 f'<button type="button" data-f="q">{esc(cfg.get("quick_name") or "Sparks")}</button></div>'
                 f'<nav class="ajump" aria-label="Jump to a month">{jump}</nav><div id="alist">{body}</div></div>'
                 '<script>document.querySelectorAll(".afilter button").forEach(function(b){b.onclick=function(){var f=b.dataset.f;'
                 'document.querySelectorAll(".afilter button").forEach(function(x){x.classList.toggle("on",x===b)});'
                 'document.querySelectorAll("#alist li").forEach(function(li){li.hidden=f==="q"?!li.dataset.q:f==="a"?!!li.dataset.q:false});'
                 'document.querySelectorAll("#alist h2").forEach(function(h){var u=h.nextElementSibling;h.hidden=!u.querySelector("li:not([hidden])")})}})</script>')
        ld = {"@context": "https://schema.org", "@type": "CollectionPage", "name": f"All articles | {cfg['site_name']}",
              "url": f"{base}/archive/index.html" if base else None, "isPartOf": {"@id": f"{base}/#org"} if base else None}
        return self.page("All articles", html_, "../", desc=f"Every article published on {cfg['site_name']}, newest first: {n} stories on science, technology, society and culture.",
                         path="archive/index.html", ld={k: v for k, v in ld.items() if v})

    def series_pages(self):
        """(path, html) for the series overview and one playlist page per series."""
        sm = self.series_map()
        if not sm:
            return []
        out = []
        ordered = sorted(sm.items(), key=lambda kv: (list(SERIES_META).index(kv[0]) if kv[0] in SERIES_META else 999, kv[1]["title"]))
        cards = ""
        for sl, m in ordered:
            first = m["items"][0]
            cards += (f'<article class="card m"><a href="{sl}.html"><div class="thumb">{self.picture(first, "../")}</div><div class="ct">'
                      f'<p class="meta"><span class="cat">Series &middot; {len(m["items"])} part{"s" if len(m["items"]) != 1 else ""}</span></p><h3>{esc(m["title"])}</h3>'
                      f'{"<p class=ex>" + esc(m["description"]) + "</p>" if m["description"] else ""}</div></a></article>')
        out.append(("series/index.html", self.page("Series", f'<div class="wrap"><h1 class="pagetitle">Series</h1>'
            f'<p class="lead">Stories told in parts. Pick a series and read it in order, like a playlist.</p><div class="grid3">{cards}</div></div>',
            "../", desc="Article series", path="series/index.html")))
        for sl, m in ordered:
            rows = "".join(
                f'<li><a href="../a/{x.slug}.html"><span class="sn">{n}</span><span class="st"><b>{esc(x.title)}</b>'
                f'<small>{esc(x.category)} &middot; {x.read_min} min &middot; {esc(fmt_date(x.date))}</small></span>'
                f'<span class="thumb">{self.picture(x, "../")}</span></a></li>' for n, x in enumerate(m["items"], 1))
            mins = sum(x.read_min for x in m["items"])
            body = (f'<div class="wrap narrow serpage"><p class="skick"><a href="index.html">Series</a></p><h1>{esc(m["title"])}</h1>'
                    f'{"<p class=lead>" + esc(m["description"]) + "</p>" if m["description"] else ""}'
                    f'<p class="count">{len(m["items"])} part{"s" if len(m["items"]) != 1 else ""} &middot; about {mins} min in total</p>'
                    f'<a class="btn-start" href="../a/{m["items"][0].slug}.html">Start with part 1 &rsaquo;</a><ol class="playlist">{rows}</ol></div>')
            out.append((f"series/{sl}.html", self.page(m["title"], body, "../", desc=m["description"] or f'{m["title"]}: a series from {self.cfg["site_name"]}', path=f"series/{sl}.html")))
        return out

    def sparks_page(self):
        cfg = self.cfg; qn = cfg.get("quick_name") or "Sparks"
        items = [a for a in self.arts if a.quick and not a.is_embed]
        grid = "".join(self.card(a, "../") for a in items) or '<p class="count">Nothing here yet.</p>'
        body = (f'<div class="wrap"><h1 class="pagetitle">{esc(qn)}</h1>'
                f'<p class="lead">Short reads: the news in a few minutes or less. Each one still sits in its own section.</p>'
                f'<p class="count">{len(items)} short read{"s" if len(items) != 1 else ""}</p><div class="grid3">{grid}</div></div>')
        return self.page(qn, body, "../", desc=f"{qn}: short reads from {cfg['site_name']}", path="sparks/index.html", active="sparks")

    def ai_files_on(self):
        seo = self.cfg["seo"]
        return bool(self.cfg["base_url"]) and not self.embed and not self.locked() and bool(seo.get("indexing")) and not seo.get("block_ai_crawlers")

    def article_md(self, a):
        base = self.cfg["base_url"].rstrip("/")
        meta = [f"Source: {self.cfg['site_name']}", f"URL: {base}/a/{a.slug}.html", f"Published: {a.date.date().isoformat()}"]
        if a.updated and a.updated > a.date:
            meta.append(f"Updated: {a.updated.date().isoformat()}")
        meta.append(f"Section: {a.category}")
        if a.author and not self.hide_names():
            meta.append(f"Author: {a.author}")
        head = [f"# {a.title}", ""] + ([f"_{a.subtitle}_", ""] if a.subtitle else [])
        return "\n".join(head + ["\n".join(meta), "", md_text(a.body_html)]) + "\n"

    def llms_full(self, skip=(), limit=60):
        cfg = self.cfg
        out = [f"# {cfg['site_name']}: full text of recent articles", "", f"> {cfg['seo'].get('about') or cfg['tagline']}", "",
               "Quote with a link back to the URL given for each article.", ""]
        for a in [x for x in self.arts if x.slug not in skip and not x.is_embed][:limit]:
            out += ["---", "", self.article_md(a)]
        return "\n".join(out)

    def llms_txt(self, skip=()):
        """llms.txt: a short plain-text guide for AI assistants (what this site is, where the articles are)."""
        cfg = self.cfg; seo = cfg["seo"]; base = cfg["base_url"].rstrip("/")
        if not base:
            return None
        o = [f"# {cfg['site_name']}", "", f"> {seo.get('about') or cfg['tagline']}", "",
             "Articles may be quoted with a link back to the original page.", "", "## Start here", "",
             f"- [Home]({base}/): latest stories", f"- [About]({base}/about/index.html): who we are and our mission",
             f"- [All articles]({base}/archive/index.html): every article, newest first",
             f"- [Sitemap]({base}/sitemap.xml)", f"- [RSS feed]({base}/feed.xml)",
             f"- [Full text of the latest articles]({base}/llms-full.txt)", "", "## Sections", ""]
        o += [f"- [{c['name']}]({base}/c/{sl}.html)" for sl, c in self.cats.items()]
        o += ["", "## Latest articles", ""]
        o += [f"- [{a.title}]({base}/a/{a.slug}.html): {a.excerpt}" for a in [x for x in self.arts if x.slug not in skip and not x.is_embed][:40]]
        return "\n".join(o) + "\n"

    def impressum_page(self):
        cfg = self.cfg; im = cfg.get("impressum") or {}
        rows = [("Media owner and publisher", im.get("owner")), ("Legal form", im.get("legal_form")), ("Address", im.get("address")),
                ("Email", im.get("email")), ("Phone", im.get("phone")), ("VAT ID (UID)", im.get("uid")),
                ("Commercial register", im.get("register")), ("Editor in chief / responsible for content", im.get("responsible")),
                ("Supervisory authority", im.get("supervisory")), ("Basic editorial line (Grundlegende Richtung)", im.get("purpose"))]
        dl = "".join(f'<dt>{esc(k)}</dt><dd>{esc(v).replace(chr(10), "<br>")}</dd>' for k, v in rows if v)
        if im.get("email"):
            dl = dl.replace(esc(im["email"]), f'<a href="mailto:{esc(im["email"])}">{esc(im["email"])}</a>', 1)
        extra = f'<p>{esc(im["extra"]).replace(chr(10), "<br>")}</p>' if im.get("extra") else ""
        body = (f'<div class="wrap narrow impressum"><h1>Impressum</h1><p class="lead">Legal notice according to § 5 E-Commerce Act (ECG), § 25 Media Act (MedienG) and § 14 Commercial Code (UGB).</p>'
                f'<dl>{dl or "<dt>Details</dt><dd>Not yet filled in.</dd>"}</dl>{extra}'
                f'<h2>Liability for content and links</h2><p>We take care to keep the content of this website correct and up to date, but cannot guarantee it. '
                f'Links to external websites are checked when they are set; we have no influence on their content and are not responsible for it.</p>'
                f'<h2>Copyright</h2><p>The content of this website is protected by copyright. Quoting with a link back to the original page is welcome; other use needs our permission.</p></div>')
        return self.page("Impressum", body, "../", desc=f"Impressum and legal notice of {cfg['site_name']}", path="impressum/index.html")

    def privacy_page(self):
        cfg = self.cfg; locked = self.locked(); li = []
        li.append("<li><b>Your choices on this device.</b> Theme and tab-ticker choices are kept in your own browser (local storage) so the site can remember them. They never leave your device and contain no personal data.</li>")
        if locked:
            li.append("<li><b>Lockdown mode is on.</b> This site does not run polls, newsletter sign-up or live radio and TV, and it makes no requests to any database or third-party service while you read. Embedded videos are shown as plain links. Your browser only talks to this website's own server.</li>")
            li.append("<li><b>Images.</b> A few images may be hosted elsewhere; if so, your browser asks that host for the picture (your IP address is visible to it). Referrer details are not sent.</li>")
        else:
            if self.polls_on():
                li.append("<li><b>Polls.</b> To count one vote per person, a random code is stored in your browser and sent with your vote. It is not linked to your name or email.</li>")
            if self.nl_on():
                li.append("<li><b>Newsletter.</b> If you sign up, we store your email address (and name, if given) to send the newsletter. You confirm by email first and every email has an unsubscribe link, which deletes nothing else about you because nothing else is collected.</li>")
            if self.live_on():
                li.append("<li><b>Live radio and TV.</b> Pressing play connects your browser to our streaming provider (LiveKit), which sees your IP address. If we play a YouTube video on air, YouTube&rsquo;s player (privacy-enhanced mode) also loads while you watch, and YouTube then sees your IP address.</li>")
                if self.cfg["live"].get("banner"):
                    li.append("<li><b>Live banner.</b> While you read, your browser asks our database every 30 seconds whether a broadcast is on air, so we can show a &ldquo;We are live&rdquo; banner. The database sees your IP address; nothing is stored about you.</li>")
            if db_settings(cfg)[0]:
                li.append("<li><b>Who is online.</b> While a page is open it tells us every 45 seconds that someone is there, using the same daily fingerprint as the visit statistics and no page address. It is deleted after ten minutes and switches off with the statistics.</li>"
                          "<li><b>Visit statistics.</b> We count page views, visits, unique visitors and countries without cookies and without storing anything in your browser. For each page we keep the time, its address, the country, the type of device and the name of the site that linked to it. To tell visitors apart for one day, your IP address and browser type are turned into a scrambled code with a secret that changes daily and is then deleted; the IP address itself is not stored. The data stays in our own database (no advertising or analytics company receives it) and is deleted after about two years. You can switch this off under Cookie settings.</li>")
            li.append("<li><b>Articles.</b> Embedded videos (YouTube, privacy-enhanced mode) load only on pages that include one; the provider then sees your IP address. Share buttons contact the social network only when you click them.</li>")
        if self.research_on():
            li.append("<li><b>Research search (SparkSearch).</b> When you choose &ldquo;Research papers&rdquo; and confirm, your browser sends your search words directly to OpenAlex, Crossref, Semantic Scholar and Europe PMC, which see your IP address. We never see or store your searches. Saved papers stay in your own browser.</li>")
        if self.community_on():
            li.append('<li><b>Community.</b> If you join, we store your account and what you post. Details, your rights and how to delete everything are in the <a href="../community/rules.html#privacy">community privacy notice</a>.</li>')
        if self.feed_on():
            li.append("<li><b>Community feed.</b> Your age confirmation, the things you like or save, what you have already seen, your daily streak, quiz score and posts you have hidden are saved in your browser. If you are a community member, your likes, comments and reports are also stored with your account; others see only totals and your comments. Deleting your community account removes them. The items and their pictures from Wikimedia Commons are collected when the website is built, so your browser does not contact their sources unless you open a link. Suggestions and anonymous posts you send are stored without your name and checked by our editors; an approved post is public. To have yours removed, report it or email us.</li>")
        if self.hide_names():
            li.append("<li><b>Our team.</b> Names of individual authors and editors are not published on this site; articles are credited to the newsroom.</li>")
        ad_items = [x for x in (cfg.get("ads") or {}).get("items", []) if (cfg.get("ads") or {}).get("enabled")]
        if any(x["kind"] == "adsense" for x in ad_items):
            li.append("<li><b>Advertising.</b> Google AdSense may load advertising on this website. When an ad is requested, Google may receive your IP address and use cookies or similar technologies to provide and measure advertisements. See Google's privacy information for details.</li>")
        # Do not publish blanket claims about the absence of advertising or tracking.
        # Disclose specific services above when they are enabled.
        who = f'<p>Questions about your data, or want your newsletter record deleted? Write to <a href="mailto:{esc(cfg["privacy"]["contact"])}">{esc(cfg["privacy"]["contact"])}</a>.</p>' if cfg["privacy"].get("contact") else ""
        body = f'<div class="wrap prefspage"><h1>Privacy</h1><p class="lead">What {esc(cfg["site_name"])} stores about you, in plain words.</p><ul class="privlist">{"".join(li)}</ul>{who}</div>'
        head_len = len('<div class="wrap prefspage">')
        body = '<div class="wrap prefspage">' + translated_page(body[head_len:-len('</div>')]) + '</div>'
        return self.page("Privacy", body, "../")

    def badge_page(self):
        url, key = db_settings(self.cfg)
        data = json.dumps({"url": url, "key": key, "site": self.cfg["site_name"]}, ensure_ascii=False).replace("</", "<\\/")
        body = (f'<div class="wrap badgepage"><div id="badge-out" class="bcheck">Checking badge…</div>'
                f'<script type="application/json" id="badge-data">{data}</script>'
                f'<script src="../assets/badge.js?v={asset_ver("badge.js")}" defer></script></div>')
        return self.page("Staff badge check", body, "../")

    def guest_page(self):
        url, key = db_settings(self.cfg)
        data = json.dumps({"url": url, "anon_key": key}, ensure_ascii=False).replace("</", "<\\/")
        body = (f'<div class="wrap guestpage"><div id="guest-app"></div>'
                f'<script type="application/json" id="guest-data">{data}</script>'
                f'<script src="../assets/guest.js?v={asset_ver("guest.js")}" defer></script></div>')
        return self.page("Join the show", body, "../").replace("<head>", '<head><meta name="robots" content="noindex,nofollow,noarchive">', 1)

    def polls_on(self):
        return not self.locked() and bool(self.cfg.get("polls", {}).get("enabled")) and bool(db_settings(self.cfg)[0])

    def live_on(self):
        return not self.locked() and bool(self.cfg["live"].get("enabled")) and bool(db_settings(self.cfg)[0])

    def live_page(self):
        url, key = db_settings(self.cfg)
        mb = self.cfg.get("_main_base", self.cfg["base_url"].rstrip("/"))
        up = "../../../" if self.embed else "../"
        labels = {p["slug"]: {"name": p["name"], "main": p["main"],
                              "url": p["url"] or (f"{mb}/p/{p['slug']}/live/index.html" if mb else f"{up}p/{p['slug']}/live/index.html")}
                  for p in self.cfg.get("partners", [])}
        conf = json.dumps({"url": url, "anon_key": key, "labels": labels, "embed": self.embed}).replace("</", "<\\/")
        ctl = ('<div class="ctl"><button class="lbtn" type="button" hidden aria-label="{verb}"><span class="ic"><i class="ico ico-play" aria-hidden="true"></i></span><span class="tx">{verb}</span></button>'
               '<button class="lmute" type="button" aria-label="Mute" aria-pressed="false" hidden><i class="ico ico-volume" aria-hidden="true"></i></button>'
               '<input class="lvol" type="range" min="0" max="100" value="80" aria-label="Volume" hidden>{extra}</div>')
        tv = ('<section class="livecard tvc" data-kind="tv" aria-label="Live TV"><div class="stage"><video class="lmedia" playsinline></video>'
              '<div class="poster"><span class="ps">Off air</span><span class="pm">Live TV is not broadcasting right now.</span></div>'
              '<span class="lstate off">Off air</span><span class="ltime" hidden></span></div>'
              + ctl.format(verb="Watch live", extra='<button class="lfs" type="button" aria-label="Full screen" hidden>&#x26F6;</button>') +
              '<p class="ltopic" hidden></p><h2 class="ltitle">Live TV</h2><p class="lsub"></p><ol class="lnext" hidden></ol><p class="lmsg" role="status" aria-live="polite"></p></section>')
        radio = ('<section class="livecard radc" data-kind="radio" aria-label="Live radio"><div class="rtop"><span class="lstate off">Off air</span><span class="ltime" hidden></span></div>'
                 '<div class="eq" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>'
                 '<audio class="lmedia" hidden></audio><p class="ltopic" hidden></p><h2 class="ltitle">Live radio</h2><p class="lnow" hidden></p><p class="lsub">Live radio is not broadcasting right now.</p><ol class="lnext" hidden></ol>'
                 + ctl.format(verb="Listen live", extra="") + '<p class="lmsg" role="status" aria-live="polite"></p></section>')
        more = "".join(self.card(a, "../", "m") for a in self.arts[:3])
        more = (f'<section class="lvmore"><h2 id="lvmoreh">Meanwhile, the latest stories</h2><div class="grid3">{more}</div></section>' if more else "")
        body = (f'<div class="wrap livepage"><div class="lvhead"><h1>Live</h1><p class="lead">Live TV and radio from {esc(self.cfg["site_name"])}. '
                f'Anyone can listen and watch, no account needed.</p></div>'
                f'<div class="livegrid" data-live="none">{tv}{radio}</div><template id="tpl-tv">{tv}</template><template id="tpl-radio">{radio}</template>{more}'
                f'<script id="spark-live-config" type="application/json">{conf}</script>'
                f'<script src="../assets/live.js?v={asset_ver("live.js")}" defer></script></div>')
        return self.page("Live", body, "../", active="live")

    def community_on(self):
        """The member community (posts, stories, likes, comments). Never on partner copies or in lockdown."""
        url, key = db_settings(self.cfg)
        return bool((self.cfg.get("community") or {}).get("enabled")) and bool(url and key) and not self.embed and not self.locked()

    def feed_on(self):
        """Discover, the full-screen feed. Never on partner copies or in lockdown (it links to other websites)."""
        return bool((self.cfg.get("feed") or {}).get("enabled")) and not self.embed and not self.locked()

    def feed_data(self, out_dir):
        own = []
        newest = sorted((a for a in self.arts if not a.is_embed), key=lambda a: a.date, reverse=True)
        for rank, a in enumerate(newest[:40]):
            src = self.img(a.image_raw, "../")
            if src.startswith("data:"):   # pictures pasted into the data would bloat the feed
                src = ""
            it = feed.item("read", feed.topic_of(a.category + " " + a.title), feed._clean(a.excerpt, 200), title=a.title,
                           source=f"{MAIN_NAME} \u00b7 {a.category}", url=f"../a/{a.slug}.html", img=src,
                           credit=image_credit(a.image_raw, self.cfg["site_name"], self.cfg.get("base_url", "")) if src else "")
            own.append(dict(it, ours=True, rank=rank))
        items = feed.curate(own, self.now, out_dir=out_dir)
        gone = self.feed_removed()
        items = [i for i in items if i["id"] not in gone]
        return {"items": items, "stories": feed.stories(items, self.now)}

    def feed_removed(self):
        """Posts a moderator has deleted from the feed; they are left out of new builds as well."""
        url, key = db_settings(self.cfg)
        if not (url and key):
            return set()
        try:
            req = urllib.request.Request(f"{url}/rest/v1/feed_overrides?select=item&action=eq.hide&limit=5000",
                                         headers={"apikey": key, "Authorization": f"Bearer {key}"})
            with urllib.request.urlopen(req, timeout=15) as r:
                return {row["item"] for row in json.load(r)}
        except Exception as e:  # the browser hides them anyway
            print(f"Discover: removed posts not read ({e})")
            return set()

    def feed_page(self):
        """Full screen like the community app: its own top bar, no news header or footer."""
        url, key = db_settings(self.cfg)
        db = self.community_on()
        data = json.dumps({"url": url if db else "", "key": key if db else "", "community": db, "rev": BUILD_REV, "spark": SPARK_PATH,
                           "site": self.cfg["site_name"], "slogan": self.cfg["tagline"], "left": self.cfg["logo_left"], "right": self.cfg["logo_right"],
                           "seasonal": self.cfg.get("seasonal_theme")}, ensure_ascii=False).replace("</", "<\\/")
        hd = self.head("Community", "../", desc=f"The {self.cfg['site_name']} community: science and culture posts, stories, facts and reading tips. Follow topics and people, like and comment.", path="feed/index.html")
        hd = hd.replace('content="width=device-width,initial-scale=1"', 'content="width=device-width,initial-scale=1,viewport-fit=cover"', 1)
        m_head, m_top, m_tail = self.maint_parts("../")
        supa = '<script src="../assets/vendor/supabase.js" defer></script>' if db else ""
        return (hd.replace("</head>", m_head + "</head>", 1)
                + f'<body class="fdapp">{m_top}<link rel="stylesheet" href="../assets/feed.css?v={asset_ver("feed.css")}">'
                f'<div id="feed-app"><p class="wrap">Loading the community&hellip;</p></div>'
                f'<noscript><p class="wrap">The community needs JavaScript. <a href="../index.html">Back to the news</a></p></noscript>'
                f'<script type="application/json" id="feed-data">{data}</script>{supa}'
                f'<script src="../assets/fields.js?v={asset_ver("fields.js")}" defer></script>'
                f'<script src="../assets/media.js?v={asset_ver("media.js")}" defer></script>'
                f'<script src="../assets/keep.js?v={asset_ver("keep.js")}" defer></script>'
                f'<script src="../assets/offline.js?v={asset_ver("offline.js")}" defer></script>'
                f'<script src="../assets/dm.js?v={asset_ver("dm.js")}" defer></script>'
                f'<script src="../assets/feed.js?v={asset_ver("feed.js")}" defer></script>'
                f'<script src="../assets/consent.js?v={asset_ver("consent.js")}" defer></script>{m_tail}</body></html>')

    def counted(self, html):
        """Add the visit counter to every page that carries the cookie banner (so locked-down copies are never counted)."""
        url, key = db_settings(self.cfg)
        host = re.sub(r"^https?://(www\.)?|/.*$", "", self.cfg["base_url"])
        m = re.search(r'<script src="([^"]*)assets/consent\.js', html)
        if not (url and key and host and m):
            return html
        tag = (f'<script src="{m.group(1)}assets/stats.js?v={asset_ver("stats.js")}" data-u="{esc(url)}" data-k="{esc(key)}" '
               f'data-host="{esc(host)}" defer></script>')
        head, sep, tail = html.rpartition("</body>")
        return head + tag + sep + tail if sep else html

    def community_promo(self, where, root):
        """The advertisement for the community app on the main pages. Controlled in the editor under Settings > Community promotion."""
        p = {**COMMUNITY_PROMO_DEFAULT, **(self.cfg.get("community_promo") or {})}
        if not p["enabled"] or not self.community_on() or where not in (p.get("where") or []):
            return ""
        feats = "".join(f"<li>{t}</li>" for t in ("Posts and notes", "24-hour stories", "Likes and comments", "Featured on the main site"))
        phone = ""
        if p["phone"] and where != "article":
            phone = ('<div class="cpphone" aria-hidden="true"><div class="cpscr"><div class="cpbar"><b>Community</b><i></i></div>'
                     '<div class="cpst"><s></s><s></s><s></s><s></s><s></s></div>'
                     '<div class="cpcard"><div class="cpwho"><span class="cpav"></span><span class="cpl w40"></span></div><span class="cpl w90 t"></span><span class="cpl w60"></span>'
                     '<div class="cpimg"></div><div class="cpacts"><span><i class="ico ico-heart" aria-hidden="true"></i> 128</span><span><i class="ico ico-comment" aria-hidden="true"></i> 24</span><span><i class="ico ico-bookmark" aria-hidden="true"></i></span></div></div>'
                     '<div class="cpcard"><div class="cpwho"><span class="cpav"></span><span class="cpl w40"></span></div><span class="cpl w90 t"></span><span class="cpl w75"></span>'
                     '<div class="cpacts"><span><i class="ico ico-heart" aria-hidden="true"></i> 56</span><span><i class="ico ico-comment" aria-hidden="true"></i> 9</span></div></div>'
                     '<div class="cptab"><i class="on"></i><i></i><i class="plus"></i><i></i><i></i></div></div></div>')
        badge = f'<span class="cpbadge">{esc(p["badge"])}</span>' if p["badge"] else ""
        return (f'<section class="cpromo cp-{p["style"]} cp-{where}{" cp-nophone" if not phone else ""}" aria-label="{esc(self.cfg["site_name"])} Community">'
                f'<div class="wrap cpin"><div class="cptext">{badge}<h2>{esc(p["headline"])}</h2><p>{esc(p["text"])}</p>'
                f'<ul class="cpfeat">{feats}</ul>'
                f'<a class="cpbtn" href="{root}community/index.html">{esc(p["button"])} <span aria-hidden="true">&rarr;</span></a>'
                f'<small>Free &middot; Join in a minute &middot; You keep the rights to your work</small></div>{phone}</div></section>')

    def community_page(self):
        """The community as its own app: no news header or footer, its own bar, and it can be added to a phone's home screen."""
        url, key = db_settings(self.cfg)
        data = json.dumps({"url": url, "key": key, "version": COMMUNITY_TERMS, "contact": self.cfg["privacy"].get("contact", ""),
                           "site": self.cfg["site_name"], "home": "../index.html", "feed": self.feed_on(), "spark": SPARK_PATH,
                           "slogan": self.cfg["tagline"], "left": self.cfg["logo_left"], "right": self.cfg["logo_right"],
                           "seasonal": self.cfg.get("seasonal_theme")}, ensure_ascii=False).replace("</", "<\\/")
        meta = ('<link rel="manifest" href="manifest.webmanifest"><meta name="mobile-web-app-capable" content="yes">'
                '<meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Community">')
        hd = self.head("Community", "../", desc=f"The {self.cfg['site_name']} community: posts, stories and conversations by readers.", path="community/index.html", meta=meta)
        cons = "" if self.locked() else f'<script src="../assets/consent.js?v={asset_ver("consent.js")}" defer></script>'
        return (hd + f'<body class="cmapp"><link rel="stylesheet" href="../assets/community.css?v={asset_ver("community.css")}">'
                f'<div class="cm" id="community-app"><p class="cm-empty">Loading the community&hellip;</p></div>'
                f'<noscript><p class="cm cm-empty">The community needs JavaScript.</p></noscript>'
                f'<script type="application/json" id="community-data">{data}</script>'
                f'<script src="../assets/vendor/supabase.js" defer></script>'
                f'<script src="../assets/fields.js?v={asset_ver("fields.js")}" defer></script>'
                f'<script src="../assets/community.js?v={asset_ver("community.js")}" defer></script>{cons}</body></html>')

    def community_manifest(self):
        name = self.cfg["site_name"] + " Community"
        start, scope = ("../feed/index.html", "../") if self.feed_on() else ("./index.html", "./")
        return json.dumps({"name": name, "short_name": "Community", "start_url": start, "scope": scope, "display": "standalone",
                           "background_color": "#ffffff", "theme_color": "#110c4a",
                           "icons": [{"src": "../assets/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"},
                                     {"src": "../assets/apple-touch-icon.png", "sizes": "180x180", "type": "image/png"}]}, ensure_ascii=False)

    def community_rules_page(self):
        name = esc(self.cfg["site_name"])
        contact = self.cfg["privacy"].get("contact", "")
        mail = f'<a href="mailto:{esc(contact)}">{esc(contact)}</a>' if contact else 'the address in our <a href="../impressum/index.html">Impressum</a>'
        body = (f'<link rel="stylesheet" href="../assets/community.css?v={asset_ver("community.css")}"><div class="cm-rules">'
                f'<h1>Community rules and privacy</h1><p>Version {COMMUNITY_TERMS}</p>'
                '<h2>What belongs here</h2><p>Share what you like: ideas, questions, photos, books, places, projects, science, culture and everyday discoveries. Say where a fact comes from. Editors remove what breaks the rules below.</p>'
                '<h2>Rules</h2><ul>'
                '<li>You must be at least 14 years old.</li>'
                '<li>Be respectful. No harassment, hate, threats, sexual content involving anyone, or incitement to violence.</li>'
                '<li>Post nothing illegal, and only text and pictures you have the right to share. Credit your sources.</li>'
                '<li>Do not share private information or pictures of other people without their permission.</li>'
                '<li>No spam or hidden advertising.</li></ul>'
                f'<p>You keep the rights to what you write. You allow {name} to show it in the community while it is there. It appears on the main website only if you tick the permission on that post, and you can withdraw that at any time.</p>'
                f'<h2>Moderation</h2><p>Anyone who has joined can report content; you can also write to {mail}. Editors and admins may hide content or block accounts that break these rules or the law. The author is shown the reason on hidden posts and can object by writing to {mail}.</p>'
                '<h2 id="privacy">Privacy notice (GDPR)</h2>'
                f'<p>The controller is the media owner named in our <a href="../impressum/index.html">Impressum</a>. Questions and requests: {mail}.</p><ul>'
                '<li><b>What we store:</b> your email address (sign-in only), your name, username, picture and description, your posts, stories, chat messages, comments, likes, saved posts, follows and reports, and when you gave your consent.</li>'
                '<li><b>Why and on what basis:</b> to run your account and the community (Art. 6(1)(b) GDPR, and your consent, Art. 6(1)(a)); publishing on the main website only with your consent; moderation and security (Art. 6(1)(c) and (f)).</li>'
                '<li><b>Who can see it:</b> posts, stories, chat messages, comments and your profile are public. Who liked, saved or followed is not shown to others, only totals. Your email address is never shown. Editors and admins see reports, and published content. Private messages and groups are seen by the people in them; they are not end-to-end encrypted, so whoever runs the database could technically read them, and moderators see a message only when someone in that chat reports it.</li>'
                '<li><b>Where it is kept:</b> with Supabase, our database and file host, on servers in the EU (Stockholm). Sign-in emails are sent through its email service. No advertising or analytics profiles are built from your community data.</li>'
                '<li><b>How long:</b> until you delete it or your account. Stories are hidden after 24 hours; they are erased, with their pictures, the next time you visit. Backups expire on the host&rsquo;s normal schedule.</li>'
                '<li><b>Your rights:</b> access, correction, erasure, restriction, portability, objection and withdrawing consent at any time. Under <i>Profile and privacy</i> you can download your data and delete your account yourself. You may also complain to the Austrian Data Protection Authority (Datenschutzbeh&ouml;rde, dsb.gv.at).</li>'
                '<li><b>Followers, notifications and sounds:</b> people you follow can see that you follow them. Your notifications list is visible only to you. A sound from the free library Openverse is fetched from its source only when you search or play it; that provider then sees your IP address.</li>'
                '<li><b>On this device:</b> so the feed can be read offline, your browser keeps a copy of it and of pictures you have seen. Chat notifications are shown only if you turn them on. When you sign in, your browser keeps a sign-in token until you sign out. It is needed for the community to work.</li></ul></div>')
        hd = self.head("Community rules and privacy", "../", path="community/rules.html")
        feed = "../feed/index.html" if self.feed_on() else "index.html"
        top = (f'<header class="cm-top"><div class="cm-lead"><a class="cm-back" href="{feed}" aria-label="Back"><i class="ico ico-chevron-left" aria-hidden="true"></i></a>'
               f'<a class="cm-brand" href="{feed}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="{SPARK_PATH}"/></svg>'
               f'<span><b>{esc(self.cfg["logo_left"])}</b>{esc(self.cfg["logo_right"])}</span><small>{esc(self.cfg["tagline"])}</small></a></div></header>')
        cons = "" if self.locked() else f'<script src="../assets/consent.js?v={asset_ver("consent.js")}" defer></script>'
        shell = '<div class="cm">' + top + '<div class="cm-rules">'
        body = body.replace('<div class="cm-rules">', shell, 1) + "</div>"
        return f'{hd}<body class="cmapp">{body}{cons}</body></html>'

    def header(self, root, active=""):
        cfg = self.cfg
        links = [
            f'<a href="{root}c/{slug}.html"{" class=on aria-current=page" if slug == active else ""}>{esc(c["name"])}</a>'
            for slug, c in self.cats.items()]
        pl = (self.partner(self.embed) or {}).get("logo") if self.embed else ""
        if pl:
            logo = (f'<a class="logo plogo" href="{root}index.html" aria-label="{esc(cfg["site_name"])} home">'
                    f'<img src="{esc(pl)}" alt="{esc(cfg["site_name"])}" height="44"></a>')
        elif cfg["logo_left"]:
            tm = "<sup>™</sup>" if "™" in cfg["site_name"] else ""
            logo = (f'<a class="logo" href="{root}index.html" aria-label="{esc(cfg["site_name"])} home">'
                    f'<img class="spark" src="{root}assets/logo.png?v={asset_ver("logo.png")}" width="40" height="40" alt="">'
                    f'<span><b>{esc(cfg["logo_left"])}</b>{esc(cfg["logo_right"])}{tm}'
                    + (f'<small class="slogan">{esc(cfg["tagline"])}</small>' if cfg["tagline"] and len(cfg["tagline"]) <= 40 and not self.embed else "")
                    + '</span></a>')
        else:
            logo = f'<a class="logo" href="{root}index.html">{esc(cfg["site_name"])}</a>'
        n = cfg["nav_max"]
        nav = "".join(links[:n])
        if len(links) > n:
            more_on = " on" if any("class=on" in l for l in links[n:]) else ""
            nav += (f'<details class="more"><summary class="{more_on.strip()}">More</summary>'
                    f'<div class="morep wrap">{"".join(links[n:])}</div></details>')
        mine = (self.partner(self.embed) or {}) if self.embed else {}
        links = links + [f'<a href="{root}pages/{pg["slug"]}.html">{esc(pg["title"])}</a>' for pg in mine.get("pages") or []] \
            + [f'<a href="{esc(m["url"])}" rel="noopener noreferrer" target="_blank">{esc(m["label"])}</a>' for m in mine.get("menu") or []]
        nt = mine.get("notice") or {}
        notice = ""
        if nt.get("text"):
            inner = f'<a href="{esc(nt["link"])}" style="color:inherit">{esc(nt["text"])}</a>' if nt.get("link") else esc(nt["text"])
            notice = f'<div style="background:var(--spark);color:var(--on-accent,#fff);text-align:center;padding:8px 14px;font-weight:600">{inner}</div>'
        livelink = (f'<a class="livelink{" on" if active == "live" else ""}" href="{root}live/index.html"><i></i>Live</a>'
                    if self.live_on() else "")
        main_base = self.cfg.get("_main_base", "")
        netbar = (f'<div class="netbar"><div class="wrap"><a href="{esc(main_base or "https://www.sparknews.cc")}/">&lsaquo; {esc(MAIN_NAME)}</a>'
                  f'<span>Student media, powered by {esc(MAIN_NAME)}</span></div></div>') if self.embed and mine.get("powered", True) else ""
        commlink = f'<a class="{"on" if active == "community" else ""}" href="{root}community/index.html">Community</a>' if self.community_on() else ""
        if self.feed_on():          # the community and the feed are one place
            commlink = f'<a class="{"on" if active == "community" else ""}" href="{root}feed/index.html">Community</a>'
        feedlink = ""
        qn_ = self.cfg.get("quick_name") or "Sparks"
        sparklink = (f'<a class="sparklink{" on" if active == "sparks" else ""}" href="{root}sparks/index.html">{esc(qn_)}</a>'
                     if any(a.quick and not a.is_embed for a in self.arts) else "")
        return f'''<body{' class="partner"' if self.embed else ''}><a class="skip" href="#main">Skip to content</a>{netbar}{notice}
<header class="top"><div class="wrap bar">
<span class="dateline">{self.now.strftime("%A, %B ") + str(self.now.day) + self.now.strftime(", %Y")}</span>
{logo}
<div class="tools"><button class="search-trigger" type="button" aria-label="Open SparkNews search" aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K"><i class="ico ico-search" aria-hidden="true"></i><span>Search</span><kbd>⌘ K</kbd></button><button class="theme" type="button" aria-label="Switch light / dark mode" title="Light / dark"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path fill="currentColor" d="M12 3.5a8.5 8.5 0 0 1 0 17z"/></svg></button></div>
</div>
</header><div class="navbar"><nav class="wrap menu" aria-label="Sections"><a href="{root}index.html"{" class=on" if active == "" else ""}>Home</a>{livelink}{commlink}{feedlink}{sparklink}{nav}</nav></div>'''

    def footer(self, root):
        cfg = self.cfg
        cats = "".join(f'<a href="{root}c/{s}.html">{esc(c["name"])}</a>' for s, c in self.cats.items())
        extra = f"<p>{esc(cfg['footer_text'])}</p>" if cfg["footer_text"] else ""
        mine = (self.partner(self.embed) or {}) if self.embed else {}
        own = [(pg["title"], f'{root}pages/{pg["slug"]}.html') for pg in mine.get("pages") or []]
        own += [(k.title(), v) for k, v in (mine.get("social") or {}).items()]
        if mine.get("contact"):
            own.append(("Contact", mine["contact"]))
        if own:
            extra += "<p>" + " &middot; ".join(f'<a href="{esc(u)}">{esc(t)}</a>' for t, u in own) + "</p>"
        return (f'{self.nlbox(root)}<footer class="foot"><div class="wrap"><a class="flogo" href="{root}index.html"><img src="{root}assets/logo.png?v={asset_ver("logo.png")}" width="36" height="36" alt=""><span>{esc(cfg["site_name"])}</span></a><div class="fcats">{cats}</div>{extra}'
                f'<p><a href="{root}settings/index.html">Settings</a> &middot; <a href="{root}about/index.html">About</a>{"" if self.embed else f' &middot; <a href="{root}archive/index.html">All articles</a>{(' &middot; <a href="' + root + 'sparks/index.html">' + esc(cfg.get("quick_name") or "Sparks") + '</a>') if any(x.quick and not x.is_embed for x in self.arts) else ""} &middot; <a href="{root}library/index.html">Public archive</a> &middot; <a href="{root}research/index.html">Research Lab</a>'}{"" if self.embed or not self.cfg["portfolio"].get("enabled") else f' &middot; <a href="{root}portfolio/index.html">Portfolio</a>'} &middot; <a href="{root}privacy/index.html">Privacy</a> &middot; <a href="{root}impressum/index.html">Impressum</a>{"" if self.locked() else ' &middot; <a href="#" data-cookie-settings>Cookie settings</a>'}</p>'
                f'<p>&copy; {self.now.year} {esc(cfg["site_name"])}. {esc(cfg["tagline"])}.</p>'
                f'{"<p class=powered>Powered by <a href=" + chr(34) + esc(self.cfg.get("_main_base", "") or "https://www.sparknews.cc") + "/" + chr(34) + ">" + esc(MAIN_NAME) + "</a></p>" if self.embed and mine.get("powered", True) else ""}</div></footer>{self.scripts(root)}</body></html>')

    def ticker_entries(self, root):
        t = self.cfg["ticker"]
        out = []
        if t["custom"]:
            for it in t["custom"]:
                text, url = (it, "") if isinstance(it, str) else (it.get("text", ""), it.get("url", ""))
                if text:
                    out.append((text, url if re.match(r"^(https?:)?//|^#", url) or not url else root + url.lstrip("/")))
        else:
            out = [(a.title, self.url(a, root)) for a in self.arts[:t["count"]]]
        return out

    def ticker(self, root):
        t = self.cfg["ticker"]
        items = self.ticker_entries(root)
        if not t["enabled"] or not items:
            return ""
        one = "".join(f'<a href="{esc(u)}">{esc(x)}</a>' if u else f"<span>{esc(x)}</span>" for x, u in items)
        width = sum(len(x) * 7.6 + 56 for x, _ in items)
        dur = max(20, round(width / max(10, t["speed"]), 1))
        return (f'<div class="ticker" role="region" aria-label="Latest headlines"><div class="wrap tk">'
                f'<span class="lbl"><i></i>{esc(t["label"])}</span>'
                f'<div class="tv"><div class="track" style="--dur:{dur}s">'
                f'<div class="set">{one}</div><div class="set" aria-hidden="true">{one}</div></div></div>'
                f'<button class="tpause" type="button" aria-label="Pause ticker" title="Pause / play"><i class="ico ico-pause" aria-hidden="true"></i></button>'
                f'</div></div>')

    def cat_i18n(self):
        """Section names in every language: translated automatically at build time (cached in data/translations.json), so sections follow the visitor's language."""
        if getattr(self, "_cat_i18n", None) is None:
            out = {}
            for c in self.cats.values():
                name = c["name"]
                row = [_tr_get(name, l) or "" for l in PAGE_LANGS]
                if any(row):
                    out[name] = row
            self._cat_i18n = out
        return self._cat_i18n

    def scripts(self, root):
        t = self.cfg["ticker"]
        data = {"items": [x for x, _ in self.ticker_entries(root)], "tab": t["tab"]}
        data["seasonal"] = self.cfg.get("seasonal_theme") or {"enabled": False, "theme": "off", "start": "", "end": ""}
        if self.live_on():
            u, k = db_settings(self.cfg)
            data["live"] = {"url": u, "key": k, "banner": bool(self.cfg["live"].get("banner")), "embed": self.embed}
        nl_tag = ""
        if self.nl_on():
            u, k = db_settings(self.cfg)
            data["nl"] = {"url": u, "key": k}
            nl_tag = f'<script src="{root}assets/newsletter.js?v={asset_ver("newsletter.js")}" defer></script>'
        school_tag = ""
        if self.school_on():
            u, k = db_settings(self.cfg)
            data["school"] = {"url": u, "key": k}
            school_tag = f'<script src="{root}assets/school.js?v={asset_ver("school.js")}" defer></script>'
        polls_tag = ""
        if self.polls_on():
            u, k = db_settings(self.cfg)
            data["polls"] = {"url": u, "key": k}
            polls_tag = f'<script src="{root}assets/polls.js?v={asset_ver("polls.js")}" defer></script>'
        data["listen"] = {"on": bool((self.cfg.get("listen") or {}).get("enabled", True)), "pos": (self.cfg.get("listen") or {}).get("position", "left")}
        if self.cfg.get("ui_language") != "off":
            data["i18n"] = {"def": self.cfg.get("ui_language", "auto"), "site": self.cfg["language"][:2]}
            extra = dict(self.cat_i18n())
            extra.update(self.cfg.get("site_i18n") or {})        # texts the editor translated by hand or with the Settings button win
            if extra:
                data["i18n"]["extra"] = extra
            if any(a.translations for a in self.arts):
                data["i18n"]["tr"] = True
        ads_tag = f'<script src="{root}assets/ads.js?v={asset_ver("ads.js")}" data-rev="{BUILD_REV}" defer></script>' if (self.ads_on() or getattr(self, "_body_ads", False)) else ""
        eggs_tag = '' if self.embed or not self.cfg["eggs"]["enabled"] else f'<script src="{root}assets/eggs.js?v={asset_ver("eggs.js")}" defer></script>'
        blob = json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
        cons = "" if self.locked() else f'<script src="{root}assets/consent.js?v={asset_ver("consent.js")}" defer></script>'
        fresh = ('<script>(function(){try{var r="%s";fetch("%srev.json?t="+Date.now(),{cache:"no-store"}).then(function(x){return x.json()}).then(function(j){'
                 'if(!j||!j.rev||j.rev===r)return;var k="sn-rev-"+j.rev;if(sessionStorage.getItem(k))return;sessionStorage.setItem(k,"1");'
                 'fetch(location.href,{cache:"reload"}).then(function(){location.reload()},function(){})}).catch(function(){})}catch(e){}})()</script>') % (BUILD_REV, root)
        return (fresh + f'<script id="spark-ticker-data" type="application/json">{blob}</script>'
                f'<script src="{root}assets/keep.js?v={asset_ver("keep.js")}" defer></script>'
                f'<script src="{root}assets/site.js?v={asset_ver("site.js")}" defer></script>' + nl_tag + polls_tag + school_tag + cons + ads_tag + eggs_tag
                + f'<script src="{root}assets/fx.js?v={asset_ver("fx.js")}" defer></script>'
                + ("" if self.cfg.get("ui_language") == "off" else f'<script src="{root}assets/i18n.js?v={asset_ver("i18n.js")}" defer></script>'))

    def doodle_banner(self, root):
        if self.embed or self.locked(): return ""
        for d in (self.cfg.get("doodles") or [])[:12]:
            if not isinstance(d, dict) or d.get("status") != "published": continue
            start_at, end_at = parse_dt(d.get("start")), parse_dt(d.get("end"))
            if (start_at and start_at > self.now) or (end_at and end_at <= self.now): continue
            slug = slugify(d.get("slug") or "")
            if not slug: continue
            bg, fg = d.get("banner_bg") or "#17104a", d.get("banner_fg") or "#ffffff"
            banner_html = d.get("banner_html") or ""
            if banner_html:
                return (f'<section class="doodle-banner" style="--doodle-bg:{bg};--doodle-fg:{fg}" aria-label="Featured SparkNews Doodle">'
                        f'<iframe class="doodle-banner-frame" title="{esc(d.get("banner_title") or d.get("title") or "SparkNews Doodle")}" '
                        f'data-doodle-banner="{esc(slug)}" sandbox="allow-scripts" referrerpolicy="no-referrer"></iframe></section>')
            image = d.get("banner_image") or ""
            art = f'<img class="doodle-art" src="{esc(image)}" alt="" loading="lazy">' if image else ""
            kicker = esc(d.get("banner_kicker") or "SPARKNEWS DOODLE")
            title = esc(d.get("banner_title") or d.get("title") or "")
            copy = esc(d.get("banner_text") or d.get("summary") or "")
            cta = esc(d.get("banner_button") or "Explore")
            copy_html = f'<span>{copy}</span>' if copy else ""
            return (f'<section class="doodle-banner" style="--doodle-bg:{bg};--doodle-fg:{fg}" aria-label="Featured SparkNews Doodle">'
                    f'<a class="doodle-banner-link" href="#doodle-{esc(slug)}" data-doodle-open="{esc(slug)}">{art}<span class="doodle-copy"><small>{kicker}</small>'
                    f'<strong>{title}</strong>{copy_html}</span><span class="doodle-cta">{cta} <b aria-hidden="true">↗</b></span></a></section>')
        return ""

    def doodle_parts(self, root):
        """Publish active Doodles as isolated HTML experiences opened in a modal."""
        active = []
        for d in (self.cfg.get("doodles") or [])[:12]:
            if not isinstance(d, dict) or d.get("status") != "published": continue
            slug = slugify(d.get("slug") or "")
            if not slug: continue
            start_at, end_at = parse_dt(d.get("start")), parse_dt(d.get("end"))
            if (start_at and start_at > self.now) or (end_at and end_at <= self.now): continue
            active.append({"slug": slug, "title": d.get("title") or "SparkNews Doodle", "html": d.get("html") or "", "banner_html": d.get("banner_html") or ""})
        if not active: return ""
        data = json.dumps(active, ensure_ascii=False).replace("<", "\\u003c")
        return (f'<script type="application/json" id="doodle-data">{data}</script>'
                f'<script src="{root}assets/doodles.js?v={asset_ver("doodles.js")}" defer></script>')

    def page(self, title, body, root, active="", **kw):
        if title == "" and not kw.get("ld"):
            base = self.cfg["base_url"].rstrip("/")
            kw["ld"] = {"@context": "https://schema.org", "@type": "NewsMediaOrganization", "@id": f"{base}/#org" if base else None,
                        "name": self.cfg["site_name"], "alternateName": name_variants(self.cfg["site_name"]), "url": (base + "/") if base else None,
                        "email": "press@sparknews.cc" if base else None,
                        "contactPoint": {"@type": "ContactPoint", "contactType": "press", "email": "press@sparknews.cc"} if base else None,
                        "logo": (self.cfg["seo"].get("logo") or f"{base}/assets/logo.png") if base else None, "description": self.cfg["seo"].get("about") or self.cfg["tagline"],
                        "sameAs": self.cfg["seo"].get("same_as") or None, "slogan": self.cfg["tagline"],
                        "keywords": ", ".join(clean_keywords(self.cfg["seo"].get("keywords", ""), 500)) or None}
            kw["ld"] = {k: v for k, v in kw["ld"].items() if v}
            if base:
                kw["ld"] = [kw["ld"], {"@context": "https://schema.org", "@type": "WebSite", "name": self.cfg["site_name"], "url": base + "/",
                                       "inLanguage": self.cfg["language"], "publisher": {"@id": f"{base}/#org"},
                                       "potentialAction": {"@type": "SearchAction", "target": f"{base}/search.html?q={{search_term_string}}", "query-input": "required name=search_term_string"}}]
        hd, top, tail = self.head(title, root, **kw), self.header(root, active), ""
        m_head, m_top, m_tail = self.maint_parts(root)
        a_top, a_tail = self.announce_parts(root, title == "")
        hd = hd.replace("</head>", m_head + "</head>", 1)
        top = top.replace("Skip to content</a>", "Skip to content</a>" + m_top + a_top, 1)
        isart, iscat = kw.get("kind") == "article", active in self.cats
        if title == "" and self.community_on():
            pr = self.community_promo("home", root)
            if pr:
                k = min([x for x in (body.find('<section class="spotlight"'), body.find('<section class="catband"')) if x >= 0] or [len(body)])
                body = body[:k] + pr + body[k:]
        elif isart:
            body += self.community_promo("article", root)
        elif iscat:
            body += self.community_promo("section", root)
        self._body_ads = 'class="ad ' in body
        if self.ads_on() and (isart or title == "" or iscat):
            body = self.ads_html("top") + body
            if title == "":
                slot = self.ads_html("home")
                if slot:
                    i = body.find("</section>", body.find('class="ad '))
                    i = body.find("</section>") if i < 0 else i
                    body = body[:i + 10] + slot + body[i + 10:] if i >= 0 else body + slot
            if isart:
                body += self.ads_html("article")
            body += self.ads_html("strip")
        self._body_ads = 'class="ad ' in body
        if 'ad-adsense' in body:
            hd = hd.replace("</head>", '<meta name="spark-adsense" content="1"></head>', 1)
        out = (hd + top + self.ticker(root) + self.doodle_banner(root)
               + f'<main id="main" data-page="{"article" if kw.get("kind") == "article" else "home" if title == "" else "other"}">{body}</main>' + self.footer(root))
        extra = m_tail + a_tail + self.doodle_parts(root)
        return out.replace("</body>", extra + "</body>", 1) if extra else out

    def maint_parts(self, root):
        """Maintenance mode: an overlay that hides the site until the team types the bypass password on that device."""
        m = self.cfg.get("maintenance") or {}
        if not m.get("enabled"):
            return "", "", ""
        tag = (m.get("hash") or "none")[:8]
        head = (f'<script>(function(){{try{{if(localStorage.getItem("spark-bypass-{tag}")==="1")return}}catch(e){{}}'
                f'document.documentElement.classList.add("maint")}})()</script>')
        title = m.get("title") or "We will be right back"
        msg = m.get("message") or "We are making some improvements. Please check back soon."
        eta = f'<p class="mnt-eta">Back: <b>{esc(m["eta"])}</b></p>' if m.get("eta") else ""
        team = ""
        data = ""
        if m.get("hash") and m.get("salt"):
            team = ('<details class="mnt-team"><summary>Team access</summary><form class="mnt-form" autocomplete="off">'
                    '<label for="mnt-pw">Password</label><div><input id="mnt-pw" type="password" autocomplete="current-password" required>'
                    '<button type="submit">Enter</button></div><p class="mnt-err" role="alert"></p></form></details>')
            data = f'<script type="application/json" id="mnt-data">{json.dumps({"salt": m["salt"], "hash": m["hash"], "iter": m.get("iter") or 150000, "tag": tag})}</script>'
        top = (f'<div class="mnt" id="maint" role="dialog" aria-modal="true" aria-labelledby="mnt-t"><div class="mnt-card">'
               f'<p class="mnt-site">{esc(self.cfg["site_name"])}</p><h1 id="mnt-t">{esc(title)}</h1><p class="mnt-msg">{esc(msg)}</p>{eta}{team}</div></div>')
        tail = data + (f'<script src="{root}assets/maintenance.js?v={asset_ver("maintenance.js")}" defer></script>' if team else "")
        return head, top, tail

    def announce_parts(self, root, home):
        items = []
        now = self.now.isoformat()
        page_map = {p.get("slug"): p for p in (self.cfg.get("custom_pages") or []) if isinstance(p, dict)}
        for a in self.cfg.get("announcements") or []:
            if not a.get("enabled", True):
                continue
            linked = re.match(r"^/pages/([a-z0-9-]+)/?$", a.get("link") or "")
            if linked:
                cp = page_map.get(linked.group(1))
                if not cp or cp.get("status") != "published": continue
                ps, pe = parse_dt(cp.get("start")), parse_dt(cp.get("end"))
                if (ps and ps > self.now) or (pe and pe <= self.now): continue
            if a.get("end") and a["end"] < now[:19]:   # already over: leave it out of the page
                continue
            items.append(a)
        if not items:
            return "", ""
        data = json.dumps({"root": root, "home": bool(home), "lock": bool(self.locked()), "items": items}, ensure_ascii=False).replace("</", "<\\/")
        return "", f'<script type="application/json" id="ann-data">{data}</script><script src="{root}assets/announce.js?v={asset_ver("announce.js")}" defer></script>'

    # -- cards
    def meta(self, a, with_cat=True):
        bits = []
        if with_cat:
            bits.append(f'<span class="cat">{esc(a.category)}</span>')
        bits.append(f'<time datetime="{a.date.isoformat()}">{fmt_date(a.date)}</time>')
        live = f'<span class="live">{esc(a.live_label)}</span>' if a.is_live else ""
        if a.quick:
            live += f'<span class="qtag">{esc(self.cfg.get("quick_name") or "Sparks")[:-1] if (self.cfg.get("quick_name") or "Sparks").endswith("s") else esc(self.cfg.get("quick_name") or "Spark")}</span>'
        return f'<p class="meta">{live}{" · ".join(bits)}</p>'

    def card(self, a, root, size="m"):
        return (f'<article class="card {size}"><a href="{self.url(a, root)}">'
                f'<div class="thumb">{self.picture(a, root)}</div>'
                f'<div class="ct"><h3>{esc(a.title)}</h3>'
                f'{"<p class=ex>" + esc(a.excerpt) + "</p>" if size != "s" and a.excerpt else ""}'
                f'{self.meta(a)}</div></a></article>')

    def row(self, a, root):
        return (f'<article class="rowc"><a href="{self.url(a, root)}"><div class="ct"><h3>{esc(a.title)}</h3>'
                f'{self.meta(a)}</div><div class="thumb">{self.picture(a, root)}</div></a></article>')

    # -- pages
    def home(self):
        root, arts, cfg = "", self.arts, self.cfg
        welcome = ""
        wl = ((self.partner(self.embed) or {}).get("welcome") or {}) if self.embed else {}
        if wl.get("title"):
            pic = f'<img src="{esc(wl["image"])}" alt="" style="width:100%;max-height:340px;object-fit:cover">' if wl.get("image") else ""
            btn = (f'<p><a href="{esc(wl["link"])}" style="display:inline-block;padding:10px 20px;background:var(--spark);color:var(--on-accent,#fff);'
                   f'font-weight:700;text-decoration:none">{esc(wl["button"])}</a></p>') if wl.get("button") and wl.get("link") else ""
            welcome = (f'<section class="wrap" style="margin-top:18px;text-align:center">{pic}<h2 style="font-size:2rem;margin:.6em 0 .2em">{esc(wl["title"])}</h2>'
                       f'<p>{esc(wl.get("text", ""))}</p>{btn}</section>')
        if not arts and self.embed:
            return self.page("", welcome + '<div class="wrap empty"><h1>No stories yet</h1><p>Check back soon.</p></div>', root, path="index.html")
        if not arts:
            return self.page("", '<div class="wrap empty"><h1>No articles yet</h1>'
                                  '<p>Add a CSV file to the <code>articles</code> folder and rebuild.</p></div>', root)
        main = [a for a in arts if not a.quick] or arts      # Sparks never lead or fill the main lists
        sparks = [a for a in arts if a.quick and not a.is_embed]
        # The newest main article always leads the front page. Editorial "featured" flags
        # remain available elsewhere, but never push a newer story out of the lead position.
        hero = main[0]
        rest = [a for a in main if a is not hero]
        side, latest = rest[:4], rest[4:13]
        # Keep the left rail distinct from the main news list (and avoid repeating the lead).
        spark_rail = [a for a in sparks if a is not hero][:5]

        banner = ""
        brk = [a for a in arts if a.breaking]
        if brk:
            b = brk[0]
            age = (self.now - b.date).days
            if cfg["breaking_max_age_days"] == 0 or age <= cfg["breaking_max_age_days"]:
                banner = (f'<div class="breaking"><div class="wrap"><strong>BREAKING</strong>'
                          f'<a href="{self.url(b, root)}">{esc(b.breaking_text)}</a></div></div>')

        chips = "".join(f'<a href="c/{s}.html">{esc(c["name"])}</a>' for s, c in list(self.cats.items())[:12])
        chipbar = f'<nav class="wrap chips" aria-label="Sections"><span>Explore</span>{chips}</nav>' if chips else ""
        qn = esc(cfg.get("quick_name") or "Sparks")
        spark_rows = "".join(f'<li><span>{i:02d}</span><a href="{self.url(a, root)}">{esc(a.title)}</a><small>{a.read_min} min</small></li>'
                             for i, a in enumerate(spark_rail, 1))
        spark_rail_html = (f'<aside class="spark-rail"><h2><a href="sparks/index.html">{qn}</a></h2>'
                           f'<ol>{spark_rows}</ol>'
                           f'<a class="spark-rail-more" href="sparks/index.html">All {qn} &rsaquo;</a></aside>' if spark_rail else "")
        top = (f'<section class="wrap top-grid{" has-sparks" if spark_rail else ""}">{spark_rail_html}'
               f'<article class="hero"><a href="{self.url(hero, root)}">'
               f'<div class="thumb">{self.picture(hero, root, lazy=False)}</div>'
               f'<div class="ct"><h2>{esc(hero.title)}</h2><p class="ex">{esc(hero.excerpt)}</p>{self.meta(hero)}</div></a></article>'
               f'<div class="side">{"".join(self.row(a, root) for a in side)}</div></section>')

        cnt = "".join(f'<a href="c/{sl}.html">{esc(c["name"])}<b>{len(c["items"])}</b></a>' for sl, c in list(self.cats.items())[:10])
        qn = esc(cfg.get("quick_name") or "Sparks")
        qk = "".join(f'<li><a href="{self.url(a, root)}">{esc(a.title)}</a><span>{a.read_min} min</span></li>' for a in sparks[:4])
        smh = self.series_map()
        sw = "".join(f'<li><a href="series/{sl}.html">{esc(m["title"])}</a><span>{len(m["items"])} part{"s" if len(m["items"]) != 1 else ""}</span></li>' for sl, m in list(smh.items())[:4])
        widgets = ('<section class="wrap widgets" aria-label="Quick access">'
                   + (f'<div class="wg"><h2>Topics</h2><div class="wtopics">{cnt}</div></div>' if cnt else "")

                   + (f'<div class="wg"><h2>Series</h2><ul class="wlist">{sw}</ul><p class="wmore"><a href="series/index.html">All series &rsaquo;</a></p></div>' if sw else "")
                   + '<div class="wg" id="wsaved" hidden><h2>Saved for you</h2><ul class="wlist" id="wsaved-list"></ul></div></section>')
        mr_pool = sorted(arts, key=lambda a: (-a.views, -a.date.timestamp()))[:cfg["most_read_count"]]
        if all(a.views == 0 for a in mr_pool):
            mr_pool = arts[:cfg["most_read_count"]]
            mr_title = "Latest"
        else:
            mr_title = "Most read"
        most = "".join(f'<li><a href="{self.url(a, root)}"><span class="n">{i}</span>{esc(a.title)}</a></li>'
                       for i, a in enumerate(mr_pool, 1))
        lat = (f'<section class="wrap two"><div><h2 class="sec">Latest news</h2><div class="grid3">'
               f'{"".join(self.card(a, root) for a in latest)}</div></div>'
               f'<aside class="most"><h2 class="sec">{mr_title}</h2><ol>{most}</ol></aside></section>')

        pool = [a for a in rest[13:] if a.image_raw and not a.is_embed] or [a for a in rest[13:] if not a.is_embed]
        spot = pool[0] if pool else None
        spotlight = ""
        if spot:
            spotlight = (f'<section class="spotlight"><div class="wrap spotin"><a class="spimg" href="{self.url(spot, root)}">{self.picture(spot, root)}</a>'
                         f'<div class="sptxt"><span class="kicker">Spotlight</span><h2><a href="{self.url(spot, root)}">{esc(spot.title)}</a></h2>'
                         f'<p>{esc(spot.excerpt)}</p><a class="spmore" href="{self.url(spot, root)}">Read the story &rarr;</a></div></div></section>')
        shown = {hero.slug} | {a.slug for a in side} | {a.slug for a in latest} | ({spot.slug} if spot else set())
        blocks = ""
        for slug, c in list(self.cats.items())[:cfg["home_category_sections"]]:
            items = [a for a in c["items"] if a.slug not in shown and not a.quick][:4] or [a for a in c["items"] if not a.quick][:4] or c["items"][:4]
            blocks += (f'<section class="catband"><div class="wrap catblock"><h2 class="sec"><a href="c/{slug}.html">{esc(c["name"])} &rsaquo;</a></h2>'
                       f'<div class="grid4">{"".join(self.card(a, root, "s") for a in items)}</div></div></section>')
        url, key = db_settings(cfg)
        team = ""
        if url and key and not self.embed and not self.locked():     # hidden until team.js has checked the signed-in role
            team = (f'<div class="wrap teambar" id="team-bar" hidden><a href="editor/index.html">Editor panel &rarr;</a></div>'
                    f'<script src="assets/team.js?v={asset_ver("team.js")}" data-u="{esc(url)}" data-k="{esc(key)}" defer></script>')
        return self.page("", f'<h1 class="sr">{esc(cfg["site_name"])} – {esc(cfg["tagline"])}</h1>' + welcome + team + banner + top + widgets + lat + spotlight + blocks, root,
                         image=self.img(hero.image_raw, root), path="index.html")

    def category(self, slug, c):
        root = "../"
        items = c["items"]
        body = (f'<div class="wrap"><h1 class="pagetitle">{esc(c["name"])}</h1>'
                f'<p class="count">{len(items)} article{"s" if len(items) != 1 else ""}</p>'
                f'<div class="grid3">{"".join(self.card(a, root) for a in items)}</div></div>')
        return self.page(c["name"], body, root, active=slug, desc=f"Latest {c['name']} stories", path=f"c/{slug}.html", keywords=[c["name"]])

    def research_on(self):
        r = self.cfg.get("research") or {}
        return bool(r.get("enabled", True)) and not self.locked()     # lockdown mode makes no outside requests

    def search_page(self):
        root = ""
        rs = self.research_on()
        rcfg = json.dumps({"email": str((self.cfg.get("research") or {}).get("email") or "")[:120]})
        tabs = ('<nav class="ss-tabs" aria-label="Search type"><a id="tab-news" href="search.html">SparkNews articles</a>'
                '<a id="tab-res" href="search.html?in=research">Research papers</a></nav>') if rs else ""
        extra = (f'<link rel="stylesheet" href="assets/research.css?v={asset_ver("research.css")}">'
                 f'<div id="research" data-config="{esc(rcfg)}" hidden></div>'
                 f'<script src="assets/research.js?v={asset_ver("research.js")}" defer></script>') if rs else ""
        js = r"""
<script>
(async()=>{
 const RS=__RS__;
 const P=new URLSearchParams(location.search);
 const q=(P.get('q')||'').trim();
 const box=document.getElementById('q'); box.value=q;
 const res=RS&&P.get('in')==='research';
 if(RS){document.getElementById(res?'tab-res':'tab-news').className='on';}
 if(res){
  document.getElementById('inmode').disabled=false; box.placeholder='Search research papers';
  document.getElementById('news-pane').hidden=true; document.getElementById('research').hidden=false;
  document.getElementById('ss-lead').hidden=false; return;
 }
 const out=document.getElementById('results'), st=document.getElementById('status');
 if(RS&&q){const a=document.createElement('p');a.className='ss-hop';a.append('Looking for scientific papers? ');const l=document.createElement('a');l.href='search.html?in=research&q='+encodeURIComponent(q);l.textContent='Search research papers for “'+q+'”';a.append(l);out.parentNode.insertBefore(a,st);}
 if(!q){st.textContent='Type something to search.';return;}
 const data=await (await fetch('search.json')).json();
 const terms=q.toLowerCase().split(/\s+/);
 const score=a=>{let s=0;const t=a.t.toLowerCase(),r=(a.s+' '+a.c+' '+a.x).toLowerCase();
  for(const w of terms){if(t.includes(w))s+=5;else if(r.includes(w))s+=1;else return 0;}return s;};
 const hits=data.map(a=>[score(a),a]).filter(x=>x[0]).sort((a,b)=>b[0]-a[0]||b[1].d.localeCompare(a[1].d)).map(x=>x[1]);
 st.textContent=hits.length+' result'+(hits.length===1?'':'s')+' for "'+q+'"';
 const e=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
 out.innerHTML=hits.map(a=>`<article class="rowc res"><a href="${a.u}"><div class="ct"><h3>${e(a.t)}</h3><p class="ex">${e(a.e)}</p><p class="meta"><span class="cat">${e(a.c)}</span> · ${e(a.df)}</p></div></a></article>`).join('');
})();
</script>""".replace("__RS__", "true" if rs else "false")
        body = ('<div class="wrap"><h1 class="pagetitle">SparkSearch</h1>' + tabs +
                '<form class="bigsearch" action="search.html"><input type="hidden" name="in" id="inmode" value="research" disabled>'
                '<input id="q" type="search" name="q" placeholder="Search articles" autofocus><button>Search</button></form>'
                '<p id="ss-lead" class="ss-lead" hidden>Find scientific papers, reviews and preprints from four open databases at once. '
                'Duplicates are merged, free-to-read versions are marked, and you can copy a citation in one click.</p>'
                '<div id="news-pane"><p id="status" class="count"></p><div id="results" class="results"></div></div>' + extra + '</div>' + js)
        return self.page("SparkSearch", body, root, path="search.html")

    def article(self, a, lang=None):
        root = "../"
        tr = a.translations.get(lang) if lang else None
        title = (tr.get("title") or a.title) if tr else a.title
        subtitle = (tr.get("subtitle") or "") if tr else a.subtitle
        body_html = a.body_html
        if tr:
            c = tr.get("content") or ""
            body_html = sanitize(c if re.search(r"<\w+[^>]*>", c) else plain_to_html(c))
        fname = a.slug + (f".{lang}" if lang else "")
        fullscreen = bool(a.is_embed and not tr)       # HTML (interactive) articles open full screen by default
        same = [x for x in self.cats[a.cat_slug]["items"] if x is not a]
        related = [] if fullscreen else same[:3]
        parts = []

        by = ""
        if self.hide_names():
            who = self.cfg["privacy"].get("byline") or self.cfg["site_name"]
            by = f'<span class="by">By <strong>{esc(who)}</strong></span>'
        elif a.author:
            by = f'<span class="by">By <strong>{esc(a.author)}</strong>{" ✓" if a.verified else ""}</span>'
        upd = ""
        if a.updated and (a.updated - a.date) > timedelta(hours=1):
            upd = f' · Updated {fmt_date(a.updated)}'
        live = f'<span class="live">{esc(a.live_label)}</span>' if a.is_live else ""
        parts.append(
            f'<header class="ah"><p class="kicker"><a href="{root}c/{a.cat_slug}.html">{esc(a.category)}</a></p>'
            f'<h1>{live}{esc(title)}</h1>'
            f'{"<p class=sub>" + esc(subtitle) + "</p>" if subtitle else ""}'
            f'<p class="byline">{by}<time datetime="{a.date.isoformat()}">{fmt_datetime(a.date)}</time>{upd}'
            f' · {a.read_min} min read{" · " + format(a.words, ",") + " words" if self.cfg["editorial"].get("show_wordcount") else ""}</p>'
            f'{"<a class=editlink hidden href=" + root + "editor/#/edit/" + esc(a.id) + ">Edit this article</a>" if a.from_db else ""}'
            f'</header>')

        if a.translations:
            pills = f'<a href="{a.slug}.html"{" class=on" if not lang else ""}>Original</a>'
            for l in a.translations:
                pills += (f'<a href="{a.slug}.{l}.html" hreflang="{l}" lang="{l}"'
                          f'{" class=on" if l == lang else ""}>{esc(LANG_NAMES.get(l, l.upper()))}</a>')
            parts.append(f'<nav class="langs" aria-label="Languages"><span><i class="ico ico-globe" aria-hidden="true"></i> Read in</span>{pills}</nav>')
            if lang:
                kind = "automatic" if a.ai_translated else ""
                parts.append(f'<p class="trnote">This is an {kind + " " if kind else ""}translation. '
                             f'<a href="{a.slug}.html">Read the original</a></p>')

        src = self.img(a.image_raw, root)
        if src:
            ccred = image_credit(a.image_raw, self.cfg["site_name"], self.cfg.get("base_url", ""))
            parts.append(f'<figure class="cover" data-credit="{esc(ccred)}"><img src="{esc(src)}" alt="{esc(title)}" fetchpriority="high" style="object-position:{a.fx}% {a.fy}%" '
                         f'referrerpolicy="no-referrer" onerror="this.parentNode.remove()">'
                         f'<figcaption class="pcred"><span class="pl">Photo</span>: {esc(ccred)}</figcaption></figure>')

        extra_credits = []
        if a.extra_images:
            figs = ""
            for n, entry in enumerate(a.extra_images, 1):
                u, cap, cred = split_image_line(entry)
                if not self.img(u, root):
                    continue
                cred = cred or image_credit(u, self.cfg["site_name"], self.cfg.get("base_url", ""))
                extra_credits.append((n, cap, cred))
                figs += (f'<figure data-credit="{esc(cred)}"><img src="{esc(self.img(u, root))}" alt="{esc(cap)}" loading="lazy" referrerpolicy="no-referrer" '
                         f'onerror="this.parentNode.remove()"><figcaption>{esc(cap) + " " if cap else ""}<span class="pcred"><span class="pl">Photo</span>: {esc(cred)}</span></figcaption></figure>')
            if figs:
                show = a.layout in ("carousel", "slideshow")
                parts.append(f'<div class="gallery {"slideshow" if show else "mosaic"}" data-gallery>{figs}</div>')

        if a.video:
            v = a.video
            m = re.search(r"(?:youtu\.be/|v=|embed/)([\w-]{11})", v)
            if m:
                parts.append(f'<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/{m.group(1)}" '
                             f'allowfullscreen loading="lazy" title="Video"></iframe></div>')
            elif re.match(r"^https?://", v.strip(), re.I):
                parts.append(f'<p><a href="{esc(v.strip())}" target="_blank" rel="noopener">Watch video &rsaquo;</a></p>')

        if a.is_live and a.live_updates:
            ups = sorted(a.live_updates, key=lambda u: u.get("timestamp", ""), reverse=True)
            lis = ""
            for u in ups:
                d = parse_dt(u.get("timestamp", ""))
                lis += (f'<li><time>{fmt_datetime(d)}</time>'
                        f'<div>{plain_to_html(str(u.get("text", "")))}</div></li>')
            parts.append(f'<section class="liveb"><h2>{esc(a.live_label)}</h2><ol>{lis}</ol></section>')

        if a.is_embed and not tr:
            parts.append(f'<iframe class="embed" src="{a.slug}-embed.html" title="{esc(a.title)}" '
                         f'></iframe>'
                         f'<p class="count"><a href="{a.slug}-embed.html" target="_blank">Open full screen &rsaquo;</a></p>')
        elif a.school:
            parts.append('<div class="schoolgate" id="schoolgate" data-slug="' + esc(a.slug) + '"><h2>For our school community</h2>'
                         '<p>This story is only for members of our school. Enter your school email address: we send you a 6-digit code, and the story opens.</p>'
                         '<noscript><p>Please turn on JavaScript to sign in.</p></noscript></div>')
        else:
            parts.append(f'<div class="body">{self.fill_ads(body_html, a)}</div>')

        imgcred = ""
        if src:
            bits = [f'Cover: {esc(ccred)}'] + [f'{n}: {esc(c)}' for n, _cap, c in extra_credits]
            imgcred = f'<li class="imgcred"><b><span class="pl">Photo</span> credits.</b> ' + " &middot; ".join(bits) + "</li>"
        elif extra_credits:
            imgcred = '<li class="imgcred"><b><span class="pl">Photo</span> credits.</b> ' + " &middot; ".join(f'{n}: {esc(c)}' for n, _cap, c in extra_credits) + "</li>"
        if a.citations.strip():
            items = [c.strip() for c in re.split(r"\n\s*\n", a.citations) if c.strip()]
            lis = "".join(f"<li>{linkify(esc(c)).replace(chr(10), '<br>')}</li>" for c in items)
            parts.append(f'<section class="cites"><h2>Sources &amp; credits</h2><ul>{lis}{imgcred}</ul></section>')
        elif imgcred:
            parts.append(f'<section class="cites"><h2>Sources &amp; credits</h2><ul>{imgcred}</ul></section>')

        sm = self.series_map().get(a.series_id) if a.series_id else None
        if sm and a in sm["items"]:
            ser, k = sm["items"], sm["items"].index(a)
            lis = "".join(f'<li{" class=cur" if x is a else ""}><a href="{x.slug}.html">{esc(x.title)}</a></li>' for x in ser)
            nav = ""
            if k > 0:
                nav += f'<a class="sprev" href="{ser[k-1].slug}.html">&lsaquo; Previous<span>{esc(ser[k-1].title)}</span></a>'
            if k < len(ser) - 1:
                nav += f'<a class="snext" href="{ser[k+1].slug}.html">Next &rsaquo;<span>{esc(ser[k+1].title)}</span></a>'
            parts.append(f'<section class="series"><p class="skick">Series &middot; part {k+1} of {len(ser)}</p>'
                         f'<h2><a href="../series/{esc(a.series_id)}.html">{esc(sm["title"])}</a></h2><ol>{lis}</ol>'
                         f'{"<div class=snav>" + nav + "</div>" if nav else ""}</section>')

        share_url = esc(self.cfg["base_url"].rstrip("/") + f"/a/{fname}.html") if self.cfg["base_url"] else ""
        if share_url:
            t = esc(title)
            parts.append(f'<div class="share"><span>Share</span>'
                         f'<a href="https://twitter.com/intent/tweet?url={share_url}&amp;text={t}" target="_blank" rel="noopener">X</a>'
                         f'<a href="https://www.facebook.com/sharer/sharer.php?u={share_url}" target="_blank" rel="noopener">Facebook</a>'
                         f'<a href="https://wa.me/?text={t}%20{share_url}" target="_blank" rel="noopener">WhatsApp</a>'
                         f'<a href="mailto:?subject={t}&amp;body={share_url}">Email</a>'
                         f'<button type="button" class="copylink" data-copy="{share_url}">Copy link</button>'
                         f'<button type="button" class="savebtn" aria-pressed="false">Save</button></div>')

        if not share_url:
            parts.append('<div class="share"><button type="button" class="savebtn" aria-pressed="false">Save</button></div>')

        if fullscreen:
            # the whole page becomes the HTML article: one slim bar to go back, then the content fills the window
            sn, tt = esc(self.cfg["site_name"]), esc(title)
            parts = [FS_CSS + f'<h1 class="sr">{tt}</h1><div class="fsx"><div class="fsbar">'
                     f'<a href="{root}index.html">&larr; {sn}</a><span class="t">{tt}</span>'
                     f'<a href="{a.slug}-embed.html">Open without bar</a></div>'
                     f'<iframe src="{a.slug}-embed.html" title="{tt}" allowfullscreen></iframe></div>']

        dattr = f' lang="{lang}" dir="{"rtl" if lang in RTL_LANGS else "ltr"}"' if lang else ""
        inner = "".join(parts)
        if not self.locked():
            inner = _VIDEO_IFRAME.sub(lambda m: video_gate(m.group(1)), inner)
        if self.locked():
            inner = re.sub(r'<iframe[^>]*?src="(https?://[^"]+)"[^>]*>\s*</iframe>', lambda m: f'<p><a href="{m.group(1)}" target="_blank" rel="noopener noreferrer">Open embedded content &rsaquo;</a></p>', inner)
        art = f'<article class="wrap narrow"{dattr}>{inner}</article>'
        if not self.locked():
            art += f'<script src="{root}assets/listen.js?v={asset_ver("listen.js")}" defer></script>'
        if related:
            art += (f'<section class="wrap rel"><h2 class="sec">More in {esc(a.category)}</h2>'
                    f'<div class="grid3">{"".join(self.card(x, root) for x in related)}</div></section>')
        desc = (strip_tags(subtitle or body_html)[:160] if tr else (a.seo_description or a.excerpt))
        kws = clean_keywords(list(a.seo_keywords) + [a.category], 60)
        alts = [("x-default", f"a/{a.slug}.html")] + [(l, f"a/{a.slug}.{l}.html") for l in a.translations] if a.translations else None
        base = self.cfg["base_url"].rstrip("/")
        ld = {"@context": "https://schema.org", "@type": "NewsArticle", "headline": title[:110], "datePublished": a.date.isoformat(),
              "description": desc, "author": ({"@type": "Organization", "name": self.cfg["privacy"].get("byline") or self.cfg["site_name"]} if self.hide_names() or not a.author
                                   else {"@type": "Person", "name": a.author}),
              "publisher": {"@type": "NewsMediaOrganization", "name": self.cfg["site_name"]}}
        if base:
            ld["publisher"].update({"@id": f"{base}/#org", "url": base + "/",
                                    "logo": {"@type": "ImageObject", "url": self.cfg["seo"].get("logo") or base + "/assets/logo.png"}})
        ld["dateModified"] = (a.updated if a.updated and a.updated >= a.date else a.date).isoformat()
        ld["inLanguage"] = lang or self.cfg["language"]
        ld["isAccessibleForFree"] = True
        ld["wordCount"] = a.words
        ld["keywords"] = ", ".join(clean_keywords(kws + clean_keywords(self.cfg["seo"].get("keywords", ""), 500), 150))
        ld["articleSection"] = a.category
        if src and src.startswith("http"): ld["image"] = [src]
        if "image" not in ld and base:      # Google wants an image on every NewsArticle
            ld["image"] = [self.cfg["seo"].get("default_image") or base + "/assets/og-default.png"]
        if base: ld["mainEntityOfPage"] = f"{base}/a/{fname}.html"
        if base:
            ld = [ld, {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": "Home", "item": f"{base}/index.html"},
                {"@type": "ListItem", "position": 2, "name": a.category, "item": f"{base}/c/{a.cat_slug}.html"},
                {"@type": "ListItem", "position": 3, "name": title[:110]}]}]
        meta = (f'<meta property="article:published_time" content="{a.date.isoformat()}">'
                f'<meta property="article:modified_time" content="{(a.updated if a.updated and a.updated >= a.date else a.date).isoformat()}">'
                f'<meta property="article:section" content="{esc(a.category)}">'
                + (f'<link rel="alternate" type="text/markdown" href="{a.slug}.md">' if not lang and self.ai_files_on() and not a.is_embed else ""))
        if a.school:
            meta += '<meta name="robots" content="noindex,nofollow,noarchive,nosnippet">'
            ld = None
        return self.page(title, art, root, active=a.cat_slug, desc=desc, image=src, kind="article",
                         path=f"a/{fname}.html", alts=alts, ld=ld, keywords=kws, seo_title="" if tr else a.seo_title, meta=meta)

    def embed_page(self, a):
        h = a.raw_content
        if not re.match(r"\s*<!doctype|\s*<html", h, re.I):
            h = (f'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
                 f'<body style="margin:0">{h}</body>')
        if "<base" not in h.lower():
            h = re.sub(r"(?i)(<head[^>]*>)", r'\1<base target="_top">', h, count=1) if re.search(r"(?i)<head", h) \
                else h.replace("<meta charset", '<base target="_top"><meta charset', 1)
        return h

    def not_found(self):
        """The 404 page. GitHub Pages serves it for any address at any depth, so every link is absolute and a tiny
        script also works out the site folder from the address, in case the site is moved."""
        base = self.cfg["base_url"].rstrip("/")
        pre = urlsplit(base).path.rstrip("/") if base else ""
        root = pre + "/"
        fix = (f'<script>(function(){{var p={json.dumps(pre)},r=(p===""||location.pathname===p||location.pathname.indexOf(p+"/")===0)?p+"/":"/";window.__root=r;'
               f'if(r!=={json.dumps(root)}){{document.write(\'<link rel="stylesheet" href="\'+r+\'assets/style.css">\');}}'
               f'document.addEventListener("DOMContentLoaded",function(){{if(r==={json.dumps(root)})return;document.querySelectorAll("a[href^=\\""+{json.dumps(root)}+"\\"]").forEach(function(a){{a.setAttribute("href",r+a.getAttribute("href").slice({len(root)}))}})}});}})();</script>')
        body = (f'{fix}<section class="lost2"><div class="wrap lostgrid">'
                f'<div class="losttxt"><p class="code" aria-hidden="true">4<span>0</span>4</p>'
                f'<h1>This page wandered off</h1>'
                f'<p class="lead">We looked everywhere, even behind the sofa. The address you tried does not exist (any more).</p>'
                f'<p class="lostaddr"><code id="lostpath"></code></p>'
                f'<p class="lostbtns"><a class="gbtn" href="{root}index.html">Take me home</a> <a class="gbtn ghost" href="{root}search.html">Search</a> '
                f'<button id="lostrand" class="gbtn ghost" type="button" hidden>Surprise me</button></p>'
                f'<div id="lostsug" class="lostsug" hidden></div></div>'
                f'<div class="gamecard"><div class="gscores"><span>Score <b id="gscore">0</b></span><span id="glives" class="glives" aria-label="Lives"></span><span>Best <b id="gbest">0</b></span></div>'
                f'<canvas id="game" tabindex="0" width="400" height="500" role="img" aria-label="Game: catch the headlines with the atom and dodge the 404 blocks. Arrow keys or A and D to move, space to pause."></canvas>'
                f'<p id="gmsg" class="gmsg" role="status"></p><p class="small">Arrow keys, A and D, mouse or finger to move. Space pauses.</p></div>'
                f'</div></section>'
                f'<script>document.getElementById("lostpath").textContent=location.pathname+location.search</script>'
                f'<script src="{root}assets/404.js?v={asset_ver("404.js")}" defer></script>')
        return self.page("Page not found", body, root)

    def redirect_page(self, to, who):
        to_e = esc(to)
        return (f'<!doctype html><html lang="{esc(self.cfg["language"])}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
                f'<meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url={to_e}"><link rel="canonical" href="{to_e}">'
                f'<title>Continue to {esc(who)}</title></head><body style="font-family:system-ui,sans-serif;padding:32px">'
                f'<p>This story is on <a href="{to_e}">{esc(who)}</a>. Taking you there\u2026</p>'
                f'<script>location.replace({json.dumps(to)})</script></body></html>')

    def sitemap(self, skip=()):
        base = self.cfg["base_url"].rstrip("/")
        if not base:
            return None
        def u(loc, mod=None, img=None):
            x = f"<url><loc>{esc(loc)}</loc>"
            if mod: x += f"<lastmod>{mod.strftime('%Y-%m-%d')}</lastmod>"
            if img and str(img).startswith("http"): x += f"<image:image><image:loc>{esc(img)}</image:loc></image:image>"
            return x + "</url>"
        rows = ([u(f"{base}/feed/index.html")] if self.feed_on() else []) + [u(f"{base}/"), u(f"{base}/about/index.html"), u(f"{base}/archive/index.html"), u(f"{base}/impressum/index.html"), u(f"{base}/library/index.html")] + ([u(f"{base}/portfolio/index.html")] if self.cfg["portfolio"].get("enabled") else []) + ([u(f"{base}/sparks/index.html")] if any(a.quick for a in self.arts) else []) + [u(f"{base}/{p}") for p, _ in self.series_pages()] + [u(f"{base}/c/{s}.html") for s in self.cats]
        for a in self.arts:
            if a.is_embed or a.slug in skip: continue
            mod = a.updated or a.date
            rows.append(u(f"{base}/a/{a.slug}.html", mod, getattr(a, "image_raw", None)))
            rows += [u(f"{base}/a/{a.slug}.{l}.html", mod) for l in a.translations]
        return ('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
                'xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">' + "".join(rows) + "</urlset>")

    def news_sitemap(self, skip=()):
        base = self.cfg["base_url"].rstrip("/")
        if not base or not self.cfg["seo"].get("news_sitemap"):
            return None
        cutoff = self.now - timedelta(days=2)
        rows = "".join(
            f"<url><loc>{esc(base)}/a/{esc(a.slug)}.html</loc><news:news><news:publication><news:name>{esc(self.cfg['site_name'])}</news:name>"
            f"<news:language>{esc(self.cfg['language'][:2])}</news:language></news:publication>"
            f"<news:publication_date>{a.date.strftime('%Y-%m-%dT%H:%M:%S+00:00')}</news:publication_date><news:title>{esc(a.title)}</news:title></news:news></url>"
            for a in self.arts if not a.is_embed and a.date >= cutoff and a.slug not in skip)
        if not rows:       # Google rejects an empty news sitemap ("couldn't fetch"), so write none until there is a fresh story
            return None
        return ('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
                'xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">' + rows + "</urlset>")

    def feed(self):
        base = self.cfg["base_url"].rstrip("/")
        items = ""
        for a in self.arts[:30]:
            link = f"{base}/a/{a.slug}.html" if base else f"a/{a.slug}.html"
            items += (f"<item><title>{esc(a.title)}</title><link>{esc(link)}</link><guid>{esc(link)}</guid>"
                      f"<pubDate>{a.date.strftime('%a, %d %b %Y %H:%M:%S +0000')}</pubDate>"
                      f"<category>{esc(a.category)}</category><description>{esc(a.excerpt)}</description></item>")
        return (f'<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><language>{esc(self.cfg["language"])}</language><title>{esc(self.cfg["site_name"])}</title>'
                f'<link>{esc(base or ".")}</link><description>{esc(self.cfg["tagline"])}</description>{items}</channel></rss>')


# --------------------------------------------------------------------------- main
_VIDEO_IFRAME = re.compile(r'(?:<div class="video">\s*)?<iframe[^>]*?src="(https://(?:www\.youtube(?:-nocookie)?\.com|player\.vimeo\.com)/[^"]+)"[^>]*>\s*</iframe>(?:\s*</div>)?')


def video_gate(src, title="Video"):
    """A click-to-play box instead of the video itself: nothing is loaded from YouTube/Vimeo until the visitor chooses to,
    and the credit line below it says whose video it is."""
    name = "Vimeo" if "vimeo" in src else "YouTube"
    return (f'<figure class="vwrap"><div class="vgate" data-src="{esc(src)}" data-title="{esc(title)}"><div>'
            f'<button type="button" class="vplay"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>Play video</button>'
            f'<small>This video is hosted by {name}. Playing it connects your browser to {name}.</small>'
            f'<a href="#" class="valways">Always play videos without asking</a></div></div>'
            f'<noscript><p><a href="{esc(src)}" target="_blank" rel="noopener noreferrer">Watch on {name} &rsaquo;</a></p></noscript>'
            f'<figcaption class="vnote"><span>Video from {name}. We do not own this video: it belongs to its creator and is shown here with '
            f'{name}&rsquo;s official embed player, as its terms allow. All rights stay with the owner.</span></figcaption></figure>')


# ---- password-protected school copies -------------------------------------------------------------------------
# A protected copy is encrypted when the site is built (AES-256-GCM, key from the password with PBKDF2-SHA256, 200,000 rounds).
# What goes online is only the encrypted pages and a small unlock screen: without the password the stories cannot be read, by Google or anyone.
GATE_ROUNDS = 200000
_GATE_PAGE = """<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive,nosnippet,noimageindex"><meta name="googlebot" content="noindex,nofollow"><meta name="referrer" content="no-referrer">
<title>Private | %(name)s</title><style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 Inter,"Helvetica Neue",Arial,system-ui,sans-serif;background:#110c4a;color:#14112e;padding:16px}
.g{width:min(420px,100%%);background:#fff;padding:30px;box-shadow:0 30px 80px -20px rgba(0,0,0,.6);border-top:5px solid #fe2c55;animation:u .6s cubic-bezier(.2,1,.3,1) both}
@keyframes u{from{opacity:0;transform:translateY(24px)}}h1{font-size:22px;margin:0 0 6px;letter-spacing:-.3px}p{margin:0 0 18px;color:#5e5c7a;font-size:14.5px}
.ico{width:44px;height:44px;background:#110c4a;color:#fff;display:grid;place-items:center;margin-bottom:16px}
input{width:100%%;font:inherit;padding:13px;border:2px solid #cfcdea;border-radius:0;margin-bottom:12px}input:focus{outline:0;border-color:#fe2c55}
button{width:100%%;font:inherit;font-weight:700;padding:13px;border:0;background:#fe2c55;color:#fff;cursor:pointer;border-radius:0;transition:transform .15s}button:active{transform:scale(.97)}button:disabled{opacity:.6}
.e{color:#d4163f;font-size:14px;min-height:20px;margin:0 0 8px}.s{animation:s .4s}@keyframes s{25%%{transform:translateX(-8px)}75%%{transform:translateX(8px)}}
</style></head><body><main class="g" id="g" hidden><div class="ico"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="5" y="11" width="14" height="9"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></div>
<h1>%(name)s</h1><p>This is a private page. Enter the password you were given to read it.</p>
<form id="f"><input id="p" type="password" autocomplete="current-password" placeholder="Password" aria-label="Password" required><div class="e" id="e" role="alert"></div><button id="b">Unlock</button></form></main>
<noscript><main class="g"><h1>%(name)s</h1><p>This private page needs JavaScript to unlock.</p></main></noscript>
<script id="lk" type="application/json">%(blob)s</script>
<script>(function(){var d=JSON.parse(document.getElementById('lk').textContent),S='spark-gate-'+d.s;
function b(x){return Uint8Array.from(atob(x),function(c){return c.charCodeAt(0)})}
async function dec(pw){var k=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveKey']);
var key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:b(d.salt),iterations:d.n,hash:'SHA-256'},k,{name:'AES-GCM',length:256},false,['decrypt']);
return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:b(d.iv)},key,b(d.ct)))}
function show(html,pw){try{sessionStorage.setItem(S,pw)}catch(x){}document.open();document.write(html);document.close()}
var g=document.getElementById('g');
if(!window.crypto||!crypto.subtle){g.hidden=false;document.getElementById('e').textContent='This browser cannot unlock the page. Use a current browser over https.';return}
var saved=null;try{saved=sessionStorage.getItem(S)}catch(x){}
function ask(){g.hidden=false;document.getElementById('p').focus()}
if(saved){dec(saved).then(function(h){show(h,saved)},function(){try{sessionStorage.removeItem(S)}catch(x){}ask()})}else ask();
document.getElementById('f').addEventListener('submit',function(ev){ev.preventDefault();var pw=document.getElementById('p').value,bt=document.getElementById('b'),er=document.getElementById('e');bt.disabled=true;er.textContent='';
dec(pw).then(function(h){show(h,pw)},function(){bt.disabled=false;er.textContent='That password is not right.';g.classList.remove('s');void g.offsetWidth;g.classList.add('s');document.getElementById('p').select()})});
})();</script></body></html>"""


def partner_passwords(cfg=None):
    """Passwords for protected schools. They come from the build's environment (a GitHub secret), never from the public settings."""
    try:
        d = json.loads(os.environ.get("SPARK_PARTNER_PASSWORDS", "") or "{}")
    except ValueError:
        return {}
    out = {str(k): v for k, v in d.items() if isinstance(v, str)} if isinstance(d, dict) else {}
    # passwords set in the editor live in a table only the service key can read (GitHub secret SUPABASE_SERVICE_KEY)
    skey = (os.environ.get("SUPABASE_SERVICE_KEY") or "").strip()
    url = clean_db_url(os.environ.get("SUPABASE_URL") or (cfg or {}).get("supabase", {}).get("url"))
    if skey and url:
        try:
            req = urllib.request.Request(url + "/rest/v1/partner_secrets?select=slug,password", headers={"apikey": skey, "Authorization": "Bearer " + skey})
            with urllib.request.urlopen(req, timeout=20) as r:
                for row in json.loads(r.read().decode("utf-8")):
                    if isinstance(row.get("slug"), str) and isinstance(row.get("password"), str):
                        out[row["slug"]] = row["password"]       # the editor wins over the older GitHub secret
        except Exception as e:
            print("  note: could not read partner passwords from the database (%s)" % type(e).__name__)
    return out


def lock_folder(folder, password, name, slug):
    """Replace every page in a partner copy with an encrypted version, and remove the files that would list its stories in plain text."""
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
    import base64
    n = 0
    for f in list(folder.rglob("*")):
        if f.is_file() and f.name in ("search.json", "feed.xml", "sitemap.xml", "news-sitemap.xml", "robots.txt"):
            f.unlink()
    for f in folder.rglob("*.html"):
        if "assets" in f.relative_to(folder).parts:
            continue
        salt, iv = os.urandom(16), os.urandom(12)
        key = PBKDF2HMAC(hashes.SHA256(), 32, salt, GATE_ROUNDS).derive(password.encode("utf-8"))
        ct = AESGCM(key).encrypt(iv, f.read_text(encoding="utf-8").encode("utf-8"), None)
        blob = json.dumps({"s": slug, "n": GATE_ROUNDS, "salt": base64.b64encode(salt).decode(), "iv": base64.b64encode(iv).decode(),
                           "ct": base64.b64encode(ct).decode()}).replace("</", "<\\/")
        f.write_text(_GATE_PAGE % {"name": esc(name), "blob": blob}, encoding="utf-8")
        n += 1
    return n


def partner_target(p, a, base, viewer):
    """Where a redirected story goes: the partner's own website if they have one, otherwise their copy hosted on this site."""
    if p.get("url"):
        return p["url"].replace("{slug}", a.slug).replace("{id}", str(a.id))
    return f"{base}/p/{p['slug']}/a/{a.slug}.html" if base else ("../" if not viewer else "../../../") + f"p/{p['slug']}/a/{a.slug}.html"


def write_partner_editor(p, out_root):
    """Each partner's own editor at p/<slug>/editor/: the same code as the main editor, limited to that website.
    Made from the main editor's page, and written after the password lock (it holds no content; signing in protects it)."""
    main = out_root / "editor" / "index.html"
    if not main.exists():
        return
    page = main.read_text(encoding="utf-8")
    m = re.search(r'(<script id="spark-editor-config" type="application/json">)(.*?)(</script>)', page, re.S)
    conf = json.loads(m.group(2))
    conf["partner"], conf["root"] = p["slug"], "../../../"
    page = page[:m.start(2)] + json.dumps(conf, ensure_ascii=False).replace("</", "<\\/") + page[m.end(2):]
    page = page.replace('"../assets/', '"../../../assets/').replace("<title>Editor | SparkNews™</title>", f"<title>{esc(p.get('name') or p['slug'])} editor</title>")
    target = out_root / "p" / p["slug"] / "editor"
    target.mkdir(parents=True, exist_ok=True)
    for tool in ("home", "articles", "partners"):
        name = "index" if tool == "home" else tool
        (target / f"{name}.html").write_text(page.replace('data-page="home"', f'data-page="{tool}"'), encoding="utf-8")


def partner_config(cfg, p, base):
    """The settings one partner's website is built with: its own words and design, not the main site's."""
    c = copy.deepcopy(cfg)
    c.update(site_name=p["name"], logo_left=p["name"], logo_right="", _embed=p["slug"], _main_base=base, base_url=f"{base}/p/{p['slug']}" if base else "",
             tagline=p.get("tagline") or cfg["tagline"], footer_text=p.get("footer", ""), announcements=[], custom_pages=[])
    c["ticker"] = dict(c["ticker"], custom=[])
    if p.get("sections"):
        c["nav_order"] = p["sections"]
    if p.get("home_sections") is not None:
        c["home_category_sections"] = p["home_sections"]
    c["about_page"] = {"lead": p.get("tagline") or p["name"], "body": p.get("about") or f"{p['name']} is a student publication.", "image": ""}
    c["seo"].update(indexing=False, news_sitemap=False, about=p.get("tagline") or p["name"])
    return c


def write_partner_pages(site, out):
    """The partner's own pages, at /p/<label>/pages/<name>.html."""
    p = site.partner(site.embed)
    for pg in p.get("pages") or []:
        (out / "pages").mkdir(exist_ok=True)
        body = f'<div class="wrap narrow aboutpage"><h1>{esc(pg["title"])}</h1>{mini_md(pg["body"])}</div>'
        (out / "pages" / f'{pg["slug"]}.html').write_text(site.page(pg["title"], body, "../", path=f'pages/{pg["slug"]}.html'), encoding="utf-8")


def view_for(arts, partners, viewer, base=""):
    """The articles one copy of the site shows. A labelled article belongs to its partner: everywhere else it is
    redirected to the partner's website, or left out altogether when the partner is set to "hide"."""
    pm = {p["slug"]: p for p in partners}
    keep, red = [], {}
    for a in arts:
        if viewer and not a.label and a.pmode == "main":   # only the main website
            continue
        p = pm.get(a.label)
        if a.pmode == "hide" and a.label and not p:          # written for a partner site that no longer exists
            continue
        if viewer and a.label != viewer and (pm.get(viewer) or {}).get("content") == "own":
            continue
        mode = (a.pmode or (p or {}).get("main") or "redirect") if p else ""
        if p and a.label != viewer and mode != "show":          # "show" = it belongs to the partner but also appears everywhere
            if mode == "hide":
                continue
            red[a.slug] = partner_target(p, a, base, viewer)
        keep.append(a)
    return keep, red


EDITOR_PAGES = ("home", "articles", "series", "archive", "moderation", "analytics", "social", "newsletter", "polls", "radio", "tv",
                "schedule", "team", "partners", "pages", "announcements", "badges", "policy", "doodles", "settings", "training")


def write_correspondent(out, url, key):
    """Correspondent Mode: the phone app at editor/correspondent/ (installable, opens without a signal)."""
    src = ROOT / "editor" / "correspondent" / "index.html"
    if not src.exists():
        return
    folder = out / "editor" / "correspondent"
    folder.mkdir(parents=True)
    conf = json.dumps({"url": url, "anon_key": key}).replace("</", "<\\/")
    css, js = asset_ver("correspondent.css"), asset_ver("correspondent.js")
    page = src.read_text(encoding="utf-8").replace("{{CONFIG}}", conf).replace("{{CSS_VER}}", css).replace("{{JS_VER}}", js)
    (folder / "index.html").write_text(page, encoding="utf-8")
    icons = [{"src": f"../../assets/{n}", "sizes": s, "type": "image/png"} for n, s in (("apple-touch-icon.png", "180x180"), ("icon-512.png", "512x512"))]
    manifest = {"name": "SparkNews Correspondent", "short_name": "Correspondent", "start_url": "./", "scope": "./",
                "display": "standalone", "background_color": "#110c4a", "theme_color": "#110c4a", "icons": icons}
    (folder / "manifest.webmanifest").write_text(json.dumps(manifest), encoding="utf-8")
    files = ["./", "manifest.webmanifest", f"../../assets/correspondent.css?v={css}", f"../../assets/correspondent.js?v={js}",
             "../../assets/vendor/supabase.js", "../../assets/vendor/quill.min.js", "../../assets/vendor/quill.snow.css"]
    ver = hashlib.md5((page + "".join(files)).encode("utf-8")).hexdigest()[:8]
    worker = (ASSETS_DIR / "correspondent-sw.js").read_text(encoding="utf-8")
    (folder / "sw.js").write_text(worker.replace("{{VER}}", ver).replace("{{FILES}}", json.dumps(files)), encoding="utf-8")


def write_site(site, arts, redirects, out, with_editor, cfg):
    (out / "a").mkdir(parents=True)
    (out / "c").mkdir()
    # Publish the standalone internal policy book on the main SparkNews site.
    policy_book = ROOT / "policy-book" / "index.html"
    if not site.embed and policy_book.is_file():
        (out / "policy-book").mkdir(parents=True, exist_ok=True)
        (out / "policy-book" / "index.html").write_text(apply_policy(policy_book.read_text(encoding="utf-8"), POLICY_ROWS), encoding="utf-8")
    shutil.copytree(ASSETS_DIR, out / "assets")
    write_riddles(out / "assets" / "riddles.js")
    for f in ROOT.glob("google*.html"):      # Google Search Console "HTML file" ownership proof: must sit at the top of the site
        if re.fullmatch(r"google[0-9a-f]{10,32}\.html", f.name):
            shutil.copy(f, out / f.name)
    for f in ROOT.glob("*.txt"):             # IndexNow key file: <32 hex characters>.txt, must sit at the top of the site
        if re.fullmatch(r"[0-9a-f]{32}\.txt", f.name):
            shutil.copy(f, out / f.name)
    img_dir = ARTICLES_DIR / "images"
    if img_dir.exists():
        shutil.copytree(img_dir, out / "images")

    build_previews(site, out)
    # (translated copies of About and Privacy are made while those pages are built below)

    def w(p, s):
        if not p.startswith("editor/") and p.endswith((".html", ".json", ".xml")):
            s = site.redact(s)
        if p.endswith(".html") and not p.startswith("editor/"):
            s = site.counted(s)
        (out / p).write_text(s, encoding="utf-8")
    ed = ROOT / "editor" / "index.html"
    if with_editor and ed.exists():
        (out / "editor").mkdir()
        url, key = db_settings(cfg)
        site_keys = ("site_name", "logo_left", "logo_right", "tagline", "language", "base_url", "footer_text", "nav_max", "nav_order",
                     "home_category_sections", "most_read_count", "breaking_max_age_days", "ticker", "live", "newsletter", "seo", "privacy", "polls", "partners", "about_page", "site_i18n", "school_access", "official_languages", "portfolio", "ui_language", "theme", "security", "listen", "announcements", "custom_pages", "doodles")
        conf = json.dumps({"url": url, "anon_key": key, "site": {k: site.cfg[k] for k in site_keys},
                           "ver": {"pages": asset_ver("pages-editor.js"), "arch": asset_ver("archive-editor.js"), "policy": asset_ver("policy-editor.js"), "ads": asset_ver("ads-editor.js"), "community": asset_ver("community-editor.js"), "review": asset_ver("review-editor.js"), "eggs": asset_ver("eggs-editor.js"), "series": asset_ver("series-editor.js"), "stats": asset_ver("stats-editor.js"), "moderation": asset_ver("moderation-editor.js"), "social": asset_ver("social-editor.js"), "trans": asset_ver("translate-editor.js"), "tpl": asset_ver("email-templates.js"), "nl": asset_ver("newsletter-editor.js"), "polls": asset_ver("polls-editor.js"), "badges": asset_ver("badges-editor.js"), "green": asset_ver("greenroom.js"), "schedule": asset_ver("schedule-editor.js"), "content": asset_ver("content-workspaces.js"), "doodles": asset_ver("doodles-editor.js"), "team": asset_ver("team-editor.js"), "training": asset_ver("training-editor.js"), "partners": asset_ver("partners-editor.js")}}, ensure_ascii=False).replace("</", "<\\/")
        page = (ed.read_text(encoding="utf-8").replace("{{CONFIG}}", conf)
                .replace("{{CSS_VER}}", asset_ver("editor.css")).replace("{{STUDIO_VER}}", asset_ver("studio.css"))
                .replace("{{JS_VER}}", asset_ver("editor.js")))
        for tool in EDITOR_PAGES:          # one real page per tool, all from the same template
            w(f"editor/{'index' if tool == 'home' else tool}.html", page.replace("{{PAGE}}", tool))
        write_correspondent(out, url, key)
    w("index.html", site.home())
    w("search.html", site.search_page())
    if site.community_on():
        (out / "community").mkdir()
        w("community/index.html", site.community_page())
        w("community/rules.html", site.community_rules_page())
        w("community/manifest.webmanifest", site.community_manifest())
    if site.feed_on():
        (out / "feed").mkdir()
        w("feed/index.html", site.feed_page())
        w("feed/sw.js", (ROOT / "assets" / "feed-sw.js").read_text(encoding="utf-8"))
        w("saved-sw.js", (ROOT / "assets" / "saved-sw.js").read_text(encoding="utf-8"))
        w("feed/items.json", json.dumps(site.feed_data(out / "feed" / "img"), ensure_ascii=False, separators=(",", ":")))
    (out / "privacy").mkdir()
    w("privacy/index.html", site.privacy_page())
    (out / "impressum").mkdir()
    w("impressum/index.html", site.impressum_page())
    (out / "library").mkdir()
    w("library/index.html", site.library_page())
    if site.cfg["portfolio"].get("enabled"):
        (out / "portfolio").mkdir()
        w("portfolio/index.html", site.portfolio_page())
    (out / "about").mkdir()
    w("about/index.html", site.about_page())
    # Doodles are popup experiences, not standalone article pages.

    # Administrator-created standalone pages. Drafts and not-yet-started/expired pages are never published.
    for cp in cfg.get("custom_pages") or []:
        if not isinstance(cp, dict) or cp.get("status") != "published" or not cp.get("slug") or not cp.get("title"):
            continue
        start_at, end_at = parse_dt(cp.get("start")), parse_dt(cp.get("end"))
        if start_at and start_at > site.now: continue
        if end_at and end_at <= site.now: continue
        slug = slugify(cp["slug"])
        summary_html = '<p class="lead">' + esc(cp.get("summary", "")) + '</p>' if cp.get("summary") else ""
        page_body = (f'<article class="wrap article-body custom-page" id="custom-page-content">'
                     f'<header><h1>{esc(cp["title"])}</h1>{summary_html}</header>'
                     f'<div class="prose">{cp.get("content", "")}</div></article>')
        page_html = site.page(cp["title"], page_body, "../../", desc=cp.get("summary", ""), path=f"/pages/{slug}/")
        if end_at:
            expiry = end_at.isoformat()
            guard = ('<script>(function(){var e=Date.parse(' + json.dumps(expiry) + ');if(Date.now()>=e){'
                     'var m=document.getElementById("custom-page-content");if(m)m.innerHTML="<h1>Page unavailable</h1><p>This temporary page has expired.</p>";'
                     '}})();</script>')
            page_html = page_html.replace("</body>", guard + "</body>")
        target = out / "pages" / slug
        target.mkdir(parents=True, exist_ok=True)
        w(f"pages/{slug}/index.html", page_html)

    _tr_save()
    if not site.embed:
        (out / "archive").mkdir()
        w("archive/index.html", site.archive_page(redirects))
        sp = site.series_pages()
        if sp:
            (out / "series").mkdir()
            for pth, html in sp:
                w(pth, html)
        if any(a.quick for a in site.arts):
            (out / "sparks").mkdir()
            w("sparks/index.html", site.sparks_page())
        if not site.locked() and cfg["seo"].get("indexing") and not cfg["seo"].get("block_ai_crawlers"):
            lt = site.llms_txt(redirects)
            if lt: (out / "llms.txt").write_text(lt, encoding="utf-8")
    w("robots.txt", site.robots())
    if not site.embed and not site.locked() and cfg["eggs"]["enabled"]:
        for pth, body in site.egg_pages().items():
            (out / pth).parent.mkdir(parents=True, exist_ok=True)
            w(pth, body)
    w("rev.json", json.dumps({"rev": BUILD_REV}))
    if not site.embed:
        # ads.txt tells ad networks which seller may sell this site's ad space (AdSense asks for it); only the main site, at the root
        pub = ((cfg.get("ads") or {}).get("client") or Site.LEGACY_UNIT["client"]).replace("ca-", "", 1)
        w("ads.txt", f"google.com, {pub}, DIRECT, f08c47fec0942fa0\n")
    (out / "settings").mkdir()
    w("settings/index.html", site.settings_page())
    if not site.embed and not site.locked() and db_settings(cfg)[0]:
        (out / "badge").mkdir()
        w("badge/index.html", site.badge_page())
    if site.nl_on():
        (out / "newsletter").mkdir()
        w("newsletter/index.html", site.newsletter_page())
    if site.live_on():
        (out / "live").mkdir()
        w("live/index.html", site.live_page())
        (out / "guest").mkdir()
        w("guest/index.html", site.guest_page())
    for slug, c in site.cats.items():
        w(f"c/{slug}.html", site.category(slug, c))
    tr_titles = {}
    for a in arts:
        if a.slug in redirects:
            who = (site.partner(a.label) or {}).get("name", "the partner site")
            w(f"a/{a.slug}.html", site.redirect_page(redirects[a.slug], who))
            for lang in a.translations:
                w(f"a/{a.slug}.{lang}.html", site.redirect_page(redirects[a.slug], who))
            continue
        w(f"a/{a.slug}.html", site.article(a))
        if a.is_embed:
            w(f"a/{a.slug}-embed.html", site.embed_page(a))
        for lang in a.translations:
            w(f"a/{a.slug}.{lang}.html", site.article(a, lang))
            if lang in PAGE_LANGS and (a.translations[lang].get("title") or "").strip():
                tr_titles.setdefault(lang, {})[a.slug] = a.translations[lang]["title"].strip()
    if tr_titles:                                   # headlines per language, so lists and cards can show (and link to) the translated article
        (out / "assets" / "tr").mkdir(parents=True, exist_ok=True)
        for lang, m in tr_titles.items():
            (out / "assets" / "tr" / f"{lang}.json").write_text(json.dumps(m, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    _tr_save()
    if site.ai_files_on():
        for a in arts:
            if a.slug in redirects or a.is_embed:
                continue
            (out / "a" / f"{a.slug}.md").write_text(site.redact(site.article_md(a)), encoding="utf-8")
        (out / "llms-full.txt").write_text(site.redact(site.llms_full(redirects)), encoding="utf-8")
    w("search.json", json.dumps([{
        "t": a.title, "s": a.subtitle, "c": a.category, "d": a.date.isoformat(), "df": fmt_date(a.date),
        "e": a.excerpt, "u": f"a/{a.slug}.html",
        "x": (strip_tags(a.body_html)[:3000] if not a.is_embed else "") + " " + " ".join(
            (v.get("title") or "") + " " + (v.get("subtitle") or "") for v in a.translations.values())} for a in arts if a.slug not in redirects], ensure_ascii=False))
    w("feed.xml", site.feed())
    sm = site.sitemap(skip=redirects)
    if sm:
        w("sitemap.xml", sm)
    ns = site.news_sitemap(skip=redirects)
    if ns:
        w("news-sitemap.xml", ns)
    w(".nojekyll", "")
    w("404.html", site.not_found())


def main():
    now = datetime.now(timezone.utc)
    cfg = load_config()
    apply_db_settings(cfg)
    arts, skipped = load_articles(cfg, now)
    partners = cfg.get("partners", [])
    for p in partners:
        if p.get("protect") == "password":
            p["main"] = "hide"              # a protected school's stories must not show up (or be linked) on the public site
    if OUT.exists():
        shutil.rmtree(OUT)
    base = cfg["base_url"].rstrip("/")
    keep, red = view_for(arts, partners, None, base)
    SERIES_META.update(fetch_series(cfg))
    ARCHIVE_PUBLIC[:] = fetch_archive(cfg)
    POLICY_ROWS[:] = fetch_policy(cfg)
    site = Site(cfg, keep, now)
    write_site(site, keep, red, OUT, True, cfg)
    # The Research Lab: a standalone multi-window research desk; everything stays in the visitor's browser.
    if (ROOT / "research").is_dir():
        shutil.copytree(ROOT / "research", OUT / "research", dirs_exist_ok=True)
    # Publish the standalone policy book as a first-class page on the public site.
    policy_source = ROOT / "policy-book"
    policy_target = OUT / "policy-book"
    if policy_source.is_dir():
        shutil.copytree(policy_source, policy_target, dirs_exist_ok=True)
        if (policy_source / "index.html").is_file():
            (policy_target / "index.html").write_text(apply_policy((policy_source / "index.html").read_text(encoding="utf-8"), POLICY_ROWS), encoding="utf-8")
    pws = partner_passwords(cfg)
    for p in partners:                      # one full copy of the site per partner, under /p/<label>/
        locked_pw = ""
        if p.get("protect") == "password":
            locked_pw = pws.get(p["slug"], "")
            if len(locked_pw) < 10:         # never publish a copy that is meant to be private without its lock
                print(f"WARNING: '{p['slug']}' is set to password protected but has no password of 10+ characters in the "
                      f"SPARK_PARTNER_PASSWORDS secret. Its copy was NOT published.")
                continue
        c2 = partner_config(cfg, p, base)
        keep2, red2 = view_for(arts, partners, p["slug"], base)
        psite = Site(c2, keep2, now)
        write_site(psite, keep2, red2, OUT / "p" / p["slug"], False, c2)
        write_partner_pages(psite, OUT / "p" / p["slug"])          # before the password lock, so they are encrypted too
        if locked_pw:
            nl = lock_folder(OUT / "p" / p["slug"], locked_pw, p["name"], p["slug"])
            print(f"Partner embed '{p['slug']}': {len(keep2)} articles, {nl} pages encrypted behind a password")
        else:
            print(f"Partner embed '{p['slug']}': {len(keep2)} articles -> {OUT / 'p' / p['slug']}")
        write_partner_editor(p, OUT)
    print(f"Built {len(keep)} articles in {len(site.cats)} sections -> {OUT}")
    sk = ", ".join(f"{v} {k.replace('_', ' ')}" for k, v in skipped.items() if v)
    if sk:
        print(f"Skipped: {sk}")


if __name__ == "__main__":
    sys.exit(main())
