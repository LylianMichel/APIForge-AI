# APIForge AI — rapport d’avancement

**État vérifié le 22 décembre 2026.** Le logiciel progresse au-delà de v0.5 mais **n’est pas une plateforme V1.0 achevée**. Le paquet est identifié v0.6.0 ; les vues de génération, coffre, workflow et assistant sont encore des fondations fonctionnelles, avec les lacunes précisées ci-dessous.

## Données réelles

- Référentiel : **2 919 références, 2 918 UID uniques, 52 catégories** ; validation effectuée sans réimport ni réinitialisation.
- PostgreSQL : **2 918 lignes**, 52 catégories. Contrôle de base passé. Redis authentifié, test lecture/écriture/expiration passé.
- Vérifications documentaires : **2 918 traitées** (progression de traitement 100 %), dont **2 500 online, 71 offline, 104 restricted et 243 unknown**. « Traitées » ne signifie pas que chaque service est en ligne.
- Tarifs : **8 free, 8 freemium, 0 paid vérifié, 0 trial vérifié, 2 902 unknown**. Pas de nouveau tarif inventé ou inféré de l’absence de clé.
- Le CLI affiche **6 API exécutables** selon son agrégat. Les dernières données d’opérations consultées indiquaient 20 endpoints enregistrés, 11 fonctionnels/actifs et 3 issus d’une spécification. Ces compteurs ont des définitions différentes ; ils ne signifient pas 20 services externes actuellement disponibles.

## Avancement estimé par module

Pourcentages d’implémentation, pondérés par les critères demandés ; ils ne mesurent pas la couverture du catalogue.

| Module | Avancement | Preuve / limite majeure |
| --- | ---: | --- |
| V0.6 découverte | 35 % | Analyse des formats REST/OpenAPI, Swagger, Postman, GraphQL et documents MCP compile et tests ciblés passent. Import GitHub existant conservé. Pas de qualification complète des 2 918 API ni de toutes les variantes de schéma. |
| V0.7 génération | 30 % | 26 cibles présentes et génération gardée par approbation/test/gratuité. Compilation passée ; matrice de compilation du code produit, paramètres par langage et tests générés non validés. |
| V0.8 coffre | 30 % | Chiffrement AES-GCM et métadonnées/rotation/révocation avec authentification locale. Pas de lecture/decrypt endpoint par conception. Budgets fournisseur, consommation, rotation automatique et tests de restauration du coffre restent à faire. |
| V0.9 workflows | 25 % | Persistance, validation stricte et interpréteur séquentiel limité à 8 nœuds, confirmation requise. Pas de glisser-déposer, branches, boucles, scheduler, retries, import/export UI ou test utilisateur. |
| V1.0 assistant | 25 % | Conversations persistantes, repli catalogue déterministe et adaptateurs locaux/distants écrits. Le catalogue chat a une route ; vrai Ollama non vérifié (aucune installation/modèle utilisable observé), aucun fournisseur distant appelé. Pas d’exécution d’outil par le modèle. |
| Sécurité plateforme | 65 % | Bouclage loopback, contrôle bearer timing-safe, Zod, protections d’exécution existantes et listes coffre sans secrets. Tests de pénétration et audit npm complet non disponibles. |
| Dashboard plateforme | 30 % | Pages React raccordées, compilation et lint propres. Gestion projet en lecture seule ; éditeur workflow et parcours responsive/accessibilité complet absents. |

## Réalisé et fichiers

