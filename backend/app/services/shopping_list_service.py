
from sqlalchemy import text
from math import ceil

from app.database import engine
from app.services.unit_conversion import convertir_unite


def recuperer_besoins_recettes(connexion, user_id, semaine_debut):
    """Récupérer les ingrédients nécessaires pour le menu hebdomadaire."""

    resultat = connexion.execute(
        text("""
            SELECT
                wm.id AS menu_id,
                wm.recipe_id,
                r.nom AS recette,
                r.nombre_parts AS parts_recette,
                wm.nombre_parts AS parts_menu,
                ri.ingredient_id,
                i.nom AS ingredient,
                ri.quantite,
                ri.unite
            FROM weekly_menus wm
            JOIN recipes r ON r.id = wm.recipe_id
            JOIN recipe_ingredients ri ON ri.recipe_id = r.id
            JOIN ingredients i ON i.id = ri.ingredient_id
            WHERE wm.user_id = :user_id
            AND wm.semaine_debut = :semaine_debut
            ORDER BY wm.jour_semaine, wm.type_repas, i.nom;
        """),
        {
            "user_id": user_id,
            "semaine_debut": semaine_debut
        }
    )

    besoins = []

    for ligne in resultat:
        if ligne.parts_recette <= 0:
            raise ValueError(
                f"Nombre de parts invalide pour la recette {ligne.recette}"
            )

        quantite_adaptee = (
            float(ligne.quantite)
            * ligne.parts_menu
            / ligne.parts_recette
        )

        besoins.append({
            "menu_id": ligne.menu_id,
            "recipe_id": ligne.recipe_id,
            "recette": ligne.recette,
            "ingredient_id": ligne.ingredient_id,
            "ingredient": ligne.ingredient,
            "quantite": quantite_adaptee,
            "unite": ligne.unite
        })

    return besoins


def regrouper_besoins(connexion, besoins):
    """Regrouper les besoins des recettes par ingrédient."""

    ingredients = {}

    for besoin in besoins:
        ingredient_id = besoin["ingredient_id"]
        unite = besoin["unite"]

        if ingredient_id not in ingredients:
            ingredients[ingredient_id] = {
                "ingredient_id": ingredient_id,
                "ingredient": besoin["ingredient"],
                "quantite": 0.0,
                "unite": unite
            }

        quantite = besoin["quantite"]

        if unite != ingredients[ingredient_id]["unite"]:
                quantite = convertir_unite(
                    connexion, quantite, unite, ingredients[ingredient_id]["unite"], ingredient_id
                )

        ingredients[ingredient_id]["quantite"] += quantite

    return list(ingredients.values())


def calculer_manquants(connexion, user_id, besoins_groupes):
    """Comparer les besoins des recettes avec le stock disponible."""

    manquants = []

    for besoin in besoins_groupes:
        resultat = connexion.execute(
            text("""
                SELECT s.quantite, s.unite,
                       COALESCE(to_jsonb(i)->>'unite_achat', i.unite) AS unite_achat,
                       COALESCE(NULLIF(to_jsonb(i)->>'quantite_conditionnement', '')::numeric, 1) AS quantite_conditionnement
                FROM stock s
                JOIN ingredients i ON i.id = s.ingredient_id
                WHERE s.user_id = :user_id
                AND s.ingredient_id = :ingredient_id;
            """),
            {
                "user_id": user_id,
                "ingredient_id": besoin["ingredient_id"]
            }
        ).first()

        stock = 0.0
        unite_stock = besoin["unite"]

        if resultat:
            stock = float(resultat.quantite)
            unite_stock = resultat.unite
            unite_achat = resultat.unite_achat or besoin["unite"]
            quantite_conditionnement = float(resultat.quantite_conditionnement or 1)
        else:
            configuration_achat = connexion.execute(
                text("""
                    SELECT COALESCE(to_jsonb(i)->>'unite_achat', i.unite) AS unite_achat,
                           COALESCE(NULLIF(to_jsonb(i)->>'quantite_conditionnement', '')::numeric, 1) AS quantite_conditionnement
                    FROM ingredients i WHERE id = :ingredient_id
                """),
                {"ingredient_id": besoin["ingredient_id"]},
            ).first()
            unite_achat = (configuration_achat.unite_achat if configuration_achat else None) or besoin["unite"]
            quantite_conditionnement = float(configuration_achat.quantite_conditionnement or 1) if configuration_achat else 1

        conversion_requise = False
        try:
            stock_converti = convertir_unite(
                connexion,
                stock,
                unite_stock,
                besoin["unite"],
                besoin["ingredient_id"],
            )
        except ValueError:
            # Sans équivalence, on ne soustrait pas un stock d'une autre unité.
            # L'interface signale le cas et laisse l'utilisateur ajuster la quantité.
            stock_converti = 0.0
            conversion_requise = bool(resultat and stock > 0)

        quantite_manquante = besoin["quantite"] - stock_converti

        if quantite_manquante > 0:
            unite_liste = besoin["unite"]
            quantite_liste = quantite_manquante
            conditionnement_indisponible = False
            try:
                quantite_achat = convertir_unite(
                    connexion,
                    quantite_manquante,
                    besoin["unite"],
                    unite_achat,
                    besoin["ingredient_id"],
                )
                nombre_conditionnements = ceil(quantite_achat / quantite_conditionnement - 1e-9)
                unite_liste = unite_achat
                quantite_liste = nombre_conditionnements * quantite_conditionnement
            except ValueError:
                conditionnement_indisponible = unite_achat != besoin["unite"]

            manquants.append({
                **besoin,
                "quantite": round(quantite_liste, 6),
                "unite": unite_liste,
                "unite_achat": unite_achat,
                "quantite_conditionnement": quantite_conditionnement,
                "conditionnement_indisponible": conditionnement_indisponible,
                "conversion_requise": conversion_requise,
            })

    return manquants


