
from pydantic import BaseModel, Field


class ShoppingListItemUpdate(BaseModel):
    quantite: float | None = Field(default=None, gt=0)
    achete: bool | None = None