Ajouts : `src/platform/{assistant,integration,local-auth,models,projects,setup,vault,workflows}.ts`, `src/routes/platform.ts`, `dashboard/src/Platform.tsx`, `PROGRESSION.md`, `README.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `SECURITY.md`, `INSTALLATION.md`, `API-DOCUMENTATION.md`, `MCP-GUIDE.md`, `OLLAMA-GUIDE.md`, `WORKFLOW-GUIDE.md`, `CHANGELOG.md` et ce rapport.

Modifiés : `src/database/schema.sql` (tables additives et projets), `src/server.ts`, `src/tests/execution-test.ts`, `dashboard/src/App.tsx`, `dashboard/vite.config.ts`, `package.json`. `npm run local:setup` a ajouté les clés administrateur/vault manquantes à `.env` localement ; leurs valeurs ne figurent pas dans le rapport. Ne pas remplacer/supprimer ce fichier.

Les parcours dashboard s’authentifient avec le bearer administrateur saisi dans l’onglet, conservé en mémoire. Le coffre accepte les secrets via un champ masqué puis ne renvoie que les métadonnées. Cela protège contre l’affichage accidentel mais ne remplace pas une politique Windows ACL et une sauvegarde séparée de la clé de chiffrement.

## Vérifications exécutées

- `npm.cmd run build` — réussi après raccordement final.
- `npm.cmd --prefix dashboard run build` — réussi (TypeScript et Vite).
- `npm.cmd --prefix dashboard run lint` — réussi sans avertissements après correction.
- `npm.cmd run validate` — réussi : 2 919 références / 2 918 UID / 52 catégories.
- `npm.cmd run test:execution` — réussi, paramètres, registre et découverte filtrée.
- `npm.cmd run test:mcp` — réussi : 10 outils, entrées invalides refusées, lectures valides.
- `npm.cmd run test:security` — réussi, adresses, redirections et statuts documentaires.
- `npm.cmd run db:test` — PostgreSQL et Redis authentifié réussis.
- `npm.cmd run test:integration` — réussi : approbation, exécution, cache, journal, limite et retrait d’autorisation.
- Contrôle HTTP sur le backend isolé port 3011 : routes projets/modèles/coffre/workflows/assistant/générateur répondent avec jeton ; absence de jeton rejetée 401 ; entrée générateur invalide rejetée 400.
- `npm.cmd audit --omit=dev` — **non conclu** : le registre npm n’a pas répondu dans l’environnement. Aucun contournement réseau effectué.
- Node réellement disponible/testé ici : **22.18.0**. Node 22.24.0 n’était pas présent, donc cette version exacte et PowerShell 5.1 ne sont pas certifiés par ce run.
- Pas d’installation Ollama/modèle, pas d’appel fournisseur distant, pas de test de sauvegarde/restauration dans ce lot. Les tests de backup préexistants sont documentés dans l’audit v0.5.

## Ce qui reste

1. Reprendre automatiquement et à bas débit les files de prix, de découverte et de documentation, avec preuves officielles et revue des cas ambigus ; les 2 902 prix inconnus sont à traiter progressivement. Le worker déterministe n’a pas la capacité de prouver seul chaque règle commerciale.
2. Compléter/dédupliquer le catalogue de spécifications puis examiner manuellement les changements d’API avant activation. Aucune découverte de masse ne doit approuver ou appeler une API par défaut.
3. Tester le générateur contre chaque compilateur cible, ajouter auth/variables d’environnement fiables par fournisseur, exemple de réponse attesté et tests de code généré.
4. Finir budget/quota/alertes et flux d’utilisation du coffre ; réaliser une restauration isolée avec la nouvelle clé vault protégée.
5. Construire l’éditeur visuel, l’import/export, les contrôles d’exécution et tests de workflow.
6. Installer/configurer Ollama et un modèle explicitement choisi pour vérifier le stream réel ; créer tests mocks et intégration des adaptateurs. Export Markdown/JSON, recherche et autres actions de l’assistant manquent.
7. Ajouter tests React/parcours, audit sécurité manuel, npm audit dès que le registre est disponible et vérification sur Node 22.24.0 / PowerShell 5.1.

## Démarrage / entretien

```powershell
docker compose up -d
npm.cmd run local:setup
npm.cmd run db:migrate
npm.cmd run dev                         # 127.0.0.1:3001
npm.cmd --prefix dashboard run dev      # 127.0.0.1:5174, terminal séparé
npm.cmd run research -- watch 10 300    # lots persistants existants, sans tokens IA
npm.cmd run sync                        # synchronisation explicite du dépôt
npm.cmd run progress                    # statistiques depuis PostgreSQL
npm.cmd run backup                      # sauvegarde existante
```

Sur la machine de vérification, un listener antérieur occupait 3001 et ne servait pas les nouvelles routes. Pour éviter de l’arrêter sans identification certaine, le nouveau backend a été vérifié séparément sur **3011** ; le dashboard accepte `APIFORGE_BACKEND_URL` si cette collision existe. Vérifier le propriétaire du port avant de démarrer. Les deux binds restent locaux ; aucun tunnel public/ChatGPT Plus n’a été tenté.
