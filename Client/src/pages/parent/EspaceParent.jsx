import { useEffect, useMemo, useState } from 'react';
import {
  ClipboardList, FileText, Wallet, CalendarX, Clock, LogOut, Download, Check,
} from 'lucide-react';
import api from '../../services/api.js';
import CONFIG from '../../config/config.js';
import { formatGNF } from '../../utils/finance.js';
import styles from '../../theme/pages/parent/EspaceParent.module.css';

// Base de l'API, déduite de l'adresse des parents (parents/ retiré).
const RACINE = String(CONFIG.API_PARENTS || '').replace(/parents\/?$/, '');

const ONGLETS = [
  { id: 'notes', label: 'Notes', Icon: ClipboardList },
  { id: 'bulletins', label: 'Bulletins', Icon: FileText },
  { id: 'frais', label: 'Frais', Icon: Wallet },
  { id: 'presences', label: 'Absences', Icon: CalendarX },
  { id: 'emploi', label: 'Emploi', Icon: Clock },
];
const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const TRIMESTRES = { t1: '1er trimestre', t2: '2e trimestre', t3: '3e trimestre' };
const MODES = { especes: 'Espèces', orange_money: 'Orange Money', mtn_momo: 'MTN MoMo', virement: 'Virement' };

const initiales = (e) => `${e.prenom?.[0] || ''}${e.nom?.[0] || ''}`.toUpperCase();
const arrondi = (n) => (Number.isFinite(n) ? Math.round(n * 100) / 100 : '–');

function Avatar({ enfant, className }) {
  return (
    <span className={className}>
      {enfant.photo ? <img src={enfant.photo} alt="" /> : initiales(enfant)}
    </span>
  );
}

function Squelette({ lignes = 3 }) {
  return (
    <div className={styles.squelette} aria-hidden="true">
      {Array.from({ length: lignes }).map((_, i) => <span key={i} />)}
    </div>
  );
}

function Vide({ icone: Icone, texte }) {
  return (
    <div className={styles.vide}>
      <span className={styles.videIcone}><Icone size={22} /></span>
      <p>{texte}</p>
    </div>
  );
}

