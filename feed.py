"""SparkNews Discover: gathers the items for the full-screen feed while the site is built.

Sources: the hand-checked library in data/feed.json, the site's own articles, Wikipedia's daily
featured content and the public RSS feeds of a few serious publications. Everything is fetched by the
build machine, so readers' browsers never contact these services. A source that fails is skipped:
the feed must never stop the website from building.
"""
import hashlib
import html
import io
import json
import os
import random
import re
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import timedelta
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
UA = "SparkNewsDiscover/1.0 (+https://www.sparknews.cc; press@sparknews.cc)"
MAX_BYTES = 6_000_000
CACHE = ROOT / "data" / "feed-cache"   # pictures and their credits, kept between builds (see pages.yml)
WIKI = "https://en.wikipedia.org/w/api.php?"
PICTURE_BUDGET = 150     # seconds spent fetching new pictures in one build; the rest follow next hour
MAX_DYK = 220
# A post shows a picture only when it is a picture OF its subject. Maps, flags, logos and charts rarely are.
OFF_SUBJECT = re.compile(r"(flag[_ -]of|locator|location[_ -]map|_map\b|\bmap_|orthographic|coat[_ -]of[_ -]arms|_arms\b|seal[_ -]of|logo|icon|"
                         r"signature|autograph|diagram|chart|graph\b|wikipedia|wikimedia-logo|question[_ -]book|ambox|commons-|disambig|placeholder|no[_ -]image)", re.I)
# pages too general for their picture to say anything about one event
GENERAL = re.compile(r"\b(country|sovereign state|republic in|kingdom in|continent|city in|capital|state of|province|month|year|calendar)\b", re.I)
# what tends to make a fact worth stopping for, and what tends to make it dull
HOOK = re.compile(r"\b(only|first|last|never|oldest|largest|smallest|longest|tallest|deepest|fastest|rarest|more than|longer than|older than|"
                  r"secret|hidden|lost|discovered|mistaken|accidentally|survived|banned|invented|still|once|despite|without|instead)\b", re.I)
DULL = re.compile(r"\b(was appointed|was elected|was named (?:as )?(?:a|an|the)|served as|committee|association|championship|season|municipality|"
                  r"district|constituency|diocese|headmaster|chairman|president of the)\b", re.I)
# left out of the automatic picks: grim subjects (readers are 14+) and sport, pop culture and party politics
GRIM = re.compile(r"\b(murder|kill|rape|raped|sex|sexual|suicide|massacre|execut|porn|genocid|abus|assault|lynch|tortur|behead|stabb)", re.I)
FLUFF = re.compile(r"\b(footballer|football|cricketer|cricket|baseball|basketball|hockey|wrestl|rugby|golfer|tennis|athlete|olympic|singer|rapper|album|"
                   r"song|television|episode|video game|youtuber|influencer|racehorse|racing|politician|election|boxer|swimmer|cyclist)", re.I)
RSS = (  # (publication, topic, address)
    ("Quanta Magazine", "science", "https://www.quantamagazine.org/feed/"),
    ("Aeon", "philosophy", "https://aeon.co/feed.rss"),
    ("The Public Domain Review", "history", "https://publicdomainreview.org/rss.xml"),
    ("NASA", "space", "https://www.nasa.gov/feed/"),
    ("MIT News", "technology", "https://news.mit.edu/rss/research"),
    ("Nautilus", "mind", "https://nautil.us/feed/"),
)


def _id(*parts):
    return hashlib.sha256("|".join(parts).encode("utf-8")).hexdigest()[:16]


def _clean(text, limit=0):
    text = html.unescape(re.sub(r"<[^>]*>", " ", html.unescape(text or "")))
    text = re.sub(r"\s+", " ", text).strip()
    if limit and len(text) > limit:
        text = text[:limit].rsplit(" ", 1)[0].rstrip(",;:.") + "\u2026"
    return text


def item(kind, topic, text, title="", source="", url="", key=None, page="", img="", credit=""):
    it = {"id": _id(kind, key or url or text), "type": kind, "topic": topic, "title": title,
          "text": text, "source": source, "url": url}
    for k, v in (("page", page), ("img", img), ("credit", credit)):   # "page" is only used to find a picture
        if v:
            it[k] = v
    return it


def _get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=8) as r:
        return r.read(MAX_BYTES)


