"""
URL configuration for Server project.
"""
from django.contrib import admin
from django.urls import path, include

urlpatterns = [
    path('admin/', admin.site.urls),
    path("", include("accounts.urls")),
    path("api/", include("academique.urls")),
    path("api/", include("academique.urls_publication")),  # publication des bulletins aux parents
    path("api/", include("eleves.urls")),
    path("api/", include("eleves.urls_parent")),  # espace parents + création des accès
    path("api/", include("statistiques.urls")),
    path("api/", include("finance.urls")),
    path("api/", include("tenants.urls")),
    path("api/", include("vie_scolaire.urls")),
]