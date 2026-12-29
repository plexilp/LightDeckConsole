# LightDeck Console – Guide

LightDeck Console est une commande lumière pour le navigateur. Elle tourne sur un petit ordinateur (p. ex. Raspberry Pi) sans écran.
On la commande depuis un mobile, une tablette ou un PC sur le même Wi-Fi. LightDeck Console est un **fork de QLC+** (Q Light Controller Plus).
La technique d’éclairage en arrière-plan est QLC+, avec par-dessus une nouvelle interface simple.

Touchez une section pour la déplier, ou cherchez un mot-clé en haut (p. ex. « Pause », « Microphone », « Adresse »).

> **Remarque sur les commandes :** les commandes vocales (p. ex. « Gottesdienst an », « Master auf 50 Prozent ») et les sous-commandes en ligne de commande `lightdeck …` (p. ex. `lightdeck hilfe`, `lightdeck neustart`) restent **en allemand**. Les libellés de l’interface, eux, sont dans la langue choisie.

## Ouvrir dans le navigateur

- `http://<IP-du-Pi>:9999/app/` – l’interface LightDeck. L’IP est affichée p. ex. par le routeur ou, sur le Pi, par `hostname -I`.
- Le nom fonctionne généralement aussi : `http://<nom-du-Pi>.local:9999/app/` (p. ex. `raspberrypi.local`). Le paquet annonce LightDeck Console sur le réseau via mDNS (Avahi) ; certains anciens mobiles Android ne connaissent pas `.local` – utilisez alors l’IP ou le code QR.
- Le microphone 🎙 nécessite HTTPS – voir [HTTPS.md](HTTPS.md) (Caddy devant, environ 5 minutes). La dictée du clavier du mobile fonctionne aussi sans.
- Après l’installation, LightDeck est **ouvert** : toute personne sur le Wi-Fi peut tout faire, sans mot de passe.
- Protéger : ⚙ Réglages › « Accès » › **« Protéger l’accès »**, définir un mot de passe admin. Ensuite, les autres ne peuvent que regarder sans connexion
  (réglable jusqu’à « commander »), les admins se connectent en haut à droite. Des PIN pour opérateur et technicien sont possibles en plus.

**Ouvrir sur le mobile :** ☰ › « 📱 Ouvrir sur mobile/tablette (code QR) » affiche un code QR. Scannez-le avec l’appareil photo du mobile – le mobile doit être sur le même Wi-Fi. Pour les tablettes à la console, ☰ › « Lien Kiosk pour ce Layout » donne un code QR qui n’affiche que le Layout choisi.

**Assistants** (☰ › « 🪄 Assistants », tout est facultatif, aperçu d’abord) : **Layout** prêt à l’emploi, **ambiances de couleur** comme scènes (chaud/froid, année liturgique, couleurs complémentaires, dégradé gauche→droite, multicolore par groupe), **effets de mouvement** pour Moving Heads (cercle, huit, vague, éventail, Ballyhoo) et **modèles de conduite** (culte, recueillement, concert, baptême – ambiances préremplies de façon adaptée, chaque étape attend « Suivant »).

**Touche Retour** (navigateur ou mobile) : revient en arrière dans l’appli – vers la section ou sous-section précédente de Configuration ; si une boîte de dialogue est ouverte, elle la ferme.

**Nouveau ici ?** ☰ › « ✓ Premiers pas » guide pas à pas dans la configuration (sortie, projecteurs, groupes, salle, scènes, enregistrement, PIN) et montre ce qui est déjà fait.

**Pour essayer :** ☰ › **Projets …** › « 🎁 Charger le projet d’exemple » (en admin) – « Notre église », « Église avec Moving Heads » ou « Scène » avec projecteurs, scènes et chenillards prêts à l’emploi. Remplace le projet en cours. Avec en plus trois exemples pour chaque catégorie : **scènes** (cabaret, théâtre, groupe), **salles** (salle paroissiale, grande salle, salle des fêtes), **églises** (église moderne, chapelle, grande église avec transept) et **extérieur** (plein air, cour avec façade, fête au jardin).

**Choisir uniquement la salle (environnement) :** au moment d’un nouveau projet (☰ › Projets › « Nouveau projet … ») ou plus tard sous Salle › Mobilier & salle › « 🏛 Charger un environnement … » – avec des curseurs (taille, rangées, balcon, structures, transept, taille de la tente …) et un aperçu en 3D ou en plan. Projecteurs, scènes, groupes et dispositions restent ; sur demande, les projecteurs suivent proportionnellement, et ceux hors de la nouvelle salle sont listés. Les lieux en extérieur ont un ciel et un sol au lieu de murs et d’un plafond.

## Commande (à partir d’opérateur)

Blackout, Tout éteindre et le Master sont visibles dans toutes les sections à droite (en bas sur mobile).

### En-tête, outils et couleurs

En haut ne restent que : le **point d’état** avec « LightDeck », les zones (Commande, Conduite, Live, Configuration, Salle), en Commande le grand
**✎ Modifier**, **🧰 Outils** et **☰**. Sous 🧰 : 👤 se connecter/déconnecter, 🎤 Parler (touche V), ▭ Scène (touche S), plein écran et
recharger. Non connecté, **🔑 Se connecter** est directement en haut. Choix du Layout, **◐ Groupes** et **＋ Enregistrer l’ambiance** sont en
Commande au-dessus des tuiles. Les longues rangées de boutons montrent les actions principales, le reste est sous **⋯ Plus** (toucher ouvre,
toucher à côté ou Échap ferme). En mode modification, toute la surface a un **cadre orange** et en haut la barre « ✎ Modifier … ✓ Terminé ».

Chaque zone a une couleur – la même dans les onglets, la navigation, les titres et les renvois : **orange** scènes, couleurs, Commande (et
tous les boutons principaux) · **violet** chants · **bleu** conduites, séquences, Planificateur · **turquoise** effets, mouvements, Live ·
**rose** shows, audio & vidéo · **vert** salle, appareils, groupes · **gris** système · **rouge** danger (supprimer, blackout, urgence).

### Tuiles, Master, Blackout

Chaque scène et chaque chenillard est une tuile : un toucher l’allume ou l’éteint. Le **Master** règle l’ensemble,
**Blackout** éteint tout immédiatement (un nouveau toucher : rallume).

### Accès rapide aux groupes (◐)

Touchez un groupe, puis choisissez directement couleur et luminosité. Cela est **prioritaire sur les scènes**, jusqu’à « Libérer ».
Un toucher sur le champ de couleur tout à droite ouvre le **grand sélecteur de couleur** avec « Dernièrement utilisé » et les couleurs personnalisées (palettes).
Le sélecteur de couleur a trois onglets : **Couleurs** (modèles, dernièrement utilisées, palettes), **Nuancier** (glisser le doigt pour la teinte et la saturation,
en dessous la luminosité) et **Curseurs** (rouge, vert, bleu séparément, aussi en nombre ; en haut la valeur hexadécimale). Nuancier et curseurs agissent
**immédiatement** – dans une scène, vous voyez la couleur dès que vous glissez. Cela vaut partout où il y a un point de couleur (scènes, groupes, motifs RGB, Layout).

**Blanc et ambre automatiques :** les projecteurs avec canal blanc et/ou ambre utilisent ces LED d’eux-mêmes quand vous choisissez une
couleur. La part de blanc de la couleur (la plus petite des valeurs rouge/vert/bleu) va sur la LED blanche, le reste chaud (rouge avec un peu de
vert) sur l’ambre, seul le reste demeure en rouge/vert/bleu – ainsi « blanc chaud » éclaire en blanc avec un peu d’ambre, « or » en ambre,
« blanc froid » en blanc avec un peu de bleu. Le canal le plus fort est aussi haut qu’avec un simple mélange RGB. L’automatisme n’ajoute jamais
d’**UV** (à peine visible, fait briller ce qui est blanc) – l’UV uniquement à la main. Dans l’onglet **Curseurs**, blanc et ambre apparaissent alors
en gris avec « automatique » ; si vous en déplacez un, votre valeur s’applique (« à la main »), **↺ automatique** l’annule. Désactiver (pour tout
le projet) : **Configuration › DMX & entrées › Mélanger automatiquement le blanc et l’ambre** – seuls rouge/vert/bleu mélangent alors comme avant.
Les scènes existantes gardent leurs valeurs jusqu’à ce que vous redéfinissiez la couleur ; les parties de chant sont recalculées à l’édition.
Les palettes de couleur enregistrent blanc/ambre/UV en valeurs fixes – QLC+ les applique lui-même, sans automatisme. L’onglet **Couleurs** propose des couleurs de scène franches autour du cercle chromatique et quatre blancs (bougie à blanc froid) ; en dessous, seulement si les projecteurs ont le canal, des modèles **avec les LED supplémentaires** : W, WW, KW (LED blanche pure, chaude, froide), A (LED ambre) et UV ou UV+B (UV à fond avec un violet ou un bleu sombre).

### Prendre une couleur : pipette, caméra, image

En bas du sélecteur de couleur (partout où il y a une pastille de couleur), vous prenez une couleur dans la réalité :

- **📷 Caméra :** caméra arrière avec un réticule au centre. Visez quelque chose de coloré (pull, tissu, fleurs) – les projecteurs
  choisis affichent la couleur **aussitôt** (10 fois par seconde au plus). **« ✓ Appliquer »** fige la couleur, **« Annuler »** rétablit
  la couleur précédente. Dans le navigateur, la caméra ne fonctionne qu’en **HTTPS** ou directement sur l’appareil (`localhost`) ; sinon
  un message apparaît avec un lien vers le [guide HTTPS](HTTPS.md) et la possibilité d’utiliser une image.
- **🖼 Image / 📸 Photo :** choisissez une image ou prenez une photo (fonctionne aussi sans HTTPS), puis touchez l’image ou faites
  glisser le réticule. La loupe montre l’endroit agrandi, le cadre la zone mesurée. L’image reste sur l’appareil, rien n’est envoyé ;
  les grandes photos sont réduites.
- **💧 Pipette** (Chrome/Edge sur PC uniquement) : prendre une couleur n’importe où à l’écran, p. ex. dans une image ou une page web.

LightDeck mesure la **moyenne d’une petite zone** (15 × 15 pixels) ; avec la caméra, elle est en plus lissée dans le temps. La couleur est
ensuite **renforcée** pour la lumière : luminosité maximale (le curseur de luminosité règle l’intensité) et saturation plus forte – un
pull rouge sous la lumière de la pièce devient un rouge net au lieu d’un rouge grisâtre. Le presque gris devient blanc (une légère teinte
reste, p. ex. blanc chaud), le très sombre devient noir (projecteurs éteints). **« Couleur d’origine (non renforcée) »** prend la couleur
exactement telle que mesurée. Le blanc, l’ambre et l’UV des projecteurs sont mélangés comme pour toute autre couleur.

### Layout « Automatique »

Sans Layout personnel, Commande affiche le Layout **Automatique**. Il est créé à partir du projet et se met à jour tout seul – une nouvelle
scène, un nouveau groupe ou une nouvelle règle apparaît aussitôt, sans recharger. Les pages vides sont masquées. Les pages :

- **Toutes les fonctions** – toutes les tuiles avec le filtre (scènes, chasers, effets), comme avant.
- **Ambiances** – les scènes en tuiles avec une pastille de couleur, regroupées par dossiers et par chansons.
- **Effets** – matrices RGB (avec un petit aperçu), séquences, mouvements et collections : une tuile pour démarrer/arrêter, à côté un fader
  pour l'intensité, en haut un élément **Tempo** pour tout ce qui a un tempo.
- **Groupes** – pour chaque groupe un fader de luminosité (le même réglage que tout fader de groupe) et **Couleur** avec **marche/arrêt**.
  La couleur agit comme l'accès rapide aux groupes (priorité sur les scènes), « éteindre » libère le groupe.
- **Conduites & shows** – un élément de conduite par conduite, un élément show par show.
- **Musique** – « Lumière sur la musique » marche/arrêt et les scènes que ses règles déclenchent.

« Automatique » ne se modifie pas. À la place de ✎, la barre du haut affiche **Copier comme disposition** : il devient alors un Layout normal,
modifiable librement (les nouvelles scènes n'y arrivent plus d'elles-mêmes). Si une copie existe déjà, LightDeck demande : l'écraser ou garder les deux.

### Modifier ses propres Layouts

✎ **Modifier** : ajouter des boutons, faders et titres, créer des pages.
- **Disposer :** glisser les éléments (la page défile au bord ; sur mobile, maintenir brièvement puis glisser), ou, dans le menu, **« ⤵ Déplacer vers … »**
  directement sous un titre, tout en haut ou tout en bas.
- **Menu** (clic droit ou appui long) : modifier, assigner une touche, **🎛 Apprendre une touche ou MIDI** (appuyez simplement sur la touche du contrôleur
  ou du clavier), ouvrir la scène dans Configuration …
- **↶ ↷** dans la barre de modification (ou Ctrl+Z / Ctrl+Y) annulent ou rétablissent les modifications du Layout.
- **Nouvelles scènes ici** (sous « ⋯ Page & Layout ») : chaque scène créée arrive automatiquement comme tuile sur cette page – même si elle est créée
  sur un autre appareil, par la voix ou comme copie. Possible dans plusieurs Layouts à la fois (une page par Layout).
- **Par page** (sous « ⋯ Page & Layout ») : **une seule scène allumée**, **fondu enchaîné** (p. ex. 2 s) et **disposition libre** : les éléments se placent librement avec des vides,
  glisser les déplace, le coin change la taille. Sur mobile, ils se regroupent dans le sens de lecture.
- **Glisser pour la taille** se fait par demi-pas (une tuile peut p. ex. faire 1½ de large). Les petites tuiles se glissent dans les vides à côté des grandes.
- **Disposition libre, mais sur un écran plus petit** (p. ex. construite sur PC, utilisée sur le Pi) : choisir sous « Écrans plus petits » –
  **réduire** (par défaut : tout est réduit uniformément, disposition comme construite), **passer à la ligne** (les uns sous les autres dans le sens de lecture) ou
  **défilement latéral** (taille d’origine). La largeur de référence est celle à laquelle les positions ont été modifiées en dernier.
- Les éléments Conduite et Tempo s’adaptent aux petites tuiles : d’abord les détails disparaissent (ensuite, notes), puis les boutons deviennent des symboles.
- **🪄 Assistant de Layout :** construit un Layout prêt à l’emploi (culte, louange/concert ou simple) à partir de ce qui existe dans le projet.

### Éléments de Layout particuliers (« + Autres … »)