def library():
    d = json.loads((ROOT / "data" / "feed.json").read_text(encoding="utf-8"))
    out = [item("fact", t, x, source="Wikipedia", url="https://en.wikipedia.org/wiki/" + urllib.parse.quote(p, safe="()_'"), key=x, page=p.replace("_", " "))
           for t, x, p in d["facts"]]
    out += [item("quote", t, x, source=by, key=x) for t, x, by in d["quotes"]]
    out += [item("read", t, x, title=h, source=s, url=u,
                 page=urllib.parse.unquote(u.rsplit("/", 1)[1]).replace("_", " ") if "wikipedia.org/wiki/" in u else "")
            for t, h, x, s, u in d["reads"]]
    return out


def parse_rss(data, publication, topic, limit=6):
    if b"<!DOCTYPE" in data[:2000] or b"<!ENTITY" in data:
        return []
    root = ET.fromstring(data)
    atom = "{http://www.w3.org/2005/Atom}"
    out = []
    for e in root.findall(".//item") + root.findall(atom + "entry"):
        title = _clean(e.findtext("title") or e.findtext(atom + "title"), 160)
        url = (e.findtext("link") or "").strip()
        if not url:
            for ln in e.findall(atom + "link"):
                if ln.get("rel", "alternate") == "alternate":
                    url = ln.get("href", "")
        if not title or not url.startswith("https://"):
            continue
        # only a short teaser: the story is read at its publisher
        teaser = _clean(e.findtext("description") or e.findtext(atom + "summary"), 180)
        out.append(item("read", topic, teaser, title=title, source=publication, url=url))
        if len(out) >= limit:
            break
    return out


def parse_wikipedia(data):
    d = json.loads(data)
    out = []
    tfa = d.get("tfa") or {}
    url = (((tfa.get("content_urls") or {}).get("desktop") or {}).get("page")) or ""
    if url.startswith("https://") and tfa.get("extract"):
        title = (tfa.get("titles") or {}).get("normalized") or tfa.get("title", "")
        out.append(item("read", "history" if not tfa.get("description") else topic_of(tfa["description"]),
                        _clean(tfa["extract"], 260), title=_clean(title), source="Wikipedia (CC BY-SA)", url=url, page=_clean(title)))
    for ev in (d.get("onthisday") or [])[:8]:
        pages = ev.get("pages") or []
        specific = [p for p in pages if not GENERAL.search(p.get("description") or "")]   # not the country it happened in
        link = ((((specific[0] if specific else {}).get("content_urls") or {}).get("desktop") or {}).get("page")) or ""
        if ev.get("text") and ev.get("year") and link.startswith("https://"):
            out.append(item("fact", "history", f"On this day in {ev['year']}: {_clean(ev['text'], 300)}",
                            source="Wikipedia (CC BY-SA)", url=link, key=ev["text"],
                            page=urllib.parse.unquote(link.rsplit("/", 1)[1]).replace("_", " ")))
    return out


TOPICS = (  # first match wins; word beginnings
    ("space", "planet|star\\b|galaxy|astronom|spacecraft|asteroid|comet|nebula|crater|moon\\b|satellite|astronaut"),
    ("nature", "species|bird|fish|insect|mammal|plant|genus|fung|frog|snake|spider|moth\\b|butterfl|flower|tree\\b|reptile|beetle|snail|animal|lizard|orchid|national park|lake\\b|river|mountain|volcano|island"),
    ("maths", "mathemat|theorem|geometr"),
    ("language", "language|linguist|alphabet|dialect|lexicograph|writing system|script\\b"),
    ("philosophy", "philosoph|theolog|logician"),
    ("economics", "econom|currency|coin|bank|merchant|trade\\b|company|businessman|businesswoman"),
    ("literature", "novel|poem|poet|writer|author|book|play\\b|playwright|manuscript|journalist"),
    ("art", "paint|sculpt|composer|artist|architect|building|museum|opera|photograph|film|theatre|designer|symphony"),
    ("science", "physic|chemi|scien|element|mineral|biolog|medic|disease|surgeon|geolog|botanist|zoolog|research|laboratory"),
    ("technology", "software|computer|engine|locomotive|aircraft|ship\\b|bridge|inventor|telephone|radio|railway|canal|machine|technolog"),
    ("history", "centur|war\\b|ancient|medieval|king\\b|queen|emperor|historian|archaeolog|battle|dynasty|empire|castle|church|temple|historic|roman|kingdom|\\d{3,4}"),
)


