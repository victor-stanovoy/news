"""SparkNews Discover: gathers the items for the full-screen feed while the site is built.

Sources: the hand-checked library in data/feed.json, the site's own articles, Wikipedia's daily
featured content and the public RSS feeds of a few serious publications. Everything is fetched by the
build machine, so readers' browsers never contact these services. A source that fails is skipped:
the feed must never stop the website from building.
"""
import hashlib
import html
import json
import os
import random
import re
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent
UA = "SparkNewsDiscover/1.0 (+https://www.sparknews.cc; press@sparknews.cc)"
MAX_BYTES = 3_000_000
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


def item(kind, topic, text, title="", source="", url="", key=None):
    return {"id": _id(kind, key or url or text), "type": kind, "topic": topic, "title": title,
            "text": text, "source": source, "url": url}


def _get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=8) as r:
        return r.read(MAX_BYTES)


def library():
    d = json.loads((ROOT / "data" / "feed.json").read_text(encoding="utf-8"))
    out = [item("fact", t, x, source="Wikipedia", url="https://en.wikipedia.org/wiki/" + urllib.parse.quote(p, safe="()_'"), key=x)
           for t, x, p in d["facts"]]
    out += [item("quote", t, x, source=by, key=x) for t, x, by in d["quotes"]]
    out += [item("read", t, x, title=h, source=s, url=u) for t, h, x, s, u in d["reads"]]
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
                        _clean(tfa["extract"], 260), title=_clean(title), source="Wikipedia (CC BY-SA)", url=url))
    for ev in (d.get("onthisday") or [])[:8]:
        pages = ev.get("pages") or []
        link = ((((pages[0] if pages else {}).get("content_urls") or {}).get("desktop") or {}).get("page")) or ""
        if ev.get("text") and ev.get("year") and link.startswith("https://"):
            out.append(item("fact", "history", f"On this day in {ev['year']}: {_clean(ev['text'], 300)}",
                            source="Wikipedia (CC BY-SA)", url=link, key=ev["text"]))
    return out


def topic_of(description):
    d = description.lower()
    for topic, words in (("space", "planet|star|galaxy|astronom|spacecraft"), ("nature", "species|bird|animal|plant|genus"),
                         ("art", "painting|album|film|composer|artist|building|song"), ("literature", "novel|poem|writer|author|book"),
                         ("science", "physic|chemi|scientist|element"), ("technology", "software|computer|engine|technolog"),
                         ("maths", "mathemat|theorem"), ("language", "language|linguist"), ("economics", "econom|currency|coin"),
                         ("philosophy", "philosoph")):
        if re.search(r"\b(?:" + words + ")", d):
            return topic
    return "history"


def live(now, budget=45):
    """Fresh items from outside. Returns what arrived within the time budget."""
    if os.environ.get("SPARK_FEED_OFFLINE"):
        return []
    jobs = [("Wikipedia", f"https://api.wikimedia.org/feed/v1/wikipedia/en/featured/{(now - timedelta(days=n)):%Y/%m/%d}", parse_wikipedia)
            for n in range(3)]
    jobs += [(name, url, lambda data, n=name, t=topic: parse_rss(data, n, t)) for name, topic, url in RSS]
    out, t0 = [], time.time()
    for name, url, parse in jobs:
        if time.time() - t0 > budget:
            break
        try:
            got = parse(_get(url))
            print(f"Discover: {len(got)} items from {name}")
            out += got
        except Exception as e:  # any broken source is simply left out
            print(f"Discover: skipped {name} ({type(e).__name__})")
    return out


def curate(own, now, extra=None):
    """Mix everything into one daily order: no duplicates, and never long runs of one kind or topic."""
    pool, seen = [], set()
    for it in own + (live(now) if extra is None else extra) + library():
        if it["id"] not in seen:
            seen.add(it["id"])
            pool.append(it)
    random.Random(now.strftime("%Y-%m-%d")).shuffle(pool)
    out = []
    while pool:
        last = out[-1] if out else None
        pick = next((i for i, x in enumerate(pool[:40]) if not last or (x["type"] != last["type"] and x["topic"] != last["topic"])), 0)
        out.append(pool.pop(pick))
    return out
