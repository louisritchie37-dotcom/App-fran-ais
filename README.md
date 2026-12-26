# Appli Français

Application web pour apprendre le français (A1-A2), avec règles et consignes traduites en espagnol. Usage privé, entre amis.

- **Sans compilation** : HTML, CSS et JavaScript. Pour tester : `python3 -m http.server` puis http://localhost:8000
- **Contenu** : `content/programme.mjs` (20 unités, 80 règles) et `content/lecons-a1.mjs` (leçons rédigées). Après une modification : `node scripts/build-content.mjs`, qui vérifie tout et régénère `content/contenu.json`. Ne pas changer les identifiants d'une leçon déjà utilisée : la progression s'y rattache.
- **Supabase** : `supabase/migrations` (tables et règles d'accès) et `supabase/functions/join` (création de compte avec code d'invitation).
- **Mise en ligne** : GitHub Pages (Settings > Pages > Deploy from a branch > main, / (root)) ou Netlify.

## Nouveau code d'invitation
Dans l'éditeur SQL de Supabase (remplacer le code, toujours en majuscules) :

    insert into public.invites (code_hash, label, max_uses)
    values (encode(sha256('MON-CODE'::bytea), 'hex'), 'Amis', 10);

## Mot de passe oublié
L'appli n'envoie pas de courriel. Supprimer le compte dans Supabase (Authentication > Users) efface aussi sa progression ; pour la garder, changer le mot de passe avec l'API d'administration.

## Crédits
supabase-js et ts-fsrs (MIT), police Figtree (OFL) : voir `vendor/LICENCES.txt`.
Phrases, règles et traductions : rédigées avec l'IA Claude, à relire. Aucun contenu de RFI ou de francaisfacile.com.
