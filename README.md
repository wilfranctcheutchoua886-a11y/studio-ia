# Studio IA

Application Android/web en français, qui tourne hors connexion dans l'APK : sans serveur, sans clé API, sans crédits.

## Fonctions
- **Danse** : la photo bouge comme une **marionnette 2D** (détection de pose MediaPipe, maillage déformé en WebGL) d'après une vidéo de référence ou une danse prête. Éditeur manuel des articulations. Export MP4.
- **Image** : affiches et visuels générés en local (modèles de scènes sur canvas, pas d'IA générative).
- **Vidéo** : montage animé à partir de texte et de photos, avec musique. Export MP4.
- **Musique** : synthèse procédurale WebAudio (afrobeat, pop, lofi, hip-hop, électro, calme). Export WAV.
- Bouton **Annuler** pendant l'enregistrement vidéo.

## Limites (à lire)
- Le rendu de danse hors connexion n'est **pas** une vidéo IA réaliste comme Viggle ou Kling. Ces modèles demandent des serveurs avec GPU.
- La musique est synthétisée, pas générée par une IA.
- L'Annuler ne coupe que l'enregistrement vidéo, pas le calcul de la musique ni l'analyse de la vidéo de référence.
- Hors de l'APK (site web), le détecteur de pose se charge depuis Internet la première fois. Dans l'APK, il est inclus.
- `fal.html` et `kling-danse.html` sont des versions en ligne et payantes (clé fal.ai, saisie par l'utilisateur et gardée sur son téléphone).

## Testé / non testé
Testé (Chromium sans écran, `tests-playwright.js`) : aucune erreur console, les 5 danses sans NaN, un MP4 produit pour la danse et pour la vidéo texte, musique sur les 6 styles, build de l'APK par GitHub Actions.
**Non testé** : détection de pose réelle avec une vraie vidéo, l'APK sur un vrai téléphone, l'enregistrement dans Téléchargements, le bouton Annuler sur téléphone.

## APK
Construit par `.github/workflows/apk.yml` et publié dans la release `apk`.