- **Groupe solo :** une seule scène allumée à la fois ; avec **transition**, la nouvelle scène apparaît en fondu pendant que l’ancienne s’éteint.
- **Conduite :** Suivant/Précédent/⏸ Pause/Stop sur la console. Facultatif « Afficher les étapes » : faire défiler la liste, toucher saute à l’étape,
  ⏭ saute l’étape suivante, ✎ réordonne les étapes, modifie les notes ou supprime des étapes. Avec une durée de maintien fixe, un compte à rebours s’affiche.
- **Champ XY** (orienter les Moving Heads), **motif RGB** (motif, couleur, luminosité en direct), **horloge** (heure, chronomètre, compte à rebours),
  **Blackout/Tout éteindre**, **Master/Submaster**, **Lumière sur la musique**, **Tempo** (taper en rythme ou régler les BPM – les conduites,
  motifs RGB et mouvements liés suivent).
- **Fader « Luminosité (Dimmer) des projecteurs/groupes » :** règle le Dimmer en plus de la couleur de la scène – pour que les couleurs brillent.
- **Faders identiques = un seul réglage :** les faders ayant la même cible et les mêmes réglages (p. ex. « Canaux » sur le même groupe de
  canaux avec les mêmes de/à) partagent une valeur – le curseur est à la même position sur tous les layouts et appareils, même après
  rechargement. Si des faders avec d’autres réglages, l’accès rapide ou un test des canaux pilotent les mêmes canaux, le fader affiche
  **« piloté par : … »** et la sortie réelle en pointillés. Le **dernier bougé** l’emporte (LTP) : bouger le fader reprend les canaux.
  Libérer tout en bas ne libère que ses propres canaux – ce qu’un autre fader tient encore reste. Les faders de luminosité se mélangent (le plus lumineux l’emporte).
- **Show :** le show choisi avec ▶/⏸, ■, temps, progression (toucher saute), « ensuite » et petits boutons de repère ; notes en option.
  Une touche sur l’élément bascule lecture/pause.
- **Vue de la salle :** la scène (vue 3D) comme tuile – largeur et hauteur en glissant le coin comme pour toute tuile. Si elle est sur la page, la grande vue de la salle en haut disparaît. Dans ses réglages (✎), **Vue : 3D ou plan**.

### Kiosk sur l’écran du Pi

Le petit écran du Pi n’affiche en plein écran que les tuiles, le Master, Blackout et Tout éteindre – sans scène, modification ni menu.
Quels Layouts : choisir un Layout, puis ☰ › **« 🖥 Kiosk … »** › case **« Afficher aussi ce Layout sur l’écran du Pi »**. Si plusieurs sont activés, on bascule en haut du Kiosk.
Activation sur le Pi : `lightdeck kiosk an` (voir le [guide Raspberry Pi](RASPBERRY-PI.md)).

### Vue de la salle en haut : hauteur et on/off

Sous la vue de la salle se trouve une **poignée** (petite barre) : glisser change la hauteur, mémorisée par section (Commande, Conduite, Live …) et par appareil ;
un **double toucher** la réinitialise. 🧰 Outils › « ▭ Scène » (ou touche S) la masque complètement. Pour gagner de la place sur la tablette : placer la vue de la salle comme tuile dans le Layout.

### Apparence : barre master à gauche, scène à gauche ou à droite

⚙ Réglages › 📱 Cet appareil › **🪟 Apparence** :

- **Barre master** (Master, Blackout, Tout éteindre, Urgence) : à droite (comme avant) ou à gauche.
- **Scène** (vue 3D de la salle) : en haut (comme avant), à gauche, à droite ou désactivée. À gauche/droite, elle se place à côté du contenu –
  comme « Choisir dans la salle » dans l’éditeur de scènes. La **poignée** verticale à côté règle la largeur (mémorisée par zone), un
  **double appui** la réinitialise.
- S’applique immédiatement et seulement sur cet appareil. Gauche/droite à partir de la tablette en paysage ou du PC ; sur téléphone et en portrait,
  la scène reste en haut et la barre master en bas.
- **Enregistrer par défaut pour tous les appareils** (admin) : les appareils sans choix propre le reprennent aussitôt, les nouveaux aussi. Il est
  stocké sur la console, pas dans le projet. **↺ Revenir au réglage par défaut** oublie le choix propre de cet appareil.

## Conduite (à partir d’opérateur)

Une liste de déroulement pour le culte : « Maintenant » et « Ensuite » en grand, notes par étape, **Suivant**.
- Fonctionne aussi avec une **télécommande de présentation** (Page ↓ = suivant).
- **⏸ Pause** à côté de Suivant/Stop suspend la conduite – clairement signalé (« ⏸ En pause », cadre violet). ▶ reprend,
  « Suivant » passe tout de suite à l’étape suivante.
- Si une étape a une durée de maintien fixe, un **compte à rebours** indique quand cela continue.
- **＋ Séquence :** réglez la lumière, « ＋ Étape » l’enregistre comme étape suivante (sans créer de scènes avant) ; « 📷 reprendre » remplace la lumière d’une étape.
- **⋯ Plus** › 📋 **Dans le Planificateur** ouvre la conduite dans le planificateur de culte. **⋯ Plus** contient aussi ＋ Nouvelle conduite, ＋ Séquence et ⧉ Dupliquer.
- **Vue show** (sélecteur en haut « Liste | Chant | **Show** ») : choisir un show, grand temps (écoulé et restant), **▶ Lire / ⏸ Pause**,
  **■ Stop**, barre de progression avec les traits des repères (toucher y saute), grands **boutons de repère** dans leur ordre
  (« Refrain ▶ » – l’actuel s’allume ; pour un groupe live : sauter au lieu de temps fixes), **En cours** (piste · scène, temps restant)
  et **Ensuite** avec compte à rebours jusqu’à l’élément ou au repère suivant, ainsi que les 📝 notes du show et des scènes en cours.
  Tous les appareils montrent le même état. Touches : Espace ▶/⏸, ←/→ repère précédent/suivant (précédent : plus de 2 s dans la section = à son début).
- **Show comme pas d’une conduite :** choisir simplement un show comme pas (🎬). Pendant qu’il joue, la liste y montre le temps, la progression
  (toucher saute) et les boutons de repère. Dans l’éditeur de pas, au show : **« ⏭ continuer à la fin du show »** – à la fin, la conduite passe
  seule au pas suivant (même après une pause ou un saut dans le show) ; sans la coche, elle attend « Suivant ».

### 📝 Notes et formation (pour le son et la lumière)

Si l’équipe fait aussi le son, il faut pour chaque chant et chaque étape quelque chose à relire – et qui joue (micros, poursuites sur les solistes).
- **Chant** (Configuration › Chants, section « 4. Notes & formation ») : notes sur le chant et une **formation** – par personne nom,
  instrument/rôle, place (facultatif) et une courte note (« micro 4 »). Les noms et rôles sont proposés ; « ⧉ Formation de … » reprend
  la formation d’un autre chant. Les **notes par partie** (« Refrain : chœur plus fort, plus de réverbe ») sont avec la partie.
- **Étape d’une conduite** (éditeur d’étapes, planificateur) : titre (une ligne, p. ex. « Évangile ») et en dessous une **note** (📝).
- **Scènes, conduites, motifs RGB, mouvements, collections :** « 📝 Note » dans l’éditeur correspondant.
- **En exploitation :** Jouer › Conduite affiche en grand toutes les notes de l’étape en cours (étape, chant et partie en cours, formation,
  note de l’ambiance), un court aperçu pour la suivante ; les entrées avec notes portent 📝. Dans la barre du chant, 📝 déplie les notes
  du chant. La vue chant les montre sous le titre, la formation sous forme de pastilles (« Anna · Chant · devant centre »).
- **📝 Notes** en haut de la conduite active ou désactive l’affichage **par appareil** (p. ex. actif sur la tablette son, désactivé à la
  régie lumière). Dans l’élément de layout « Chant » : case « 📝 Afficher les notes » dans les réglages de l’élément.
- La vue d’impression contient les notes et la formation ; elles suivent l’export/import d’un chant.

## Live (tous)

- **🩺 Diagnostic** (en haut de Live, aussi via ☰ › Diagnostic) : combien de projecteurs reçoivent actuellement un signal, ce qui tourne, ce qui est forcé
  et quels faders ne sont pas en position de base (faders de luminosité, fader de lecture d’une scène sous 100 %, Master, Blackout) –
  chacun se remet à zéro avec ↺, ou **🧯 Tout réinitialiser** : tout éteindre, tout libérer (table de mixage comprise), tous les faders à zéro, Master 100 %,
  Blackout désactivé. Pour les projecteurs, **« uniquement avec signal »** n’affiche que ceux qui reçoivent une valeur ; toucher montre ce qui agit sur eux.
- Remarques (Blackout activé ? Master en bas ?) et ce qui tourne actuellement (avec Stop).
- **Forcé :** accès rapide, table de mixage, faders … – « Libérer » individuellement ou **« Tout libérer »**. Les valeurs de la table de mixage de l’interface
  QLC+ classique apparaissent comme « Table de mixage de l’interface QLC+ (Simple Desk) ».
- Chaque projecteur avec couleur et luminosité. **Toucher un projecteur :** ce qui agit sur lui, tous les canaux, 💡 le faire clignoter, **« Libérer uniquement ce projecteur »**.

## Tout éteindre et Libérer

- **Maintenir « Tout éteindre »** jusqu’à ce que la barre soit pleine (barre d’espace : immédiat) : arrête toutes les scènes et conduites et libère tout – couleurs de groupe,
  table de mixage (aussi celle de l’interface QLC+) et faders de luminosité.
  Un court maintien suffit (une demi-seconde environ). La lumière **s’éteint en douceur** – la durée (immédiat à 5 s, 1,5 s par défaut) se règle sous
  Configuration › DMX & entrées à « Master » ; elle vaut aussi pour « Tout éteindre » par touche/MIDI.
- **« Tout libérer »** (Live › Forcé et dans l’accès rapide ◐) ne fait que libérer, les scènes continuent.
- **🆘 Look d’urgence** (sous « Tout éteindre », à côté sur un téléphone) : grande fenêtre de choix avec jusqu’à 4 ambiances de secours, p. ex. « Lumière de salle ».
  Un appui arrête tout le reste (comme « Tout éteindre », avec le même temps de fondu), lève un blackout et démarre le look – aussi en mode kiosque.
  À configurer sous Configuration › DMX & entrées › « 🆘 Looks d’urgence » ; à affecter à une touche, au pavé numérique ou au MIDI sous « Touches & curseurs » (« Touche : look d’urgence 🆘 »).
  Pour les opérateurs, le bouton n’apparaît qu’une fois au moins un look configuré.

## Configuration (à partir de technicien)

### Orientation : vue d’ensemble, fil d’Ariane, sauts, recherche

- **⌂ Vue d’ensemble :** la première fois (et via « ⌂ Vue d’ensemble » en haut de la navigation ou du champ de sélection), Configuration
  ouvre une page d’accueil avec des tuiles colorées, groupées par installation · lumière · office · vue d’ensemble. Chaque tuile montre le
  nombre et des avertissements, p. ex. « Chants 27 · 11 sans lumière ⚠ » ou « Appareils 13 · 2 non placés dans la salle ». Le champ
  **« Que veux-tu paramétrer ? »** filtre les tuiles et trouve aussi scènes, chants, conduites, groupes et appareils – toucher les ouvre.
- **Fil d’Ariane** (seulement dans Configuration et Salle) : « Configuration › Chants › Grand Dieu › Refrain » – chaque élément se touche,
  **←** revient d’un pas (comme le bouton retour du téléphone ou du navigateur).
- **Puces de saut** « Scène « Chaud » ↗ » : partout où un élément renvoie à un autre (chant → base, scène de partie, effets, conduite du
  chant ; pas → scène/chant/show ; élément de disposition → fonction ; scène → « Utilisé par » ; groupe → scènes avec ses projecteurs).
  Toucher ouvre l’éditeur adapté avec exactement cet élément.
- **Puce de retour :** après un saut, « ← retour à « Grand Dieu › Refrain » » apparaît en haut – elle ramène exactement là, même après
  plusieurs sauts. Si tu changes toi-même de section, elle disparaît.
- **Rechercher et aller (Ctrl+K** ou 🧰 › 🔍 Rechercher) : trouver scènes, chants, conduites, shows, groupes, appareils, onglets de réglages
  et sujets d’aide ; ↑ ↓ choisir, Entrée y va, Échap ferme.

### Structure de chaque page : l’essentiel, Plus, ⋯

Toutes les pages de Configuration (ainsi que Salle, Live, Conduite) ont la même structure – rien n’a disparu, ce qui sert rarement
n’encombre simplement plus :

- **L’essentiel** est en haut : un **bouton principal** plein (p. ex. « ＋ Nouvelle scène », « ▶ Essayer »), à côté au plus un ou
  deux autres boutons (p. ex. « ✨ Générateur … », « 🎙 À la voix / par texte »).
- **ⓘ** à côté du bouton principal et près des champs peu évidents : le toucher affiche une courte explication, « ? Lire dans
  l’aide » ouvre ce guide à la bonne section.
- **⋯** est toujours **en haut à droite** – dans l’en-tête de la page et dans celui de l’éditeur : dupliquer, renommer, exporter,
  supprimer et autres actions rares. Exemples : Scènes › ⋯ « Reprendre l’état actuel », « Comparer … » ; Conduites › ⋯
  « Commander dans la conduite », « Ouvrir dans le planificateur » ; Appareils › ⋯ « Liste de patch (CSV) », « Imprimer / PDF » ;
  Types d’appareils › ⋯ « Téléverser un type de projecteur », « Exporter les miens » ; Planificateur › ⋯ « Comme modèle »,
  « En texte », « Oublier le plan » ; Salle › ⋯ « Comme vue de départ » ; Toutes les fonctions : ⋯ par ligne (« Où est-ce
  utilisé ? », dupliquer, supprimer).
- **Plus …** (dépliable, mémorisé par appareil) pour les options avancées : p. ex. fondus et note d’une scène, répétition/sens d’une
  conduite, mélange/agit sur/gradateur d’un motif RGB, grille et magnétisme d’un show, « remplir depuis une conduite » et
  ChurchTools dans le planificateur, règles de la présentation, sortie audio dans Audio & vidéo.
- **Les pages vides s’expliquent :** tant qu’il n’y a rien, une carte indique ce que c’est, un ou deux boutons pour commencer
  (« ＋ Créer la première scène », « ✨ Proposer … », « 📄 Charger un exemple ») et le chemin vers l’aide.
