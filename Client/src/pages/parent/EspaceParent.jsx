import { useEffect, useState } from 'react';
import api from '../../services/api.js';
import CONFIG from '../../config/config.js';
import { formatGNF } from '../../utils/finance.js';
import styles from '../../theme/pages/parent/EspaceParent.module.css';

const ONGLETS = [
  { id: 'notes', label: 'Notes' },
  { id: 'bulletins', label: 'Bulletins' },
  { id: 'frais', label: 'Frais' },
  { id: 'presences', label: 'Absences' },
  { id: 'emploi', label: 'Emploi' },
];
// Base de l'API, déduite de l'adresse des parents (parents/ retiré).
const RACINE = String(CONFIG.API_PARENTS || '').replace(/parents\/?$/, '');
const JOURS = ['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'];
const TRIMESTRES = { t1: '1er trimestre', t2: '2e trimestre', t3: '3e trimestre' };

export default function EspaceParent() {
  const [enfants, setEnfants] = useState([]);
  const [annee, setAnnee] = useState(null);
  const [enfantId, setEnfantId] = useState(null);
  const [onglet, setOnglet] = useState('notes');
  const [brut, setDonnees] = useState(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState('');

  useEffect(() => {
    api.get(`${RACINE}parent/enfants/`)
      .then(({ data }) => {
        setEnfants(data.enfants);
        setAnnee(data.annee_active);
        if (data.enfants.length) setEnfantId(data.enfants[0].id);
      })
      .catch(() => setErreur('Impossible de charger vos enfants. Vérifiez votre connexion.'))
      .finally(() => setChargement(false));
  }, []);

  useEffect(() => {
    if (!enfantId) return undefined;
    let ignore = false; // ignore une réponse arrivée après un changement d'onglet ou d'enfant
    const cle = `${enfantId}-${onglet}`;
    setDonnees(null);
    setErreur('');
    api.get(`${RACINE}parent/enfants/${enfantId}/${onglet}/`)
      .then(({ data }) => { if (!ignore) setDonnees({ cle, data }); })
      .catch(() => { if (!ignore) setErreur('Chargement impossible pour le moment.'); });
    return () => { ignore = true; };
  }, [enfantId, onglet]);

  const deconnexion = () => {
    // Même principe que les autres espaces : on retire la session, l'identifiant mémorisé reste.
    localStorage.removeItem('access');
    localStorage.removeItem('refresh');
    localStorage.removeItem('user');
    window.location.href = '/login';
  };

  // Les données ne sont affichées que pour l'onglet et l'enfant demandés :
  // évite d'afficher l'ancien contenu (au mauvais format) pendant le changement d'onglet.
  const donnees = brut && brut.cle === `${enfantId}-${onglet}` ? brut.data : null;

  if (chargement) return <div className={styles.page}><p className={styles.vide}>Chargement…</p></div>;

  return (
    <div className={styles.page}>
      <header className={styles.entete}>
        <div>
          <h1>Espace parents</h1>
          {annee && <span>Année {annee}</span>}
        </div>
        <button onClick={deconnexion} className={styles.sortie}>Déconnexion</button>
      </header>

      {enfants.length === 0 ? (
        <p className={styles.vide}>Aucun enfant n'est relié à votre compte. Contactez le secrétariat de l'école.</p>
      ) : (
        <>
          <div className={styles.enfants}>
            {enfants.map((e) => (
              <button key={e.id} onClick={() => setEnfantId(e.id)}
                className={e.id === enfantId ? styles.enfantActif : styles.enfant}>
                <strong>{e.prenom}</strong>
                <small>{e.classe || 'Non inscrit'}</small>
              </button>
            ))}
          </div>

          <nav className={styles.onglets}>
            {ONGLETS.map((o) => (
              <button key={o.id} onClick={() => setOnglet(o.id)}
                className={o.id === onglet ? styles.ongletActif : styles.onglet}>{o.label}</button>
            ))}
          </nav>

          {erreur && <p className={styles.erreur}>{erreur}</p>}
          {!donnees && !erreur && <p className={styles.vide}>Chargement…</p>}

          {donnees && onglet === 'notes' && (
            donnees.notes.length === 0 ? <p className={styles.vide}>Aucune note pour le moment.</p> :
            <ul className={styles.liste}>
              {donnees.notes.map((n) => (
                <li key={n.id}>
                  <div><strong>{n.matiere}</strong><small>{TRIMESTRES[n.trimestre] || n.trimestre} · coef. {n.coefficient}</small></div>
                  <b>{n.valeur} / {n.valeur_max}</b>
                </li>
              ))}
            </ul>
          )}

          {donnees && onglet === 'bulletins' && (
            donnees.bulletins.length === 0 ? <p className={styles.vide}>Aucun bulletin publié pour le moment.</p> :
            <ul className={styles.liste}>
              {donnees.bulletins.map((b) => (
                <li key={b.id}>
                  <div><strong>{TRIMESTRES[b.trimestre] || b.trimestre}</strong><small>{b.annee} · {b.classe}{b.rang ? ` · rang ${b.rang}` : ''}</small></div>
                  <b>{b.moyenne ?? '–'} / {b.bareme}</b>
                </li>
              ))}
            </ul>
          )}

          {donnees && onglet === 'frais' && (
            <>
              <div className={styles.resume}>
                <div><small>À payer</small><b>{formatGNF(donnees.total_du)}</b></div>
                <div><small>Payé</small><b>{formatGNF(donnees.total_paye)}</b></div>
                <div className={donnees.reste > 0 ? styles.reste : styles.solde}><small>Reste</small><b>{formatGNF(donnees.reste)}</b></div>
              </div>
              {donnees.paiements.length === 0 ? <p className={styles.vide}>Aucun paiement enregistré.</p> :
                <ul className={styles.liste}>
                  {donnees.paiements.map((p) => (
                    <li key={p.id}>
                      <div><strong>{p.numero_recu}</strong><small>{p.date} · {p.mode}</small></div>
                      <b>{formatGNF(p.montant)}</b>
                    </li>
                  ))}
                </ul>}
            </>
          )}
          {donnees && onglet === 'presences' && (
            <>
              <div className={styles.resume}>
                <div><small>Absences</small><b>{donnees.resume.absent}</b></div>
                <div><small>Retards</small><b>{donnees.resume.retard}</b></div>
                <div><small>Excusées</small><b>{donnees.resume.excuse}</b></div>
              </div>
              {donnees.evenements.length === 0 ? <p className={styles.vide}>Aucune absence ni retard cette année.</p> :
                <ul className={styles.liste}>
                  {donnees.evenements.map((p) => (
                    <li key={p.id}>
                      <div><strong>{new Date(p.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</strong>
                        {p.remarque && <small>{p.remarque}</small>}</div>
                      <b>{p.statut_label}</b>
                    </li>
                  ))}
                </ul>}
            </>
          )}

          {donnees && onglet === 'emploi' && (
            donnees.creneaux.length === 0 ? <p className={styles.vide}>Emploi du temps non renseigné.</p> :
            [...new Set(donnees.creneaux.map((c) => c.jour))].map((j) => (
              <section key={j}>
                <h3 className={styles.jour}>{JOURS[j]}</h3>
                <ul className={styles.liste}>
                  {donnees.creneaux.filter((c) => c.jour === j).map((c) => (
                    <li key={c.id}>
                      <div><strong>{c.intitule}</strong><small>{c.enseignant}{c.salle ? ` · salle ${c.salle}` : ''}</small></div>
                      <b>{c.debut}–{c.fin}</b>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </>
      )}
    </div>
  );
}