"""
Espace parent : un parent ne voit QUE ses propres enfants, en lecture seule.
Le lien se fait par  Parent.utilisateur  (le compte de connexion du parent) ;
un enfant n'est accessible que s'il est relié à ce parent (table RelationParentEleve).
"""
import re

import cloudinary.utils

from datetime import timedelta

from django.db import transaction
from django.db.models import Sum
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from academique.emploi_models import CreneauEmploi
from academique.models import AnneeScolaire, Bulletin, Note
from academique.pdf import generer_pdf_bulletin
from accounts.models import Utilisateur
from accounts.views import generer_mot_de_passe
from eleves.models import Eleve, Inscription, Parent
from finance.models import FraisScolarite, Paiement, RemiseEleve
from finance.pdf import generer_recu_pdf
from vie_scolaire.models import PresenceEleve
from tenants.permissions import IsDirecteurOuSecretaire, IsParent, IsSubscriptionActive

PERMISSIONS_PARENT = [IsSubscriptionActive, IsParent]


def _enfants(user):
    """Les élèves reliés au compte de ce parent, dans son école, et seulement eux."""
    return Eleve.objects.filter(ecole=user.ecole, parents__utilisateur=user).distinct()


def _enfant_ou_404(user, pk):
    return get_object_or_404(_enfants(user), pk=pk)


def _classe_de(enfant, annee):
    """Classe de l'enfant pour l'année donnée (via Inscription), ou None."""
    if not annee:
        return None
    ins = (Inscription.objects.filter(eleve=enfant, annee_scolaire=annee)
           .select_related("classe__niveau").order_by("-id").first())
    return ins.classe if ins else None


def _annee_active(ecole):
    return AnneeScolaire.objects.filter(ecole=ecole, est_active=True).first()


@api_view(["GET"])
@permission_classes(PERMISSIONS_PARENT)
def mes_enfants(request):
    annee = _annee_active(request.user.ecole)
    resultat = []
    for e in _enfants(request.user).order_by("nom", "prenom"):
        classe = _classe_de(e, annee)
        try:
            photo = e.photo.url if e.photo else None
        except Exception:
            photo = None
        resultat.append({
            "id": e.id, "nom": e.nom, "prenom": e.prenom, "matricule": e.matricule,
            "sexe": e.sexe, "classe": classe.nom if classe else None, "photo": photo,
        })
    return Response({"annee_active": annee.nom if annee else None, "enfants": resultat})


@api_view(["GET"])
@permission_classes(PERMISSIONS_PARENT)
def notes_enfant(request, pk):
    enfant = _enfant_ou_404(request.user, pk)
    annee = _annee_active(request.user.ecole)
    if not annee:
        return Response({"notes": []})
    notes = (
        Note.objects.filter(ecole=request.user.ecole, eleve=enfant, annee_scolaire=annee)
        .select_related("matiere").order_by("trimestre", "matiere__nom")
    )
    return Response({"notes": [
        {"id": n.id, "matiere": n.matiere.nom, "coefficient": n.matiere.coefficient,
         "trimestre": n.trimestre, "valeur": float(n.valeur), "valeur_max": float(n.valeur_max)}
        for n in notes
    ]})


@api_view(["GET"])
@permission_classes(PERMISSIONS_PARENT)
def bulletins_enfant(request, pk):
    """Seuls les bulletins PUBLIÉS aux parents : jamais un brouillon ni un bulletin simplement validé."""
    enfant = _enfant_ou_404(request.user, pk)
    bulletins = (
        Bulletin.objects.filter(ecole=request.user.ecole, eleve=enfant, statut="publie")
        .select_related("classe__niveau", "annee_scolaire")
        .order_by("-annee_scolaire__date_debut", "trimestre")
    )
    # Nombre de bulletins pas encore publiés (information seulement : aucun détail n'est donné).
    en_attente = Bulletin.objects.filter(ecole=request.user.ecole, eleve=enfant).exclude(statut="publie").count()
    return Response({"en_attente": en_attente, "bulletins": [
        {"id": b.id, "annee": b.annee_scolaire.nom, "trimestre": b.trimestre, "classe": b.classe.nom,
         "moyenne": float(b.moyenne_generale) if b.moyenne_generale is not None else None,
         "bareme": b.classe.niveau.bareme_note, "rang": b.rang}
        for b in bulletins
    ]})