- **L’aperçu s’appelle partout « ▶ Essayer »** (scène, motif, mouvement, conduite, partie de chant).
- **Tiroir :** dans un pas de conduite, **✎** à côté du choix ouvre la scène, le motif RGB, le mouvement ou la collection en tiroir
  au-dessus de la conduite (tablette/PC à droite, téléphone par le bas) ; « ✓ Terminé » ramène en arrière. Dans une partie de chant,
  les puces d’effet (« Chenillard ✎ ») s’ouvrent de la même façon. **↗** saute comme avant vers la page de l’éditeur.

### Appareils, plan DMX

- **＋ Ajouter un appareil :** chercher dans la bibliothèque, choisir mode, nombre et adresse. Absent de la bibliothèque ? « Créer un appareil personnel » avec le
  tableau DMX du mode d’emploi (admin uniquement).
- **🎙 Par la voix / texte :** annoncer ou taper les projecteurs – voir « Voix et dictée ».
- Dans le tableau : 💡 fait clignoter un projecteur (pour le trouver dans la salle), ⚙ ouvre les propriétés du canal (fondu enchaîné, priorité HTP/LTP, courbe).
- **Téléphone/tablette en portrait :** chaque projecteur affiche son nom, le type avec le mode et « U1 · 33 » (Universe · adresse). **▸** déplie une ligne : appareil, mode, Universe, adresse, canaux, groupes, place dans la salle et problèmes les uns sous les autres, tout reste modifiable. **Tous les détails** déplie toutes les lignes (mémorisé sur cet appareil).
- **Plan DMX :** les 512 canaux d’un Universe en grille, chaque projecteur est un bloc coloré. **Glisser** un bloc sur un canal (ou le toucher, puis toucher le
  canal) fixe l’adresse de départ – vert = libre, rouge = chevauchement. Le projecteur choisi montre comment régler l’adresse sur le projecteur
  (affichage d001 ou **commutateurs DIP**). « Répartir sans trou » place tous les projecteurs à la suite sans trou.

### Remplacer l’appareil (⇄)

Donner à un projecteur un autre type d’appareil, p. ex. « Generic RGBW » → le bon modèle. Le projecteur reste le même (nom, groupes, place dans la salle,
Layouts), les **scènes sont converties** (rouge → rouge, Dimmer → Dimmer).
- Auparavant, un **aperçu** montre ce qui est repris, ce qui disparaît et si des adresses DMX se chevauchent – avec une suggestion d’adresse libre à proximité.
- Si seul le nouveau projecteur a un Dimmer, il est ouvert dans les scènes avec lumière (sinon il resterait noir).
- **↶** dans la ligne annule le remplacement (jusqu’au prochain redémarrage).
- **Plusieurs à la fois :** sous « Remplacer aussi d’autres projecteurs », les projecteurs identiques (même type et mode) sont déjà cochés – p. ex. les 13
  « Generic » d’un coup vers le bon modèle. Si l’ancien projecteur était « Generic » sans signification de canaux, associez **selon le numéro de canal** (1 → 1).

### Types d’appareil

Configuration › **Types d’appareil** montre tous les modèles de la bibliothèque avec leurs modes et canaux (recherche, « uniquement les personnels », « uniquement dans le show »). ✎ dans la
liste des appareils ouvre le type d’un projecteur.
- **Appareils standard** : consultation seule – « ⧉ Copier comme appareil personnel » crée une copie modifiable.
- **Appareils personnels :** créer, dupliquer, renommer, supprimer des modes ; déplacer les canaux par la poignée ⠿, en ajouter, les renommer, définir la tête.
- **Canaux et plages :** déplier chaque canal et modifier les plages (valeurs de–à avec un nom, p. ex. « 0–9 Off, 10–255 Strobe lent → rapide ») :
  ＋ Plage, ✕ supprimer, **Répartir** en n plages de taille égale, plus un type (p. ex. Shutter ouvert/fermé, Strobe, couleur avec choix de couleur).
  Les plages vont de 0 à 255 et ne doivent pas se chevaucher (les erreurs s’affichent juste en dessous). Un canal vaut pour **tous les modes**
  qui l’utilisent. Les canaux avec une fonction QLC+ fixe (p. ex. « Rouge ») n’ont pas de plages propres – **Définir les plages soi-même** les convertit.
  Les appareils standard n’affichent leurs plages qu’en lecture.
- **Caractéristiques techniques :** dimensions (mm), poids, angle d’ouverture min/max, Pan/Tilt max, puissance et température de couleur. L’espace 3D utilise
  l’angle d’ouverture (cône de lumière, zoom), Pan/Tilt max (plage de mouvement) et les dimensions (taille du projecteur). Si certains modes ont leurs propres indications,
  les valeurs modifiées y sont aussi reportées. Si vous avez réglé autrement un projecteur dans la salle (p. ex. l’angle d’ouverture), cette
  valeur continue de s’appliquer ; sinon, après l’enregistrement, c’est la valeur du type d’appareil.
- **Enregistrer :** les projecteurs du show qui utilisent le type reçoivent la nouvelle version, leurs valeurs de scène suivent le canal. **↶ Annuler**
  annule la dernière modification enregistrée.
- **✎ Renommer** (appareils personnels, à partir de technicien) : changer le fabricant et le modèle, p. ex. un « Thomann – Bi-Color PAR WW/CW »
  importé → « Eurolite – LED Theatre COB 200 WW/CW ». Les projecteurs du show gardent adresse, mode, scènes, groupes et place. Avec « renommer
  aussi dans les autres projets enregistrés » (par défaut), les autres projets du dossier des projets sont aussi réécrits – sinon ils ne
  trouveraient plus le type et leurs projecteurs deviendraient « Generic » ; l’état précédent de chaque projet est conservé comme version. Si le
  nouveau nom existe déjà, on peut passer les projecteurs au type existant (modes par nom) et supprimer l’ancien. Pour revenir en arrière, il
  suffit de renommer à nouveau. Copier d’abord les appareils standard en appareil personnel.
- Lors du **téléchargement d’un projet**, les appareils personnels sont inclus dans le fichier et installés en premier lors du téléversement sur un autre appareil.
- **⬆ Téléverser un type de projecteur :** types de projecteurs personnels de QLC+ (**.qxf**, p. ex. créés avec le Fixture Editor de QLC+) ou un ZIP en contenant plusieurs –
  glisser dans la zone de la fenêtre ou **📂 Choisir un fichier** (ouvre l’explorateur de fichiers, aussi sur le Pi). Vous pouvez aussi glisser le fichier directement sur la liste.
  Si le type existe déjà (même fabricant et modèle), seuls les **modes manquants** sont ajoutés (les modes avec les mêmes canaux sont
  ignorés ; même nom avec d’autres canaux reçoit le suffixe « (téléversé) »). Pour un appareil standard non modifiable,
  un appareil personnel « … (modes personnels) » est créé.
