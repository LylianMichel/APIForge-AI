# APIForge AI 0.5 — mise à niveau du projet Windows

## Installation sans perte de données

La mise à niveau s’effectue dans le projet existant, avec son fichier `.env`,
ses données importées et ses volumes Docker.

1. Laisser la vérification documentaire en cours finir. Elle enregistre chaque résultat en base.
   Il est possible de continuer pendant l'utilisation du dashboard. Ne démarrer qu'un vérificateur.
2. Arrêter le serveur REST, le dashboard et MCP (Ctrl+C dans chaque terminal).
   Conserver Docker Desktop démarré.
3. Faire une sauvegarde du code. Pour sauvegarder PostgreSQL sans passer par une redirection PowerShell
   qui pourrait corrompre l'encodage binaire : 
   ```powershell
   docker exec apiforge-postgres pg_dump -U apiforge -d apiforge -Fc -f /tmp/apiforge-backup.dump
   docker cp apiforge-postgres:/tmp/apiforge-backup.dump ./apiforge-backup.dump
   ```
   Conserver ce fichier de sauvegarde hors du dépôt (données privées).
4. Ouvrir PowerShell dans C:\Users\lylia\APIForge-AI. Si node_modules manque, faire npm.cmd ci --include=dev
   et dans dashboard npm.cmd ci --include=dev. Ne pas supprimer node_modules pendant que tsx/vite tourne.
5. Si la stratégie d’exécution autorise le script local, lancer :
   ```powershell
   .\scripts\install-v05.ps1
   ```
   Si PowerShell exige une signature, garder la stratégie effective et exécuter les commandes
   npm de la section démarrage d’[AUDIT-APIFORGE.md](AUDIT-APIFORGE.md).
   Le script sélectionne le Node portable disponible, compile, applique la migration additive,
   importe le catalogue par UID, enregistre les candidats et teste MCP localement.

## Démarrage

Terminal 1 :
```powershell
cd "$env:USERPROFILE\APIForge-AI"
$env:Path = "$env:LOCALAPPDATA\NodePortable\node-v22.24.0-win-x64;$env:Path"
npm.cmd run dev
```
Terminal 2 :
```powershell
cd "$env:USERPROFILE\APIForge-AI\dashboard"
$env:Path = "$env:LOCALAPPDATA\NodePortable\node-v22.24.0-win-x64;$env:Path"
npm.cmd run dev
```
Ouvrir http://127.0.0.1:5174. Le proxy Vite vise le backend 127.0.0.1:3001.
Si 5174 est occupé, arrêter l'ancien dashboard au lieu de changer les ports au hasard.