@api_view(["GET"])
@permission_classes(PERMISSIONS_PARENT)
def bulletin_pdf_enfant(request, pk, bulletin_id):
    """
    Lien de téléchargement (temporaire) du PDF d'un bulletin PUBLIÉ de son enfant.
    Le fichier est privé : le lien est signé par Cloudinary et expire ; le parent ne reçoit jamais l'identifiant du fichier.
    """
    enfant = _enfant_ou_404(request.user, pk)
    bulletin = get_object_or_404(
        Bulletin, pk=bulletin_id, eleve=enfant, ecole=request.user.ecole, statut="publie"
    )
    public_id, _ = generer_pdf_bulletin(bulletin)
    if bulletin.fichier_pdf != public_id:
        bulletin.fichier_pdf = public_id
        bulletin.save(update_fields=["fichier_pdf"])
    url = cloudinary.utils.private_download_url(
        public_id, "pdf", resource_type="raw", type="authenticated", attachment=True
    )
    return Response({"url": url})


def _situation_frais(ecole, enfant, annee, classe):
    """Dû, remise, payé et paiements d'un élève pour l'année : une seule règle de calcul pour toutes les vues."""
    du = 0
    if classe:
        du = FraisScolarite.objects.filter(
            ecole=ecole, annee_scolaire=annee, niveau=classe.niveau
        ).aggregate(t=Sum("montant"))["t"] or 0
    remise = RemiseEleve.objects.filter(ecole=ecole, eleve=enfant, annee_scolaire=annee).aggregate(t=Sum("montant"))["t"] or 0
    paiements = Paiement.objects.filter(ecole=ecole, eleve=enfant, annee_scolaire=annee).order_by("-date_paiement", "-id")
    paye = paiements.aggregate(t=Sum("montant"))["t"] or 0
    total_du = max(int(du) - int(remise), 0)
    return {
        "total_du": total_du, "remise": int(remise), "total_paye": int(paye),
        "reste": max(total_du - int(paye), 0), "paiements": paiements,
    }


@api_view(["GET"])
@permission_classes(PERMISSIONS_PARENT)
def frais_enfant(request, pk):
    """Situation financière de l'année active : dû, payé, reste, liste des reçus."""
    enfant = _enfant_ou_404(request.user, pk)
    ecole = request.user.ecole
    annee = _annee_active(ecole)
    if not annee:
        return Response({"annee": None, "total_du": 0, "remise": 0, "total_paye": 0, "reste": 0, "paiements": []})

    situation = _situation_frais(ecole, enfant, annee, _classe_de(enfant, annee))
    return Response({
        "annee": annee.nom,
        "total_du": situation["total_du"],
        "remise": situation["remise"],
        "total_paye": situation["total_paye"],
        "reste": situation["reste"],
        "paiements": [
            {"id": p.id, "numero_recu": p.numero_recu, "date": p.date_paiement.isoformat(),
             "montant": int(p.montant), "mode": p.mode}
            for p in situation["paiements"]
        ],
    })


@api_view(["GET"])
@permission_classes(PERMISSIONS_PARENT)
def presences_enfant(request, pk):
    """Absences, retards et absences excusées de l'année active (les jours « présent » ne sont pas listés)."""
    enfant = _enfant_ou_404(request.user, pk)
    annee = _annee_active(request.user.ecole)
    vide = {"resume": {"absent": 0, "retard": 0, "excuse": 0}, "evenements": []}
    if not annee:
        return Response(vide)
    lignes = PresenceEleve.objects.filter(
        ecole=request.user.ecole, eleve=enfant, annee_scolaire=annee
    ).exclude(statut="present").order_by("-date")
    resume = {"absent": 0, "retard": 0, "excuse": 0}
    for ligne in lignes:
        resume[ligne.statut] = resume.get(ligne.statut, 0) + 1
    return Response({
        "resume": resume,
        "evenements": [
            {"id": l.id, "date": l.date.isoformat(), "statut": l.statut,
             "statut_label": l.get_statut_display(), "remarque": l.remarque}
            for l in lignes[:100]
        ],
    })


