from collections import deque

from sqlalchemy import text


def convertir_unite(connexion, quantite, unite_source, unite_cible, ingredient_id=None):
    """Convertit une quantité avec les conversions communes et propres à l'ingrédient."""
    if unite_source == unite_cible:
        return float(quantite)

    arcs = []
    if ingredient_id is not None:
        arcs.extend(connexion.execute(
            text("""
                SELECT unite_source, unite_cible, facteur
                FROM ingredient_unit_conversions
                WHERE ingredient_id = :ingredient_id
            """),
            {"ingredient_id": ingredient_id},
        ).mappings().all())
    arcs.extend(connexion.execute(
        text("SELECT unite_source, unite_cible, facteur FROM unit_conversions"),
    ).mappings().all())

    graph = {}
    for arc in arcs:
        source = arc["unite_source"]
        cible = arc["unite_cible"]
        facteur = float(arc["facteur"])
        graph.setdefault(source, []).append((cible, facteur))
        graph.setdefault(cible, []).append((source, 1 / facteur))

    queue = deque([(unite_source, 1.0)])
    visited = {unite_source}
    while queue:
        unite, facteur_total = queue.popleft()
        for suivante, facteur in graph.get(unite, []):
            if suivante in visited:
                continue
            facteur_suivant = facteur_total * facteur
            if suivante == unite_cible:
                return float(quantite) * facteur_suivant
            visited.add(suivante)
            queue.append((suivante, facteur_suivant))

    raise ValueError(
        f"Conversion impossible de {unite_source} vers {unite_cible} pour cet ingrédient. "
        "Ajoutez une équivalence dans sa fiche."
    )
