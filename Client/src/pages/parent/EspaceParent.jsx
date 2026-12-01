import { useEffect, useMemo, useState } from 'react';
import {
  ClipboardList, FileText, Wallet, CalendarX, Clock, LogOut, Download, Check, Home, ChevronRight, ArrowRight,
} from 'lucide-react';
import api from '../../services/api.js';
import CONFIG from '../../config/config.js';
import { formatGNF } from '../../utils/finance.js';
import styles from '../../theme/pages/parent/EspaceParent.module.css';

// Base de l'API, déduite de l'adresse des parents (parents/ retiré).
const RACINE = String(CONFIG.API_PARENTS || '').replace(/parents\/?$/, '');

const ONGLETS = [
  { id: 'accueil', label: 'Accueil', Icon: Home },
  { id: 'notes', label: 'Notes', Icon: ClipboardList },
  { id: 'bulletins', label: 'Bulletins', Icon: FileText },
  { id: 'frais', label: 'Frais', Icon: Wallet },
  { id: 'presences', label: 'Absences', Icon: CalendarX },
  { id: 'emploi', label: 'Emploi', Icon: Clock },
];
const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const TRIMESTRES = { t1: '1er trimestre', t2: '2e trimestre', t3: '3e trimestre' };
const MODES = { especes: 'Espèces', orange_money: 'Orange Money', mtn_momo: 'MTN MoMo', virement: 'Virement' };

const CLE_VUS = 'parent_bulletins_vus';
const lireVus = () => { try { return JSON.parse(localStorage.getItem(CLE_VUS) || '[]'); } catch { return []; } };
const ecrireVus = (ids) => { try { localStorage.setItem(CLE_VUS, JSON.stringify(ids.slice(-200))); } catch { /* ignoré */ } };

const initiales = (e) => `${e.prenom?.[0] || ''}${e.nom?.[0] || ''}`.toUpperCase();
const arrondi = (n) => (Number.isFinite(n) ? Math.round(n * 100) / 100 : '–');

function Avatar({ enfant, className }) {
  return (
    <span className={className}>
      {enfant.photo ? <img src={enfant.photo} alt="" /> : initiales(enfant)}
    </span>
  );
}

// Bouton de téléchargement : demande un lien temporaire au serveur, puis lance le téléchargement.
function BoutonBulletin({ enfantId, bulletinId }) {
  const [etat, setEtat] = useState('repos'); // repos | charge | erreur
  const telecharger = async () => {
    setEtat('charge');
    try {
      const { data } = await api.get(`${RACINE}parent/enfants/${enfantId}/bulletins/${bulletinId}/pdf/`);
      setEtat('repos');
      window.location.assign(data.url);
    } catch {
      setEtat('erreur');
    }
  };
  return (
    <div className={styles.zonePdf}>
      <button type="button" className={styles.telecharger} onClick={telecharger} disabled={etat === 'charge'}>
        <Download size={18} />
        {etat === 'charge' ? 'Préparation du bulletin…' : 'Télécharger le bulletin (PDF)'}
      </button>
      {etat === 'erreur' && <p className={styles.erreurPdf} role="alert">Téléchargement impossible pour le moment. Réessayez dans un instant.</p>}
    </div>
  );
}

