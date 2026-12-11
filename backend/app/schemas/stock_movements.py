from typing import Literal
from pydantic import BaseModel, Field


class StockMovementCreate(BaseModel):
    ingredient_id: int = Field(gt=0)
    type_mouvement: Literal["entree", "sortie"]
    quantite: float = Field(gt=0)
    motif: Literal["achat", "recette", "correction", "perte"]
    commentaire: str | None = None
    unite: str | None = Field(default=None, min_length=1, max_length=20)
