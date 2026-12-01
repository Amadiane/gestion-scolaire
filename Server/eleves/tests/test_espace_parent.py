"""
Tests de l'espace parent. À placer dans  Server/eleves/tests/  (avec un __init__.py vide ;
supprimez Server/eleves/tests.py s'il existe), puis :  python manage.py test eleves

Règle centrale : un parent ne voit que SES enfants, en lecture seule, et seulement les bulletins publiés.
"""
from datetime import date
from unittest.mock import PropertyMock, patch

from rest_framework.test import APITestCase

from datetime import time

from django.utils import timezone

from academique.emploi_models import CreneauEmploi
from academique.models import Bulletin, Matiere, Note
from accounts.models import Utilisateur
from eleves.models import Eleve, Inscription, Parent, RelationParentEleve
from finance.models import FraisScolarite, Paiement
from tenants.models import School
from vie_scolaire.models import PresenceEleve
from tenants.tests.test_isolation import CLASSES_URL, creer_classe, creer_ecole, creer_utilisateur

ENFANTS = "/api/parent/enfants/"


def creer_famille(ecole, classe, nom, identifiant):
    """Un parent avec son compte de connexion et un enfant inscrit dans la classe."""
    compte = creer_utilisateur(ecole, identifiant, "parent")
    parent = Parent.objects.create(ecole=ecole, nom=nom, prenom="Parent", telephone="620000000", utilisateur=compte)
    enfant = Eleve.objects.create(ecole=ecole, nom=nom, prenom="Enfant", date_naissance=date(2014, 1, 1), sexe="M")
    RelationParentEleve.objects.create(parent=parent, eleve=enfant, type_lien="pere")
    Inscription.objects.create(eleve=enfant, classe=classe, annee_scolaire=classe.annee_scolaire)
    return compte, parent, enfant