def generer_liste_courses(user_id, semaine_debut, forcer=False):
    """Générer automatiquement une liste de courses."""

    try:
        with engine.begin() as connexion:

            # Vérifier que l'utilisateur existe
            utilisateur = connexion.execute(
                text("SELECT id FROM users WHERE id = :id"),
                {"id": user_id}
            ).first()

            if not utilisateur:
                raise ValueError("Utilisateur non trouvé")

            # Verrouiller la liste active pour éviter deux générations simultanées.
            liste_existante = connexion.execute(
                text("""
                    SELECT id
                    FROM shopping_lists
                    WHERE user_id = :user_id
                      AND semaine_debut = :semaine_debut
                      AND statut = 'en_cours'
                    ORDER BY id DESC
                    LIMIT 1
                    FOR UPDATE;
                """),
                {
                    "user_id": user_id,
                    "semaine_debut": semaine_debut
                }
            ).first()

            if liste_existante and not forcer:
                nombre_articles = connexion.execute(
                    text("SELECT COUNT(*) FROM shopping_list_items WHERE shopping_list_id = :liste_id"),
                    {"liste_id": liste_existante.id},
                ).scalar_one()
                if nombre_articles > 0:
                    raise ValueError("Une liste active existe déjà pour cette semaine")

            # Récupérer les besoins des recettes
            besoins = recuperer_besoins_recettes(
                connexion,
                user_id,
                semaine_debut
            )

            if not besoins:
                raise ValueError(
                    "Aucun repas planifié pour cette semaine"
                )

            # Regrouper les ingrédients
            besoins_groupes = regrouper_besoins(
                connexion,
                besoins
            )

            # Calculer les quantités manquantes
            manquants = calculer_manquants(
                connexion,
                user_id,
                besoins_groupes
            )

            if forcer and liste_existante:
                connexion.execute(
                    text("""
                        UPDATE shopping_lists
                        SET statut = 'obsolete'
                        WHERE user_id = :user_id
                          AND semaine_debut = :semaine_debut
                          AND statut = 'en_cours'
                    """),
                    {"user_id": user_id, "semaine_debut": semaine_debut},
                )
                liste_existante = None

            # Réutiliser la liste active vide; sinon en créer une nouvelle.
            if liste_existante:
                liste_id = liste_existante.id
            else:
                resultat = connexion.execute(
                    text("""
                        INSERT INTO shopping_lists (
                            user_id,
                            semaine_debut
                        )
                        VALUES (
                            :user_id,
                            :semaine_debut
                        )
                        RETURNING id;
                    """),
                    {
                        "user_id": user_id,
                        "semaine_debut": semaine_debut
                    }
                )
                liste_id = resultat.scalar_one()

            # Ajouter les ingrédients manquants
            for ingredient in manquants:
                connexion.execute(
                    text("""
                        INSERT INTO shopping_list_items (
                            shopping_list_id,
                            ingredient_id,
                            quantite,
                            unite
                        )
                        VALUES (
                            :liste_id,
                            :ingredient_id,
                            :quantite,
                            :unite
                        );
                    """),
                    {
                        "liste_id": liste_id,
                        "ingredient_id": ingredient["ingredient_id"],
                        "quantite": ingredient["quantite"],
                        "unite": ingredient["unite"]
                    }
                )

            return {
                "message": "Liste de courses générée avec succès",
                "liste_id": liste_id,
                "nombre_articles": len(manquants),
                "articles": manquants
            }

    except Exception:
        raise