def topic_of(description, default="history"):
    d = description.lower()
    first = d.split(" ", 1)[0]
    if any(first == t for t, _ in TOPICS):   # an article's own section says it best
        return first
    for topic, words in TOPICS:
        if re.search(r"\b(?:" + words + ")", d):
            return topic
    return default


class _Hooks(HTMLParser):
    """The "... that X?" lines of Wikipedia's Did you know archive, each with the article it links in bold."""
    def __init__(self):
        super().__init__()
        self.out, self.text, self.page, self.bold, self.last = [], None, "", 0, ""

    def handle_starttag(self, tag, attrs):
        if tag == "li":
            self.text, self.page, self.bold, self.last = [], "", 0, ""
        elif tag == "b":
            self.bold += 1
            self.page = self.page or self.last   # bold written inside the link
        elif tag == "a" and not self.page:
            self.last = ""
            href = dict(attrs).get("href") or ""
            if href.startswith("/wiki/") and ":" not in href[6:8]:
                self.last = urllib.parse.unquote(href[6:]).split("#")[0]
                if self.bold:
                    self.page = self.last

    def handle_endtag(self, tag):
        if tag == "a":
            self.last = ""
        if tag == "b" and self.bold:
            self.bold -= 1
        elif tag == "li" and self.text is not None:
            self.out.append(("".join(self.text), self.page))
            self.text = None

    def handle_data(self, data):
        if self.text is not None:
            self.text.append(data)


def parse_hooks(page_html):
    p = _Hooks()
    p.feed(page_html)
    out = []
    for text, page in p.out:
        text = re.sub(r"\s*\([^()]*\b(?:pictured|shown|illustrated|depicted)\b[^()]*\)", "", re.sub(r"\s+", " ", text)).strip()
        m = re.match(r"^(?:\.\.\.|\u2026)\s*that\s+(.+\?)$", text)
        if not m or not page or not 40 <= len(text) <= 260 or GRIM.search(text) or FLUFF.search(text):
            continue
        out.append(item("fact", "oddities", "Did you know that " + m.group(1), source="Wikipedia (CC BY-SA)",
                        url="https://en.wikipedia.org/wiki/" + urllib.parse.quote(page, safe="()_'"), key=m.group(1),
                        page=page.replace("_", " ")))
    return out


def _api(**params):
    params.update(format="json", formatversion="2")
    return json.loads(_get(WIKI + urllib.parse.urlencode(params)))


def did_you_know():
    d = _api(action="parse", page="Wikipedia:Recent additions", prop="text", redirects="1")
    text = d["parse"]["text"]
    out = parse_hooks(text)[:MAX_DYK]   # the newest come first
    if not out:   # say what came back, so the build log shows why
        print(f"Discover: no hooks in {len(text)} characters ({text.count('<li')} list items): {_clean(text, 300)}")
    return out


def page_info(titles):
    """{title as asked: (short description, free picture's file name)}"""
    out = {}
    for i in range(0, len(titles), 50):
        batch = titles[i:i + 50]
        try:
            q = _api(action="query", prop="pageimages|description", piprop="name", pilicense="free", pilimit="50",
                     redirects="1", titles="|".join(batch))["query"]
        except Exception as e:
            print(f"Discover: page details failed ({type(e).__name__})")
            continue
        move = {m["from"]: m["to"] for m in q.get("normalized", []) + q.get("redirects", [])}
        pages = {p["title"]: p for p in q.get("pages", [])}
        for t in batch:
            end = t
            for _ in range(3):
                end = move.get(end, end)
            p = pages.get(end, {})
            out[t] = (p.get("description", ""), p.get("pageimage", ""))
    return out


def picture_info(names):
    """{file name: {"thumb", "credit"}} for pictures whose licence is stated."""
    out = {}
    for i in range(0, len(names), 40):
        try:
            q = _api(action="query", prop="imageinfo", iiprop="url|extmetadata|mime", iiurlwidth="960",
                     titles="|".join("File:" + n for n in names[i:i + 40]))["query"]
        except Exception as e:
            print(f"Discover: picture details failed ({type(e).__name__})")
            continue
        for p in q.get("pages", []):
            info = (p.get("imageinfo") or [{}])[0]
            meta = info.get("extmetadata") or {}
            licence = _clean((meta.get("LicenseShortName") or {}).get("value", ""), 40)
            if not licence or not info.get("thumburl") or info.get("mime") == "image/svg+xml":
                continue
            who = _clean((meta.get("Artist") or {}).get("value", ""), 60) or "Unknown author"
            name = p["title"].split(":", 1)[1].replace(" ", "_")
            out[name] = {"thumb": info["thumburl"], "credit": f"{who} \u00b7 {licence} \u00b7 Wikimedia Commons"}
    return out