@api_view(["GET"])
@permission_classes(PERMISSIONS_PARENT)
def emploi_enfant(request, pk):
    """Emploi du temps de la classe de l'enfant (année active)."""
    enfant = _enfant_ou_404(request.user, pk)
    classe = _classe_de(enfant, _annee_active(request.user.ecole))
    if not classe:
        return Response({"classe": None, "creneaux": []})
    creneaux = (
        CreneauEmploi.objects.filter(ecole=request.user.ecole, classe=classe)
        .select_related("matiere", "enseignant").order_by("jour", "debut")
    )
    return Response({
        "classe": classe.nom,
        "creneaux": [
            {"id": c.id, "jour": c.jour, "jour_label": c.get_jour_display(),
             "debut": c.debut.strftime("%H:%M"), "fin": c.fin.strftime("%H:%M"),
             "intitule": c.matiere.nom if c.matiere else (c.libelle or "Activité"),
             "enseignant": (c.enseignant.get_full_name() or c.enseignant.username) if c.enseignant else "",
             "salle": c.salle}
            for c in creneaux
        ],
    })


@api_view(["GET"])
@permission_classes(PERMISSIONS_PARENT)
def recu_enfant(request, pk, paiement_id):
    """Reçu PDF d'un paiement de son enfant (même document que celui remis par la comptabilité)."""
    enfant = _enfant_ou_404(request.user, pk)
    paiement = get_object_or_404(Paiement, pk=paiement_id, eleve=enfant, ecole=request.user.ecole)
    reponse = HttpResponse(generer_recu_pdf(paiement), content_type="application/pdf")
    reponse["Content-Disposition"] = f'attachment; filename="{paiement.numero_recu}.pdf"'
    return reponse


def _moyenne_dernier_trimestre(notes):
    """Moyenne pondérée (coefficients) du dernier trimestre où l'enfant a des notes."""
    for tri in ("t3", "t2", "t1"):
        lignes = [n for n in notes if n.trimestre == tri]
        if lignes:
            coefs = sum(n.matiere.coefficient for n in lignes)
            if coefs:
                valeur = sum(float(n.valeur) * n.matiere.coefficient for n in lignes) / coefs
                return {"trimestre": tri, "valeur": round(valeur, 2), "valeur_max": float(lignes[0].valeur_max)}
    return None


def _prochain_cours(classe):
    """Prochain créneau de l'emploi du temps de la classe (aujourd'hui, sinon les jours suivants)."""
    if not classe:
        return None
    maintenant = timezone.localtime()
    creneaux = list(
        CreneauEmploi.objects.filter(ecole=classe.ecole, classe=classe)
        .select_related("matiere").order_by("debut")
    )
    for decalage in range(7):
        jour = (maintenant.weekday() + decalage) % 7
        du_jour = [c for c in creneaux if c.jour == jour]
        if decalage == 0:
            du_jour = [c for c in du_jour if c.fin > maintenant.time()]
        if du_jour:
            c = du_jour[0]
            quand = "Aujourd'hui" if decalage == 0 else "Demain" if decalage == 1 else c.get_jour_display()
            return {
                "quand": quand, "debut": c.debut.strftime("%H:%M"), "fin": c.fin.strftime("%H:%M"),
                "intitule": c.matiere.nom if c.matiere else (c.libelle or "Activité"), "salle": c.salle,
            }
    return None


