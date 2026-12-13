from worker.enrich import category_of, enrich, parse_price, popularity


def test_enrich_normalises_and_adds_category_and_score():
    doc = enrich({"id": "partner-b:B1", "partner": "partner-b", "run_id": "r1", "title": "  Orbit  Pro Mirrorless Camera ",
                  "brand": "ORBIT", "price": "$1299.00", "rating": "4.5", "reviews": "1200", "category_hint": "photo"})
    assert doc["title"] == "Orbit Pro Mirrorless Camera"
    assert doc["brand"] == "Orbit"
    assert doc["category"] == "cameras"
    assert doc["price"] == 1299.0
    assert 0 < doc["popularity"] <= 100


def test_category_falls_back_to_the_partner_hint():
    assert category_of("Kestrel Wireless Charger", "mobile") == "phones"
    assert category_of("Mystery Box", "unknown") == "other"


def test_price_in_cents_and_popularity_scale():
    assert parse_price({"price_cents": 49900}) == 499.0
    assert popularity(5, 99999) == 100.0
    assert popularity(4, 0) == 0.0