def _save_picture(data, path):
    from PIL import Image
    im = Image.open(io.BytesIO(data)).convert("RGB")
    im.thumbnail((1080, 1080))
    im.save(path, "JPEG", quality=76, optimize=True, progressive=True)


def add_pictures(items, out_dir):
    """Copies a free picture for each item into the site, so readers' browsers never contact Wikimedia."""
    CACHE.mkdir(parents=True, exist_ok=True)
    index_file = CACHE / "index.json"
    try:
        index = json.loads(index_file.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        index = {}
    for it in items:   # a quote gets a portrait of the person who said it
        if it["type"] == "quote" and not it.get("page"):
            it["page"] = re.sub(r"^(Often attributed to|Attributed to|Paraphrase of) ", "", it["source"]).split(",")[0].split(";")[0]
    new = sorted({it["page"] for it in items if it.get("page")} - set(index))
    online = not os.environ.get("SPARK_FEED_OFFLINE")
    if new and online:
        info = page_info(new)
        pics = picture_info(sorted({name for _, name in info.values() if name and not OFF_SUBJECT.search(name)}))
        for title, (desc, name) in info.items():
            index[title] = {"desc": desc, **pics.get(name, {})}
    t0, fails, added = time.time(), 0, 0
    out_dir.mkdir(parents=True, exist_ok=True)
    used = {}

    def picture(meta):
        """The picture's file name in the site, fetching it first if needed; "" if it is not to be had."""
        nonlocal fails, added
        if not meta.get("thumb") or OFF_SUBJECT.search(urllib.parse.unquote(urllib.parse.urlsplit(meta["thumb"]).path.rsplit("/", 1)[-1])):
            return ""
        name = _id(meta["thumb"]) + ".jpg"
        path = CACHE / name
        if not path.exists() and online and fails < 8 and time.time() - t0 < PICTURE_BUDGET:
            try:
                _save_picture(_get(meta["thumb"]), path)
                added += 1
                time.sleep(0.1)   # go easy on Wikimedia
            except Exception:
                fails += 1
        if not path.exists():
            return ""
        (out_dir / name).write_bytes(path.read_bytes())
        used[name] = True
        return name

    for it in items:
        meta = index.get(it.get("page", ""), {})
        if it["topic"] == "oddities":
            it["topic"] = topic_of(meta.get("desc", ""), "oddities")
        if it.get("img"):
            continue
        name = picture(meta)
        if name:
            it["img"], it["credit"] = "img/" + name, meta["credit"]
    index_file.write_text(json.dumps(index, ensure_ascii=False), encoding="utf-8")
    for old in CACHE.glob("*.jpg"):
        if old.name not in used and time.time() - old.stat().st_mtime > 14 * 86400:
            old.unlink()
    print(f"Discover: {len(used)} pictures ({added} new, {fails} failed)")


def stories(items, now, size=3, history=None):
    """The day's stories, one per topic, shown for 24 hours. They are made only of fresh finds: nothing from
    SparkNews itself, nothing hand-kept, and nothing that has been a story before. Story items are marked
    so the app keeps them out of the posts. What has been used is remembered between builds."""
    path = Path(history) if history else CACHE / "stories.json"
    try:
        past = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        past = {}
    day = now.strftime("%Y-%m-%d")
    used = {i for d, ids in past.items() if d != day for i in ids}
    today = set(past.get(day, []))
    by_topic = {}
    for it in items:
        if not it.get("ours") and not it.get("picked") and it["id"] not in used:
            by_topic.setdefault(it["topic"], []).append(it)
    out = []
    for topic, pool in sorted(by_topic.items()):
        # what is already in today's story stays for the whole day; only free places are filled
        pool = sorted(pool, key=lambda x: (x["id"] not in today, not x.get("img"), _id(day, x["id"])))[:size]
        for x in pool:
            x["story"] = True
        out.append({"topic": topic, "ids": [x["id"] for x in pool],
                    "cover": next((x["img"] for x in pool if x.get("img")), "")})
    random.Random(day).shuffle(out)
    for it in items:   # an earlier day's story never comes back
        if it["id"] in used and not it.get("ours") and not it.get("picked"):
            it["story"] = True
    print(f"Discover: {sum(len(s['ids']) for s in out)} fresh items in today's stories")
    past[day] = sorted(today | {i for s in out for i in s["ids"]})
    for old in sorted(past)[:-120]:
        del past[old]
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(past), encoding="utf-8")
    except OSError:
        print("Discover: could not remember today's stories")
    for it in items:
        it.pop("picked", None)
    return {"day": day, "topics": out}


