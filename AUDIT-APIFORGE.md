# Audit APIForge AI v0.5

## Mise à jour après l’audit

La configuration MCP a été enregistrée dans Codex en stdio local. La connexion
au workspace personnel ChatGPT Plus a été arrêtée conformément à la décision
utilisateur. Redis requiert maintenant des utilisateurs dédiés, avec le même
volume. Les scripts de sauvegarde et la restauration PostgreSQL/Redis en réseau
isolé ont été testés. Les files PostgreSQL de requalification, de collecte
tarifaire et de découverte s’exécutent par lots avec Node, sans jeton ni appel
à un modèle. Les chiffres ci-dessous décrivent l’état de l’audit initial.
Le [rapport final](FINAL-REPORT.md) contient la mesure actualisée, les
résultats de cette reprise et les commandes utiles.

22 décembre 2026 · Windows PowerShell 5.1 · Node.js 22.24.0 portable · npm 10.9.9

## Résumé

Le catalogue PostgreSQL correspond au snapshot GitHub vérifié. Les **2 918 API uniques**, issues de **2 919 références** dans **52 catégories**, restent présentes après la synchronisation. Les **2 918 vérifications documentaires** sont conservées. Cinq des onze endpoints ont été approuvés et exécutés avec succès via le MCP local sur PokéAPI et Frankfurter. Le client Secure MCP Tunnel Windows a été installé et son profil chargé. Le plugin privé reste à connecter dans le workspace ChatGPT.

## Avancement par module

Les pourcentages comptent des contrôles explicités ci-dessous. La couverture tarifaire et la progression documentaire utilisent leur propre dénominateur.
Le score global indicatif est de **85 %**, calculé comme moyenne simple des dix modules. L’accès depuis ChatGPT et la couverture tarifaire sont mesurés séparément ci-dessous.

| Module | Avancement vérifié | Éléments probants et limites |
|---|---:|---|
| Architecture et compatibilité | **100 %** (5/5) | Inventaire des sources, dépendances installées, scripts principaux, compilation backend et compilation frontend sous le Node cible. Le PATH système pointait initialement sur Node 22.18.0. |
| Catalogue et GitHub | **100 %** (6/6) | Source, lignes brutes, unicité des UID, catégories, égalité de toutes les métadonnées JSON/PostgreSQL et synchronisation réussie. |
| PostgreSQL et Redis | **88 %** (7/8) | Ports, connexions, migrations, contraintes, index, cache avec TTL, persistance configurée. Redémarrage et restauration des services existants hors test. |
| Vérification documentaire | **100 %** de couverture (2 918/2 918) | Dates et statuts réels, reprise sur lignes restantes, refus d’un second lot concurrent et classification HTTP testés. Les 314 résultats `unknown` restent à qualifier. |
| Tarification | **0,41 %** (12/2 918) | 5 `free`, 7 `freemium`, 0 `paid`, 2 906 `unknown`. Ajout de huit preuves officielles. |
| Moteur d’exécution | **100 %** (9/9) | Découverte, validation, approbation, succès simulé et réel, refus, limites, cache et journal. Périmètre testé de cinq GET gratuits approuvés. |
| Cybersécurité | **88 %** (7/8) | IP privées, politique DNS, redirections, SQL paramétré, Zod, Helmet/CORS et audit des dépendances. Authentification Redis dédiée absente dans la configuration locale. |
| MCP et ChatGPT | **80 %** (4/5) | Découverte stdio, schémas, cinq appels réels via MCP local et profil tunnel Windows lu. Appel depuis le workspace privé encore à établir. |
| Dashboard | **100 %** (8/8) | Compilation, démarrage, statistiques périodiques, recherche et filtres, pagination, fiche, registre et rendu à 375 px avec console sans erreur sur le parcours testé. |
| Tests et corrections | **90 %** (9/10) | Compilation, lint, contrôle du catalogue, sécurité, exécution unitaire, intégration, services, MCP et audits npm. Validation distante ChatGPT en attente. |

## Architecture et inventaire

