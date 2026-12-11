from pydantic import BaseModel, Field


class StockCreate(BaseModel):
    ingredient_id: int = Field(gt=0)
    quantite: float = Field(gt=0)
    unite: str | None = Field(default=None, min_length=1, max_length=20)


class StockUpdate(BaseModel):
    quantite: float = Field(gt=0)
