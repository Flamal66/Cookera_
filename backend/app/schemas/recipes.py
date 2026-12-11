from pydantic import BaseModel, Field


class RecipeCreate(BaseModel):
    nom: str = Field(max_length=150)
    description: str | None = Field(default=None)
    instructions: str
    temps_preparation: int = Field(ge=0)
    temps_cuisson: int = Field(ge=0)
    nombre_parts: int = Field(default=2, gt=0)
    image_data: str | None = Field(default=None, max_length=7_000_100)


class RecipeUpdate(BaseModel):
    nom: str | None = Field(max_length=150, default=None)
    description: str | None = Field(default=None)
    instructions: str | None = Field(default=None)
    temps_preparation: int | None = Field(default=None, ge=0)
    temps_cuisson: int | None = Field(default=None, ge=0)
    nombre_parts: int | None = Field(default=None, gt=0)
    image_data: str | None = Field(default=None, max_length=7_000_100)