// Reçu PDF : le fichier est protégé par la connexion, donc on le télécharge via l'API puis on l'enregistre.
function BoutonRecu({ enfantId, paiement }) {
  const [etat, setEtat] = useState('repos'); // repos | charge | erreur
  const telecharger = async () => {
    setEtat('charge');
    try {
      const { data } = await api.get(
        `${RACINE}parent/enfants/${enfantId}/paiements/${paiement.id}/recu/`,
        { responseType: 'blob' },
      );
      const url = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
      const lien = document.createElement('a');
      lien.href = url;
      lien.download = `${paiement.numero_recu}.pdf`;
      document.body.appendChild(lien);
      lien.click();
      document.body.removeChild(lien);
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setEtat('repos');
    } catch {
      setEtat('erreur');
    }
  };
  return (
    <button
      type="button" onClick={telecharger} disabled={etat === 'charge'}
      className={etat === 'erreur' ? styles.recuErreur : styles.recuBouton}
      aria-label={`Télécharger le reçu ${paiement.numero_recu}`}
    >
      <Download size={16} />
      <span>{etat === 'charge' ? '…' : etat === 'erreur' ? 'Réessayer' : 'Reçu'}</span>
    </button>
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
  const [onglet, setOnglet] = useState('accueil');
  const [accueil, setAccueil] = useState(null);
  const [vus, setVus] = useState(lireVus);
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
    api.get(`${RACINE}parent/accueil/`)
      .then(({ data }) => setAccueil(data))
      .catch(() => setErreur('Impossible de charger le résumé. Vérifiez votre connexion.'));
  }, []);

  // Ouvrir l'onglet Bulletins marque les bulletins publiés comme « vus » (le point « nouveau » disparaît).
  useEffect(() => {
    if (onglet !== 'bulletins' || !brut || brut.cle !== `${enfantId}-bulletins`) return;
    const ids = (brut.data.bulletins || []).map((b) => b.id);
    const nouveaux = ids.filter((i) => !vus.includes(i));
    if (nouveaux.length) {
      const maj = [...vus, ...nouveaux];
      setVus(maj);
      ecrireVus(maj);
    }
  }, [brut, onglet, enfantId, vus]);

  useEffect(() => {
    if (!enfantId || onglet === 'accueil') return undefined;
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

  // Synthèse : moyenne du dernier trimestre, point fort et point faible (en pourcentage du barème).
  const synthese = useMemo(() => {
    if (!notesParTrimestre.length) return null;
    const dernier = notesParTrimestre[notesParTrimestre.length - 1];
    const parMatiere = dernier.lignes.map((n) => ({ nom: n.matiere, pct: n.valeur / n.valeur_max }));
    const tri = [...parMatiere].sort((a, b) => b.pct - a.pct);
    return {
      moyenne: dernier.moyenne, max: dernier.max, periode: TRIMESTRES[dernier.t],
      fort: tri[0], faible: tri.length > 1 ? tri[tri.length - 1] : null,
    };
  }, [notesParTrimestre]);

  const resume = accueil?.enfants.find((e) => e.id === enfantId) || null;

  // « À voir » : ce qui mérite l'attention du parent, pour tous ses enfants.
  const attentions = useMemo(() => {
    if (!accueil) return [];
    const liste = [];
    accueil.enfants.forEach((e) => {
      const a = e.absences_semaine;
      const nbAbs = (a.absent || 0) + (a.retard || 0);
      if (nbAbs > 0) {
        liste.push({ cle: `abs-${e.id}`, enfantId: e.id, onglet: 'presences',
          texte: `${e.prenom} : ${a.absent || 0} absence(s) et ${a.retard || 0} retard(s) cette semaine` });
      }
      if (e.frais.reste > 0) {
        liste.push({ cle: `fra-${e.id}`, enfantId: e.id, onglet: 'frais',
          texte: `${e.prenom} : ${formatGNF(e.frais.reste)} restent à payer` });
      }
      if (e.dernier_bulletin && !vus.includes(e.dernier_bulletin.id)) {
        liste.push({ cle: `bul-${e.id}`, enfantId: e.id, onglet: 'bulletins',
          texte: `${e.prenom} : bulletin du ${TRIMESTRES[e.dernier_bulletin.trimestre] || 'trimestre'} disponible` });
      }
    });
    return liste;
  }, [accueil, vus]);

  const aller = (id, cible) => { setEnfantId(id); setOnglet(cible); };

  const deconnexion = () => {
    // Même principe que les autres espaces : on retire la session, l'identifiant mémorisé reste.
    localStorage.removeItem('access');
    localStorage.removeItem('refresh');
    localStorage.removeItem('user');
    window.location.href = '/login';
  };

  const libelleOnglet = ONGLETS.find((o) => o.id === onglet)?.label;

  const entete = (
    <header className={styles.hero}>
      <div className={styles.heroHaut}>
        <div className={styles.heroTexte}>
          <p className={styles.salut}>Bonjour{user.first_name ? `, ${user.first_name}` : ''} 👋</p>
          <h1 className={styles.titre}>Espace parents</h1>
        </div>
        <button type="button" className={styles.sortie} onClick={deconnexion} aria-label="Se déconnecter">
          <LogOut size={18} />
          <span>Déconnexion</span>
        </button>
      </div>
      {annee && <span className={styles.pastille}>Année scolaire {annee}</span>}
    </header>
  );

  if (chargement) {
    return (
      <div className={styles.racine}>
        <div className={styles.page}>
          <aside className={styles.lateral}>{entete}</aside>
          <main className={styles.contenu}><Squelette lignes={4} /></main>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.racine}>
      <div className={styles.page}>
        <aside className={styles.lateral}>
          {entete}

          {enfants.length > 0 && (
            <section className={styles.enfants} aria-label="Vos enfants">
              <p className={styles.etiquette}>{enfants.length > 1 ? 'Choisissez un enfant' : 'Votre enfant'}</p>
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
                        <strong>{e.prenom} {e.nom}</strong>
                        <small>{e.classe || 'Non inscrit'}</small>
                      </span>
                      {actif && enfants.length > 1 && <span className={styles.coche}><Check size={13} /></span>}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {enfants.length > 0 && (
            <nav className={styles.nav} aria-label="Sections">
              {ONGLETS.map(({ id, label, Icon }) => (
                <button
                  key={id} type="button" onClick={() => setOnglet(id)}
                  className={id === onglet ? styles.navActif : styles.navItem}
                  aria-current={id === onglet ? 'page' : undefined}
                >
                  <span className={styles.navIcone}>
                    <Icon size={21} />
                    {id === 'bulletins' && attentions.some((a) => a.onglet === 'bulletins') && <i className={styles.point} />}
                  </span>
                  <span>{label}</span>
                </button>
              ))}
            </nav>
          )}
        </aside>

        <main className={styles.contenu} key={`${enfantId}-${onglet}`}>
          {enfants.length === 0 ? (
            <>
              <Vide icone={ClipboardList} texte="Aucun enfant n'est relié à votre compte. Contactez le secrétariat de l'école." />
              {erreur && <p className={styles.erreur}>{erreur}</p>}
            </>
          ) : (
            <>
              {enfant && (
                <div className={styles.entetePage}>
                  <h2>{libelleOnglet}</h2>
                  <p>{enfant.prenom} {enfant.nom}{enfant.classe ? ` · ${enfant.classe}` : ''}</p>
                </div>
              )}
              <div className={styles.grille}>
            {erreur && <p className={styles.erreur} role="alert">{erreur}</p>}
            {!donnees && !erreur && onglet !== 'accueil' && <Squelette lignes={4} />}

            {onglet === 'accueil' && !resume && !erreur && <Squelette lignes={4} />}

            {onglet === 'accueil' && resume && (
              <>
                {attentions.length > 0 ? (
                  <section className={styles.attention} aria-label="À voir">
                    <h2>À voir</h2>
                    <ul>
                      {attentions.map((a) => (
                        <li key={a.cle}>
                          <button type="button" onClick={() => aller(a.enfantId, a.onglet)}>
                            <span>{a.texte}</span>
                            <ArrowRight size={16} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : (
                  <section className={styles.toutVa}>
                    <span className={styles.toutVaIcone}><Check size={20} /></span>
                    <div>
                      <strong>Tout est en ordre</strong>
                      <p>Aucune absence cette semaine et aucun frais en attente.</p>
                    </div>
                  </section>
                )}

                <div className={styles.accueilGrille}>
                  <button type="button" className={styles.carteLien} onClick={() => setOnglet('emploi')}>
                    <span className={styles.carteTitre}><Clock size={16} /> Prochain cours <ChevronRight size={16} /></span>
                    {resume.prochain_cours ? (
                      <>
                        <span className={styles.gros}>{resume.prochain_cours.intitule}</span>
                        <span className={styles.sous}>
                          {resume.prochain_cours.quand} · {resume.prochain_cours.debut}–{resume.prochain_cours.fin}
                          {resume.prochain_cours.salle ? ` · salle ${resume.prochain_cours.salle}` : ''}
                        </span>
                      </>
                    ) : <span className={styles.sous}>Emploi du temps non renseigné.</span>}
                  </button>

                  <button type="button" className={styles.carteLien} onClick={() => setOnglet('notes')}>
                    <span className={styles.carteTitre}><ClipboardList size={16} /> Dernière note <ChevronRight size={16} /></span>
                    {resume.derniere_note ? (
                      <>
                        <span className={styles.gros}>
                          {arrondi(resume.derniere_note.valeur)}<small> / {resume.derniere_note.valeur_max}</small>
                        </span>
                        <span className={styles.sous}>
                          {resume.derniere_note.matiere}
                          {resume.moyenne ? ` · moyenne ${arrondi(resume.moyenne.valeur)}/${resume.moyenne.valeur_max}` : ''}
                        </span>
                      </>
                    ) : <span className={styles.sous}>Aucune note pour le moment.</span>}
                  </button>

                  <button type="button" className={styles.carteLien} onClick={() => setOnglet('presences')}>
                    <span className={styles.carteTitre}><CalendarX size={16} /> Cette semaine <ChevronRight size={16} /></span>
                    <span className={styles.miniTuiles}>
                      <span><b>{resume.absences_semaine.absent}</b><small>Absences</small></span>
                      <span><b>{resume.absences_semaine.retard}</b><small>Retards</small></span>
                      <span><b>{resume.absences_semaine.excuse}</b><small>Excusées</small></span>
                    </span>
                  </button>

                  <button type="button" className={styles.carteLien} onClick={() => setOnglet('frais')}>
                    <span className={styles.carteTitre}><Wallet size={16} /> Frais de scolarité <ChevronRight size={16} /></span>
                    {resume.frais.total_du > 0 ? (
                      <>
                        <span className={styles.gros}>
                          {resume.frais.reste > 0 ? formatGNF(resume.frais.reste) : 'Tout est réglé ✓'}
                        </span>
                        <span className={styles.sous}>
                          {resume.frais.reste > 0 ? 'restent à payer' : `${formatGNF(resume.frais.total_paye)} payés`}
                        </span>
                        <span className={styles.miniBarre}>
                          <span style={{ width: `${Math.min(100, Math.round((resume.frais.total_paye / resume.frais.total_du) * 100))}%` }} />
                        </span>
                      </>
                    ) : <span className={styles.sous}>Aucun frais enregistré.</span>}
                  </button>

                  {resume.dernier_bulletin && (
                    <button type="button" className={styles.carteLien} onClick={() => setOnglet('bulletins')}>
                      <span className={styles.carteTitre}><FileText size={16} /> Dernier bulletin <ChevronRight size={16} /></span>
                      <span className={styles.gros}>
                        {resume.dernier_bulletin.moyenne ?? '–'}<small> / {resume.dernier_bulletin.bareme}</small>
                      </span>
                      <span className={styles.sous}>
                        {TRIMESTRES[resume.dernier_bulletin.trimestre]}
                        {resume.dernier_bulletin.rang ? ` · rang ${resume.dernier_bulletin.rang}` : ''}
                      </span>
                    </button>
                  )}
                </div>
              </>
            )}

            {donnees && onglet === 'notes' && (
              notesParTrimestre.length === 0
                ? <Vide icone={ClipboardList} texte={`Aucune note pour ${enfant?.prenom || 'votre enfant'} pour le moment.`} />
                : [synthese && (
                  <div key="synthese" className={styles.synthese}>
                    <div><small>Moyenne · {synthese.periode}</small><b>{arrondi(synthese.moyenne)}<em> / {synthese.max}</em></b></div>
                    <div><small>Point fort</small><b className={styles.petitTitre}>{synthese.fort.nom}</b></div>
                    {synthese.faible && <div><small>À renforcer</small><b className={styles.petitTitre}>{synthese.faible.nom}</b></div>}
                  </div>
                ), ...notesParTrimestre.map((g) => (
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
                ))]
            )}

            {donnees && onglet === 'bulletins' && (
              donnees.bulletins.length === 0
                ? <Vide icone={FileText} texte={donnees.en_attente > 0
                  ? `${donnees.en_attente} bulletin(s) en préparation : il apparaîtra ici dès que l'école l'aura publié.`
                  : "Aucun bulletin disponible pour le moment."} />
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
                    <BoutonBulletin enfantId={enfantId} bulletinId={b.id} />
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
                              <span className={styles.recuDroite}>
                                <span className={styles.recu}>{p.numero_recu}</span>
                                <BoutonRecu enfantId={enfantId} paiement={p} />
                              </span>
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
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}