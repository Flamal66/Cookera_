-- La table sessions existe déjà dans la base Cookera.
-- Ce script préserve ses lignes et ajoute seulement des index utiles.
CREATE INDEX IF NOT EXISTS sessions_user_id_idx
    ON sessions (user_id);

CREATE INDEX IF NOT EXISTS sessions_date_expiration_idx
    ON sessions (date_expiration);
