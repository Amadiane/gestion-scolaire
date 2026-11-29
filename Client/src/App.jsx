import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Login from './pages/auth/Login.jsx';
import ChangerMotDePasse from './pages/auth/ChangerMotDePasse.jsx';
import AdminLayout from './layouts/AdminLayout.jsx';
import DashboardAdmin from './pages/admin/DashboardAdmin.jsx';
import Eleves from './pages/admin/Eleves.jsx';
import FicheEleve from './pages/admin/FicheEleve.jsx';
import Classes from './pages/admin/Classes.jsx';
import RosterClasse from './pages/admin/RosterClasse.jsx';
import Parents from './pages/admin/Parents.jsx';
import FicheParent from './pages/admin/FicheParent.jsx';
import Personnel from './pages/admin/Personnel.jsx';
import Cartes from './pages/admin/Cartes.jsx';
import ScanCarte from './pages/admin/ScanCarte.jsx';
import Notes from './pages/admin/Notes.jsx';
import Bulletins from './pages/admin/Bulletins.jsx';
import AnneesScolaires from './pages/admin/AnneesScolaires.jsx';
import FicheAnneeScolaire from './pages/admin/FicheAnneeScolaire.jsx';
import Utilisateurs from './pages/admin/Utilisateurs.jsx';
import Finance from './pages/admin/Finance.jsx';
import Affectations from './pages/admin/Affectations.jsx';
import EnseignantLayout from './layouts/EnseignantLayout.jsx';
import DashboardEnseignant from './pages/enseignant/DashboardEnseignant.jsx';
import MesClasses from './pages/enseignant/MesClasses.jsx';
import NotesEnseignant from './pages/enseignant/NotesEnseignant.jsx';
import CartePerdue from './pages/public/CartePerdue.jsx';
import MonEcole from './pages/admin/MonEcole.jsx';
import AppelClasse from './pages/presences/AppelClasse.jsx';
import PresencesPersonnel from './pages/presences/PresencesPersonnel.jsx';
import RapportPresences from './pages/presences/RapportPresences.jsx';
import AlertesParents from './pages/presences/AlertesParents.jsx';
import RelancesPaiement from './pages/admin/RelancesPaiement.jsx';
import EmploisDuTemps from './pages/admin/EmploisDuTemps.jsx';
import MonEmploi from './pages/enseignant/MonEmploi.jsx';
import Guide from './pages/admin/Guide.jsx';
import Sylium from './pages/sylium/Sylium.jsx';
import DashboardFondateur from './pages/fondateur/DashboardFondateur.jsx';
import EspaceParent from './pages/parent/EspaceParent.jsx';

const ROLES_ADMIN = ['directeur', 'secretaire', 'comptable', 'surveillant', 'censeur'];
const ACCUEIL = { enseignant: '/enseignant', fondateur: '/fondateur', parent: '/parent' };
ROLES_ADMIN.forEach((r) => { ACCUEIL[r] = '/dashboardAdmin'; });

// Le contrôle réel est fait par l'API ; ceci évite d'afficher des pages vides.
const PrivateRoute = ({ children, roles, superuser }) => {
  const location = useLocation();
  const token = localStorage.getItem('access');
  const user = JSON.parse(localStorage.getItem('user') || '{}');

  if (!token) {
    // Lien de carte ouvert sans être connecté : on retient la destination pour après la connexion.
    if (location.pathname.startsWith('/carte/')) {
      try { sessionStorage.setItem('apres_connexion', location.pathname); } catch { /* ignoré */ }
    }
    return <Navigate to="/login" replace />;
  }

  // Mot de passe temporaire : rien d'autre n'est accessible tant qu'il n'est pas remplacé.
  if (user.doit_changer_mdp) return <Navigate to="/changer-mot-de-passe" replace />;

  if (superuser) {
    return user.is_superuser ? children : <Navigate to={ACCUEIL[user.role] || '/login'} replace />;
  }
  if (user.is_superuser) return <Navigate to="/sylium" replace />;
  if (roles && !roles.includes(user.role)) {
    return <Navigate to={ACCUEIL[user.role] || '/login'} replace />;
  }
  return children;
};
// Lien du QR code : connecté, on ouvre la fiche ; sinon, page publique « carte perdue ».
const AccesCarte = () => {
  if (!localStorage.getItem('access')) return <CartePerdue />;
  return (
    <PrivateRoute roles={ROLES_ADMIN}>
      <ScanCarte />
    </PrivateRoute>
  );
};

function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/changer-mot-de-passe" element={<ChangerMotDePasse />} />

      {/* Lien contenu dans le QR code des cartes : retrouve la personne et ouvre sa fiche. */}
      <Route path="/carte/:matricule" element={<AccesCarte />} />

      <Route
        path="/sylium"
        element={
          <PrivateRoute superuser>
            <Sylium />
          </PrivateRoute>
        }
      />

      <Route
        path="/dashboardAdmin"
        element={
          <PrivateRoute roles={ROLES_ADMIN}>
            <AdminLayout />
          </PrivateRoute>
        }
      >
        <Route index element={<DashboardAdmin />} />
        <Route path="eleves" element={<Eleves />} />
        <Route path="mon-ecole" element={<MonEcole />} />
        <Route path="eleves/:id" element={<FicheEleve />} />
        <Route path="classes" element={<Classes />} />
        <Route path="classes/:id" element={<RosterClasse />} />
        <Route path="parents" element={<Parents />} />
        <Route path="parents/:id" element={<FicheParent />} />
        <Route path="personnel" element={<Personnel />} />
        <Route path="cartes" element={<Cartes />} />
        <Route path="notes" element={<Notes />} />
        <Route path="bulletins" element={<Bulletins />} />
        <Route path="finance" element={<Finance />} />
        <Route path="annees-scolaires" element={<AnneesScolaires />} />
        <Route path="annees-scolaires/:id" element={<FicheAnneeScolaire />} />
        <Route path="utilisateurs" element={<Utilisateurs />} />
        <Route path="affectations" element={<Affectations />} />
        <Route path="presences" element={<AppelClasse />} />
        <Route path="presences-personnel" element={<PresencesPersonnel />} />
        <Route path="presences-suivi" element={<RapportPresences />} />
        <Route path="alertes-parents" element={<AlertesParents />} />
        <Route path="relances-paiement" element={<RelancesPaiement />} />
        <Route path="emplois-du-temps" element={<EmploisDuTemps />} />
        <Route path="guide" element={<Guide />} />
      </Route>

      <Route
        path="/enseignant"
        element={
          <PrivateRoute roles={['enseignant']}>
            <EnseignantLayout />
          </PrivateRoute>
        }
      >
        <Route index element={<DashboardEnseignant />} />
        <Route path="mes-classes" element={<MesClasses />} />
        <Route path="notes" element={<NotesEnseignant />} />
        <Route path="presences" element={<AppelClasse />} />
        <Route path="emploi" element={<MonEmploi />} />
        <Route path="guide" element={<Guide />} />
      </Route>

      <Route
        path="/fondateur"
        element={
          <PrivateRoute roles={['fondateur']}>
            <DashboardFondateur />
          </PrivateRoute>
        }
      />

      <Route
        path="/parent"
        element={
          <PrivateRoute roles={['parent']}>
            <EspaceParent />
          </PrivateRoute>
        }
      />

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}

export default App;