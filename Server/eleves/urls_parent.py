from django.urls import path

from . import espace_parent as v

# À inclure dans Server/urls.py :  path("api/", include("eleves.urls_parent")),
urlpatterns = [
    path("parent/accueil/", v.accueil_parent, name="parent_accueil"),
    path("parent/enfants/", v.mes_enfants, name="parent_enfants"),
    path("parent/enfants/<int:pk>/notes/", v.notes_enfant, name="parent_notes"),
    path("parent/enfants/<int:pk>/bulletins/", v.bulletins_enfant, name="parent_bulletins"),
    path("parent/enfants/<int:pk>/bulletins/<int:bulletin_id>/pdf/", v.bulletin_pdf_enfant, name="parent_bulletin_pdf"),
    path("parent/enfants/<int:pk>/paiements/<int:paiement_id>/recu/", v.recu_enfant, name="parent_recu"),
    path("parent/enfants/<int:pk>/frais/", v.frais_enfant, name="parent_frais"),
    path("parent/enfants/<int:pk>/presences/", v.presences_enfant, name="parent_presences"),
    path("parent/enfants/<int:pk>/emploi/", v.emploi_enfant, name="parent_emploi"),
    path("parents/<int:pk>/acces/", v.acces_parent, name="parent_acces"),
]