- `src/catalog` lit le README de public-apis, calcule les UID SHA-256, déduplique et alimente PostgreSQL. `src/database` gère le schéma et l’import. `src/verification` enregistre séparément la disponibilité documentaire et les preuves tarifaires.
- `src/security` porte la politique de sortie HTTPS. `src/execution` expose le registre et les GET autorisés, avec Redis pour les compteurs et les réponses temporaires. `src/mcp.ts` expose dix outils en stdio. Le dashboard React utilise les routes en lecture du serveur Express via le proxy Vite.
- Aucun fichier applicatif vide relevé. `.env.example` a été ajouté avec des valeurs fictives. `.env` est ignoré par Git. Les paramètres réels pointent vers la boucle locale sur les ports prévus. Les valeurs des secrets ne figurent pas dans le rapport.
- Restes détectés et conservés lors de cette passe. Helpers de l’ancien dépôt JSON, diagnostic historique, assets Vite/React de départ et dépendances non référencées dans le code actif (pino, pino-http, ESLint, Prettier, Supertest, Vitest, React Query, Recharts, React Router, Tailwind). L’ancienne entrée CLI redirige désormais vers PostgreSQL. `npm ls --depth=0` n’a signalé aucune dépendance directe manquante ou invalide. Les sources du projet apparaissaient non suivies dans le dépôt Git principal au début de l’audit. Le clone amont possède son propre historique.

## Catalogue, données et progression

