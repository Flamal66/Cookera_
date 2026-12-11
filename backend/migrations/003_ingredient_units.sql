CREATE TABLE IF NOT EXISTS ingredient_units (
    ingredient_id INTEGER NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
    unite VARCHAR(20) NOT NULL CHECK (length(btrim(unite)) > 0),
    PRIMARY KEY (ingredient_id, unite)
);

INSERT INTO ingredient_units (ingredient_id, unite)
SELECT id, btrim(unite)
FROM ingredients
WHERE unite IS NOT NULL AND length(btrim(unite)) > 0
ON CONFLICT (ingredient_id, unite) DO NOTHING;

INSERT INTO ingredient_units (ingredient_id, unite)
SELECT ingredient_id, btrim(unite)
FROM recipe_ingredients
WHERE unite IS NOT NULL AND length(btrim(unite)) > 0
ON CONFLICT (ingredient_id, unite) DO NOTHING;
