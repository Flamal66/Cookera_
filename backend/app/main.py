from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from app.image_storage import MEDIA_DIR
from app.routers import (
    ingredients,
    recipes,
    users,
    recipe_ingredients,
    stock,
    stock_movements,
    weekly_menus,
    shopping_lists
)


# Creation d'une API pour faire le lien etre serveur / front et SQL
app = FastAPI(title="Cookera API")
MEDIA_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/media", StaticFiles(directory=MEDIA_DIR), name="media")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5173",
        "http://localhost:5173",
        "http://10.18.170.127:5173",
        "http://192.168.1.53:5173",
        "http://192.168.1.179:5173",
    ],
    allow_methods=["*"],
    allow_headers=["*"],
    allow_credentials=True
)

# Ajout du router de la table ingredients
app.include_router(ingredients.router)
app.include_router(recipes.router)
app.include_router(users.router)
app.include_router(recipe_ingredients.router)
app.include_router(stock.router)
app.include_router(stock_movements.router)
app.include_router(weekly_menus.router)
app.include_router(shopping_lists.router)

@app.get("/")
def acceuil():
    return {"message": "Bienvenue sur l'API Cookera !"}

@app.get("/health")
def health():
    '''Vérifier l'état du serveur'''
    return {"status": "Ok"}