@api_view(["GET"])
@permission_classes(PERMISSIONS_PARENT)
def accueil_parent(request):
    """Synthèse de tous les enfants du parent : de quoi décider en quelques secondes où regarder."""
    ecole = request.user.ecole
    annee = _annee_active(ecole)
    aujourdhui = timezone.localdate()
    debut_semaine = aujourdhui - timedelta(days=aujourdhui.weekday())

    resultat = []
    for e in _enfants(request.user).order_by("nom", "prenom"):
        classe = _classe_de(e, annee)
        item = {
            "id": e.id, "prenom": e.prenom, "nom": e.nom, "classe": classe.nom if classe else None,
            "derniere_note": None, "moyenne": None,
            "absences_semaine": {"absent": 0, "retard": 0, "excuse": 0},
            "frais": {"total_du": 0, "total_paye": 0, "reste": 0},
            "bulletins_publies": 0, "dernier_bulletin": None, "prochain_cours": None,
        }
        if annee:
            notes = list(
                Note.objects.filter(ecole=ecole, eleve=e, annee_scolaire=annee)
                .select_related("matiere").order_by("-date_saisie")
            )
            if notes:
                n = notes[0]
                item["derniere_note"] = {
                    "matiere": n.matiere.nom, "valeur": float(n.valeur), "valeur_max": float(n.valeur_max),
                    "date": n.date_saisie.date().isoformat(),
                }
                item["moyenne"] = _moyenne_dernier_trimestre(notes)

            for ligne in PresenceEleve.objects.filter(
                ecole=ecole, eleve=e, annee_scolaire=annee, date__gte=debut_semaine, date__lte=aujourdhui
            ).exclude(statut="present"):
                item["absences_semaine"][ligne.statut] = item["absences_semaine"].get(ligne.statut, 0) + 1

            situation = _situation_frais(ecole, e, annee, classe)
            item["frais"] = {k: situation[k] for k in ("total_du", "total_paye", "reste")}

            publies = Bulletin.objects.filter(ecole=ecole, eleve=e, statut="publie").select_related("classe__niveau")
            item["bulletins_publies"] = publies.count()
            dernier = publies.order_by("-annee_scolaire__date_debut", "-trimestre").first()
            if dernier:
                item["dernier_bulletin"] = {
                    "id": dernier.id, "trimestre": dernier.trimestre,
                    "moyenne": float(dernier.moyenne_generale) if dernier.moyenne_generale is not None else None,
                    "bareme": dernier.classe.niveau.bareme_note, "rang": dernier.rang,
                }
            item["prochain_cours"] = _prochain_cours(classe)
        resultat.append(item)

    return Response({"annee_active": annee.nom if annee else None, "enfants": resultat})


# ---------- Côté école : créer ou réinitialiser l'accès d'un parent ----------

def _identifiant_libre(parent):
    chiffres = re.sub(r"\D", "", parent.telephone or "")
    base = f"p{chiffres}" if chiffres else f"parent{parent.id}"
    if not Utilisateur.objects.filter(username=base).exists():
        return base
    return f"{base}-{parent.id}"


@api_view(["POST"])
@permission_classes([IsSubscriptionActive, IsDirecteurOuSecretaire])
def acces_parent(request, pk):
    """
    Crée le compte du parent s'il n'existe pas ; sinon génère un nouveau mot de passe temporaire
    et lève un éventuel blocage. Le mot de passe n'est montré qu'une fois, à la personne de l'école.
    """
    parent = get_object_or_404(Parent, pk=pk, ecole=request.user.ecole)
    nouveau = generer_mot_de_passe()

    with transaction.atomic():
        if parent.utilisateur_id:
            compte = parent.utilisateur
            compte.set_password(nouveau)
            compte.doit_changer_mdp = True
            compte.save(update_fields=["password", "doit_changer_mdp"])
            compte.debloquer(auteur=request.user)
            cree = False
        else:
            compte = Utilisateur(
                username=_identifiant_libre(parent), first_name=parent.prenom, last_name=parent.nom,
                role="parent", ecole=request.user.ecole, telephone=parent.telephone or "",
                doit_changer_mdp=True,
            )
            compte.set_password(nouveau)
            compte.save()
            parent.utilisateur = compte
            parent.save(update_fields=["utilisateur"])
            cree = True

    return Response(
        {"username": compte.username, "nouveau_mot_de_passe": nouveau, "cree": cree},
        status=201 if cree else 200,
    )