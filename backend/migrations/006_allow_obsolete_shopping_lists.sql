ALTER TABLE shopping_lists
    DROP CONSTRAINT IF EXISTS statut_liste_valide;

ALTER TABLE shopping_lists
    ADD CONSTRAINT statut_liste_valide
    CHECK (statut IN ('en_cours', 'validee', 'annulee', 'obsolete'));
