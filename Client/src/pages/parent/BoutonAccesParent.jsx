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
    try {
      await navigator.clipboard.writeText(message);
      setCopie(true);
    } catch {
      setErreur('Copie impossible : sélectionnez le texte à la main.');
    }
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
            <div>
              <span className={styles.etiquette}>Identifiant</span>
              <span className={styles.valeur}>{res.username}</span>
            </div>
            <div>
              <span className={styles.etiquette}>Mot de passe temporaire</span>
              <span className={styles.valeur}>{res.nouveau_mot_de_passe}</span>
            </div>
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