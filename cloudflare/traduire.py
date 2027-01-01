"""Fabrique le site dans les six autres langues, à partir des pages françaises.

    python cloudflare/traduire.py            # écrit public/en/, public/de/…
    python cloudflare/traduire.py --check    # dit, sans rien écrire, si c'est à jour
    python cloudflare/traduire.py --images   # range aussi les captures de l'app

Les pages françaises de `public/` sont la référence : on ne modifie qu'elles et
`textes.py`, jamais les dossiers de langue. Le script s'arrête si une phrase n'a
pas de traduction, ou si une traduction ne sert plus : sans cela, un bout de
français resterait au milieu d'une page allemande sans que rien ne le dise.

`--images` lit les captures de `frontend/scripts/captures_store.mjs site`.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path
from zlib import crc32

from textes import LANGUES, TEXTES

ICI = Path(__file__).resolve().parent
PUBLIC = ICI / "public"
CAPTURES = ICI.parent / "docs" / "appstore" / "site"
SITE = "https://lacet.lacet.workers.dev"
PAGES = ("index.html", "confidentialite.html", "conditions.html", "404.html")
NOMS = {
    "fr": "Français",
    "en": "English",
    "de": "Deutsch",
    "es": "Español",
    "it": "Italiano",
    "pt": "Português",
    "nl": "Nederlands",
}
CHOIX = {"fr": "Langue", "en": "Language", "de": "Sprache", "es": "Idioma", "it": "Lingua", "pt": "Idioma", "nl": "Taal"}
REGIONS = {"en": "en_GB", "de": "de_DE", "es": "es_ES", "it": "it_IT", "pt": "pt_PT", "nl": "nl_NL"}
# Un clic ailleurs ou Échap referme le choix de langue, sur les quatre pages.
FERME = (
    "<script>{const d=document.currentScript.parentElement;"
    "addEventListener('click',e=>{if(!d.contains(e.target))d.open=false});"
    "d.addEventListener('keydown',e=>{if(e.key==='Escape'&&d.open){e.preventDefault();d.open=false;d.firstElementChild.focus()}})}</script>"
)

# Sur ordinateur, « Essayer la bêta » ouvre ce panneau : le lien d'Apple ne sert que sur un
# iPhone, et sa page n'aide pas à l'y emmener. Ailleurs, ou sans script, le lien s'ouvre.
# `images/beta.svg` est ce même lien, dessiné : à refaire avec lui.
BETA = "https://testflight.apple.com/join/nGkmMB8a"
PANNEAU = {
    "fr": ("La suite sur ton iPhone", "Vise ce code avec l'appareil photo.", "Fermer"),
    "en": ("Continue on your iPhone", "Point the camera at this code.", "Close"),
    "de": ("Weiter auf deinem iPhone", "Richte die Kamera auf diesen Code.", "Schließen"),
    "es": ("Sigue en tu iPhone", "Apunta a este código con la cámara.", "Cerrar"),
    "it": ("Continua sul tuo iPhone", "Inquadra il codice con la fotocamera.", "Chiudi"),
    "pt": ("Continua no teu iPhone", "Aponta a câmara para este código.", "Fechar"),
    "nl": ("Verder op je iPhone", "Richt de camera op deze code.", "Sluiten"),
}
OUVRE = (
    "<script>{const b=document.getElementById('beta');"
    "if(b.showPopover&&matchMedia('(hover:hover) and (pointer:fine)').matches)addEventListener('click',e=>{"
    f"if(e.target.closest('.btn[href=\"{BETA}\"]')&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey){{e.preventDefault();b.togglePopover(true)}}}})}}</script>"
)

# Nom sur le site → nom de la capture, et sa largeur.
IMAGES = {"sortie": ("course", 1170), "accueil": ("accueil", 960), "boucles": ("boucles", 960), "detail": ("detail", 960)}

# Ce qui se lit pareil dans toutes les langues : noms propres, unités, balises.
COMMUNS = re.compile(
    r"Lacet[.+]?|GPX|SMS|8 × 1 min|km|[ABC]|[\d\s%€.,©·]+|Cloudflare|GitHub|Overpass|IGN|AWS Terrain Tiles|OpenFreeMap|Mapterhorn|MET Norway"
    r"|Photon|Nominatim(?: \(OpenStreetMap\))?|Annuaire des entreprises|contact\.lacetapp@gmail\.com|Instagram|TikTok|website|summary_large_image"
)


def adresse(langue: str, page: str) -> str:
    """`/`, `/en/`, `/en/conditions.html`…"""
    dossier = "/" if langue == "fr" else f"/{langue}/"
    return dossier + ("" if page in ("index.html", "404.html") else page)


def commun(html: str, langue: str, page: str) -> str:
    """Le choix de langue, le panneau de la bêta et les liens pour les moteurs, les mêmes sur toutes les pages."""
    liens = "".join(
        f'<a href="{adresse(l, page)}" lang="{l}" hreflang="{l}"{" aria-current=\"true\"" if l == langue else ""}>{nom}</a>'
        for l, nom in NOMS.items()
    )
    bloc = (
        f'<details class="langs"><summary aria-label="{CHOIX[langue]} : {NOMS[langue]}"><svg viewBox="0 0 24 24" aria-hidden="true">'
        '<path d="M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM3.5 12h17M12 3.5c5 5 5 12 0 17M12 3.5c-5 5-5 12 0 17"/></svg>'
        f"<b>{langue.upper()}</b><span>{NOMS[langue]}</span></summary><div>{liens}</div>{FERME}</details>"
    )
    html = re.sub(r'(?:<details class="langs">.*?</details>)?</nav>', lambda _: bloc + "</nav>", html, count=1, flags=re.S)
    titre, consigne, fermer = PANNEAU[langue]
    panneau = (
        '<div id="beta" class="beta" popover role="dialog" aria-labelledby="t-beta">'
        f'<button autofocus popovertarget="beta" popovertargetaction="hide" aria-label="{fermer}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></button>'
        '<img src="/images/beta.svg" width="231" height="231" loading="lazy" alt="">'
        f'<h2 id="t-beta">{titre}</h2><p>{consigne}</p><a href="{BETA}">{BETA.removeprefix("https://")}</a></div>{OUVRE}\n'
    )
    html = re.sub(r'(?:<div id="beta".*?</script>\n)?</body>', lambda _: panneau + "</body>", html, count=1, flags=re.S)
    html = re.sub(r'<link rel="alternate"[^>]*>\n', "", html)
    if page != "404.html":
        # `x-default` : la page des langues que le site ne parle pas, comme `worker.js`.
        autres = "".join(f'<link rel="alternate" hreflang="{l}" href="{SITE}{adresse(l, page)}">\n' for l in NOMS)
        autres += f'<link rel="alternate" hreflang="x-default" href="{SITE}{adresse("en", page)}">\n'
        html = re.sub(r'(<link rel="canonical"[^>]*>\n)', lambda m: m[1] + autres, html)
    return html


def traduire(html: str, langue: str, page: str, servis: set[str]) -> str:
    rang = LANGUES.index(langue)
    html = re.sub(r"<!--.*?-->\n?", "", html, flags=re.S)
    # L'espace insécable du français ne se voit pas dans l'éditeur : les clés l'ignorent.
    html = html.replace("\u00a0", " ").replace("\u202f", " ")
    script = html.find("<script>")
    corps, reste = (html[:script], html[script:]) if script >= 0 else (html, "")

    # Les plus longues d'abord : une phrase entière passe avant le mot qu'elle contient.
    cles = "|".join(re.escape(c) for c in sorted(TEXTES, key=len, reverse=True))
    vide = re.compile(rf'(?<=[>"])(?:{cles})(?=[<"])')

    oublis = []
    for morceau in re.findall(r'>([^<]+)<|(?:alt|aria-label|content|data-photo)="([^"]+)"', vide.sub("", corps)):
        texte = (morceau[0] or morceau[1]).strip()
        if texte and not COMMUNS.fullmatch(texte) and not re.match(r"width=|#|https?:|dark$|noindex$|fr_FR$|/", texte):
            oublis.append(texte)
    if oublis:
        sys.exit(f"{page} : pas de traduction pour\n  " + "\n  ".join(dict.fromkeys(oublis)))

    def mot(m: re.Match) -> str:
        servis.add(m[0])
        return TEXTES[m[0]][rang]

    corps = vide.sub(mot, corps)
    html = corps + reste

    html = html.replace('<html lang="fr">', f'<html lang="{langue}">').replace("fr_FR", REGIONS[langue])
    html = re.sub(r'href="/(?=["#]|[a-z0-9]+\.html)', f'href="/{langue}/', html)
    html = re.sub(rf'((?:canonical" href|og:url" content)="{SITE})/', rf"\1/{langue}/", html)
    html = re.sub(rf"/images/({'|'.join(IMAGES)})\.webp|/images/partage\.jpg", lambda m: f"/{langue}{m[0]}", html)
    return html.replace("</head>", "<!-- Page fabriquée par `cloudflare/traduire.py` : modifier la page française ou `textes.py`. -->\n</head>", 1)


def dater(html: str) -> str:
    """Suit chaque photo de l'empreinte de son contenu (`?v=…`) : refaite, elle change d'adresse.

    Sans cela, un téléphone qui a déjà ouvert le site ressort l'ancienne de sa mémoire
    pendant un jour (`_headers`) : le tracé bleu autour d'une photo encore verte, le 25
    décembre 2026.
    """
    photo = r"((?:/[a-z]{2})?/images/[\w-]+\.(?:webp|jpg|svg))(?:\?v=\w+)?"
    return re.sub(photo, lambda m: f"{m[1]}?v={crc32((PUBLIC / m[1][1:]).read_bytes()):08x}", html)


def plan() -> str:
    """Le plan du site, une adresse par page et par langue."""
    lignes = [f"  <url><loc>{SITE}{adresse(l, p)}</loc></url>" for p in PAGES[:3] for l in NOMS]
    tete = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    return tete + "\n".join(lignes) + "\n</urlset>\n"


def images() -> None:
    from PIL import Image

    for langue in NOMS:
        dossier = PUBLIC / ("" if langue == "fr" else langue) / "images"
        dossier.mkdir(parents=True, exist_ok=True)
        for nom, (capture, largeur) in IMAGES.items():
            image = Image.open(CAPTURES / f"{langue}-{capture}.png").convert("RGB")
            hauteur = round(image.height * largeur / image.width)
            image.resize((largeur, hauteur), Image.LANCZOS).save(dossier / f"{nom}.webp", quality=84, method=6)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    if "--images" in sys.argv:  # Avant les pages, qui portent l'empreinte des photos.
        images()
    sorties: dict[Path, str] = {PUBLIC / "sitemap.xml": plan()}
    servis: set[str] = set()
    for page in PAGES:
        francais = commun((PUBLIC / page).read_text(encoding="utf-8"), "fr", page)
        sorties[PUBLIC / page] = francais
        # Le choix de langue et le panneau sont remis après : ils ne sont pas à traduire.
        nu = re.sub(r'<details class="langs">.*?</details>|<div id="beta".*?</script>\n', "", francais, flags=re.S)
        for langue in LANGUES:
            sorties[PUBLIC / langue / page] = commun(traduire(nu, langue, page, servis), langue, page)
    if perdus := set(TEXTES) - servis:
        sys.exit("Traductions qui ne servent plus :\n  " + "\n  ".join(sorted(perdus)))
    sorties = {f: dater(t) for f, t in sorties.items()}

    if "--check" in sys.argv:
        vieux = [str(f.relative_to(ICI)) for f, t in sorties.items() if not f.exists() or f.read_text(encoding="utf-8") != t]
        if vieux:
            sys.exit("À refaire avec `python cloudflare/traduire.py` : " + ", ".join(vieux))
        print("Les sept langues sont à jour.")
        return
    for fichier, texte in sorties.items():
        fichier.parent.mkdir(parents=True, exist_ok=True)
        fichier.write_text(texte, encoding="utf-8", newline="\n")
    print(f"{len(sorties)} fichiers écrits, {len(LANGUES) + 1} langues.")


if __name__ == "__main__":
    main()
