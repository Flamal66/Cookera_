ALTER TABLE stock ADD COLUMN IF NOT EXISTS unite VARCHAR(20);
UPDATE stock s
SET unite = i.unite
FROM ingredients i
WHERE i.id = s.ingredient_id AND s.unite IS NULL;
ALTER TABLE stock ALTER COLUMN unite SET NOT NULL;

ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS unite VARCHAR(20);
UPDATE stock_movements sm
SET unite = i.unite
FROM ingredients i
WHERE i.id = sm.ingredient_id AND sm.unite IS NULL;
ALTER TABLE stock_movements ALTER COLUMN unite SET NOT NULL;

CREATE TABLE IF NOT EXISTS ingredient_unit_conversions (
    ingredient_id INTEGER NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
    unite_source VARCHAR(20) NOT NULL,
    unite_cible VARCHAR(20) NOT NULL,
    facteur NUMERIC(18, 8) NOT NULL CHECK (facteur > 0),
    PRIMARY KEY (ingredient_id, unite_source, unite_cible),
    CHECK (unite_source <> unite_cible),
    FOREIGN KEY (ingredient_id, unite_source)
        REFERENCES ingredient_units(ingredient_id, unite) ON DELETE CASCADE,
    FOREIGN KEY (ingredient_id, unite_cible)
        REFERENCES ingredient_units(ingredient_id, unite) ON DELETE CASCADE
);

INSERT INTO unit_conversions (unite_source, unite_cible, facteur)
VALUES
    ('mg', 'g', 0.001), ('g', 'mg', 1000),
    ('g', 'kg', 0.001), ('kg', 'g', 1000),
    ('ml', 'cl', 0.1), ('cl', 'ml', 10),
    ('ml', 'l', 0.001), ('l', 'ml', 1000),
    ('cl', 'l', 0.01), ('l', 'cl', 100)
ON CONFLICT (unite_source, unite_cible) DO NOTHING;
