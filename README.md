# Appli Français

Application web pour apprendre le français (A1-A2), avec règles et consignes traduites en espagnol. Usage privé, entre amis.

- **Sans compilation** : HTML, CSS et JavaScript. Pour tester : `python3 -m http.server` puis http://localhost:8000
- **Contenu** : `content/programme.mjs` (20 unités, 80 règles) et `content/lecons-a1.mjs` (leçons rédigées). Après une modification : `node scripts/build-content.mjs`, qui vérifie tout et régénère `content/contenu.json`. Ne pas changer les identifiants d'une leçon déjà utilisée : la progression s'y rattache.
- **Supabase** : `supabase/migrations` (tables et règles d'accès) `supabase/functions/join` (création de compte avec code d'invitation) et `supabase/functions/push` (rappels).
- **Mise en ligne** : GitHub Pages (Settings > Pages > Deploy from a branch > main, / (root)) ou Netlify.

## Publier une mise à jour
`node scripts/release.mjs`, puis commit et push sur `main`. L'appli affiche alors « Nouvelle version disponible ».
Si des phrases changent, refaire aussi le contenu (`build-content.mjs`) et le son (`build-audio.py`).

## Codes d'invitation
L'appli n'envoie aucun code : on le donne soi-même, ou on partage l'adresse de l'appli suivie de `#invite=MON-CODE`, qui remplit le champ.

Dans l'éditeur SQL de Supabase (remplacer le code, toujours en majuscules) :

    insert into public.invites (code_hash, label, max_uses)
    values (encode(sha256('MON-CODE'::bytea), 'hex'), 'Amis', 10);

## Comptes
Identifiant et mot de passe, sans adresse électronique. Supabase exige une adresse : l'appli en fabrique une (`identifiant@appli-francais.invalid`), qui n'existe pas.

Mot de passe oublié : l'appli n'envoie pas de courriel. Dans l'éditeur SQL de Supabase :

    update auth.users set encrypted_password = extensions.crypt('NOUVEAU-MOT-DE-PASSE', extensions.gen_salt('bf'))
    where email = 'identifiant@appli-francais.invalid';

## Rappels
Deux notifications par jour, aux heures choisies sur chaque appareil. Une tâche `pg_cron` appelle toutes les 5 minutes la fonction `push`, qui envoie les rappels dus. Les clés d'envoi sont générées par la fonction et restent dans `app_secrets`, lisible seulement par le serveur. Sur iPhone, il faut iOS 16.4 ou plus et l'appli installée sur l'écran d'accueil.

## Crédits
supabase-js et ts-fsrs (MIT), police Figtree (OFL) : voir `vendor/LICENCES.txt`.
Voix : modèles Piper siwis (CC BY 4.0, corpus SIWIS, Université d'Édimbourg) et upmc (CC BY-SA 4.0, corpus UPMC / MaryTTS). Les fichiers de `audio/` dits par la voix upmc sont partagés sous CC BY-SA 4.0.
Phrases, règles et traductions : rédigées avec l'IA Claude, à relire. Aucun contenu de RFI ou de francaisfacile.com.