- Le HEAD GitHub et le clone local valent `48c3fcfbfcac7558b000a2aa9588c491b510220d`. Le doublon `ipstack` appartient à la catégorie `Geocoding`. Le validateur compare les entrées brutes et le catalogue dédupliqué au README, y compris les UID et les métadonnées. [Dépôt public-apis/public-apis](https://github.com/public-apis/public-apis)
- L’import conserve les identifiants PostgreSQL des UID déjà présents. Il ne supprime pas les API disparues de l’amont et ne remet pas les vérifications à zéro. Le dernier `sync_runs` est passé à `success`. Une comparaison des 2 918 enregistrements a confirmé l’égalité des champs catalogue JSON et PostgreSQL.
- PostgreSQL répond sur **15432**, Redis sur **16379**. Sept tables métier avec clés primaires et relations contrôlées. La migration additive apporte l’attestation de gratuité et des index sur la progression et les revues. Les volumes montés et les réglages `fsync`, `synchronous_commit` et AOF ont été observés actifs. Redis a confirmé PING, écriture, lecture et expiration.
- Résultats documentaires enregistrés. **2 438 online**, **66 offline**, **100 restricted**, **314 unknown**, **0 en attente**. Dernière date initiale et finale observée le 22 décembre 2026 à 15 h 35 UTC. Le statut signale l’état documentaire lors du dernier essai. Les 2xx sont classés `online`, les 401/403/429 `restricted`, les 404/410 `offline`. Les autres codes et erreurs réseau restent `unknown`. Aucun lot réseau documentaire n’a été relancé.
- Un verrou consultatif PostgreSQL empêche deux nouvelles vérifications de tourner simultanément. Chaque résultat est enregistré au fil de l’eau. Les scripts `verify` et `verify:db` reprennent les entrées sans date. L’option `--refresh-stale` est explicite et inclut les entrées de plus de sept jours.

## Revue tarifaire

Les **1 443** références indiquées sans authentification dans l’amont constituent une file de recherche. Le registre compte **2 API exécutables** et **5 endpoints actifs**.

| API | Classe observée | Quota ou condition officielle |
|---|---|---|
| PokéAPI | Free | Service gratuit et sans authentification. Politique d’usage raisonnable et mise en cache. [Documentation](https://pokeapi.co/v2) |
| Frankfurter | Free | API publique gratuite. Aucun quota garanti par la source consultée. Les conditions des fournisseurs de données restent applicables. [API](https://frankfurter.dev/) · [Conditions](https://frankfurter.dev/license/) |
| Open Library | Free | Faible volume. Une requête par seconde sans identification. Usage régulier soumis aux consignes d’identification et de contact. [API](https://openlibrary.org/developers/api) |
| Open Trivia | Free, ajouté | Une requête par IP toutes les cinq secondes, au maximum 50 questions par requête. Licence CC BY-SA. [API](https://opentdb.com/api_config.php) |
| Open-Meteo | Freemium | 10 000 appels par jour pour l’offre non commerciale, avec attribution. [Tarifs](https://open-meteo.com/en/pricing) · [Conditions](https://open-meteo.com/en/terms) |
| TVMaze | Freemium, ajouté | API publique sous CC BY-SA avec attribution, quota annoncé d’au moins 20 requêtes par 10 secondes et par IP, ajustable. API de compte Premium distincte. [API](https://www.tvmaze.com/api) |
| REST Countries | Freemium, ajouté | 1 000 requêtes par mois et deux clés sur le plan gratuit. L’API hébergée actuelle requiert une clé. La fiche du catalogue préserve les métadonnées historiques de l’amont. [Tarifs](https://restcountries.com/plans) · [Documentation](https://restcountries.com/docs) |
| Nager.Date | Freemium, ajouté | Community V4 gratuite, Pro V1 avec clé. Le plafond de Community n’est pas chiffré par la source citée. [Annonce du mainteneur](https://github.com/nager/Nager.Date/issues/986) · [Projet](https://github.com/nager/Nager.Date) |
| US Weather | Free, ajouté | API publique sans frais et plafond non chiffré. Le service documente l’identification par User-Agent. [Documentation](https://www.weather.gov/documentation/services-web-api) |
| MusicBrainz | Freemium, ajouté | Gratuit pour un usage non commercial. Une requête par seconde et User-Agent approprié. [API](https://musicbrainz.org/doc/MusicBrainz_API) · [Débit](https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting) |
| ExchangeRate-API | Freemium, ajouté | 1 500 requêtes mensuelles avec le plan Free et clé. Open Access demande une attribution, interdit la redistribution et recommande une requête par jour. [Documentation](https://www.exchangerate-api.com/docs/free) |
| Cats | Freemium, ajouté | 10 requêtes par minute sur la formule gratuite, avec clé selon la documentation. [Autorisation et quotas](https://docs.thecatapi.com/docs/authorization) |

PokéAPI et Frankfurter sont les deux API activées. Open Library exige un examen de l’identité et du volume d’usage. Open Trivia exige l’application de sa cadence et de sa licence avant enregistrement d’un endpoint. Les offres freemium restent visibles dans les filtres. Les fiches `unknown` ne sont pas promues sur la seule base de l’absence de clé.

## Corrections et vérifications de sécurité

- Sortie HTTPS centralisée. Résolution IPv4 bornée, refus de tout ensemble DNS contenant une adresse non publique, connexion à l’IP validée avec vérification TLS du domaine d’origine. Toute redirection documentaire repasse par la validation d’URL, de DNS et d’IP. Les endpoints exécutés refusent les redirections. Adresse directe, identifiants dans l’URL, ports atypiques et domaines locaux sont bloqués. Les tests exercent les règles sans connexion vers une cible interne.
- Le serveur REST reste en boucle locale et vérifie l’en-tête `Host`, applique Helmet, limite les requêtes et restreint CORS aux origines locales prévues. Les filtres passent par Zod. Les requêtes PostgreSQL utilisent des paramètres liés, avec fragments SQL fixes. Les erreurs remontées via MCP et HTTP sont filtrées.
- La politique d’activité est partagée entre catalogue, dashboard et moteur. Elle exige tarif `free` daté, source et quota documentés, accès sans clé, approbation explicite liée à la revue courante et résultat JSON 2xx récent. Le statut réel est revérifié avant le cache. Les paramètres autorisés sont typés et bornés. Les noms usuels de paramètres d’identification sont refusés. La concurrence et les délais sortants sont bornés.
- Redis impose au moteur 5 appels non mis en cache par minute et par hôte, et 20 au total par minute. La réponse JSON est limitée à 100 000 octets et mise en cache cinq minutes. Le test d’intégration a observé cinq succès HTTP simulés, deux échecs journalisés, un hit cache et la révocation de l’accès au cache après modification de la politique. Les quotas locaux ne modélisent pas toutes les conditions ni les licences des fournisseurs.
- **Risque résiduel.** Redis est réservé à la boucle locale et au réseau Docker, sans utilisateur authentifié dédié dans le profil en cours. Un processus présent dans ce périmètre partage la frontière de confiance du cache et des compteurs. Les réponses et métadonnées externes sont des données non fiables. Les endpoints autorisant du texte libre ne peuvent pas reconnaître tous les secrets transmis par un client. La garantie de gratuité dépend aussi de la revue opérateur et des conditions effectives du fournisseur.
- **Audit de dépendances.** `npm audit` et `npm --prefix dashboard audit` ont retourné **0 vulnérabilité connue** au registre npm à la date de l’audit. Ce résultat porte sur les dépendances, avec revue et tests locaux distincts pour le code applicatif.
- **Scan Codex Security.** Le rapport scellé conserve le snapshot du début de la revue. L’outil a signalé que le dossier a changé pendant les corrections. Le constat ouvert est l’authentification Redis locale, de sévérité faible. Les tests de ce rapport portent sur les fichiers corrigés.

## Résultats des commandes

| Commande | Résultat |
|---|---|
| `npm.cmd run build` et `npm.cmd start` | Compilation backend et écoute en boucle locale |
| `npm.cmd run validate` | 2 919 références, 2 918 UID, 52 catégories |
| `npm.cmd run sync` | Fetch officiel, fast-forward déjà à jour, import/validation et upsert terminés |
| `npm.cmd run db:migrate` et `npm.cmd run db:seed` | Migration additive réussie, seed exécuté dans la synchronisation |
| `npm.cmd run db:test` | Connexions et TTL Redis contrôlés |
| `npm.cmd run verify:db -- 2918` | 0 ligne à traiter. Test indépendant du verrou concurrent réussi |
| `npm.cmd run test:security` | Adresses, protocoles, redirections et classification HTTP |
| `npm.cmd run test:execution` | Paramètres et découverte OpenAPI |
| `npm.cmd run test:integration` | Intégration PostgreSQL/Redis avec réseau fournisseur simulé |
| `npm.cmd run api:admin -- starter`, `list`, `approve ID --confirm-free-use` | Revues ajoutées, 11 entrées conservées, 5 activations gratuites |
| `npm.cmd run test:mcp` et `npm.cmd run test:mcp -- --offline` | 10 outils découverts, 10 entrées invalides rejetées, 9 lectures valides, refus de l’endpoint absent |
| `npm.cmd --prefix dashboard run build`, `lint`, `dev` | Compilation Vite, lint et démarrage local |
| Chromium avec Playwright | Pagination, recherche de PokéAPI sans accent, filtres combinés, fiche et justificatif, 11 endpoints inactifs, absence de débordement à 375 px, requêtes périodiques de statistiques et console sans erreur |
| HTTP local et lanceur MCP Windows | Health, refus d’un Host tiers, CORS, Helmet et rejet des filtres invalides. Lanceur `cmd.exe` testé avec découverte et appel à `catalog_stats`. |
| Exécution réelle via MCP local | Endpoints 1 à 5, HTTP 200 dans les cinq cas. Deuxième appel à l’endpoint 1 servi depuis Redis. Refus de l’endpoint freemium 11 et d’un paramètre numérique hors limite. Deux API exécutables dans `catalog_stats`. |
| Secure MCP Tunnel Windows 0.0.23 | Archive officielle vérifiée par SHA256. Exécutable et lecture du profil YAML confirmés. `doctor` s’arrête sur l’absence de `CONTROL_PLANE_API_KEY` et doit être rejoué avec l’ID du tunnel du workspace et sa clé restreinte. |
| `npm.cmd audit` backend et dashboard | 0 vulnérabilité connue |
| `scripts/install-v05.ps1` | L’exécution directe est bloquée par la règle de signature PowerShell effective. Les commandes npm correspondantes ont été exécutées séparément. La stratégie d’exécution est restée en place. |

## Fichiers modifiés

- Configuration et documentation. `.env.example`, `.gitignore`, `package.json`, `GUIDE-V05.md`, `AUDIT-APIFORGE.md`, `scripts/install-v05.ps1`, `scripts/mcp-local.cmd`, `scripts/tunnel-private.yaml`.
- Catalogue et base. `src/catalog/database-repository.ts`, `importer.ts`, `sync.ts`, `validator.ts`, `src/database/schema.sql`, `seed.ts`, `test.ts`. Les deux fichiers JSON du catalogue ont été régénérés par le sync avec les mêmes données.
- Vérification. `src/verification/availability.ts`, `cli.ts`, `database-cli.ts`, `database-repository.ts`, `pricing.ts`, `verifier.ts`.
- Exécution et sécurité. `src/execution/admin-cli.ts`, `discovery.ts`, `execute.ts`, `parameters.ts`, `policy.ts`, `registry.ts`, `starter.ts`, `src/security/client.ts`, `dns.ts`, `ip.ts`, `test.ts`.
- Interfaces et tests. `src/server.ts`, `src/mcp.ts`, `src/tests/execution-test.ts`, `execution-integration.ts`, `mcp-test.ts`, `dashboard/index.html`, `dashboard/src/App.tsx`.

## Démarrage local et étapes restantes

Depuis `C:\Users\lylia\APIForge-AI`. Conserver la configuration et les volumes existants.

```powershell
$nodePortable = Join-Path $env:LOCALAPPDATA 'NodePortable\node-v22.24.0-win-x64'
$env:Path = "$nodePortable;$env:Path"
node --version
docker compose up -d
npm.cmd run db:migrate
npm.cmd run build
npm.cmd start
```

Dans un autre terminal PowerShell, depuis le même dossier et avec Node.js 22.24.0 dans le PATH.

```powershell
npm.cmd --prefix dashboard run dev
npm.cmd run test:mcp
```

Le dashboard est disponible sur `http://127.0.0.1:5174/`. Le backend REST reste sur `http://127.0.0.1:3001/` avec le port par défaut. Exécuter `npm.cmd run test:mcp` depuis un troisième terminal ou après avoir arrêté le serveur Vite.

1. Connecter Secure MCP Tunnel à l’organisation Platform et au workspace ChatGPT autorisés. Le profil `scripts\tunnel-private.yaml` utilise le backend MCP compilé sur stdio. Le client officiel est installé localement. Le compte doit fournir l’ID du tunnel et une clé d’exécution avec Tunnels Read + Use. Les commandes figurent dans [GUIDE-V05.md](GUIDE-V05.md). Valider ensuite `catalog_stats` et `search_apis` depuis ChatGPT. Aucun port public n’a été ouvert. [Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels) · [Connexion privée ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)
2. Poursuivre la qualification tarifaire des 2 906 entrées inconnues via `api:admin -- queue` et `api:admin -- review`. L’administrateur peut évaluer d’autres endpoints après revue de leur prix, URL, paramètres et conditions, puis demander un GET de qualification via `api:admin -- approve ID --confirm-free-use`.
3. La reprise des 314 statuts documentaires incertains passe par une revue ciblée ou un rafraîchissement explicite. Pour un déploiement sur hôte partagé, isoler Redis et contrôler une restauration sur une copie de sauvegarde.

## Addendum V0.6 — 22 décembre 2026

Nouvelle référence après contrôle PostgreSQL : 2 918 UID, 52 catégories, 2 918 traitements documentaires; statuts 2 500 online, 71 offline, 104 restricted et 243 unknown. Tarifs : 8 free, 8 freemium, 2 902 unknown. Le chiffre de progression documentaire à 100 % mesure les vérifications terminées, pas la disponibilité des APIs. Le CLI indique six APIs exécutables; les rapports d’opérations possèdent d’autres agrégats d’endpoints.

Vérifications après changements V0.6 : compilation serveur et React, lint React, validation catalogue, tests exécution/découverte, MCP (10 outils), sécurité, PostgreSQL/Redis et test d’intégration exécution/cache/journal tous réussis. L’audit npm reste bloqué par l’indisponibilité réseau du registre; aucun advisory n’est affirmé sans résultat.

Les fondations locales codegen, coffre, workflow et assistant ont été ajoutées et documentées dans `FINAL-REPORT.md`. Elles ne finalisent pas les critères V0.7–V1.0; modèles Ollama, éditeur visuel, qualification massive complète et tests de parcours restent à faire. Aucune connexion ChatGPT Plus, tunnel public, donnée existante réinitialisée ni secret publié.