class EspaceParentTests(APITestCase):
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
        self.ecole_a = creer_ecole("École A")
        self.ecole_b = creer_ecole("École B")
        self.classe_a = creer_classe(self.ecole_a, "Classe A")
        self.classe_b = creer_classe(self.ecole_b, "Classe B")
        self.compte1, self.parent1, self.enfant1 = creer_famille(self.ecole_a, self.classe_a, "Diallo", "par1")
        self.compte2, self.parent2, self.enfant2 = creer_famille(self.ecole_a, self.classe_a, "Camara", "par2")
        self.compteB, self.parentB, self.enfantB = creer_famille(self.ecole_b, self.classe_b, "Bah", "parB")
        self.directeur = creer_utilisateur(self.ecole_a, "dir_a", "directeur")

    def url(self, enfant, ressource):
        return f"{ENFANTS}{enfant.id}/{ressource}/"

    # ----- Isolation -----
    def test_parent_ne_voit_que_ses_enfants(self):
        self.client.force_authenticate(self.compte1)
        r = self.client.get(ENFANTS)
        self.assertEqual(r.status_code, 200)
        noms = [e["nom"] for e in r.data["enfants"]]
        self.assertEqual(noms, ["Diallo"])

    def test_enfant_d_un_autre_parent_introuvable(self):
        self.client.force_authenticate(self.compte1)
        for ressource in ("notes", "bulletins", "frais", "presences", "emploi"):
            self.assertEqual(self.client.get(self.url(self.enfant2, ressource)).status_code, 404, ressource)

    def test_enfant_d_une_autre_ecole_introuvable(self):
        self.client.force_authenticate(self.compte1)
        for ressource in ("notes", "bulletins", "frais", "presences", "emploi"):
            self.assertEqual(self.client.get(self.url(self.enfantB, ressource)).status_code, 404, ressource)

    # ----- Contenu -----
    def test_notes_de_l_annee_active(self):
        maths = Matiere.objects.create(ecole=self.ecole_a, nom="Maths", coefficient=3)
        Note.objects.create(ecole=self.ecole_a, eleve=self.enfant1, matiere=maths, classe=self.classe_a,
                            annee_scolaire=self.classe_a.annee_scolaire, trimestre="t1", valeur=14)
        Note.objects.create(ecole=self.ecole_a, eleve=self.enfant2, matiere=maths, classe=self.classe_a,
                            annee_scolaire=self.classe_a.annee_scolaire, trimestre="t1", valeur=5)
        self.client.force_authenticate(self.compte1)
        notes = self.client.get(self.url(self.enfant1, "notes")).data["notes"]
        self.assertEqual(len(notes), 1)
        self.assertEqual(notes[0]["valeur"], 14.0)

    def test_seuls_les_bulletins_publies_sont_visibles(self):
        for tri, statut in (("t1", "brouillon"), ("t2", "valide"), ("t3", "publie")):
            Bulletin.objects.create(ecole=self.ecole_a, eleve=self.enfant1, classe=self.classe_a,
                                    annee_scolaire=self.classe_a.annee_scolaire, trimestre=tri, statut=statut)
        self.client.force_authenticate(self.compte1)
        bulletins = self.client.get(self.url(self.enfant1, "bulletins")).data["bulletins"]
        self.assertEqual([b["trimestre"] for b in bulletins], ["t3"])

    def test_situation_financiere(self):
        FraisScolarite.objects.create(ecole=self.ecole_a, annee_scolaire=self.classe_a.annee_scolaire,
                                      niveau=self.classe_a.niveau, libelle="Scolarité", montant=1000000)
        Paiement.objects.create(ecole=self.ecole_a, eleve=self.enfant1,
                                annee_scolaire=self.classe_a.annee_scolaire, montant=400000)
        self.client.force_authenticate(self.compte1)
        f = self.client.get(self.url(self.enfant1, "frais")).data
        self.assertEqual((f["total_du"], f["total_paye"], f["reste"]), (1000000, 400000, 600000))
        self.assertEqual(len(f["paiements"]), 1)
        self.assertTrue(f["paiements"][0]["numero_recu"].startswith("REC-"))

    # ----- Absences et emploi du temps -----
    def test_absences_de_l_enfant_seulement(self):
        annee = self.classe_a.annee_scolaire
        for enfant, jour, statut in ((self.enfant1, 1, "absent"), (self.enfant1, 2, "retard"),
                                     (self.enfant1, 3, "present"), (self.enfant2, 4, "absent")):
            PresenceEleve.objects.create(ecole=self.ecole_a, eleve=enfant, classe=self.classe_a,
                                         annee_scolaire=annee, date=date(2026, 11, jour), statut=statut)
        self.client.force_authenticate(self.compte1)
        d = self.client.get(self.url(self.enfant1, "presences")).data
        self.assertEqual(d["resume"], {"absent": 1, "retard": 1, "excuse": 0})
        self.assertEqual(len(d["evenements"]), 2)  # « présent » n'est pas listé

    def test_emploi_du_temps_de_la_classe(self):
        maths = Matiere.objects.create(ecole=self.ecole_a, nom="Maths", coefficient=3)
        CreneauEmploi.objects.create(ecole=self.ecole_a, classe=self.classe_a, jour=0,
                                     debut=time(8), fin=time(9), matiere=maths)
        CreneauEmploi.objects.create(ecole=self.ecole_b, classe=self.classe_b, jour=0,
                                     debut=time(8), fin=time(9), libelle="Autre école")
        self.client.force_authenticate(self.compte1)
        d = self.client.get(self.url(self.enfant1, "emploi")).data
        self.assertEqual(d["classe"], self.classe_a.nom)
        self.assertEqual([c["intitule"] for c in d["creneaux"]], ["Maths"])

    def test_telechargement_pdf_d_un_bulletin_publie(self):
        annee = self.classe_a.annee_scolaire
        pub = Bulletin.objects.create(ecole=self.ecole_a, eleve=self.enfant1, classe=self.classe_a,
                                      annee_scolaire=annee, trimestre="t1", statut="publie")
        brouillon = Bulletin.objects.create(ecole=self.ecole_a, eleve=self.enfant1, classe=self.classe_a,
                                            annee_scolaire=annee, trimestre="t2", statut="brouillon")
        autre = Bulletin.objects.create(ecole=self.ecole_a, eleve=self.enfant2, classe=self.classe_a,
                                        annee_scolaire=annee, trimestre="t1", statut="publie")
        self.client.force_authenticate(self.compte1)
        with patch("eleves.espace_parent.generer_pdf_bulletin", return_value=("bulletins/x", b"")), \
             patch("eleves.espace_parent.cloudinary.utils.private_download_url", return_value="https://exemple/x.pdf"):
            ok = self.client.get(f"{ENFANTS}{self.enfant1.id}/bulletins/{pub.id}/pdf/")
            self.assertEqual(ok.status_code, 200)
            self.assertEqual(ok.data["url"], "https://exemple/x.pdf")
            # Brouillon : refusé. Bulletin d'un autre enfant : refusé.
            self.assertEqual(self.client.get(f"{ENFANTS}{self.enfant1.id}/bulletins/{brouillon.id}/pdf/").status_code, 404)
            self.assertEqual(self.client.get(f"{ENFANTS}{self.enfant1.id}/bulletins/{autre.id}/pdf/").status_code, 404)
            self.assertEqual(self.client.get(f"{ENFANTS}{self.enfant2.id}/bulletins/{autre.id}/pdf/").status_code, 404)

    def test_telechargement_du_recu(self):
        mon = Paiement.objects.create(ecole=self.ecole_a, eleve=self.enfant1,
                                      annee_scolaire=self.classe_a.annee_scolaire, montant=100000)
        autre = Paiement.objects.create(ecole=self.ecole_a, eleve=self.enfant2,
                                        annee_scolaire=self.classe_a.annee_scolaire, montant=50000)
        self.client.force_authenticate(self.compte1)
        with patch("eleves.espace_parent.generer_recu_pdf", return_value=b"%PDF-1.4 test"):
            ok = self.client.get(f"{ENFANTS}{self.enfant1.id}/paiements/{mon.id}/recu/")
            self.assertEqual(ok.status_code, 200)
            self.assertEqual(ok["Content-Type"], "application/pdf")
            self.assertIn(mon.numero_recu, ok["Content-Disposition"])
            # Reçu d'un autre enfant : refusé, même en passant par son propre enfant.
            self.assertEqual(self.client.get(f"{ENFANTS}{self.enfant1.id}/paiements/{autre.id}/recu/").status_code, 404)
            self.assertEqual(self.client.get(f"{ENFANTS}{self.enfant2.id}/paiements/{autre.id}/recu/").status_code, 404)

    def test_accueil_resume_et_isolation(self):
        annee = self.classe_a.annee_scolaire
        maths = Matiere.objects.create(ecole=self.ecole_a, nom="Maths", coefficient=2)
        Note.objects.create(ecole=self.ecole_a, eleve=self.enfant1, matiere=maths, classe=self.classe_a,
                            annee_scolaire=annee, trimestre="t1", valeur=14)
        Note.objects.create(ecole=self.ecole_a, eleve=self.enfant2, matiere=maths, classe=self.classe_a,
                            annee_scolaire=annee, trimestre="t1", valeur=5)
        PresenceEleve.objects.create(ecole=self.ecole_a, eleve=self.enfant1, classe=self.classe_a,
                                     annee_scolaire=annee, date=timezone.localdate(), statut="absent")
        FraisScolarite.objects.create(ecole=self.ecole_a, annee_scolaire=annee, niveau=self.classe_a.niveau,
                                      libelle="Scolarité", montant=1000000)
        Paiement.objects.create(ecole=self.ecole_a, eleve=self.enfant1, annee_scolaire=annee, montant=400000)
        Bulletin.objects.create(ecole=self.ecole_a, eleve=self.enfant1, classe=self.classe_a,
                                annee_scolaire=annee, trimestre="t1", statut="publie")
        for jour in range(7):  # un cours chaque jour : il y a toujours un « prochain cours »
            CreneauEmploi.objects.create(ecole=self.ecole_a, classe=self.classe_a, jour=jour,
                                         debut=time(0, 1), fin=time(23, 59), matiere=maths)
        self.client.force_authenticate(self.compte1)
        r = self.client.get("/api/parent/accueil/")
        self.assertEqual(r.status_code, 200)
        self.assertEqual([e["id"] for e in r.data["enfants"]], [self.enfant1.id])  # jamais l'enfant d'un autre parent
        e = r.data["enfants"][0]
        self.assertEqual((e["derniere_note"]["matiere"], e["derniere_note"]["valeur"]), ("Maths", 14.0))
        self.assertEqual(e["moyenne"]["valeur"], 14.0)
        self.assertEqual(e["absences_semaine"]["absent"], 1)
        self.assertEqual((e["frais"]["total_du"], e["frais"]["reste"]), (1000000, 600000))
        self.assertEqual(e["bulletins_publies"], 1)
        self.assertEqual(e["prochain_cours"]["intitule"], "Maths")

    def test_accueil_reserve_aux_parents(self):
        self.client.force_authenticate(self.directeur)
        self.assertEqual(self.client.get("/api/parent/accueil/").status_code, 403)

    # ----- Lecture seule et séparation des espaces -----
    def test_parent_refuse_sur_l_api_du_personnel(self):
        self.client.force_authenticate(self.compte1)
        self.assertEqual(self.client.get(CLASSES_URL).status_code, 403)

    def test_personnel_refuse_sur_l_espace_parent(self):
        self.client.force_authenticate(self.directeur)
        self.assertEqual(self.client.get(ENFANTS).status_code, 403)

    def test_espace_parent_en_lecture_seule(self):
        self.client.force_authenticate(self.compte1)
        self.assertIn(self.client.post(ENFANTS, {}, format="json").status_code, (403, 405))

    def test_sans_authentification_refuse(self):
        self.assertIn(self.client.get(ENFANTS).status_code, (401, 403))

    # ----- Création de l'accès par l'école -----
    def test_directeur_cree_l_acces_d_un_parent(self):
        sans_compte = Parent.objects.create(ecole=self.ecole_a, nom="Sow", prenom="Awa", telephone="621111111")
        self.client.force_authenticate(self.directeur)
        r = self.client.post(f"/api/parents/{sans_compte.id}/acces/")
        self.assertEqual(r.status_code, 201)
        self.assertTrue(r.data["cree"])
        compte = Utilisateur.objects.get(username=r.data["username"])
        self.assertEqual((compte.role, compte.ecole_id, compte.doit_changer_mdp), ("parent", self.ecole_a.id, True))
        sans_compte.refresh_from_db()
        self.assertEqual(sans_compte.utilisateur_id, compte.id)
        # Le mot de passe temporaire fonctionne.
        self.assertTrue(compte.check_password(r.data["nouveau_mot_de_passe"]))

    def test_second_appel_reinitialise_et_debloque(self):
        Utilisateur.objects.filter(pk=self.compte1.pk).update(bloque_definitivement=True, echecs_connexion=10)
        self.client.force_authenticate(self.directeur)
        r = self.client.post(f"/api/parents/{self.parent1.id}/acces/")
        self.assertEqual(r.status_code, 200)
        self.assertFalse(r.data["cree"])
        self.compte1.refresh_from_db()
        self.assertFalse(self.compte1.bloque_definitivement)
        self.assertTrue(self.compte1.check_password(r.data["nouveau_mot_de_passe"]))

    def test_acces_reserve_a_la_direction_et_au_secretariat(self):
        comptable = creer_utilisateur(self.ecole_a, "compt_a", "comptable")
        self.client.force_authenticate(comptable)
        self.assertEqual(self.client.post(f"/api/parents/{self.parent1.id}/acces/").status_code, 403)
        self.client.force_authenticate(self.compte1)
        self.assertEqual(self.client.post(f"/api/parents/{self.parent1.id}/acces/").status_code, 403)

    def test_directeur_ne_gere_pas_un_parent_d_une_autre_ecole(self):
        self.client.force_authenticate(self.directeur)
        self.assertEqual(self.client.post(f"/api/parents/{self.parentB.id}/acces/").status_code, 404)