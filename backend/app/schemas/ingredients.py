from pydantic import BaseModel, Field, field_validator, model_validator
from typing import Literal


class IngredientUnitConversion(BaseModel):
    unite_source: str = Field(min_length=1, max_length=20)
    unite_cible: str = Field(min_length=1, max_length=20)
    facteur: float = Field(gt=0)

    @field_validator("unite_source", "unite_cible")
    @classmethod
    def normalize_conversion_unit(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Choisissez une unité valide.")
        return value

    @model_validator(mode="after")
    def distinct_units(self):
        if self.unite_source == self.unite_cible:
            raise ValueError("Choisissez deux unités différentes.")
        return self


IngredientCategory = Literal["frais", "sec", "surg"]


class IngredientCreate(BaseModel):
    nom : str = Field(max_length=100)
    categorie: IngredientCategory
    unite: str = Field(min_length=1, max_length=20)
    unite_achat: str | None = Field(default=None, max_length=20)
    quantite_conditionnement: float = Field(default=1, gt=0)
    unites: list[str] | None = Field(default=None, min_length=1, max_length=20)
    conversions: list[IngredientUnitConversion] = Field(default_factory=list, max_length=40)
    image_data: str | None = Field(default=None, max_length=7_000_100)

    @field_validator("unite")
    @classmethod
    def normalize_unit(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Choisissez au moins une unité.")
        return value

    @field_validator("unite_achat")
    @classmethod
    def normalize_purchase_unit(cls, value):
        if value is None:
            return value
        value = value.strip()
        if not value:
            raise ValueError("Choisissez une unité d’achat valide.")
        return value

    @field_validator("unites")
    @classmethod
    def normalize_units(cls, values):
        if values is None:
            return values
        normalized = [value.strip() for value in values]
        if any(not value for value in normalized):
            raise ValueError("Les unités ne peuvent pas être vides.")
        if len(normalized) != len(set(normalized)):
            raise ValueError("Une unité ne peut être sélectionnée qu’une fois.")
        return normalized

    @model_validator(mode="after")
    def ensure_reference_unit_is_allowed(self):
        if self.unites is not None and self.unite not in self.unites:
            raise ValueError("L’unité de référence doit faire partie des unités sélectionnées.")
        allowed = set(self.unites or [self.unite])
        if self.unite_achat and self.unite_achat not in allowed:
            raise ValueError("L’unité d’achat doit faire partie des unités sélectionnées.")
        if any(conversion.unite_source not in allowed or conversion.unite_cible not in allowed for conversion in self.conversions):
            raise ValueError("Les unités de conversion doivent être disponibles pour cet ingrédient.")
        pairs = [frozenset((item.unite_source, item.unite_cible)) for item in self.conversions]
        if len(pairs) != len(set(pairs)):
            raise ValueError("Une seule équivalence est autorisée par paire d’unités.")
        return self

    @field_validator("categorie", mode="before")
    @classmethod
    def normalize_category(cls, value):
        return value.strip().lower() if isinstance(value, str) else value


class IngredientUpdate(BaseModel):
    nom : str | None = Field(max_length=100, default=None)
    categorie : IngredientCategory | None = Field(default=None)
    unite : str | None = Field(max_length=20, default=None)
    unite_achat: str | None = Field(max_length=20, default=None)
    quantite_conditionnement: float | None = Field(default=None, gt=0)
    unites: list[str] | None = Field(default=None, min_length=1, max_length=20)
    conversions: list[IngredientUnitConversion] | None = Field(default=None, max_length=40)
    image_data: str | None = Field(default=None, max_length=7_000_100)

    @field_validator("unite")
    @classmethod
    def normalize_unit(cls, value):
        if value is None:
            return value
        value = value.strip()
        if not value:
            raise ValueError("L’unité ne peut pas être vide.")
        return value

    @field_validator("unite_achat")
    @classmethod
    def normalize_purchase_unit(cls, value):
        if value is None:
            return value
        value = value.strip()
        if not value:
            raise ValueError("L’unité d’achat ne peut pas être vide.")
        return value

    @field_validator("unites")
    @classmethod
    def normalize_units(cls, values):
        if values is None:
            return values
        normalized = [value.strip() for value in values]
        if any(not value for value in normalized):
            raise ValueError("Les unités ne peuvent pas être vides.")
        if len(normalized) != len(set(normalized)):
            raise ValueError("Une unité ne peut être sélectionnée qu’une fois.")
        return normalized

    @field_validator("categorie", mode="before")
    @classmethod
    def normalize_category(cls, value):
        return value.strip().lower() if isinstance(value, str) else value

    @model_validator(mode="after")
    def unique_conversion_pairs(self):
        pairs = [frozenset((item.unite_source, item.unite_cible)) for item in (self.conversions or [])]
        if len(pairs) != len(set(pairs)):
            raise ValueError("Une seule équivalence est autorisée par paire d’unités.")
        return self