- **⬇ Exporter les miens** télécharge tous les types personnels en ZIP, **⬇ Exporter** sur un type unique un .qxf – pour QLC+ ou un autre LightDeck.
- Les fichiers **Avolites (.d4)** passent par la même fenêtre : LightDeck les convertit (vérifiez ensuite rapidement canaux et modes). S’il manque
  un projecteur : l’[Open Fixture Library](https://open-fixture-library.org) les a presque tous – choisir « Download » › « QLC+ (.qxf) » et importer le fichier ici.

### Scènes

- En haut, une **barre d’aperçu** avec tous les projecteurs (dans la disposition des groupes).
- **« ＋ Projecteurs / groupes … »** ouvre une liste à cocher. Chaque groupe est une carte avec couleur, luminosité et ✕, ses projecteurs s’y déplient.
- **Dégradé de couleur** par groupe : couleurs (＋ pour plus), arc-en-ciel, direction (gauche → droite, haut → bas … ou selon l’adresse DMX) et luminosité
  (identique, plus clair, plus sombre …) ; enregistrable comme **💾 modèle**, « 🌈 Appliquer le dégradé ».
- **👆 Sélectionner dans la salle :** toucher les lampes dans la vue de la salle au lieu de les chercher (plan : tracer un cadre ; lampes superposées → petite liste),
  les puces choisissent toutes, aucune, inverser, même type de lampe ou un groupe. La barre du bas donne couleur, luminosité ou palette aux lampes choisies
  dans cette scène (celles qui manquent sont ajoutées). Rien n’est déplacé ; deux doigts zooment, sur téléphone le plan s’affiche d’abord.
  **🎚 Canaux …** ouvre des curseurs pour les canaux des lampes choisies (gradateur, couleurs, blanc/ambre/UV, pan/tilt …), **＋ Groupe** crée un
  nouveau groupe à partir de la sélection. Cela fonctionne aussi sous « Lumière de l’étape … » d’une séquence (les valeurs vont dans l’étape) et dans
  l’accès rapide ◐ (forçage en direct des lampes choisies jusqu’à « Libérer »). Sur PC ou tablette à l’horizontale, la salle est à gauche, la liste à droite.
  **🎛 Fader** (avec droits de configuration) ajoute au layout un fader de luminosité pour exactement les lampes choisies – un petit dialogue demande
  le layout et la page (présélectionnés : ceux affichés) ; on peut d’abord en créer un groupe, le fader suit alors les modifications du groupe.
- **👁 Aperçu dans la vue de la salle** montre la scène sans modifier la salle. **🙈 Aveugle :** mettre les modifications en attente, « Appliquer » plus tard.
- **⇄ Comparer** met deux scènes côte à côte et teste la transition.
- **Dossiers :** « 📁 ＋ Dossier » crée un dossier (p. ex. « Avent »), classez les scènes par **glisser** sur le titre du dossier
  (mobile/tablette : maintenir brièvement, puis glisser), ✎ sur le titre renomme. Dans tous les champs de sélection (étapes de conduite, boutons de Layout,
  « + Boutons »), les scènes apparaissent alors sous leur dossier. Ce sont les dossiers de QLC+ – visibles aussi sous « Toutes les fonctions ».
- Si autre chose agit sur un projecteur, c’est indiqué en dessous (p. ex. « ⚠ Priorité : ◐ Autel (couleur) »).

### Conduites, séquences, effets, shows

- **Conduites et séquences :** modifier les étapes, répéter (une fois, boucle, aller-retour, aléatoire), tester – la commande se fait dans la section « Conduite ».
- **Construire une séquence sans allers-retours :** toucher une étape – elle s’allume immédiatement (interrupteur « afficher l’étape choisie en direct »). En dessous, « Lumière de
  l’étape N » : choisir un groupe ou des projecteurs, puis couleur, luminosité, Off, Shutter, Pan/Tilt – cela va directement dans l’étape. **🎬 Scène** reprend la
  lumière d’une ou plusieurs scènes (la séquence intègre les projecteurs manquants après confirmation). **🪄 Générer des étapes :** chenillard, montage,
  démontage, changement de couleur, course arc-en-ciel, clignotement alterné – ordre selon le groupe ou selon la position dans la salle. La case à cocher sur le numéro
  marque des étapes pour régler fondu d’entrée/maintien pour toutes. « Δ » indique combien de projecteurs changent par rapport à l’étape précédente ; en haut figure
  la durée totale.
- **Motifs RGB**, **mouvements** (Moving Heads), **collections**. Motifs propres de LightDeck : **Arc-en-ciel** (défilant, tous en même temps
  ou fixe), **Vague de couleur** (entre deux couleurs), **Comète** (point lumineux avec traînée), **Scintillement** (avec « Stärke in Prozent » = intensité : quelle quantité de couleur a une étincelle – avec le mode de mélange « Soustraire », combien elle retire). Sous « Plus de réglages », la
  **direction** (gauche → droite, droite → gauche, haut/bas, centre → extérieur …) – elle suit la disposition du groupe ; pour « selon la position dans la
  salle », disposez le groupe avec **comme dans la salle**.
- **🎨 Dessiner un motif** (dans le motif RGB, à côté du choix du motif) : dessiner son propre motif image par image sur la grille du groupe – couleurs de pinceau,
  « Off » pour gommer et la **couleur du motif** (que vous réglez ensuite normalement dans le motif RGB). Copier des images, décaler d’une colonne/rangée
  ou faire défiler une fois avec **« ⧉ Course → »** ; transition sèche ou douce, ▶ aperçu. Après l’enregistrement, il figure dans la
  sélection sous **« 🎨 Dessiné »** ; **« ✏️ Modifier les images »** le modifie ou le supprime. Il tourne dans QLC+ comme tout autre motif.
  **🧩 Kit** dans la même fenêtre : choisir mouvement (course, va-et-vient, centre → extérieur, remplir, clignotement alterné, scintillement …), largeur, répétition
  et traînée, « Générer » – les images sont créées avec la couleur du pinceau et peuvent ensuite être retouchées à la main.
- **Les listes** (scènes, motifs, mouvements …) ont en haut une recherche et le tri « Nom A–Z », « Plus récents d’abord » ou « Plus anciens d’abord ».
- **Shows :** ligne de temps avec scènes, conduites, motifs et musique sur des pistes – QLC+ la joue (aussi via boutons de layout, planifications, touches).
  - **♪ Musique :** place un fichier de Configurer › Audio et vidéo sur sa propre piste, avec **forme d’onde** (calculée et mémorisée dans le
    navigateur). La durée du show suit la musique (ligne rouge « Fin »).
  - **Tête de lecture :** toucher la règle ou une piste vide. **▶** lit à partir de là, encore = **⏸ Pause**, **■** arrête et revient au
    départ. **A**/**B** définissent la zone, **⟲ Boucle** la répète (répétitions ; sans A/B : éléments sélectionnés ou jusqu’au repère
    suivant). Toucher pendant la lecture y saute – tous les appareils voient la même position.
  - **Repères** (nom, couleur) : **＋ Repère** à la tête de lecture, toucher pour renommer/supprimer, glisser pour déplacer.
  - **Grille :** BPM, signature rythmique et début (premier temps) ; **👆 Taper** en rythme ou **♪ Estimer depuis la musique**.
    **Magnétisme** sur temps, mesure, repères et bords des autres éléments (boutons).
  - **Édition :** glisser une barre la déplace (aussi vers une autre piste), les poignées aux bords changent la durée. Plusieurs avec
    Ctrl/Maj, un cadre (souris) ou un appui long (tactile) ; les déplacer, copier, supprimer ensemble. Panneau : fonction, début, durée,
    **fondus** (vide = durées de la fonction), couleur, verrou. Pistes : nom, couleur, **M** muet, **S** solo, ordre. **↶ ↷** annule/rétablit
    les modifications du show. Zoom : −/＋, Ctrl+molette ou deux doigts.
  - **Touches :** Espace ▶/⏸, flèches décalent (Maj : une mesure), Suppr supprime, Ctrl+C/V/D copier/coller à la tête/dupliquer,
    Ctrl+Z/Y, M pose un repère. Modifier pendant la lecture : le show s’arrête brièvement, enregistre et reprend au même endroit.
  - **Touches & faders** (aussi pavé numérique, MIDI, OSC) : « Show : lire » (choisir le show), « pause/reprendre », « stop », « repère suivant/précédent »
    et « sauter au repère n° … » – sans show choisi, elles agissent sur le dernier show lancé. Suivre la lecture : Utiliser › Conduite › Show.
- **Audio & vidéo :** téléverser de la musique ou des vidéos (lues sur l’appareil). **Lumière sur la musique :** avec un microphone sur l’appareil, basses, médiums ou
  volume lancent des scènes ou règlent leur luminosité.
  - **🎛 Configurer la lumière en musique …** (Audio et vidéo, Lumière en musique, carte 🔊 Son) : assistant en quatre étapes – choisir l’entrée
    audio et vérifier le niveau, ambiance (calme, moyen, fête), groupes ou **projecteurs un par un** et palette de couleurs, puis la
    **proposition** : basses → luminosité (« pulsation basse »), volume → changement de couleur, médiums → chenillard, aigus → scintillement, et une
    page Commande « Musique » avec la tuile « Lumière en musique » (marche/arrêt, niveaux). En haut de la proposition, le nombre de **bandes** (1–16, comme réglé ou 4) : le modifier réattribue les déclencheurs, Appliquer le règle pour Lumière en musique. Tout peut être décoché ; noms, cibles et seuils se
    modifient ; **＋ Scène …** crée une scène perso et l’ouvre dans l’éditeur de scènes. **Appliquer** crée tout d’un coup, **↶ Annuler** le retire.
  - **🎬 Créer un show à partir de musique …** (Audio et vidéo, 🎬 par fichier, éditeur de show « 🎬 À partir de musique … ») : le fichier est
    analysé dans le navigateur – tempo (BPM) et grille de temps, courbe de volume, sections (calme, moyen, fort, montée, drop, break) et pics.
    L’**aperçu** montre forme d’onde et sections : glisser les limites, **✂ Couper**, **⤒** fusionner, choisir type, ambiance (nouvelle ou scène
    existante, **＋** pour une scène perso) et effet par section, **▶ Écouter** avec tête de lecture. **Appliquer** crée le show : piste musique,
    lumière (fondus entre sections), effets en rythme, accents sur les temps forts, un marqueur par section et la grille (BPM). Ensuite, modifier
    comme d’habitude dans l’éditeur de show. **↶ Annuler la dernière génération** (Audio et vidéo) supprime la dernière génération et tout ce qui
    a été créé pour elle.
  - **Tuile « Lumière en musique »** (Commande › ✎ › ajouter un élément) : active/désactive les règles et montre les niveaux ; bloquée avec une
    indication si l’appareil n’a pas d’entrée audio.
- **Scripts :** enchaînements du type « scène allumée, attendre 10 s, scène suivante » (le lancement de programmes est bloqué pour des raisons de sécurité).
- **Palettes :** couleurs, luminosités, positions enregistrées – à appliquer d’un geste dans les scènes et l’accès rapide. Lors de l’**essai** sur
  un projecteur, le curseur « Luminosité » règle le Dimmer correspondant (sinon une couleur resterait sombre).
- **Planifications :** p. ex. le dimanche à 09:30 lancer « Einlass » – tourne sur l’appareil, même sans navigateur ouvert (l’horloge du Pi doit être juste).
- **Toutes les fonctions** avec dossiers. **☆ Fonction de démarrage :** toucher (★) – la fonction démarre au chargement du projet (p. ex. éclairage de base).
  **🔍 Où est-ce utilisé ?** montre où la fonction apparaît : conduites, collections, shows, scripts, Layouts (page/tuile), touches & curseurs,
  planifications, lumière sur la musique.
- **Motif RGB › Fondu doux :** transition fluide entre les étapes (automatiquement activé pour arc-en-ciel et vague de couleur).
- **Élément Tempo :** facteur ¼ · ½ · 1× · ×2 · ×4 sur le tempo tapé.
- **Scènes :** ⧉ sur un projecteur copie ses valeurs, 📋 les colle sur un autre projecteur ou un groupe entier (même type de projecteur :
  canal par canal, sinon selon la signification – rouge sur rouge, Pan sur Pan). **🪄 Depuis des programmes …** crée une scène par programme, couleur ou gobo d’un canal
  (sur demande dans un dossier et avec une conduite).
- **Motif RGB › Mélanger :** normal, additionner, soustraire ou masque – pour superposer plusieurs motifs.
- **Groupes de canaux** (Configuration › Groupes, en bas) : canaux nommés, p. ex. « tous les Pan » – choisir les projecteurs (tous ou un groupe) et le type de canal.
  Dans le Layout, un **fader « Canaux »** dessus : plage de/à, inverser, libérer tout en bas. Il force les scènes (comme les couleurs de groupe).
  **⚙ par canal :** « suit le fader » (0–100 %) ou « fixe » avec une valeur 0–255 – la valeur fixe s’applique dès que le fader est au-dessus
  de 0 ; tout en bas, tout est relâché (les scènes en cours s’appliquent à nouveau). Exemple Eurolite LED Theatre COB 200 WW/CW : gradateur suit,
  blanc chaud fixe 255, blanc froid fixe 0 – le projecteur s’allume dès 1 %. **＋ Gradateur + blanc plein** crée un tel groupe à partir des projecteurs choisis.
- **Touches & curseurs :** en plus page suivante/précédente, Layout suivant, taper le tempo et Lumière sur la musique on/off par touche ou MIDI.

### Groupes

« Disposition pour motifs RGB » définit comment les projecteurs sont suspendus côte à côte : grandes cases avec nom, tête et adresse, glisser les projecteurs pour les échanger,
avec ＋/✕ sur les numéros de colonnes et de rangées, insérer ou supprimer des colonnes/rangées vides. Les projecteurs ajoutés plus tard au groupe sans place figurent
en haut sous **« Pas encore rangés »** – les glisser sur la grille ou « Tout ranger » (sinon ils ne reçoivent aucun motif RGB).

**✨ Proposer groupes & palettes** (aussi sous Palettes et dans « Premiers pas ») : LightDeck propose des groupes par type de projecteur, « Tous les RVB »,
« Tous les gradateurs », « Toutes les lyres » et – si les projecteurs sont placés dans la salle – Gauche/Droite/Avant/Arrière, ainsi que des palettes de
couleurs (couleurs de base, blanc, blanc chaud et froid selon les canaux), d’intensité 25/50/75/100 % et des positions approximatives pour les lyres
(centre, public, scène, plafond – à ajuster ensuite). Les couleurs de la roue du fichier de l’appareil deviennent de petites scènes dans le dossier
« Roue de couleurs ». Seuls les éléments cochés sont créés ; ce qui existe déjà (même nom ou contenu) est grisé.

### DMX & entrées, table de mixage

- **DMX & entrées :** où va la lumière ; rechercher l’**adaptateur USB-DMX** et régler le type (p. ex. Enttec Pro ou Open DMX) ; Art-Net/sACN via ⚙.
- **Plusieurs sorties par univers** (comme dans QLC+) : **＋ Sortie** ajoute p. ex. USB-DMX vers les projecteurs **et** Art-Net vers un visualiseur –
  toutes les sorties reçoivent les mêmes valeurs. Par sortie : ⚙ réglages, ⏸ pause, ⬛ blackout pour cette sortie seulement, ✕ retirer (jusqu’au redémarrage, comme dans QLC+ 5).
- **🔊 Son** (en bas de DMX & entrées) : sortie audio avec tampon, entrée audio avec fréquence d’échantillonnage, mono/stéréo et indicateur de niveau.
- **Pour le QLC+ original :** Projets › **⬇ Pour le QLC+ original (ZIP)** avec types d’appareils, mode d’emploi et fichier compagnon `<projet>.lightdeck.json`.
- **Touches & curseurs :** apprendre un contrôleur MIDI ou des boutons et les assigner à des scènes, « Suivant » de la conduite, Master ou Blackout – agit aussi sans navigateur ouvert.
- **⌨ Pavé numérique réservé à LightDeck** (Linux/Raspberry Pi, en haut de « Touches & curseurs ») : choisir un pavé numérique USB ou radio – il appartient alors entièrement à
  LightDeck et **ne tape plus nulle part** (pas même sur l’écran du Pi). Vous assignez les touches comme pour un contrôleur
  (＋ Association, appuyer sur la touche) ou avec le **préréglage** : Entrée = conduite suivante, − = précédent, 0 = tout éteindre, virgule = Blackout, 1–9 = scènes on/off.
  Débrancher et rebrancher est possible à tout moment ; « – pas de pavé numérique – » le libère à nouveau.
- **Table de mixage :** toutes les adresses DMX en curseurs, montre la sortie de QLC+ (quel projecteur réagit ?), enregistrer les valeurs réglées « En scène … ».
- **🆘 Looks d’urgence** (sous « Tout éteindre s’éteint en ») : jusqu’à 4 scènes ou conduites avec un nom – voir « Tout éteindre et Libérer ».
- **📋 Journal des entrées** (en bas de « Touches & curseurs », à déplier) : affiche en direct tous les signaux entrants – MIDI, OSC, entrée DMX,
  boutons, pavé numérique – avec l’heure, la source, le canal, la valeur et ce qu’ils ont déclenché (ou « non affecté »). Pratique pour vérifier
  qu’une touche arrive. **⏸ Pause** fige la liste, **🗑 Vider** la vide. Le serveur n’envoie les signaux que tant que le journal est ouvert.

### Smart Home : Philips Hue

Les lampes Hue se pilotent comme des projecteurs – dans les scènes, chants, conduites, layouts et la vue de la salle. Prévu pour des
ambiances et des transitions calmes (salon, salle paroissiale, hall), pas pour des chenillards rapides ou du stroboscope : les lampes Hue
réagissent avec un léger retard et leurs couleurs diffèrent un peu de celles des projecteurs DMX.

**Configurer une fois** (Configuration › **Smart Home**, association réservée aux admins) :
1. Dans l’**app Hue**, créez sous Réglages › **Zones de divertissement** une zone avec les lampes que LightDeck doit piloter.
2. Dans LightDeck, **🔍 Rechercher le bridge sur le réseau** – ou saisissez l’adresse IP (app Hue : Réglages › Bridges › ⓘ).
3. Appuyez sur le **bouton rond en haut du bridge** puis touchez **Associer** dans les 30 secondes. LightDeck mémorise le certificat du
   bridge et ne parle ensuite qu’à ce bridge précis.
4. Choisissez la **zone de divertissement** (automatique s’il n’y en a qu’une).
5. **Créer comme lampes** (mode « Couleur + blanc », « blanc seul » ou « luminosité seule ») : une « Smart-Home-Lampe » par lampe Hue,
   avec le nom de l’app Hue – dans un univers « Smart Home » dont la sortie est déjà réglée.
6. **✨ Faire clignoter toutes brièvement** montre si tout arrive.

**Types de lampes (mode « Automatique ») :** à la création, LightDeck reconnaît le type d’après les informations du bridge. Une **bande
gradient** (Hue Gradient Lightstrip) devient **un seul** appareil avec une tête par segment – chaque segment reçoit sa propre couleur, dans
les scènes, le sélecteur de couleur et les motifs, comme une barre LED. Les **ampoules E27** deviennent « White and Color Ambiance E27 » ou
« White Ambiance E27 », les lampes inconnues « Smart-Home-Lampe » comme avant. Les types figurent sous Configurer › Types d’appareils ›
**Smart Home**.

**Dans la vue de la salle**, les lampes Smart Home n’éclairent que leur entourage : ampoule presque tout autour (300°) avec environ 4 m de
portée, bande large d’un côté (120°) avec 1,5 m, spot étroit (40°) avec 6 m, lampe de table 160° avec 2,5 m. Dans **Salle**, toucher la
lampe : **forme**, **portée**, pour les bandes **longueur** et **rotation** (⟳ 90°, touche R ou tirer la poignée bleue ⟳ sur le plan). La
direction (p. ex. vers le mur derrière la télé) est donnée, comme pour les projecteurs, par le **point visé**.

**Quand les lampes appartiennent-elles à LightDeck ?** Seulement tant qu’une de ces lampes est **allumée** dans LightDeck. Le flux Hue
tourne alors et l’app Hue ne peut pas piloter les lampes. Quand tout est éteint, LightDeck les libère après **10 secondes** – l’app Hue,
les interrupteurs et les automatisations refonctionnent.

**⏹ Libérer Hue :** tant que le flux tourne, un bouton rouge **⏹ Hue** apparaît en haut. Le toucher libère immédiatement les lampes
(à partir d’opérateur). LightDeck ne les reprend que lorsque tout a été éteint puis qu’on rallume – ou avec **↻ Reprendre** sur la page
Smart Home.

**Fermer la page :** le flux continue sur le serveur même navigateur fermé. C’est pourquoi le navigateur demande confirmation
(« Quitter le site ? » – LightDeck ne peut pas changer ce texte). Pour rendre les lampes, touchez d’abord **⏹ Hue**.

**Sécurité :** les clés du bridge ne sont stockées que sur l’appareil LightDeck (fichier `lightdeck-smarthome.json` dans le dossier
`.qlcplus`, lisible par le seul propriétaire). Elles ne figurent ni dans le projet, ni dans l’export, ni dans la sauvegarde et n’arrivent
jamais au navigateur. LightDeck ne parle qu’aux bridges du réseau local.

**Dissocier :** supprime seulement la copie de la clé dans LightDeck. Sur le bridge, elle reste valable – dans l’app Hue, sous
Réglages › **Apps**, supprimez l’entrée « lightdeck_console » si LightDeck ne doit plus utiliser le bridge.

### WLED (bandes LED) via Art-Net ou sACN

WLED (contrôleur LED ESP32/ESP8266) comprend directement le DMX par le réseau – pas besoin de la sortie Smart Home :
1. Configuration › **DMX et entrées** : choisissez pour un univers la sortie **Art-Net** ou **E1.31 (sACN)** (IP de l’appareil WLED ou broadcast).
2. Dans WLED sous **Config › Sync Interfaces › Realtime**, activez « Receive UDP realtime », type **E1.31 (sACN)** ou **Art-Net**, indiquez
   **Universe** et **DMX start address**, **DMX mode** p. ex. « Multi RGB » (3 canaux par groupe de LED) ou « Single RGB » (toute la bande d’une couleur).
3. Dans LightDeck, ajoutez des appareils adaptés (p. ex. « Generic RGB » par groupe de LED) à partir de cette adresse.

## Salle (à partir de technicien)

Salle, mobilier et positions des projecteurs pour la vue de la salle.
- **Sélection multiple :** Ctrl+clic, interrupteur « ☐ Plusieurs » (mobile/tablette) ou tracer un cadre dans le plan ; les valeurs du formulaire valent alors pour tous.
- **Un seul axe :** sélecteur « libre · X · Hauteur · Profondeur ». **Disposer** (à partir de deux sélectionnés) : ensemble, rangée, même X/hauteur/profondeur, centrer.
- Le **mobilier** peut aussi être touché et déplacé dans la **vue 3D** (onglet « Mobilier & salle », puis « 3D »).
- Zoomer le plan avec la molette ou deux doigts, déplacer avec un doigt sur la zone libre ; « ⤢ Ajuster » montre à nouveau tout.
- **⌂ Comme angle de vue initial** (3D) : enregistrer l’angle de vue actuellement réglé – la vue 3D démarre avec lui à l’ouverture ou au
  rechargement, sur tous les appareils. Sous « Angle de vue … », « ⌂ Angle de vue initial » y ramène à tout moment.

## Voix et dictée

Partout où LightDeck comprend la parole, on peut aussi **taper** – et sur mobile, utiliser simplement la **dictée du clavier** (🎤 sur le
clavier) : le mobile écrit alors ce qui est dit dans le champ, et LightDeck l’interprète.

**Le microphone 🎙 de LightDeck** utilise la reconnaissance vocale du navigateur :
- **Chrome/Edge** envoient pour cela la voix au service de Google ou de Microsoft – cela nécessite **Internet**. Sans Internet : dictée du clavier ou taper.
- Le microphone ne fonctionne qu’en **https** (voir [HTTPS.md](HTTPS.md)). La dictée du clavier fonctionne toujours.
- Firefox n’a pas de reconnaissance vocale – y taper ou dicter.

### Commandes pendant la commande (🎙 en haut ou champ de commande)

**Les commandes vocales restent en allemand.** Exemples :

- « **Gottesdienst an** », « Lobpreis Blau aus », « Abendmahl-Licht aus » – scènes et conduites (allumer/éteindre)
- « **Master 50 Prozent** », « heller » (plus clair), « dunkler » (plus sombre), « **Blackout** », « Blackout aus », « **alles aus** » (tout éteindre)
- « **Altar blau** », « Pfeiler warmweiß 50 Prozent », « **Orgel Scheinwerfer 80 Prozent** », « Links aus », « **Links freigeben** », « alle rot » – groupes
- « Fader Altar auf 70 » – fader d’un Layout
- Plusieurs à la fois : « Gottesdienst an und Master 80 »

Les noms n’ont pas besoin d’être exacts : les traits d’union, les mots prononcés collés (« Orgelscheinwerfer ») et les petites erreurs d’écoute passent.
Si plusieurs scènes correspondent (« Lobpreis an »), LightDeck demande.

### Créer des projecteurs (Configuration › Appareils › 🎙 Par la voix / texte)

Chaque annonce remplit des cartes (« Lampe 1 », « Lampe 2 » …) ; ce qui manque est surligné en jaune. Seul « fertig » (ou le bouton) crée les projecteurs.
- « **Neue Lampe** Typ Stairville Par 36, Name Kanzel, Adresse 40 » (nouveau projecteur, type, nom, adresse)
- « **3 neue Lampen** Typ Eurolite LED Par, Gruppe Altar » – trois projecteurs identiques à la suite, directement dans un groupe
- « **Lampe 2** Adresse 50 », « Lampe 2 Name Taufbecken », « Universe 2 », « 8 Kanäle » (choisit le mode à 8 canaux)
- « lösche Lampe 3 » (supprimer), « von vorne » (depuis le début), « **fertig** » (terminé)

**Les mots-clés restent en allemand.** Sans adresse, LightDeck prend la prochaine libre.

**Rechercher un appareil :** dites simplement le fabricant ou le modèle, même sans « Typ » – p. ex. « Lightmaxx ». Si plusieurs appareils correspondent, la carte affiche des
**suggestions** numérotées. Être plus précis (« Lightmaxx Vega ») les restreint ; s’il n’en reste qu’un, il est choisi. Sinon, touchez ou dites
« **Nummer 2** » / « den zweiten ». Un mot mal entendu (« Eurolight ») trouve quand même le bon appareil.

## Culte : Planificateur, présentation, préparation en aveugle, maintenance

- **Planificateur** (Configuration › Culte › Planificateur) : coller une liste de chants (une ligne par chant ou point du programme) ou la récupérer depuis **ChurchTools**
  (saisir une fois l’adresse et le jeton de connexion en admin ; le jeton reste sur l’appareil). Choisir une ambiance par chant –
  les associations mémorisées et les scènes dont le nom figure dans le titre sont suggérées. **📷** sur chaque ligne enregistre la lumière actuellement allumée comme nouvelle scène pour ce point. « Créer la conduite » crée une conduite
  (note = titre du chant, « Suivant » comme d’habitude) et mémorise l’association « Chant → ambiance ».
  - **Reconnaissance :** les lignes commençant par Predigt, Gebet, Lesung, Begrüßung, Abkündigung, Segen, Kollekte, Andacht, Abendmahl,
    Taufe, Anspiel, Pause, Moderation, Vorspiel ou Nachspiel sont des points du programme ; tout le reste est un chant. Pour choisir vous-même :
    « Song: … » ou « Item: … » (ou en allemand « Lied: » / « Punkt: ») en début de ligne. Un titre identique à Configuration › Chants
    (majuscules indifférentes) utilise ce chant avec ses parties. « Comment écrire la liste » sous le champ de texte le montre avec un exemple.
  - Le **choix d’ambiance** est groupé et alphabétique : d’abord 🎵 Chants (par dossiers), puis scènes, conduites, motifs … chacun par dossier.
    Les chants reçoivent un dossier dans l’éditeur de chant (champ « Dossier »), p. ex. pour des thèmes comme « Avent ».
- **Chants** (Configuration › Culte › Chants) : préparer chaque chant une seule fois, le planificateur le reprend pour chaque culte.
  **Base** = l’ambiance de base du chant (choisir une scène, « 📷 reprendre la lumière actuelle » ou « ＋ nouvelle scène »). Les **parties**
  (intro, couplet, refrain, pont …) s’appuient sur la base : « comme la base » ou des modifications – **énergie** plus sombre/plus clair par
  pas de 10 %, **couleur** pour un groupe ou pour les projecteurs touchés dans la vue de la salle (🎯), **effets** (matrice RVB, mouvement,
  chenillard) et durée du fondu. La tuile montre ce qui change (« −50 % · Scène bleu »), ↺ remet la partie sur la base, ▶ Essayer la joue en **aperçu** – un seul à la fois : une nouvelle partie arrête la précédente. La barre en haut (« Aperçu en cours : chant › partie – ■ Arrêter l’aperçu ») reste visible en défilant et la tuile est marquée ; quitter Chants ou Configuration arrête l’aperçu. Si un chant tourne dans le culte, il est affiché à part en dessous (« En direct : … »).
  **Jouer en haut :** l’en-tête du chant propose « ▶ Jouer la base » et « ▶ Jouer la partie « Refrain » » (la partie choisie) et ■ Stop – le même aperçu unique que ▶ Essayer dans la partie. Si l’on change la base pendant l’aperçu (autre scène, copie, valeurs), la lumière bascule aussitôt proprement : l’ancienne scène s’éteint, la nouvelle s’allume ; une partie est recalculée avec la nouvelle base et montrée tout de suite.
  **Scène dans le chant :** sous la base se trouve sa carte – couleur par groupe (avec blanc/ambre/UV dans le sélecteur de couleur) et intensité, « Exceptions par projecteur » repliables (couleur, intensité, canaux). Les modifications vont directement dans la scène de base, les parties suivent. Si plusieurs chants utilisent la même base (« utilisée par 3 chants »), la carte est verrouillée et nomme les autres chants : **« ⧉ Copie pour ce chant »** crée d’un geste une copie « Chant – Base » dans le dossier du chant, la prend comme base et déverrouille la carte (↶ Annuler reprend l’ancienne base et supprime la copie) ; « Modifier ici quand même » change la scène partagée.
  **« ⤢ Ouvrir dans l’éditeur de scène »** ouvre le grand éditeur de scène en tiroir par-dessus le chant (tablette/PC à droite, téléphone par le bas) ; « ✓ Terminé » le ferme et l’on revient au chant, sur la même partie. Le moins courant est sous « Plus » (énergie par groupe, canaux, effets, note de la partie ; notes & distribution du chant) – une fois ouvert, il reste ouvert sur cet appareil. Dupliquer, Exporter, Recalculer et Supprimer sont dans le « ⋯ » à côté du titre.
  **Énergie pour le groupe …** ou **＋ Énergie pour la sélection** rend seulement ces projecteurs plus clairs/sombres (« Scène −30 % »). **Canaux** :
  choisir des projecteurs dans la vue de la salle et les régler dans la barre sous « 🎚 Canaux … » (p. ex. stroboscope ou blanc uniquement pour eux) –
  le type de canal est mémorisé, cela reste donc valable après une nouvelle base ou sur un autre appareil.
  **Ordre** : toucher les parties pour les ajouter (répétitions permises), déplacer en glissant (PC) ou en touchant puis ◀ ▶.
  **Retirer une partie** (p. ex. pré-refrain, pont, fin) : « ✕ » en haut à droite de la tuile ou « ✕ Retirer la partie » dans la partie – après confirmation, elle disparaît de l’ordre, sa scène de partie est supprimée et la séquence du chant est reconstruite. Le nom et le type d’une partie se changent dans la partie (champs « Nom » et « Type »).
  Il en résulte de vraies scènes « Chant › Partie » dans QLC+ (avec effets une collection « Chant › Partie ✦ ») et une séquence
  « Chant : titre » (un pas par partie, attend « Suivant »). Si la base change, LightDeck recalcule les parties – leurs propres modifications restent.
  Dans le **planificateur**, un chant au même titre reçoit automatiquement sa séquence. Chaque ligne de chant sans chant affiche le champ **Nom du chant** – prérempli avec le titre sans numéro au début (« 1. », « EG 123: », « N° 4 – »), modifiable. Si un chant de ce nom existe déjà, « 🎵 existe » s’affiche et il est utilisé. « **🎵＋ Créer tous les nouveaux chants (n)** » crée tous les chants manquants d’un coup (couplet + refrain, base = scène choisie) sans quitter le planificateur et les utilise comme ambiance ; « 🎵＋ créer comme chant » le fait pour une ligne, « ✎ modifier » ouvre le chant. Le titre de la ligne (note dans la séquence) reste tel quel.
- **Listes de choix de fonctions** (Utiliser › Séquence, Configuration › Séquences, éditeur de pas, éléments de layout, planificateur, programmations, touches et faders, présentation, chants …) sont partout groupées et alphabétiques : « 🎵 Chants (› dossier) » séparés des vraies séquences (« Séquences › dossier »), puis scènes, séquences pas à pas, motifs RVB, mouvements, collections, shows … chacun par dossier.
- **Partager des chants** (Configuration › Culte › Chants) : « ⬇ Exporter » dans un chant (ou « ⬇ Tout exporter » au-dessus de la liste) télécharge
  un fichier `<titre>.ldcsong` – avec base, scènes de parties, effets, conduite du chant, les projecteurs et groupes utilisés et les types
  d’appareil personnels. « ⬆ Importer un chant … » sur un autre appareil ou dans un autre projet montre d’abord ce qui va se passer : pour
  chaque projecteur « utiliser un projecteur existant » (même type ; le projecteur identique est présélectionné) ou « ＋ créer nouveau »
  (avec adresse ; si elle est occupée, la prochaine libre), installer les types d’appareil manquants du fichier, et pour un titre existant
  « ajouter comme … (2) » ou « remplacer le chant existant ». Seul « Importer » crée tout. Projecteurs et fonctions s’annulent en une étape
  via ☰ › Annuler ; l’entrée dans la liste des chants reste (supprimer alors le chant).
  Si des scènes ou conduites du fichier existent déjà à l’identique (p. ex. nouvel import dans le même projet), « existe déjà – sera utilisée » s’affiche :
  elles sont réutilisées au lieu d’être copiées en « … (2) ». Les scènes de parties et la conduite appartiennent au chant – réutilisées seulement avec « remplacer le chant existant ».
- **Vue chant** (Conduite › sélecteur « Liste | Chant », aussi comme élément de disposition « Chant » pour kiosque/Pi) : le chant en cours en grand
  avec ses parties en tuiles dans l’ordre (partie actuelle en clair, suivante en pointillé). Toucher une partie y va, **Suivant** passe à la suivante –
  à la fin du chant, il s’arrête ; « chant suivant ▶ » change volontairement. « Aller à » mène à la prochaine partie d’un type (p. ex. refrain).
  Si la conduite du culte du planificateur tourne, LightDeck y saute au chant ; sinon le chant tourne seul. Tous les appareils affichent le même état.
  Dans Touches & curseurs (aussi pavé numérique) : « Chant : suivant/retour/chant suivant/chant précédent/arrêt » et « Chant : aller à un type de partie ».
- **Chants dans la conduite** (Conduite › Liste) : les pas qui sont un chant affichent 🎵, le titre et les parties (« Couplet › Refrain … »). Dans le chant en cours, les parties se touchent (actuelle claire, suivante en pointillés) avec ◀ et Suivant ▶, et une fine barre en haut (« 🎵 Titre · Refrain · ensuite : Couplet », ◀, Suivant ▶) reste visible en défilant – Suivant y passe à la partie suivante, le grand bouton Suivant au point suivant du culte. L’éditeur de pas, Configuration › Conduites et Toutes les fonctions marquent aussi chants et parties de chant avec 🎵.
- **Présentation – la lumière suit la diapo** (Configuration › Culte › Présentation) : activer « La lumière suit la présentation », choisir le logiciel.
  Quand le chant ou la partie (couplet, refrain …) change dans le logiciel de paroles, LightDeck passe à la partie correspondante du chant de
  Configuration › Chants (comme un toucher dans la vue chant, avec la conduite du culte et le temps de fondu). « Tester la connexion » vérifie adresse et port.
  - **OpenLP 3.x** : Paramètres › Contrôle à distance, activer l’accès réseau. Port 4316 (HTTP) et 4317 (WebSocket, signale aussitôt ;
    sans lui LightDeck interroge toutes les 0,7 s). Partie = marqueur de couplet (V1, C1, B1 …). Lectures (Bible) et diapos personnalisées = non-chant.
  - **ProPresenter 7.9 ou plus** : Préférences › Réseau › « Activer le réseau », saisir le port affiché (il n’y a pas de port par défaut
    fixe). Partie = nom du groupe de la diapo (« Verse 1 », « Chorus »). Avec flux (immédiat), sinon interrogation.
  - **SongBeamer 6.04 ou plus** : Extras › « Midi / OSC Setup », activer OSC, port 10023. Partie = marqueur de couplet (« Vers 1 », « Refrain »),
    chant = fichier `.sng` ; autres fichiers = non-chant. LightDeck renouvelle l’abonnement (`/xremote`) toutes les 8 s et n’accepte que les réponses de l’ordinateur configuré.
  - **PowerPoint (Windows)** : PowerPoint n’a pas d’accès réseau – un petit assistant (`lightdeck-powerpoint.ps1`, PowerShell, texte brut,
    sans installation) tourne sur le PC de présentation. Le télécharger dans LightDeck (logiciel « PowerPoint ») et comparer la somme **SHA-256** affichée :
    `Get-FileHash lightdeck-powerpoint.ps1`. Lancer dans le dossier du fichier :
    `powershell -ExecutionPolicy Bypass -File lightdeck-powerpoint.ps1 -Url http://<LightDeck>:9999 -Key <clé>` (Windows PowerShell 5.1 ;
    « Bypass » ne vaut que pour cet appel, la stratégie du PC reste). Structure : une **section** par chant (Accueil › Section), sinon le nom de
    fichier compte ; partie = marqueur dans les **notes** entre crochets, p. ex. `[Refrain]`, `[Couplet 2]` ; `[Lecture]`/`[Annonce]` = non-chant.
    Démarrage automatique : placer un raccourci avec cette commande dans `shell:startup`. Arrêter : Ctrl+C ou fermer la fenêtre. Au lieu de `-Key`, la variable d’environnement `LIGHTDECK_KEY` fonctionne aussi (la clé n’apparaît alors pas dans la liste des processus). « Créer une nouvelle clé » (admin uniquement) invalide l’ancienne. Seul un admin modifie logiciel, ordinateur et port.
  - **PowerPoint : un seul fichier avec tous les chants** (même sans titres, sections ni notes – Configuration › Culte › Présentation ›
    **Affecter les diapositives**) : une fois par fichier, l’assistant envoie le nombre de diapositives, le nom du fichier, une somme de contrôle
    des textes et le court texte visible de chaque diapositive (300 caractères au plus), ensuite seulement le numéro de diapositive. LightDeck
    propose quelles diapositives appartiennent à quel chant : une **diapositive de titre** correspondant à un chant de Configuration › Chants commence
    ce chant ; une **diapositive vide/noire** sépare les chants ; sinon l’**ordre des chants dans le conduite du culte** s’applique (au choix
    ci-dessus ; par défaut le déroulé en cours ou le plus récent avec des chants), et les limites tombent là où le texte ne correspond plus au chant
    (un refrain qui revient garde le chant ensemble). Parties : le bloc répété = **refrain**, les autres dans l’ordre **couplet 1, 2, 3** ; un bloc
    court au début/à la fin = intro/fin. Les cas serrés sont marqués ⚠ **incertain** – à vérifier. La liste montre chaque diapositive avec le début
    de son texte, en couleur par chant. **Toucher** une diapositive : « Nouveau chant à partir d’ici », choisir le chant, « Partie à partir d’ici »,
    type (chant, pas de chant, lecture, annonce). **Faire glisser ⇕** ou ▲/▼ déplace la limite d’un chant. « Proposer à nouveau » recalcule
    (p. ex. après le choix d’un autre déroulé), « Accepter la proposition » enregistre. Enregistré **par fichier** ; si le même fichier revient,
    l’affectation s’applique tout de suite. Un autre fichier avec les mêmes chants (autre ordre) est reconnu grâce aux textes des fichiers déjà
    affectés. En suivant, la diapositive change alors chant et partie comme ci-dessus (la main a la priorité ; hors chant, inconnu → la lumière reste).
    **Mode simple** (Suivre : « simple : nouveau chant … = pas suivant du déroulé ») : une diapositive vide ou de titre fait avancer le déroulé
    choisi d’un pas (une fois par limite, seulement vers l’avant), sinon la lumière reste.
  - **Autres logiciels et scripts** : `POST /api/v2/present` avec l’en-tête `X-LightDeck-Key: <clé>` et le JSON
    `{"song": "…", "part": "Refrain", "index": 3, "type": "song|reading|other|blank"}`. **Obsolète :** `GET /api/v2/present?key=…&song=…&slide=…`
    (la clé finit dans les historiques et journaux) – fonctionne encore, passer à POST svp. OSC et MIDI passent par DMX & entrées › Touches & curseurs.
  - **Suivi** : « les parties de chant » (par défaut) ou « la séquence : chaque nouvelle diapositive = séquence suivante » (comportement précédent).
    **Chant inconnu** : la lumière reste, indication « Chant inconnu – attribuer ? » (Commander › Séquence et Configuration) ; un toucher enregistre
    l’attribution dans le projet (aussi : choisir un chant à la main pendant qu’un inconnu est affiché). Les titres sont comparés sans tenir compte des
    accents, de la ponctuation et des petites fautes. **Non-chant** (lecture, annonce, prédication) : sa propre ambiance, au besoin une seconde pour les
    lectures ; diapo vide/noire : la lumière reste. « Attributions » liste les chants appris et vos marqueurs (p. ex. « Tag » = fin) à modifier ou supprimer.
  - **La main a la priorité** : qui touche à la main une partie ou un chant met le suivi en pause **jusqu’au prochain chant** (par défaut ; sinon la
    diapo suivante écraserait aussitôt la décision) – ou, au choix, le suivi continue aussitôt. Dans **Commander › Séquence**, une barre
    « 🔗 suit OpenLP – chant · partie » propose **⏸ Suivre désactivé** (arrêt rapide, dès opérateur) ou **▶ reprendre le suivi**.
  - Chant → ambiance (pour les chants absents de Configuration › Chants) et les règles comme « la diapo contient “Segen” → lancer la scène » restent valables.
    Tourne sur l’appareil, même sans navigateur ouvert. **Sécurité** : LightDeck ne se connecte qu’à l’ordinateur configuré du réseau local, ne suit aucune
    redirection, limite durée et taille ; les données de la présentation ne font que choisir des chants et parties existants. OpenLP, ProPresenter et
    SongBeamer n’ont pas de connexion propre – à n’utiliser que dans votre propre réseau protégé.
- **Aveugle** (Configuration › Scènes, interrupteur « 🙈 Aveugle ») : les modifications sont seulement mises en attente, tout reste inchangé dans la salle –
  p. ex. pendant la prédication. « Appliquer » (ou « Tout reprendre » pour plusieurs scènes) les envoie à QLC+, « Rejeter » les supprime.
- **Maintenance** : Configuration › Appareils › « Maintenance – heures de fonctionnement » compte pour chaque projecteur depuis combien de temps il a été allumé (réinitialisation après remplacement,
  avertissement à partir d’un nombre d’heures). ⚠ dans l’en-tête signale quand un Universe avec projecteurs n’a pas de sortie ou que l’adaptateur DMX manque
  (p. ex. débranché). Le DMX ne renvoie rien – savoir si un projecteur « répond » ne se vérifie qu’avec des projecteurs et adaptateurs compatibles RDM.

## Enregistrer et projet de démarrage

☰ → **Projets …** → saisir un nom → **Enregistrer sous**. Ensuite, ☰ → **💾 Enregistrer** suffit. La version précédente est à chaque fois conservée comme
version (jusqu’à 20). Avec **comme projet de démarrage**, le projet est chargé automatiquement au démarrage.

**Imprimer :** ☰ › « 🖨 Imprimer / PDF … » ouvre une fenêtre avec aperçu. En haut, choisir ce qui est imprimé :
- **Conduite** – une conduite pas à pas (présélectionnée : celle choisie sous Commande › Conduite) : numéro, titre, note du pas, fonction et
  note de la fonction. Si un pas est un chant, on voit aussi la scène de base avec ses couleurs par groupe (« Gauche : blanc chaud 67 % »),
  les parties dans l’ordre avec leurs changements (« Refrain – +20 % · Gauche jaune ») et le temps de fondu, les notes du chant et des parties et la distribution.
- **Chant(s)** – un chant ou tous les chants de la bibliothèque, partie par partie.
- **Vue d’ensemble du projet** – liste de patch, groupes, séquences, scènes, palettes (chacun désactivable).

En dessous, ce qui figure sur la page : notes, distribution, scène de base, parties, durées (entrée/maintien), pastilles de couleur ou
**adapté au noir et blanc** (noms de couleur seulement), **espace pour vos notes** par pas (aucun/peu/moyen/beaucoup, en lignes ou cadre vide ;
en paysage à droite du pas), en option une page entière de notes à la fin, chaque chant sur une nouvelle page, portrait ou paysage, grande police
et un texte supplémentaire dans l’en-tête (p. ex. « Culte du 24/12, 16 h »). L’appareil retient les réglages. « 🖨 Imprimer / Enregistrer en PDF »
ouvre le document et la boîte de dialogue d’impression du navigateur – où l’on peut aussi « Enregistrer en PDF ». Configuration › Appareils ›
« 🖨 Imprimer / PDF » démarre avec la vue d’ensemble du projet.

**Reprendre depuis un autre projet (technicien) :** ☰ › Projets › « ⊕ Reprendre depuis un autre projet … » récupère des parties d’un autre fichier de projet (.qxw, p. ex. « ⬇ Télécharger en .qxw » depuis un autre appareil) dans le projet en cours, sans le remplacer. Glissez le fichier ou choisissez-le, puis cochez projecteurs, groupes, fonctions et palettes. Ce dont une fonction a besoin (sous-fonctions, projecteurs, groupes, palettes) est coché automatiquement (« est nécessaire »). Les nouveaux projecteurs reçoivent des adresses DMX libres (si possible les anciennes), les noms en double le suffixe « (2) ». Avec « Réutiliser les projecteurs identiques », les scènes reprises pointent vers des projecteurs existants de même nom, type et mode, au lieu de les créer en double. Les types d’appareil personnels du fichier vont dans la bibliothèque. Ne sont pas repris : groupes de canaux, Layouts et positions dans la salle. ☰ › Annuler défait tout en une seule étape.

**Sauvegarde :** ☰ › Projets › « ⬇ Sauvegarde de l’appareil » télécharge tous les projets, le projet de démarrage, les définitions d’appareil personnelles et les réglages dans un seul fichier. Sur un nouveau Pi, les récupérer avec « ⬆ Restaurer une sauvegarde ». Les mots de passe et PIN n’y figurent pas – à redéfinir ensuite.

**Sauvegarde automatique (admin) :** ☰ › Projets › « Sauvegarde automatique » crée chaque jour (ou toutes les 12/6/1 heures) une sauvegarde dans l’appareil – seulement si quelque chose a changé ; les 10 dernières sont conservées. Là aussi : « sauvegarder maintenant » et restaurer une sauvegarde plus ancienne.

**Enregistrement automatique :** par défaut **« à chaque modification »** : quelques secondes après la dernière modification (au plus tard après 30 s en cas de modifications continues), un projet nommé est enregistré. En haut s’affiche alors **« ✓ enregistré »**, pendant l’enregistrement **« ⟳ enregistrement … »** (le point d’état pulse en bleu), avec des modifications en attente **« ● non enregistré – enregistrer »**. Chaque état automatique reste sous ☰ › Projets › Versions comme version marquée **« Autosave »** ; l’enregistrement manuel (💾 Enregistrer ou « non enregistré – enregistrer ») crée son propre état **« manuel »**. Les deux peuvent être ouverts – on revient ainsi toujours à son dernier état. Les 20 derniers états automatiques et les 20 derniers manuels sont conservés. Un projet sans nom n’est pas enregistré automatiquement ; un avis « Donner un nom … » s’affiche une fois. À modifier (admin) sous ⚙ Réglages › Projet : « à chaque modification », « toutes les N minutes » ou « désactivé ». S’il s’agit du projet de démarrage, le Pi redémarre après une coupure avec le dernier état enregistré.

## ⚙ Réglages

☰ › **⚙ Réglages …** regroupe tout ce que l’on modifie rarement dans des onglets (plein écran sur un téléphone). On peut aussi l’ouvrir directement par l’adresse, p. ex. `…/app/#einstellungen/zugang`.

- **📱 Cet appareil** (uniquement ce navigateur) : langue, 📝 afficher les notes, qualité de la vue de la salle (automatique, élevée, économe – économe ménage la batterie et les tablettes anciennes), ping à côté du point d’état, garder l’écran allumé (si le navigateur le permet, généralement seulement en https), taille du texte (normale/grande), vibrer au toucher (Android), 🔔 avertissements en notification.
- **📁 Projet** (à partir de technicien) : enregistrement automatique, fonction de démarrage, durée de fondu « Tout éteindre », mélange blanc/ambre et looks d’urgence. Les trois derniers se trouvent aussi sous Configuration › DMX & entrées – ce sont les mêmes réglages.
- **📶 Connexion & appareils :** QR code et lien pour tablettes, lien kiosque, liste des appareils connectés (à partir de technicien ; rôle, qui, depuis quand – seul l’admin voit l’adresse IP), état de cette connexion et « Reconnecter » ; sous « Pro », les délais de vérification de la connexion.
- **🔐 Accès :** qui est connecté (changer son mot de passe, se déconnecter) et l’aperçu **« Qui peut faire quoi ? »** – voir ci-dessous.
- **🛠 Système :** mise à jour, sauvegardes, journal, redémarrage, interface QLC+ classique.

## Rôles, PIN et accès invité

**Accès dans les réglages (admin) :** ⚙ Réglages › Accès affiche en haut un tableau **« Qui peut faire quoi ? »** : invité (regarder), opérateur (commander), technicien (configurer en plus), admin (tout) – pour chaque rôle, si un PIN ou un compte avec mot de passe est défini. En dessous : « **Autorisé sans connexion** » comme interrupteur (et ce qui est permis sans connexion), définir/modifier/supprimer les PIN, comptes avec mot de passe, **appareils connectés** (rôle, depuis quand ; « Se déconnecter » met fin immédiatement à la connexion de cet appareil), l’assistant IA et le journal admin.

- **Invité** (sans connexion) : regarder uniquement. Peut être désactivé.
- **Opérateur** : commander (tuiles, conduite, Master, Blackout).
- **Technicien** : en plus configurer, enregistrer.
- **Admin** : en plus DMX & entrées, ouvrir/remplacer des projets, utilisateurs et PIN.

Pour l’usage courant, il existe un **PIN par rôle** (p. ex. pour la tablette à l’autel) : en admin, **⚙ Réglages › Accès**. On peut aussi y désactiver
l’accès invité. On change son propre mot de passe sous ☰ → **Changer mon mot de passe …** (dès la première connexion, s’il vous plaît).

**Journal et redémarrage (admin) :** ⚙ Réglages › Système › « Journal » montre qui a modifié quoi et quand, ainsi que les connexions et les tentatives échouées. Si LightDeck Console tourne comme service ou dans un conteneur Docker, on peut aussi l’y redémarrer ; les navigateurs se reconnectent ensuite d’eux-mêmes.

**Sans mot de passe :** ⚙ Réglages › « Accès » › « Sans connexion, on peut … » : regarder uniquement (par défaut), commander, commander et configurer, ou tout. Avec « tout », personne n’a besoin de mot de passe – mais toute personne sur le Wi-Fi peut alors tout modifier ; à n’utiliser que sur un réseau protégé.

**Avertissements :** si LightDeck redémarre (p. ex. après une mise à jour) ou si un Universe avec projecteurs perd sa sortie (adaptateur USB-DMX débranché), une remarque s’affiche en haut et le mobile vibre. ⚙ Réglages › Cet appareil › « 🔔 Avertissements en notification » les affiche aussi comme notification du système tant que l’appli est ouverte (uniquement en https).

## Assistant IA (MCP)

Un programme d’IA comme **Claude Code** peut lire votre projet et vous conseiller pendant la préparation : quels groupes et
palettes existent, ce que montre une scène (couleurs et intensité par groupe), comment un chant est construit, ce qui est allumé
en ce moment. Il suit les règles de LightDeck (groupes plutôt que projecteurs isolés, réutiliser l’existant, chants = base + changements).
Avec le rôle **« préparer »**, elle crée aussi des éléments sur demande (voir ci-dessous).

**Configuration (Admin) :** **⚙ Réglages › Accès** › section **🤖 Assistant IA (MCP)** :
1. Activer **Autoriser l’accès IA** (par défaut désactivé – l’interface n’existe alors pas).
2. **🔑 Créer une clé**. La clé n’est affichée **qu’une seule fois** – copiez-la tout de suite. Ensuite, on ne peut qu’en créer une nouvelle.
3. Copier la **commande pour Claude Code** et l’exécuter dans le terminal de l’ordinateur où tourne Claude Code :
   `claude mcp add --transport http lightdeck http://<appareil>:9999/mcp --header "Authorization: Bearer <clé>"`.
   Si la commande contient `127.0.0.1` ou `localhost`, utilisez pour un autre ordinateur l’une des adresses affichées en dessous.
4. Demandez ensuite à Claude Code, p. ex. : « Regarde mon projet lumière et propose-moi une ambiance calme pour le chant “Grand Dieu”. »

**Sécurité :** à utiliser uniquement sur votre propre réseau (p. ex. à la maison). Traitez la clé comme un mot de passe, ne la
partagez pas et ne la collez pas dans des projets ou des discussions – elle n’est jamais enregistrée ni exportée avec le projet.
**Révoquer la clé** bloque immédiatement tous les programmes connectés ; désactiver masque l’interface. Chaque accès figure dans
⚙ Réglages › Système › « Journal ». Trop de clés erronées bloquent l’adresse pendant une minute. Le rôle « préparer » permet à
l’IA de créer (voir ci-dessous) – jamais accès, réseau, mises à jour, ouverture de projets ni patch des projecteurs.

**Le laisser préparer (rôle « préparer ») :** L’IA crée des scènes (valeurs par groupe), des chants (base + parties, exactement
comme Configuration › Chants), des motifs RVB et mouvements, des déroulés, des plans de culte (comme le planificateur), des groupes et
palettes. Les modifications s’appliquent tout de suite – avec ces garanties :
- Avant la **première modification** d’une session IA, LightDeck sauvegarde le projet (« 🤖 avant modification IA »).
- Tout ce qui est créé porte un **🤖** (listes et champs de sélection). **« ✓ accepter »** dans l’éditeur de scène ou de chant le retire ;
  il disparaît aussi quand une personne modifie la scène.
- Chaque modification de l’IA affiche un avis en haut. ⚙ Réglages › Accès › **Modifications par l’IA** liste chaque modification
  (la plus récente d’abord) avec **↺ annuler** ; **⟲ Annuler la session** recharge le projet depuis la sauvegarde (après confirmation –
  les modifications faites ensuite par des personnes sont aussi perdues). Annuler ne supprime jamais ce qu’une personne a accepté ou modifié.
- **L’existant reste protégé :** l’IA ne modifie, renomme, déplace ou supprime que ce qu’une IA a créé (🤖). Pour tes scènes et
  chants, elle crée une copie « … (KI) » et modifie celle-ci. L’interrupteur **« L’IA peut aussi modifier les scènes et chants
  existants (créés par des personnes) »** (désactivé par défaut) le permet directement – 20 éléments au plus par session. Elle ne
  supprime jamais l’existant. Une « confirmation » de l’IA elle-même ne compte pas.
- **↺ annuler** ne rétablit rien de ce qui a été modifié ensuite (par toi ou une modification IA ultérieure) – le journal indique
  alors « Modifié ensuite – non rétabli ». Si la sauvegarde d’une session a été supprimée entre-temps, seule l’annulation une à une reste possible.

**Visualiser :** l’IA peut regarder la lumière sans rien allumer : une **image de la salle vue d’en haut** (dessinée par LightDeck
lui-même, pour la sortie actuelle ou une scène ou partie de chant), une **description en mots** (devant/derrière, gauche/droite, par
groupe) et – si LightDeck est ouvert dans un navigateur – une **image 3D** comme la vue Salle (l’appareil la dessine de façon invisible,
l’affichage ne change pas ; un PC répond avant téléphone et tablette). Avec l’interrupteur **« L’IA peut allumer la lumière pour
visualiser »** (désactivé par défaut), elle peut montrer brièvement une scène sur les **vrais projecteurs** : tous les appareils affichent
en haut « 🤖 L’IA montre : … » avec **■ Stop** ; cela s’arrête seul après 5 minutes au plus, et jamais pendant le déroulement d’un culte ou un chant.

## De la lumière en 5 minutes : assistant et packs d’ambiances

### 🪄 Assistant de configuration « De la lumière en 5 minutes »

Pour les nouveaux projets : **☰ › Projets › 🪄 Nouveau projet avec l’assistant …**, **☰ › Premiers pas** ou le bouton d’un projet vide
(Jouer, Configurer › Appareils). Six étapes, la barre du haut indique où vous en êtes ; **◀ Retour** est toujours possible.

1. **Salle :** choisissez une salle proche de la vôtre (choix rapide ou **Choisir la salle …** avec des curseurs pour les dimensions) – ou
   sans salle.
2. **Projecteurs :** recherche par fabricant ou modèle (onglet **DMX** ou **🏠 Maison connectée**), nombre, mode et **Où sont-ils
   accrochés ?** (à l’avant, au fond/au-dessus de la scène, aux murs, au sol). **📷 Photo de la plaque signalétique** affiche la photo à
   côté de la recherche pour recopier fabricant et modèle – la photo reste sur l’appareil. **🤷 Je ne sais pas** propose PAR RGB, PAR RGBW,
   gradateur et lyre, avec le mode à régler sur le projecteur.
3. **Connexion :** adaptateur USB-DMX (un adaptateur branché est déjà choisi), Art-Net, sACN, maison connectée (**Appairer Hue …** ouvre la
   page Maison connectée, **🪄 Retour à l’assistant** en bas à droite y ramène) ou « Configurer plus tard ».
4. **Adresses :** à la suite et sans chevauchement, en liste avec l’adresse à régler sur chaque projecteur (**🖨 imprimer**).
5. **Groupes & ambiances :** groupes par type et place, plus un pack d’ambiances (voir ci-dessous) avec aperçu. Pour jouer, il y a la
   disposition « Automatique ». **✓ Appliquer** crée tout – rien ne change avant. Si le projet n’est pas vide, il est remplacé après
   confirmation (administrateurs seulement).
6. **Test :** **💡** fait clignoter un projecteur – si c’est le bon, **✓**, sinon **✗** (vérifiez alors adresse et mode).
   **🔎 Faire clignoter tous l’un après l’autre** et **✓ Prêt pour l’événement ?** vérifient le reste. Ensuite le projet n’est **pas encore
   enregistré** : **💾 Enregistrer** avec un nom – ou **↶ Abandonner**, le projet est alors de nouveau vide.

### ✨ Packs d’ambiances par occasion

**Configurer › Scènes › ✨ Pack d’ambiances …** (aussi sur les pages vides et dans l’assistant). Choisissez l’occasion – **office religieux,
concert, théâtre, conférence, fête, mariage** – et une palette. Un geste crée pour les projecteurs et groupes **existants** :

- des **scènes** (p. ex. lumière de base, prédication, prière, louange, bénédiction) selon la place du projecteur : **face** (devant la
  scène, blanc chaud pour les visages), **contre-jour** (au-dessus/sur la scène, en couleur), **mur** (projecteurs muraux). Les projecteurs
  sans mélange de couleurs (gradateur, halogène, température de couleur) reçoivent du blanc ou restent éteints pour les couleurs, l’UV
  seulement dans « Lumière noire », les lyres visent le centre de la scène.
- une **conduite** avec notes (p. ex. de « Prélude / entrée » à « Postlude / sortie », attend « Suivant »), pour concert et fête un
  **changement de couleur** en boucle, pour le théâtre un **orage**.
- des **effets** : séquences (chenillard, vague, arc-en-ciel), un motif RGB sur un groupe de projecteurs couleur et des mouvements pour les
  lyres.

Vous voyez tout d’abord avec noms et pastilles de couleur et pouvez décocher des éléments. **↶ Annuler** (tout de suite ou plus tard via
« Dernier créé … ↶ Annuler ») supprime exactement les éléments créés.

## Avant l’événement : vérification, trouver un projecteur, termes

### ✓ Prêt pour l’événement ? (bilan de santé)

Un bouton vérifie tout ce qui peut mal tourner avant un office ou un concert : **🧰 Outils › ✓ Prêt pour l’événement ?**,
**☰ › Aide** ou tout en haut de **Configuration › ⌂ Vue d’ensemble** (qui indique aussi la dernière vérification).

- **Vérifié :** connexion à la console (temps de réponse, coupures), chaque univers utilisé a-t-il une sortie, non en pause ni en noir,
  y a-t-il un vrai adaptateur DMX ou une sortie réseau, blackout et master, adresses (chevauchements, canaux au-delà de 512), projecteurs
  sans type d’appareil, le projet a-t-il un nom et est-il enregistré, enregistrement automatique, âge de la dernière sauvegarde
  (admin), Smart Home et certificat HTTPS (si configurés), entrée audio (si « lumière sur musique » est actif), batterie et « Garder
  l’écran allumé » de cet appareil, et concordance des horloges de la console et de l’appareil.
- **Résultat :** « Tout est prêt ✓ » ou une liste par **erreur**, **avertissement** et **information** avec une courte explication.
  **Corriger ↗** mène directement au bon endroit (p. ex. Configuration › DMX & entrées ou le projecteur dans la liste) – réservé aux
  techniciens et admins ; les autres voient le résultat et préviennent. « ✓ … vérifications OK » liste ce qui va bien.
- **💡 Test des lumières :** tous les projecteurs clignotent brièvement l’un après l’autre, le nom en grand – pour voir s’ils
  s’allument tous.
- L’espace libre sur la console n’est pas (encore) vérifié.

### 🔎 Trouver un projecteur

**Configuration › Appareils › 🔎 Trouver un projecteur** ou **Salle › 🔎 Trouver un projecteur …** – deux façons :

- **Quel projecteur est-ce ?** Tous clignotent l’un après l’autre, le nom s’affiche en grand. Quand celui que vous cherchez clignote au
  plafond, touchez **✓ Celui-ci !** – il est marqué dans la liste des appareils (ou sélectionné dans la salle). ◀ ▶ pour parcourir,
  ⏸ pour mettre en pause.
- **Où est-il accroché ?** Un projecteur clignote ; touchez son emplacement sur le **plan**. La position est enregistrée et le suivant
  clignote. **Passer**, **◀** retour et **↶ Annuler** à tout moment ; deux doigts déplacent et zooment le plan. La salle se construit
  au passage. Avec « seulement les projecteurs sans place dans la salle », seuls ceux pas encore placés apparaissent.
- Les projecteurs en réserve ne clignotent pas. La hauteur reste inchangée – à régler ensuite dans la salle.

### 📖 Termes et explications

Les termes techniques comme **univers**, **adresse DMX**, **mode**, **canal**, **type d’appareil**, **scène**, **conduite (chaser)**,
**séquence**, **collection**, **motif RGB**, **mouvement (EFX)**, **show**, **forçage**, **blackout**, **priorité (HTP/LTP)**,
**fondu enchaîné**, **palette**, **groupe**, **groupe de canaux**, **layout**, **Art-Net**, **sACN** et **retour** sont expliqués
simplement :

- **Aide › 📖 Termes** affiche toute la liste (avec recherche) ; la recherche **Ctrl+K** trouve aussi les termes.
- De petits **ⓘ** figurent à côté des termes dans les en-têtes de colonnes et les titres (p. ex. Configuration › Appareils : univers,
  adresse, canaux) et dans la ligne du haut à côté de la page (Scènes → « scène » …). Touchez pour l’explication ; « 📖 Tous les
  termes » ouvre la liste.
- **⚙ Réglages › Cet appareil › Afficher les explications** active ou désactive les ⓘ. Par défaut c’est **activé** – LightDeck
  s’adresse à des personnes sans connaissances en éclairage ; qui connaît les mots le désactive une fois. Pas de ⓘ en mode kiosque.

## Le jour J : mode opérateur, répétition, antisèche, télécommande orateur

### 🙋 Mode opérateur « l’essentiel »

Pour les bénévoles qui doivent seulement piloter : **⚙ Réglages › Projet › 🙋 Mode opérateur** (à partir de technicien). Activez **Mode
opérateur activé** et cochez ce qui doit apparaître – ambiances (scènes), conduites et effets.

- Toute personne connectée avec le **PIN opérateur** ou un compte opérateur (ou autorisée à « piloter » sans connexion) ne voit alors
  que de **grandes tuiles** des éléments autorisés, pour chaque conduite autorisée **Maintenant / Ensuite** avec **◀ Retour** et
  **Suivant ▶**, en bas **Blackout**, **■ Tout éteindre** (maintenir) et **🆘 Urgence**, en haut la connexion et le résultat de
  **✓ Prêt ?**. Aucune configuration n’y est possible.
- La console elle-même n’autorise alors aux opérateurs que les éléments autorisés (plus Blackout, Tout éteindre, looks d’urgence) –
  rien d’autre, même via d’autres programmes. L’interface QLC+ classique est alors bloquée pour les opérateurs.
- Un appareil peut être fixé sur cette vue : **⚙ › Cet appareil › 🙋 Mode opérateur sur cet appareil** (p. ex. la tablette près de
  l’autel). **✕ Quitter le mode opérateur** nécessite les droits technicien ou admin.

### 🎭 Répétition et 🗒 antisèche

- **Conduite › 🎭 Répétition :** parcourir la conduite à l’avance en aveugle. **Démarrer ▶ / Suivant ▶ / ◀ / ■** n’agissent que sur cet
  appareil, la lumière dans la salle **ne change pas**. La vue de la salle et le petit aperçu sous « Maintenant » montrent l’étape, les
  notes sont en grand, en haut s’affiche « Aveugle – Répétition : étape … ». Un nouvel appui sur **🎭 Répétition** (ou une autre zone)
  termine la répétition.
- **Conduite › 🗒 Antisèche** (ou **☰ › 🖨 Imprimer › 🗒 Antisèche**) : « quoi appuyer et quand » à imprimer – par étape le numéro, le
  repère (note, chant avec ses parties), ce qu’il faut appuyer (**Démarrer ▶**, **Suivant ▶** ou « se lance seul ») et les temps.
  Portrait ou paysage, **grande police** pour la pénombre à la régie.

### 📣 Télécommande orateur

Un lien dédié avec PIN pour l’orateur, le pasteur ou l’animation : uniquement **Suivant** et **Retour** dans **une** conduite.
Configuration (à partir de technicien) : **Conduite › ⋯ › 📣 Télécommande orateur** ou **⚙ › Connexion et appareils**. Choisissez le
nom, la conduite, le PIN (vide = aléatoire, 4 chiffres ; ou 4 à 6 chiffres) et la **Validité** (p. ex. 12 heures), puis **＋ Créer**.

- Ensuite **QR code, lien et PIN** s’affichent – **seulement maintenant**. Scannez avec le téléphone (même Wi‑Fi que la console),
  saisissez le PIN. La page affiche en grand **Maintenant** et **Ensuite** avec les notes, **◀ Retour** et **Suivant ▶** et l’état de la
  connexion. L’écran reste allumé (désactivable), les télécommandes de présentation (Page ↑/↓) fonctionnent aussi. Fonctionne en HTTP et
  HTTPS.
- Le lien ne peut **rien d’autre** – aucune autre conduite, aucune scène, aucune configuration. Les PIN erronés sont freinés (blocage
  après 5 essais en une minute, après 100 PIN erronés définitivement – alors **⟳ Régénérer**), tout figure dans le journal admin.
- **⟳ Régénérer** crée un nouveau lien et un nouveau PIN – l’ancien lien et les téléphones connectés cessent aussitôt de fonctionner.
  **Supprimer** met fin à la télécommande. Après la durée de validité, le lien ne fonctionne plus.

## Partager et retracer : modèles, historique, état antérieur

### 📤 Transmettre le projet comme modèle

**📁 Projets › 📤 Exporter comme modèle** (à partir de technicien) : saisir un titre, une description et – si souhaité – la paroisse ou
l’auteur. La vue de la salle est jointe comme aperçu (désactivable).

- **⬇ Télécharger le modèle** enregistre un fichier **.ldctemplate**. Il contient scènes, séquences, effets, palettes, groupes, chants,
  dispositions, plans, la salle et les types d’appareils utilisés (tes propres types avec leur définition).
- **Non** inclus : tout ce qui n’appartient qu’à cette console – sorties et connexions, Smart Home, télécommandes orateur,
  autorisations opérateur, accès, codes PIN et clés, sauvegardes, versions, HTTPS – ni scripts ni audio/vidéo.
- **🔗 Partager par lien (code QR) :** un autre appareil du même réseau scanne le code et télécharge le modèle. Le lien est valable
  30 minutes, **Désactiver le lien** le coupe immédiatement.

### 📥 Utiliser un modèle

**📁 Projets › 📥 Utiliser un modèle** : choisir ou glisser le fichier. Tu vois le titre, la description, l’aperçu et les types
d’appareils, puis tu choisis **Reprendre dans le projet en cours** ou **Commencer un nouveau projet** (admin uniquement).

- **Attribuer les projecteurs :** pour chaque projecteur du modèle, choisis **un des tiens**, **＋ créer** (type du modèle, prochaine
  adresse libre) ou **✕ omettre**. LightDeck propose d’abord le même type (✓), sinon un projecteur semblable (≈) – en dessous figure ce
  qui se passe, p. ex. « la couleur est convertie · manque : Pan, Tilt ».
- Pour un **autre type**, les scènes sont converties selon la fonction des canaux (rouge → rouge, gradateur → gradateur, pan → pan) ;
  s’il manque un système de couleur, la couleur est convertie (RVB, CMJ, blanc, roue de couleurs). Les projecteurs omis disparaissent
  des scènes et des groupes.
- Un **résumé** précède la reprise. Ensuite, **↶ Annuler la reprise** annule tout en une étape.

### 🕘 Historique : qui a modifié quoi et quand

**☰ › 🕘 Historique** ou **📁 Projets › 🕘 Historique** (à partir de technicien) affiche les modifications du projet ouvert – depuis tous
les appareils : p. ex. « Scène « Advent » modifiée », « 3 projecteurs dupliqués », « Chant « Douce nuit » créé », avec l’heure, le compte,
le rôle et l’appareil (iPad, téléphone Android, PC Windows … ; modifications de l’IA sous « KI »).

- Filtrer par **domaine**, **appareil** et **période**, plus la recherche. Plusieurs modifications identiques rapprochées (déplacer un
  fader) forment une seule entrée « ×3 ».
- L’utilisation (démarrer, faders, pas suivant) n’y figure pas. Seuls domaine, action et nom sont enregistrés – jamais de codes PIN, mots
  de passe ou clés. La console conserve au plus 3 000 entrées et 180 jours.

### ↶ Revenir à l’état du …

En bas de l’historique figurent les états enregistrés du projet (manuels et automatiques). **Différences** montre ce qui revient,
disparaît ou change lors de la restauration (fonctions, projecteurs, chants). **↶ Revenir à cet état** (admin uniquement, avec
confirmation) enregistre d’abord l’état actuel comme version – la restauration elle-même peut donc être annulée.

## Questions fréquentes

### Le projecteur ne s’allume pas alors que la scène est active

Dans la section **Live**, touchez le projecteur : on y voit ce qui agit sur lui. Raisons fréquentes : **Blackout** activé, **Master** en bas, une couleur de groupe
à 0 % est prioritaire (◐ › Libérer), le projecteur a un **canal Dimmer** que la scène ne règle pas (utilisez le fader « Luminosité (Dimmer) » ou
montez le Dimmer dans la scène), ou la **sortie** manque (⚠ en haut dans l’en-tête, Configuration › DMX & entrées).

### Un projecteur fait autre chose que dans la vue de la salle

Le plus souvent, l’**adresse DMX** ou le **mode** ne correspond pas au réglage sur le projecteur. Configuration › Appareils : 💡 fait clignoter le projecteur,
le plan DMX montre comment régler l’adresse sur le projecteur.

### J’ai créé un projecteur en « Generic » et je connais maintenant le modèle

Configuration › Appareils › **⇄** dans la ligne – les scènes sont converties, voir « Remplacer l’appareil ».

### Quelque chose a été modifié par erreur

☰ › **Annuler** (pour scènes, appareils, groupes …), dans l’éditeur de Layout ↶. États plus anciens : ☰ › Projets (versions) ou la sauvegarde automatique.

### Le plein écran ne fonctionne pas sur iPad/iPhone

Apple n’autorise pas le plein écran pour les pages web. À la place : bouton Partager ⬆︎ › **« Sur l’écran d’accueil »** – LightDeck démarre alors via la nouvelle icône
comme une appli sans barre d’adresse (le bouton ⛶ l’explique aussi). Sur Android et sur PC, ⛶ fonctionne directement.

### Le microphone ne fonctionne pas

Voir « Voix et dictée » : nécessite https et en général Internet. La dictée du clavier du mobile fonctionne toujours.

### La conduite n’avance plus

« ⏸ En pause » est-il affiché en haut ? Alors touchez ▶ (Reprendre) ou « Suivant ». Les étapes « jusqu’à Suivant » attendent « Suivant », seules les étapes avec
durée de maintien avancent d’elles-mêmes (compte à rebours).

### Une valeur de l’interface QLC+ classique reste bloquée

Live › Forcé › libérer « Table de mixage de l’interface QLC+ (Simple Desk) », ou « Tout libérer ».

## Connexion

Le **point d’état** en haut à gauche : **vert** = tout va bien · **jaune** = lent ou instable (temps de réponse élevé, coupure à
l’instant, ou l’appareil lui-même rame) · **rouge** = pas de connexion · **bleu pulsant** = chargement ou enregistrement. **Le toucher**
ouvre un panneau : temps de réponse (ms), réactivité de l’app, « connecté depuis », dernière coupure et sa raison, compteurs et
**⟳ Reconnecter**. On y active par appareil **« Afficher le ping à côté du point »** (p. ex. « 42 ms » à côté).

Sans connexion, le point clignote en rouge pendant que LightDeck se reconnecte, et à côté s'affiche p. ex. « Connexion perdue – reconnexion … · état d'il y a 40 s ».

- Sans connexion, les tuiles, faders et boutons sont **gris et verrouillés** – vous voyez le dernier état connu ; l'éclairage a pu changer depuis.
  Les commandes ne sont **pas** conservées pour être envoyées plus tard (une commande d'éclairage en retard serait plus dangereuse qu'aucune).
- LightDeck se reconnecte tout seul – immédiatement quand le téléphone est déverrouillé, que l'onglet revient au premier plan ou que le Wi-Fi revient,
  sinon à intervalles croissants (jusqu'à 10 s). Ensuite tout est rechargé et « Reconnecté » s'affiche brièvement.
- Si cela dure plus longtemps, un panneau avec **« Reconnecter »** et **« Recharger la page »** apparaît. Derrière une page de connexion (p. ex. Authelia),
  « Recharger la page » aide généralement après une longue pause.
- Si LightDeck a été redémarré entre-temps, un avis s'affiche ; si votre connexion a expiré, la fenêtre de connexion s'ouvre.
- Une connexion morte (téléphone sans réseau) est détectée au bout d'environ 10 secondes.

## En cas de problème

- Sur le Pi (par ssh) : `lightdeck status`, `lightdeck protokoll`, `lightdeck neustart` – toutes les commandes : `lightdeck hilfe`
  (voir le [guide Raspberry Pi](RASPBERRY-PI.md), section 5)
- Port occupé ? Un autre QLC+ tourne-t-il encore (`pgrep -a qlcplus`) ?
- Connexion bloquée après plusieurs tentatives échouées : attendre un peu (le blocage s’allonge jusqu’à 15 minutes).

## Régler la sortie vers les projecteurs

Configuration → **DMX & entrées** : choisir une sortie par Universe, p. ex. l’adaptateur USB-DMX ou Art-Net. Seuls les admins peuvent le faire.

## Reprendre un show du simulateur DMX

Dans le simulateur DMX, « Enregistrer le show » (fichier `dmx-show.json`). Dans LightDeck Console, en admin : ☰ → **Projets …** → **Importer un show depuis le simulateur DMX …**.
Projecteurs, scènes, chenillards, salle et Layouts sont repris. Les types de projecteurs personnels du simulateur sont créés comme définitions d’appareil.

## L’interface QLC+ connue

Elle reste accessible sur `http://<IP-du-Pi>:9999/` (☰ → Interface QLC+ classique). En haut de sa barre, le bouton **« LightDeck Console »** ramène à l’appli. Le navigateur y demande un nom d’utilisateur et un mot de passe.

## Installer sur le Raspberry Pi (64 bits) ou un PC Linux

Pas à pas, avec carte mémoire, écran tactile et VNC : **[Guide Raspberry Pi](RASPBERRY-PI.md)**.
Pour une démonstration sur un serveur avec Docker/Portainer : **[Guide serveur](SERVER.md)**.

**Mise à jour :** ⚙ Réglages › Système › Mise à jour indique s’il existe une nouvelle version (point rouge sur le menu). Sur le Raspberry Pi et le serveur,
un toucher sur « Mettre à jour maintenant » suffit ; sous Windows, le nouvel installateur est proposé là.

En bref : installer Raspberry Pi OS (64-bit), puis sur le Pi :

```sh
curl -fsSL https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/lightdeck-installieren.sh | bash
```

Cela télécharge les paquets prêts à l’emploi (rien n’est compilé), configure le service et affiche le premier mot de passe.
Mise à jour ultérieure avec `lightdeck update` (toutes les commandes : `lightdeck hilfe`). Un QLC+ 5 existant est remplacé, QLC+ 4 reste intact.

## Installer sous Windows (64 bits)

1. Télécharger l’installateur : **[LightDeck-Console-Windows.exe](https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/LightDeck-Console-Windows.exe)** (toujours la dernière version testée, sans connexion).
2. Lancer l’installateur. Il n’a pas besoin de droits d’administrateur et s’installe dans `%LOCALAPPDATA%\Programs\LightDeck Console`.
   Windows SmartScreen peut avertir, car l’installateur n’est pas signé : « Informations complémentaires » → « Exécuter quand même ».
3. Démarrer via le menu Démarrer :
   - **LightDeck Console** : tourne en arrière-plan (sans fenêtre) et ouvre le navigateur.
   - **LightDeck Console avec fenêtre QLC+** : en plus, l’interface QLC+ connue.
   - **Arrêter LightDeck Console**.
   Au choix, l’installateur le lance aussi à la connexion (case « Démarrer automatiquement à la connexion »).
4. Au premier démarrage, le pare-feu Windows demande : **Autoriser l’accès** (réseau privé), sinon les mobiles et tablettes n’atteignent pas le PC.
5. Il n’y a d’abord pas de mot de passe, tout le monde peut tout faire (protéger : voir « Rôles, PIN et accès invité »). Les projets et réglages se trouvent dans `%USERPROFILE%\.qlcplus`
   et sont conservés à la désinstallation.
6. Les adaptateurs USB-DMX (p. ex. Enttec, Eurolite USB-DMX512 Pro) nécessitent généralement sous Windows le pilote FTDI du fabricant.
