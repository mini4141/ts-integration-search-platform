"""Normalise a raw partner record and add a category and a popularity score."""
import math
import re

# First keyword found in the title wins; the partner's own category hint is the fallback.
CATEGORY_KEYWORDS = [
    ("tv", ("tv", "television", "oled", "qled")),
    ("laptops", ("laptop", "notebook", "ultrabook")),
    ("audio", ("headphones", "earbuds", "speaker", "headset", "soundbar")),
    ("footwear", ("sneakers", "trainers", "boots", "sandals", "shoes")),
    ("furniture", ("sofa", "couch", "armchair", "desk", "bookshelf")),
    ("kitchen", ("espresso", "blender", "kettle", "toaster", "fryer")),
    ("cameras", ("camera", "lens", "tripod")),
    ("phones", ("smartphone", "phone", "charger")),
]
HINTS = {"electronics_tv": "tv", "computing": "laptops", "sound": "audio", "shoes": "footwear",
         "home": "furniture", "kitchen": "kitchen", "mobile": "phones", "photo": "cameras"}


def category_of(title: str, hint: str | None) -> str:
    words = set(re.findall(r"[a-z0-9]+", title.lower()))
    for category, keywords in CATEGORY_KEYWORDS:
        if words.intersection(keywords):
            return category
    return HINTS.get((hint or "").strip().lower(), "other")


def parse_price(raw: dict) -> float:
    if raw.get("price_cents") not in (None, ""):
        return round(float(raw["price_cents"]) / 100, 2)
    text = str(raw.get("price", "0"))
    return round(float(re.sub(r"[^0-9.]", "", text) or 0), 2)


def popularity(rating: float, reviews: int) -> float:
    """0..100: review volume on a log scale (100k reviews = 1.0) times the rating share."""
    volume = min(1.0, math.log10(reviews + 1) / 5)
    return round(volume * (rating / 5) * 100, 2)


def enrich(raw: dict) -> dict:
    title = re.sub(r"\s+", " ", str(raw["title"])).strip()
    brand = str(raw.get("brand") or title.split(" ")[0]).strip().title()
    rating = float(raw.get("rating") or 0)
    reviews = int(float(raw.get("reviews") or 0))
    return {
        "id": raw["id"],
        "partner": raw["partner"],
        "run_id": raw["run_id"],
        "title": title,
        "brand": brand,
        "description": str(raw.get("description") or "").strip(),
        "category": category_of(title, raw.get("category_hint")),
        "price": parse_price(raw),
        "rating": rating,
        "reviews": reviews,
        "popularity": popularity(rating, reviews),
    }
