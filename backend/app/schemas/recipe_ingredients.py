from pydantic import BaseModel, ConfigDict, Field, field_validator


class RecipeIngredientCreate(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    ingredient_id: int = Field(gt=0, strict=True)
    quantite: float = Field(gt=0)
    unite: str = Field(min_length=1, max_length=20)

    @field_validator("unite")
    @classmethod
    def valider_unite(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("L'unité ne peut pas être vide.")
        return value


class RecipeIngredientUpdate(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    quantite: float | None = Field(default=None, gt=0)
    unite: str | None = Field(default=None, min_length=1, max_length=20)

    @field_validator("unite")
    @classmethod
    def valider_unite(cls, value: str | None) -> str | None:
        if value is None:
            return value
        value = value.strip()
        if not value:
            raise ValueError("L'unité ne peut pas être vide.")
        return value
