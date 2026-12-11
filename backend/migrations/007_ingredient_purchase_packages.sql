ALTER TABLE ingredients
    ADD COLUMN IF NOT EXISTS unite_achat VARCHAR(20);

ALTER TABLE ingredients
    ADD COLUMN IF NOT EXISTS quantite_conditionnement NUMERIC(18, 6) DEFAULT 1;

UPDATE ingredients
SET unite_achat = unite
WHERE unite_achat IS NULL;

UPDATE ingredients
SET quantite_conditionnement = 1
WHERE quantite_conditionnement IS NULL;

ALTER TABLE ingredients
    ALTER COLUMN unite_achat SET NOT NULL,
    ALTER COLUMN quantite_conditionnement SET NOT NULL;

ALTER TABLE ingredients
    DROP CONSTRAINT IF EXISTS quantite_conditionnement_positive;

ALTER TABLE ingredients
    ADD CONSTRAINT quantite_conditionnement_positive
    CHECK (quantite_conditionnement > 0);

-- Keep the status used by menu edits and deletions valid in existing databases.
ALTER TABLE shopping_lists
    DROP CONSTRAINT IF EXISTS statut_liste_valide;

ALTER TABLE shopping_lists
    ADD CONSTRAINT statut_liste_valide
    CHECK (statut IN ('en_cours', 'validee', 'annulee', 'obsolete'));
