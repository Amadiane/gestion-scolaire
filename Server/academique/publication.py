"""
Publication des bulletins aux parents.

Un bulletin suit trois états : brouillon -> validé (par la direction) -> publié (visible dans l'espace parents).
Seule la direction (directeur, censeur) publie ; on peut dépublier à tout moment (le bulletin redevient « validé »).
"""
from django.shortcuts import get_object_or_404
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import BasePermission
from rest_framework.response import Response

from tenants.permissions import IsSubscriptionActive

from .models import Bulletin


class IsDirectionPedagogique(BasePermission):
    message = "Seuls le directeur et le censeur peuvent publier les bulletins."

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user and user.is_authenticated and not user.is_superuser
            and getattr(user, "role", None) in ("directeur", "censeur")
        )


PERMISSIONS = [IsSubscriptionActive, IsDirectionPedagogique]


@api_view(["POST"])
@permission_classes(PERMISSIONS)
def publier_bulletin(request, pk):
    bulletin = get_object_or_404(Bulletin, pk=pk, ecole=request.user.ecole)
    if bulletin.statut == Bulletin.Statut.BROUILLON:
        return Response({"detail": "Validez d'abord le bulletin avant de le publier."}, status=400)
    bulletin.statut = Bulletin.Statut.PUBLIE
    bulletin.save(update_fields=["statut"])
    return Response({"id": bulletin.id, "statut": bulletin.statut})


@api_view(["POST"])
@permission_classes(PERMISSIONS)
def depublier_bulletin(request, pk):
    bulletin = get_object_or_404(Bulletin, pk=pk, ecole=request.user.ecole)
    if bulletin.statut == Bulletin.Statut.PUBLIE:
        bulletin.statut = Bulletin.Statut.VALIDE
        bulletin.save(update_fields=["statut"])
    return Response({"id": bulletin.id, "statut": bulletin.statut})


@api_view(["POST"])
@permission_classes(PERMISSIONS)
def publier_classe(request):
    """Publie d'un coup tous les bulletins VALIDÉS d'une classe pour un trimestre."""
    classe = request.data.get("classe")
    annee = request.data.get("annee_scolaire")
    trimestre = request.data.get("trimestre")
    if not (classe and annee and trimestre):
        return Response({"detail": "Les champs classe, annee_scolaire et trimestre sont requis."}, status=400)
    groupe = Bulletin.objects.filter(
        ecole=request.user.ecole, classe_id=classe, annee_scolaire_id=annee, trimestre=trimestre
    )
    publies = groupe.filter(statut=Bulletin.Statut.VALIDE).update(statut=Bulletin.Statut.PUBLIE)
    non_valides = groupe.filter(statut=Bulletin.Statut.BROUILLON).count()
    return Response({"publies": publies, "non_valides": non_valides})