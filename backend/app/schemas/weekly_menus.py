
from datetime import date
from pydantic import BaseModel, Field


class WeeklyMenuCreate(BaseModel):
    recipe_id: int = Field(gt=0)
    jour_semaine: int = Field(ge=1, le=7)
    type_repas: str = Field(pattern="^(midi|soir)$")
    semaine_debut: date
    nombre_parts: int = Field(default=2, gt=0)


class WeeklyMenuUpdate(BaseModel):
    recipe_id: int | None = Field(default=None, gt=0)
    jour_semaine: int | None = Field(default=None, ge=1, le=7)
    type_repas: str | None = Field(
        default=None,
        pattern="^(midi|soir)$"
    )
    nombre_parts: int | None = Field(default=None, gt=0)