export default function EspaceParent() {
  const user = JSON.parse(localStorage.getItem('user') || '{}');
  const [enfants, setEnfants] = useState([]);
  const [annee, setAnnee] = useState(null);
  const [enfantId, setEnfantId] = useState(null);
  const [onglet, setOnglet] = useState('notes');
  const [brut, setBrut] = useState(null);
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
    setBrut(null);
    setErreur('');
    api.get(`${RACINE}parent/enfants/${enfantId}/${onglet}/`)
      .then(({ data }) => { if (!ignore) setBrut({ cle, data }); })
      .catch(() => { if (!ignore) setErreur('Chargement impossible pour le moment.'); });
    return () => { ignore = true; };
  }, [enfantId, onglet]);

  // Les données ne sont affichées que pour l'onglet et l'enfant demandés.
  const donnees = brut && brut.cle === `${enfantId}-${onglet}` ? brut.data : null;
  const enfant = enfants.find((e) => e.id === enfantId);

  // Notes regroupées par trimestre, avec la moyenne pondérée de chaque période.
  const notesParTrimestre = useMemo(() => {
    if (!donnees?.notes) return [];
    return ['t1', 't2', 't3']
      .map((t) => {
        const lignes = donnees.notes.filter((n) => n.trimestre === t);
        const coefs = lignes.reduce((s, n) => s + n.coefficient, 0);
        const moyenne = coefs ? lignes.reduce((s, n) => s + n.valeur * n.coefficient, 0) / coefs : null;
        return { t, lignes, moyenne, max: lignes[0]?.valeur_max };
      })
      .filter((g) => g.lignes.length);
  }, [donnees]);

  const deconnexion = () => {
    // Même principe que les autres espaces : on retire la session, l'identifiant mémorisé reste.
    localStorage.removeItem('access');
    localStorage.removeItem('refresh');
    localStorage.removeItem('user');
    window.location.href = '/login';
  };

  if (chargement) {
    return (
      <div className={styles.page}>
        <header className={styles.hero} />
        <main className={styles.contenu}><Squelette lignes={4} /></main>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.heroHaut}>
          <div>
            <p className={styles.salut}>Bonjour{user.first_name ? `, ${user.first_name}` : ''} 👋</p>
            <h1 className={styles.titre}>Espace parents</h1>
          </div>
          <button type="button" className={styles.sortie} onClick={deconnexion} aria-label="Se déconnecter">
            <LogOut size={18} />
          </button>
        </div>
        {annee && <span className={styles.pastille}>Année scolaire {annee}</span>}
      </header>

      {enfants.length === 0 ? (
        <main className={styles.contenu}>
          <Vide icone={ClipboardList} texte="Aucun enfant n'est relié à votre compte. Contactez le secrétariat de l'école." />
          {erreur && <p className={styles.erreur}>{erreur}</p>}
        </main>
      ) : (
        <>
          <section className={styles.enfants} aria-label="Vos enfants">
            {enfants.length > 1 && <p className={styles.etiquette}>Choisissez un enfant</p>}
            <div className={enfants.length > 1 ? styles.rail : styles.railUnique} role="tablist">
              {enfants.map((e) => {
                const actif = e.id === enfantId;
                return (
                  <button
                    key={e.id} type="button" role="tab" aria-selected={actif}
                    className={actif ? styles.carteEnfantActive : styles.carteEnfant}
                    onClick={() => setEnfantId(e.id)}
                  >
                    <Avatar enfant={e} className={styles.avatar} />
                    <span className={styles.enfantTexte}>
                      <strong>{e.prenom}</strong>
                      <small>{e.classe || 'Non inscrit'}</small>
                    </span>
                    {actif && enfants.length > 1 && <span className={styles.coche}><Check size={13} /></span>}
                  </button>
                );
              })}
            </div>
          </section>

          <main className={styles.contenu} key={`${enfantId}-${onglet}`}>
            {erreur && <p className={styles.erreur} role="alert">{erreur}</p>}
            {!donnees && !erreur && <Squelette lignes={4} />}

            {donnees && onglet === 'notes' && (
              notesParTrimestre.length === 0
                ? <Vide icone={ClipboardList} texte={`Aucune note pour ${enfant?.prenom || 'votre enfant'} pour le moment.`} />
                : notesParTrimestre.map((g) => (
                  <section key={g.t} className={styles.bloc}>
                    <div className={styles.blocEntete}>
                      <h2>{TRIMESTRES[g.t]}</h2>
                      <span className={styles.moyenne}>Moyenne {arrondi(g.moyenne)}<small> / {g.max}</small></span>
                    </div>
                    <ul className={styles.liste}>
                      {g.lignes.map((n) => {
                        const bon = n.valeur / n.valeur_max >= 0.5;
                        return (
                          <li key={n.id}>
                            <span className={styles.ligneTexte}>
                              <strong>{n.matiere}</strong>
                              <small>Coefficient {n.coefficient}</small>
                            </span>
                            <span className={bon ? styles.noteBonne : styles.noteFaible}>
                              {arrondi(n.valeur)}<small>/{n.valeur_max}</small>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))
            )}

            {donnees && onglet === 'bulletins' && (
              donnees.bulletins.length === 0
                ? <Vide icone={FileText} texte="Aucun bulletin publié pour le moment. Vous serez prévenu dès sa publication par l'école." />
                : donnees.bulletins.map((b) => (
                  <article key={b.id} className={styles.carteBulletin}>
                    <div>
                      <p className={styles.petit}>{b.annee} · {b.classe}</p>
                      <h2>{TRIMESTRES[b.trimestre] || b.trimestre}</h2>
                      {b.rang ? <span className={styles.rang}>Rang {b.rang}</span> : null}
                    </div>
                    <div className={styles.grosseNote}>
                      <b>{b.moyenne ?? '–'}</b><small>/ {b.bareme}</small>
                    </div>
                    {typeof b.pdf === 'string' && b.pdf.startsWith('http') && (
                      <a className={styles.telecharger} href={b.pdf} target="_blank" rel="noreferrer">
                        <Download size={16} /> Télécharger le bulletin
                      </a>
                    )}
                  </article>
                ))
            )}

            {donnees && onglet === 'frais' && (() => {
              const pct = donnees.total_du > 0 ? Math.min(100, Math.round((donnees.total_paye / donnees.total_du) * 100)) : 0;
              return (
                <>
                  <section className={styles.carteFrais}>
                    <p className={styles.petit}>Reste à payer</p>
                    <p className={donnees.reste > 0 ? styles.resteMontant : styles.soldeMontant}>
                      {donnees.reste > 0 ? formatGNF(donnees.reste) : 'Tout est réglé ✓'}
                    </p>
                    <div className={styles.barre} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                      <span style={{ width: `${pct}%` }} />
                    </div>
                    <div className={styles.dueLignes}>
                      <div><small>Total dû</small><b>{formatGNF(donnees.total_du)}</b></div>
                      <div><small>Déjà payé</small><b>{formatGNF(donnees.total_paye)}</b></div>
                      <div><small>Payé</small><b>{pct} %</b></div>
                    </div>
                  </section>

                  <section className={styles.bloc}>
                    <div className={styles.blocEntete}><h2>Reçus de paiement</h2></div>
                    {donnees.paiements.length === 0
                      ? <Vide icone={Wallet} texte="Aucun paiement enregistré." />
                      : (
                        <ul className={styles.liste}>
                          {donnees.paiements.map((p) => (
                            <li key={p.id}>
                              <span className={styles.ligneTexte}>
                                <strong>{formatGNF(p.montant)}</strong>
                                <small>{new Date(p.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })} · {MODES[p.mode] || p.mode}</small>
                              </span>
                              <span className={styles.recu}>{p.numero_recu}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                  </section>
                </>
              );
            })()}

            {donnees && onglet === 'presences' && (
              <>
                <div className={styles.tuiles}>
                  <div className={styles.tuile}><b>{donnees.resume.absent}</b><small>Absences</small></div>
                  <div className={styles.tuile}><b>{donnees.resume.retard}</b><small>Retards</small></div>
                  <div className={styles.tuile}><b>{donnees.resume.excuse}</b><small>Excusées</small></div>
                </div>
                {donnees.evenements.length === 0
                  ? <Vide icone={Check} texte="Aucune absence ni retard cette année. Bravo !" />
                  : (
                    <section className={styles.bloc}>
                      <ul className={styles.liste}>
                        {donnees.evenements.map((p) => (
                          <li key={p.id}>
                            <span className={styles.ligneTexte}>
                              <strong>{new Date(p.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</strong>
                              {p.remarque && <small>{p.remarque}</small>}
                            </span>
                            <span className={`${styles.badge} ${styles[`badge_${p.statut}`] || ''}`}>{p.statut_label}</span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
              </>
            )}

            {donnees && onglet === 'emploi' && (
              donnees.creneaux.length === 0
                ? <Vide icone={Clock} texte="L'emploi du temps n'est pas encore renseigné." />
                : [...new Set(donnees.creneaux.map((c) => c.jour))].map((j) => (
                  <section key={j} className={styles.bloc}>
                    <div className={styles.blocEntete}><h2>{JOURS[j]}</h2></div>
                    <ul className={styles.liste}>
                      {donnees.creneaux.filter((c) => c.jour === j).map((c) => (
                        <li key={c.id}>
                          <span className={styles.heure}>{c.debut}<small>{c.fin}</small></span>
                          <span className={styles.ligneTexte}>
                            <strong>{c.intitule}</strong>
                            <small>{[c.enseignant, c.salle && `salle ${c.salle}`].filter(Boolean).join(' · ')}</small>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))
            )}
          </main>

          <nav className={styles.nav} aria-label="Sections">
            {ONGLETS.map(({ id, label, Icon }) => (
              <button
                key={id} type="button" onClick={() => setOnglet(id)}
                className={id === onglet ? styles.navActif : styles.navItem}
                aria-current={id === onglet ? 'page' : undefined}
              >
                <Icon size={21} />
                <span>{label}</span>
              </button>
            ))}
          </nav>
        </>
      )}
    </div>
  );
}