"""
Publication des bulletins aux parents. À placer dans Server/eleves/tests/.
"""
from datetime import date
from unittest.mock import PropertyMock, patch

from rest_framework.test import APITestCase

from academique.models import Bulletin
from eleves.models import Eleve, Inscription
from tenants.models import School
from tenants.tests.test_isolation import creer_classe, creer_ecole, creer_utilisateur

BASE = "/api/publication-bulletins/"


class PublicationBulletinsTests(APITestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls._patch = patch.object(School, "acces_autorise", new_callable=PropertyMock, return_value=True)
        cls._patch.start()

    @classmethod
    def tearDownClass(cls):
        cls._patch.stop()
        super().tearDownClass()

    def setUp(self):
        self.ecole = creer_ecole("École A")
        self.autre_ecole = creer_ecole("École B")
        self.classe = creer_classe(self.ecole, "Classe A")
        self.classe_b = creer_classe(self.autre_ecole, "Classe B")
        self.directeur = creer_utilisateur(self.ecole, "dir_a", "directeur")
        self.annee = self.classe.annee_scolaire

    def bulletin(self, nom, statut, ecole=None, classe=None):
        ecole = ecole or self.ecole
        classe = classe or self.classe
        eleve = Eleve.objects.create(ecole=ecole, nom=nom, prenom="X", date_naissance=date(2014, 1, 1), sexe="M")
        Inscription.objects.create(eleve=eleve, classe=classe, annee_scolaire=classe.annee_scolaire)
        return Bulletin.objects.create(ecole=ecole, eleve=eleve, classe=classe,
                                       annee_scolaire=classe.annee_scolaire, trimestre="t1", statut=statut)

    def test_publier_puis_depublier(self):
        b = self.bulletin("Diallo", "valide")
        self.client.force_authenticate(self.directeur)
        self.assertEqual(self.client.post(f"{BASE}{b.id}/publier/").status_code, 200)
        b.refresh_from_db()
        self.assertEqual(b.statut, "publie")
        self.assertEqual(self.client.post(f"{BASE}{b.id}/depublier/").status_code, 200)
        b.refresh_from_db()
        self.assertEqual(b.statut, "valide")

    def test_un_brouillon_ne_peut_pas_etre_publie(self):
        b = self.bulletin("Camara", "brouillon")
        self.client.force_authenticate(self.directeur)
        self.assertEqual(self.client.post(f"{BASE}{b.id}/publier/").status_code, 400)
        b.refresh_from_db()
        self.assertEqual(b.statut, "brouillon")

    def test_publication_de_toute_la_classe(self):
        a = self.bulletin("A", "valide")
        b = self.bulletin("B", "valide")
        c = self.bulletin("C", "brouillon")
        self.client.force_authenticate(self.directeur)
        r = self.client.post(f"{BASE}classe/", {"classe": self.classe.id, "annee_scolaire": self.annee.id, "trimestre": "t1"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertEqual((r.data["publies"], r.data["non_valides"]), (2, 1))
        for x in (a, b):
            x.refresh_from_db()
            self.assertEqual(x.statut, "publie")
        c.refresh_from_db()
        self.assertEqual(c.statut, "brouillon")

    def test_autre_ecole_introuvable(self):
        b = self.bulletin("Bah", "valide", ecole=self.autre_ecole, classe=self.classe_b)
        self.client.force_authenticate(self.directeur)
        self.assertEqual(self.client.post(f"{BASE}{b.id}/publier/").status_code, 404)

    def test_roles_non_autorises(self):
        b = self.bulletin("Sow", "valide")
        for role in ("enseignant", "comptable", "secretaire", "parent", "fondateur"):
            self.client.force_authenticate(creer_utilisateur(self.ecole, f"u_{role}", role))
            self.assertEqual(self.client.post(f"{BASE}{b.id}/publier/").status_code, 403, role)
        b.refresh_from_db()
        self.assertEqual(b.statut, "valide")