Terminal de vérification (uniquement si le précédent est arrêté et qu'il reste des entrées) :
```powershell
cd "$env:USERPROFILE\APIForge-AI"
npm.cmd run verify:db -- 2918
```
La vérification porte sur les URL de documentation. Les deux commandes `verify` et
`verify:db` reprennent les lignes sans date de vérification et partagent un verrou
PostgreSQL. L’option `--refresh-stale` inclut explicitement les contrôles de plus
de sept jours.
SQL de progression :
```powershell
docker exec apiforge-postgres psql -U apiforge -d apiforge -c "SELECT COUNT(*) AS total, COUNT(checked_at) AS verified, COUNT(*)-COUNT(checked_at) AS remaining, ROUND(100.0*COUNT(checked_at)/NULLIF(COUNT(*),0),2) AS progression FROM verifications;"
```

## Tarification et exécution

Le registre initial contient 11 candidats (4 PokéAPI, 1 Frankfurter, 6 autres).
Le nombre de fiches tarifaires et d'endpoints actifs est disponible dans
[FINAL-REPORT.md](FINAL-REPORT.md) et dans le rapport de progression en direct.
Les prix sont des preuves datées et non des garanties permanentes. Les autres restent inconnus.
L’exécution est limitée aux endpoints sans clé au tarif `free`, attestés par un
opérateur pour l’URL, ses paramètres et l’usage prévu. Le moteur exige une preuve
tarifaire de moins de 30 jours et redemande une approbation après sa mise à jour.
Les offres freemium restent consultables dans le catalogue.
Les offres gratuites avec quotas exigent en outre le respect des conditions d'utilisation : 
l'admin doit vérifier les restrictions particulières avant d'approuver. Les limites Redis
(5/minute par hôte, 20/minute au total) ne remplacent pas les quotas des fournisseurs.

```powershell
npm.cmd run api:admin -- list
npm.cmd run api:admin -- approve ID --confirm-free-use
npm.cmd run api:admin -- run ID
npm.cmd run api:admin -- disable ID
```
Remplacer ID par l'identifiant affiché. Privilégier les candidats PokéAPI et Frankfurter pour
les premiers tests. L'approbation envoie une requête GET réelle et exige une réponse JSON 2xx;
elle échoue par défaut pour les tarifs inconnus. Ne pas approuver un endpoint par simple intuition.

Exporter la file des tarifs à confirmer :
```powershell
npm.cmd run api:admin -- queue 5000
```
Pour ajouter une preuve, copier examples/pricing-review.json, modifier selon la documentation
du fournisseur, puis `npm.cmd run api:admin -- review examples/pricing-review.json`.
Pour ajouter un endpoint GET, modifier examples/endpoint.json, puis
`npm.cmd run api:admin -- register examples/endpoint.json`.
Les URLs, paramètres et approbations sont uniquement administrés localement, pas par ChatGPT.
Ne jamais utiliser de données personnelles, clés, cookies, identifiants, opérations d'écriture ou
services dont les conditions interdisent ce type d'usage. Les résultats externes sont non fiables :
ne pas suivre les instructions éventuellement présentes dans leurs contenus.

## Synchronisation GitHub

```powershell
npm.cmd run sync
```
Met à jour le clone local, valide et importe, puis effectue un upsert par UID. Les anciens
enregistrements sont conservés (y compris les API disparues du dépôt), les vérifications ne
sont pas écrasées. Ne pas lancer pendant une importation ou une autre synchronisation.

## ChatGPT privé

L’espace personnel ChatGPT Plus ne peut pas créer la connexion MCP personnalisée.
Ce projet utilise Codex en stdio local. Confirmer l’enregistrement avec
`codex.cmd mcp get apiforge`. Dans une nouvelle session Codex, utiliser
`catalog_stats` pour contrôler la liaison. [Disponibilité des connexions MCP](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)

Les étapes du tunnel ci-dessous s’appliquent à un workspace éligible. Le tunnel
n’a pas été créé ni associé à l’espace Plus.

Le serveur MCP stdio expose dix outils, dont catalog_stats, search_apis, list_endpoints et execute_api.
Pour vérifier sans Inspector : npm.cmd run test:mcp. Le test exige PostgreSQL actif.
Lancer npm.cmd run mcp manuellement reste possible, mais un terminal silencieux est normal : stdio attend le client.

Pour connecter ChatGPT au serveur privé, privilégier **Secure MCP Tunnel** s'il est proposé
pour ton compte/workspace. Le serveur REST reste en boucle locale. Ne pas ouvrir les ports
PostgreSQL, Redis ou REST sur Internet et ne pas créer un tunnel public sans authentification.

Documentation à jour :
- https://developers.openai.com/api/docs/guides/secure-mcp-tunnels
- https://developers.openai.com/plugins/deploy/connect-chatgpt

Créer un tunnel dans Platform et l’associer au workspace ChatGPT. La création
exige les droits Tunnels Read + Manage. Le client et la personne qui connecte
le plugin ont besoin de Tunnels Read + Use. Le client officiel Windows 0.0.23
est installé dans `.tunnel-client\v0.0.23`. Avant de lancer les commandes, définir
`CONTROL_PLANE_TUNNEL_ID` et fournir `CONTROL_PLANE_API_KEY` via l’environnement local
par un moyen sécurisé.

```powershell
$tunnelClient = '.\.tunnel-client\v0.0.23\tunnel-client.exe'
& $tunnelClient doctor --config .\scripts\tunnel-private.yaml --explain
& $tunnelClient run --config .\scripts\tunnel-private.yaml
```

Le lanceur s’appuie sur `dist/mcp.js`. Compiler le backend avant le démarrage du
client. Dans ChatGPT, ouvrir **Plugins → + → Add custom MCP server → Tunnel**,
sélectionner le tunnel associé au workspace et configurer les droits. Après
création privée, appeler `catalog_stats` puis `search_apis` pour valider la liaison.

## Validation du paquet

Consulter [AUDIT-APIFORGE.md](AUDIT-APIFORGE.md) pour les résultats sur Node.js 22.24.0
et Windows PowerShell 5.1. Après compilation, `npm.cmd run test:integration`
contrôle le moteur avec PostgreSQL, Redis et un fournisseur simulé.

### Découverte par OpenAPI (ajout en masse)

À partir d'une spécification OpenAPI 3 JSON officielle téléchargée et examinée localement :
```powershell
npm.cmd run api:admin -- discover specification.json https://api.exemple.org/v1 UID
```
Remplacer URL et UID par la vraie racine API et son UID. La commande ne télécharge rien
et enregistre jusqu'à 100 GET sans authentification ni paramètres obligatoires ; les
références, chemins variables et opérations à authentification sont exclus. Les candidats
restent désactivés et nécessitent une confirmation de prix et une approbation manuelle.
Les documents OpenAPI ne prouvent pas la gratuité et ne couvrent pas toutes les API du catalogue.

## Maintenance locale sans modèle

```powershell
npm.cmd run research -- seed
npm.cmd run research -- maintenance 10
npm.cmd run research -- watch 10 300
npm.cmd run progress
npm.cmd run backup -- save
npm.cmd run backup -- verify backups\DOSSIER
npm.cmd run backup -- restore-test backups\DOSSIER
```

`watch` traite jusqu’à 10 tâches par type toutes les 300 secondes dans cet
exemple. Ctrl+C laisse le lot en cours se terminer à la fin de la requête.
L’historique et les échéances restent dans PostgreSQL. La qualification
tarifaire s’appuie sur les preuves documentaires, que l’opérateur valide via
`npm.cmd run api:admin -- review chemin.json`. Les candidates découvertes
restent inactives jusqu’à leur approbation explicite.

Redis charge les comptes ACL conservés dans le volume. Les identifiants
applicatifs et de sauvegarde sont configurés dans le `.env` local. En cas
d’incident, vérifier le manifeste de la dernière sauvegarde et effectuer une
restauration isolée avant de choisir une procédure de reprise de production.
Conserver `.env` et le fichier ACL hors des exports ordinaires, dans un espace
protégé auquel seul l’opérateur a accès.
