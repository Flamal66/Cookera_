from pydantic import BaseModel, Field


class UserCreate(BaseModel):
    nom_utilisateur: str = Field(max_length=50)
    email: str = Field(max_length=225)
    mot_de_passe: str = Field(min_length=12, max_length=128)
    nombre_parts: int = Field(gt=0, default=2)
    regime_alimentaire: str = Field(max_length=30, default='aucun')
    actif: bool = Field(default=True)
    role: str = Field(max_length=50, default='USER')


class UserUpdate(BaseModel):
    nom_utilisateur: str | None = Field(max_length=50, default=None)
    email: str | None = Field(max_length=225, default=None)
    mot_de_passe: str | None = Field(
        default=None,
        min_length=12,
        max_length=128
    )
    nombre_parts: int | None = Field(gt=0, default=None)
    regime_alimentaire: str | None = Field(max_length=30, default=None)
    actif: bool | None = Field(default=None)


class LoginRequest(BaseModel):
    email: str = Field(max_length=225)
    mot_de_passe: str = Field(min_length=1, max_length=128)
