// Bouton à placer sur la fiche / la liste des parents (direction + secrétariat).
// Usage :  <BoutonAccesParent parent={parent} onDone={rechargerListe} />
import { useState } from 'react';
import api from '../../api/api';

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

  const lancer = async () => {
    setErreur('');
    setEnCours(true);
    try {
      const { data } = await api.post(`/api/parents/${parent.id}/acces/`);
      setRes(data);
      onDone?.();
    } catch {
      setErreur("Action impossible. Réessayez.");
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

  return (
    <>
      <button onClick={lancer} disabled={enCours}>
        {parent.a_acces ? "Réinitialiser l'accès" : "Créer l'accès"}
      </button>
      {erreur && <p style={{ color: '#b42318' }}>{erreur}</p>}
      {res && (
        <div role="dialog" style={{ padding: 12, border: '1px solid #c9a227', borderRadius: 10, marginTop: 8 }}>
          <p><b>Identifiant :</b> {res.username}</p>
          <p><b>Mot de passe temporaire :</b> {res.nouveau_mot_de_passe}</p>
          <small>Affiché une seule fois.</small>
          <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
            <a href={`https://wa.me/${numeroWhatsApp(parent.telephone)}?text=${encodeURIComponent(message)}`}
               target="_blank" rel="noreferrer">Envoyer par WhatsApp</a>
            <button onClick={() => navigator.clipboard?.writeText(message)}>Copier le message</button>
            <button onClick={() => setRes(null)}>J'ai noté</button>
          </div>
        </div>
      )}
    </>
  );
}