INSERT INTO ingredient_units (ingredient_id, unite)
SELECT ingredient_id, btrim(unite)
FROM shopping_list_items
WHERE unite IS NOT NULL AND length(btrim(unite)) > 0
ON CONFLICT (ingredient_id, unite) DO NOTHING;

INSERT INTO unit_conversions (unite_source, unite_cible, facteur)
VALUES
    ('cuillère à café', 'ml', 5),
    ('ml', 'cuillère à café', 0.2),
    ('cuillère à soupe', 'ml', 15),
    ('ml', 'cuillère à soupe', 0.0666666667),
    ('cuillère à café', 'cuillère à soupe', 0.3333333333),
    ('cuillère à soupe', 'cuillère à café', 3)
ON CONFLICT (unite_source, unite_cible) DO NOTHING;
