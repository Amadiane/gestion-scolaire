from django.urls import path

from . import publication as v

# Préfixe volontairement différent de « bulletins/ » pour ne jamais entrer en conflit avec le routeur existant.
urlpatterns = [
    path("publication-bulletins/classe/", v.publier_classe, name="publier_classe"),
    path("publication-bulletins/<int:pk>/publier/", v.publier_bulletin, name="publier_bulletin"),
    path("publication-bulletins/<int:pk>/depublier/", v.depublier_bulletin, name="depublier_bulletin"),
]