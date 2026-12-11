# Cookera

Cookera est une application de cuisine qui réunit un planning hebdomadaire, un catalogue de recettes, la gestion du stock personnel et la préparation des listes de courses.

## Fonctionnement général

L'application comporte trois parties :

- **Frontend** — React et Vite (`frontend/`). Il affiche les écrans et envoie des requêtes HTTP à l'API.
- **API** — FastAPI (`backend/app/`). Elle valide les données, applique les règles métier et accède à PostgreSQL.
- **Base de données** — PostgreSQL. Elle conserve les comptes, recettes, ingrédients, stocks, menus et listes de courses.

Le navigateur ne se connecte jamais directement à PostgreSQL. Le chemin des données est :

```text
Navigateur React → API FastAPI (HTTP/JSON) → SQLAlchemy → PostgreSQL
```

## Principales fonctions

- Parcourir les recettes et leurs ingrédients.
- Planifier des repas par jour et par créneau.
- Consulter et mettre à jour le stock de l'utilisateur connecté.
- Générer une liste de courses à partir du planning et du stock, puis suivre les achats.
- Créer un compte et ouvrir une session avec l'API.

Les données de recettes et d'ingrédients sont chargées depuis l'API. Le planning, le stock et les listes de courses sont propres au compte connecté. Le formulaire de connexion conserve le jeton de session dans `sessionStorage`; le mot de passe n'est pas conservé par le frontend.

## Organisation du dépôt

```text
backend/
  app/
    routers/       Routes HTTP par domaine
    schemas/       Validation des entrées et mises à jour
    services/      Logique métier, dont la génération des courses
    database.py    Configuration SQLAlchemy et connexion PostgreSQL
    security.py    Hachage des mots de passe et sessions Bearer
  migrations/      Scripts SQL de migration
frontend/
  src/
    components/    Écrans et composants React
    api.js         Client HTTP partagé pour l'API
secrets/           Secrets locaux; ne jamais les publier ni les committer
README.md          Présentation globale
README_API_BASE_DE_DONNEES.md  Détail API, authentification et PostgreSQL
```

La description des tables et de leurs relations figure au début de [README_API_BASE_DE_DONNEES.md](README_API_BASE_DE_DONNEES.md).

## Démarrer en local

### 1. Préparer le backend

Il faut Python 3.14 ou compatible avec la contrainte du projet, `uv`, et un PostgreSQL initialisé avec les tables Cookera.

Dans `backend/app/.env`, renseigner les paramètres non secrets nécessaires, notamment `DB_USER` et, si besoin, `DB_HOST`, `DB_PORT` et `DB_NAME`. Le secret `COOKERA_MDP` est lu depuis `secrets/DATABASES.txt`. Ne pas copier ce secret dans un README, une commande partagée ou le frontend.

```bash
cd ~/Documents/Cookera/backend
uv sync
uv run uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

L'API de contrôle est disponible sur `http://localhost:8000/health`; la documentation interactive FastAPI est sur `http://localhost:8000/docs`.

### 2. Démarrer le frontend

Dans un autre terminal :

```bash
cd ~/Documents/Cookera/frontend
npm install
npm run dev -- --host 0.0.0.0
```

Sur l'ordinateur, ouvrir `http://localhost:5173`.

### 3. Ouvrir Cookera sur un téléphone

Connecter l'ordinateur et le téléphone au même réseau Wi-Fi. Ouvrir le frontend avec l'adresse IP locale de l'ordinateur, par exemple `http://192.168.1.20:5173`.

Le frontend construit l'adresse de l'API à partir du nom d'hôte de la page et du port `8000`. FastAPI doit écouter sur `0.0.0.0`, et cette origine du frontend doit être autorisée dans la configuration CORS de `backend/app/main.py`. L'adresse actuellement inscrite dans cette configuration est propre au réseau de développement; la remplacer si l'adresse IP ou le port Vite change.

## Vérifications rapides

```bash
curl -i http://localhost:8000/health
curl -i http://localhost:8000/list-recipes
```

Dans `frontend/` :

```bash
npm run build
npm run lint
```

Le lint peut signaler des avertissements de règles React; consulter sa sortie pour distinguer les avertissements des erreurs.

## Remarques

- La base peut ne contenir aucune recette au départ; dans ce cas, l'écran des recettes reste vide jusqu'à ce qu'un administrateur les ajoute.
- Les actions d'ajout de recettes et d'ingrédients ne sont pas exposées dans l'interface utilisateur standard.
- Le contrôle des droits administrateur doit être appliqué dans l'API, pas seulement en masquant les boutons dans le frontend. Les images personnalisées du catalogue sont stockées dans `backend/media/` et leurs chemins en base.
