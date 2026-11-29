// Bouton à placer sur la fiche / la liste des parents (direction + secrétariat).
// Usage :  <BoutonAccesParent parent={parent} onDone={rechargerListe} />
import { useState } from 'react';
import { Copy, MessageCircle, Check, KeyRound } from 'lucide-react';
import api from '../../services/api.js';
import CONFIG from '../../config/config.js';
import styles from '../../theme/pages/parent/BoutonAccesParent.module.css';

// Numéro guinéen (9 chiffres) -> format international pour WhatsApp.
function numeroWhatsApp(tel) {
  const c = String(tel || '').replace(/\D/g, '');
  if (c.startsWith('224')) return c;
  return c.length === 9 ? `224${c}` : c;
}

// Copie dans le presse-papiers, avec repli pour les navigateurs qui refusent l'API moderne.
async function copierTexte(texte) {
  try {
    await navigator.clipboard.writeText(texte);
    return true;
  } catch {
    try {
      const zone = document.createElement('textarea');
      zone.value = texte;
      zone.style.position = 'fixed';
      zone.style.opacity = '0';
      document.body.appendChild(zone);
      zone.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(zone);
      return ok;
    } catch {
      return false;
    }
  }
}

function ChampCopiable({ etiquette, valeur }) {
  const [copie, setCopie] = useState(false);
  const copier = async () => {
    if (await copierTexte(valeur)) {
      setCopie(true);
      setTimeout(() => setCopie(false), 1800);
    }
  };
  return (
    <div className={styles.champ}>
      <span className={styles.etiquette}>{etiquette}</span>
      <div className={styles.ligneValeur}>
        <span className={styles.valeur}>{valeur}</span>
        <button type="button" className={copie ? styles.copieOk : styles.copier} onClick={copier}
          aria-label={`Copier ${etiquette.toLowerCase()}`}>
          {copie ? <Check size={15} /> : <Copy size={15} />}
          {copie ? 'Copié' : 'Copier'}
        </button>
      </div>
    </div>
  );
}

export default function BoutonAccesParent({ parent, onDone }) {
  const [res, setRes] = useState(null);
  const [erreur, setErreur] = useState('');
  const [enCours, setEnCours] = useState(false);
  const [copie, setCopie] = useState(false);

  const lancer = async () => {
    setErreur('');
    setCopie(false);
    setEnCours(true);
    try {
      const { data } = await api.post(`${CONFIG.API_PARENTS}${parent.id}/acces/`);
      setRes(data);
      onDone?.();
    } catch {
      setErreur('Action impossible. Réessayez.');
    } finally {
      setEnCours(false);
    }
  };

  const message = res
    ? `Bonjour ${parent.prenom || ''} ${parent.nom || ''},\n` +
      `Voici votre accès à l'espace parents de l'école (notes, bulletins, absences, frais).\n\n` +
      `Lien : ${window.location.origin}\nIdentifiant : ${res.username}\nMot de passe temporaire : ${res.nouveau_mot_de_passe}\n\n` +
      `Vous devrez choisir un nouveau mot de passe à la première connexion. ` +
      `Astuce : dans Chrome, menu ⋮ puis « Ajouter à l'écran d'accueil ».`
    : '';

  const copier = async () => {
    if (await copierTexte(message)) setCopie(true);
    else setErreur('Copie impossible : sélectionnez le texte à la main.');
  };

  return (
    <div className={styles.zone}>
      <button type="button" className={styles.principal} onClick={lancer} disabled={enCours}>
        <KeyRound size={15} />
        {enCours ? 'Patientez...' : parent.a_acces ? "Réinitialiser l'accès" : "Créer l'accès"}
      </button>

      {erreur && <p className={styles.erreur} role="alert">{erreur}</p>}

      {res && (
        <div className={styles.boite} role="status">
          <div className={styles.identifiants}>
            <ChampCopiable etiquette="Identifiant" valeur={res.username} />
            <ChampCopiable etiquette="Mot de passe temporaire" valeur={res.nouveau_mot_de_passe} />
          </div>
          <p className={styles.note}>
            Affiché une seule fois. Le parent devra choisir son propre mot de passe à la première connexion.
          </p>
          <div className={styles.actions}>
            <a
              className={styles.whatsapp}
              href={`https://wa.me/${numeroWhatsApp(parent.telephone)}?text=${encodeURIComponent(message)}`}
              target="_blank" rel="noreferrer"
            >
              <MessageCircle size={15} /> Envoyer par WhatsApp
            </a>
            <button type="button" className={styles.secondaire} onClick={copier}>
              {copie ? <Check size={15} /> : <Copy size={15} />} {copie ? 'Copié' : 'Copier le message'}
            </button>
            <button type="button" className={styles.discret} onClick={() => setRes(null)}>J'ai noté</button>
          </div>
        </div>
      )}
    </div>
  );
}