def live(now, budget=45):
    """Fresh items from outside. Returns what arrived within the time budget."""
    if os.environ.get("SPARK_FEED_OFFLINE"):
        return []
    jobs = [("Wikipedia", f"https://api.wikimedia.org/feed/v1/wikipedia/en/featured/{(now - timedelta(days=n)):%Y/%m/%d}", parse_wikipedia)
            for n in range(3)]
    jobs.insert(0, ("Did you know", "", None))
    jobs += [(name, url, lambda data, n=name, t=topic: parse_rss(data, n, t)) for name, topic, url in RSS]
    out, t0 = [], time.time()
    for name, url, parse in jobs:
        if time.time() - t0 > budget:
            break
        try:
            got = parse(_get(url)) if parse else did_you_know()
            print(f"Discover: {len(got)} items from {name}")
            out += got
        except Exception as e:  # any broken source is simply left out
            print(f"Discover: skipped {name} ({type(e).__name__})")
    return out


def score(it):
    """How likely a post is to make somebody stop. Hand-picked and SparkNews items start ahead."""
    text = (it.get("title", "") + " " + it.get("text", "")).strip()
    n = 3.0 if it.get("ours") or it.get("picked") else 1.0
    n += 2.0 if it.get("img") else 0
    n += min(2, len(HOOK.findall(text)))                       # surprising wording
    n += 1.0 if re.search(r"\d", text) else 0                  # something concrete
    n += 1.0 if 60 <= len(text) <= 190 else -0.5 if len(text) > 240 else 0
    n -= 2.0 * min(2, len(DULL.findall(text)))
    n -= 0.5 * max(0, text.count(",") - 2)                     # tangled sentences
    return n


def _words(it):
    return {w for w in re.findall(r"[a-z]{4,}", (it.get("title", "") + " " + it.get("text", "")).lower())
            if w not in ("that", "with", "from", "this", "were", "have", "which", "their", "about", "know")}


def distinct(pool):
    """Drops posts that say nearly the same thing as a better one (pool: best first)."""
    out, seen = [], []
    for it in pool:
        w = _words(it)
        if not it.get("ours") and any(len(w & o) >= 4 and len(w & o) / len(w | o) > 0.5 for o in seen):
            continue
        seen.append(w)
        out.append(it)
    return out


def curate(own, now, extra=None, out_dir=None):
    """1. gather  2. find pictures of each subject  3. score  4. drop repeats and the weakest  5. mix for variety."""
    pool, seen = [], set()
    hand = library()
    for it in hand:
        it["picked"] = True
    for it in own + (live(now) if extra is None else extra) + hand:
        if it["id"] not in seen:
            seen.add(it["id"])
            pool.append(it)
    if out_dir:
        add_pictures(pool, out_dir)
    day, hour = now.strftime("%Y-%m-%d"), now.strftime("%Y-%m-%d-%H")
    # what is kept is decided once a day (so the day's stories stay put); the order is curated again every hour
    pool.sort(key=lambda x: -(score(x) + int(_id(day, x["id"])[:4], 16) / 0xffff * 2))
    before = len(pool)
    pool = distinct(pool)
    auto = [x for x in pool if x["source"].startswith("Wikipedia") and not x.get("picked")]
    weakest = {x["id"] for x in auto[int(len(auto) * 0.7):]}     # the weakest third of the automatic picks stays out
    pool = [x for x in pool if x["id"] not in weakest]
    print(f"Discover: {len(pool)} of {before} posts kept, {sum(1 for x in pool if x.get('img'))} with a picture of their subject")
    pool.sort(key=lambda x: -(score(x) + int(_id(hour, x["id"])[:4], 16) / 0xffff * 3))
    for it in pool:
        it.pop("page", None)
    out = []
    while pool:
        recent = out[-2:]
        pick = next((i for i, x in enumerate(pool[:30]) if all(x["topic"] != r["topic"] for r in recent)
                     and (not recent or x["type"] != recent[-1]["type"] or x["type"] == "fact")
                     and (len(recent) < 2 or bool(x.get("img")) or any(r.get("img") for r in recent))), 0)
        out.append(pool.pop(pick))
    return out
