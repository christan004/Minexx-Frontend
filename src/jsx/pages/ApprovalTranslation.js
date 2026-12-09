/**
 * Language of the Approvals page: English or French, as chosen in the header (`_lang`).
 * tr('Some text') → the French text below, or the English text.
 * tr('{n} records', { n: 3 }) → values replace {name} placeholders. Text missing here stays in English.
 */
const fr = {
  'Approvals': 'Approbations',
  'Overview': "Vue d'ensemble",
  'My submissions': 'Mes soumissions',
  'To review': 'À examiner',
  'Refresh': 'Actualiser',
  'Refreshing…': 'Actualisation…',
  'Waiting for review': 'En attente d’examen',
  'Waiting 7 days or more': 'En attente depuis 7 jours ou plus',
  'Companies with pending work': 'Entreprises avec des dossiers en attente',
  'Decided this session': 'Décidés pendant cette session',
  'Choose what to review': 'Choisir ce qu’il faut examiner',
  'Company': 'Entreprise',
  'All companies (overview)': "Toutes les entreprises (vue d'ensemble)",
  '{name} ({n} pending)': '{name} ({n} en attente)',
  'Back to overview': "Retour à la vue d'ensemble",
  'Companies and modules come from Email Configuration. Only records waiting for a decision are listed; module pages keep their own Approve, Disapprove and Edit buttons.':
    'Les entreprises et les modules viennent de la Configuration des e-mails. Seuls les dossiers en attente de décision sont listés ; les pages des modules gardent leurs propres boutons Approuver, Désapprouver et Modifier.',
  '{n} pending records belong to a company or module not set up in Email Configuration, so they are not listed here.':
    '{n} dossiers en attente appartiennent à une entreprise ou un module non configuré dans la Configuration des e-mails ; ils ne sont pas listés ici.',
  '1 pending record belongs to a company or module not set up in Email Configuration, so it is not listed here.':
    '1 dossier en attente appartient à une entreprise ou un module non configuré dans la Configuration des e-mails ; il n’est pas listé ici.',
  'Pending by company and module': 'En attente par entreprise et par module',
  'Click a number to open that list. An empty cell means the module is not assigned to that company.':
    'Cliquez sur un nombre pour ouvrir cette liste. Une case vide signifie que le module n’est pas attribué à cette entreprise.',
  'No companies to show': 'Aucune entreprise à afficher',
  'No company has a module in Email Configuration yet.': 'Aucune entreprise n’a encore de module dans la Configuration des e-mails.',
  'Total': 'Total',
  'Not assigned': 'Non attribué',
  '{n} pending {module} for {company}': '{n} {module} en attente pour {company}',
  '{company} · pending records': '{company} · dossiers en attente',
  'All': 'Tous',
  'Select all': 'Tout sélectionner',
  'Approve selected ({n})': 'Approuver la sélection ({n})',
  'Search records': 'Rechercher des dossiers',
  'Search reference, module or submitter': 'Rechercher une référence, un module ou un auteur',
  'Oldest first': 'Les plus anciens d’abord',
  'All caught up': 'Tout est à jour',
  'Nothing waiting for {where}.': 'Rien en attente pour {where}.',
  'Select': 'Sélectionner',
  'Reference': 'Référence',
  'Module': 'Module',
  'Submitted by': 'Soumis par',
  'Submitted on': 'Soumis le',
  'Waiting': 'Attente',
  'Why pending': 'Motif de l’attente',
  'Action': 'Action',
  'Status': 'Statut',
  'Today': "Aujourd'hui",
  '1 day': '1 jour',
  '{n} days': '{n} jours',
  'New': 'Nouveau',
  'Resubmitted': 'Resoumis',
  'Approve': 'Approuver',
  'Disapprove': 'Désapprouver',
  'Edit': 'Modifier',
  'Approve {ref}': 'Approuver {ref}',
  'Disapprove {ref}': 'Désapprouver {ref}',
  'Edit {ref}': 'Modifier {ref}',
  'Select {ref}': 'Sélectionner {ref}',
  'Open export review': 'Ouvrir la revue de l’export',
  'Approving {ref}…': 'Approbation de {ref}…',
  'Undo': 'Annuler',
  'Record review': 'Examen du dossier',
  'Close review panel': 'Fermer le panneau d’examen',
  'Photos and documents': 'Photos et documents',
  'Not uploaded': 'Non téléversé',
  'Open document': 'Ouvrir le document',
  'Could not load the file': 'Impossible de charger le fichier',
  'History': 'Historique',
  'After a decision the next pending record opens.': 'Après une décision, le dossier suivant s’ouvre.',
  'Disapprove {ref}?': 'Désapprouver {ref} ?',
  'The reason goes to the Trace Agent in the Not Approved email, with the steps to correct and resubmit.':
    'Le motif est envoyé à l’Agent de traçabilité dans l’e-mail « Non approuvé », avec les étapes pour corriger et resoumettre.',
  'Photo unclear': 'Photo floue',
  'Document missing': 'Document manquant',
  'Weight does not match': 'Le poids ne correspond pas',
  'Wrong mine or pit': 'Mauvaise mine ou fosse',
  'Duplicate record': 'Dossier en double',
  'Reason (required)': 'Motif (obligatoire)',
  'Cancel': 'Annuler',
  'Disapprove and notify': 'Désapprouver et notifier',
  'Disapproving…': 'Désapprobation…',
  'Approve {n} records?': 'Approuver {n} dossiers ?',
  'Each Trace Agent gets one summary email for these records, not one email per record.':
    'Chaque Agent de traçabilité reçoit un seul e-mail récapitulatif pour ces dossiers, et non un e-mail par dossier.',
  'Approve all': 'Tout approuver',
  'Approving…': 'Approbation…',
  'Approved {ok} of {n} records. One summary email was sent per company and module.':
    '{ok} dossiers sur {n} approuvés. Un e-mail récapitulatif a été envoyé par entreprise et par module.',
  'Saved {ref}': '{ref} enregistré',
  'Your changes are saved and the record is pending again. Approve it now?':
    'Vos modifications sont enregistrées et le dossier est de nouveau en attente. L’approuver maintenant ?',
  'Keep pending': 'Laisser en attente',
  'Approve now': 'Approuver maintenant',
  'Records you submitted, or that you correct as Trace Agent.': 'Dossiers que vous avez soumis, ou que vous corrigez en tant qu’Agent de traçabilité.',
  'No submissions found': 'Aucune soumission trouvée',
  'Corrected record fields (JSON)': 'Champs corrigés du dossier (JSON)',
  'Resubmit for approval': 'Resoumettre pour approbation',
  'Submitting…': 'Envoi…',
  'Supervisor access required': 'Accès superviseur requis',
  'Only users with the supervisor role can open Approvals.': 'Seuls les utilisateurs ayant le rôle de superviseur peuvent ouvrir les Approbations.',
  'Could not load the companies from Email Configuration.': 'Impossible de charger les entreprises de la Configuration des e-mails.',
  'Try again': 'Réessayer',
  'Unable to load approvals.': 'Impossible de charger les approbations.',
  'Unable to approve.': 'Impossible d’approuver.',
  'Unable to save the decision.': 'Impossible d’enregistrer la décision.',
  'Unable to open this record.': 'Impossible d’ouvrir ce dossier.',
  'Unable to resubmit this record.': 'Impossible de resoumettre ce dossier.',
  'Corrected record must be valid JSON.': 'Le dossier corrigé doit être un JSON valide.',
  'Corrections resubmitted for approval.': 'Corrections resoumises pour approbation.',
  'Submitted': 'Soumis',
  'Approved': 'Approuvé',
  'Disapproved': 'Désapprouvé',
  'Edited by supervisor': 'Modifié par le superviseur',
  'Changed after approval': 'Modifié après approbation',
  'Edited': 'Modifié',
  'System': 'Système',
  'Pending Approval': 'En attente d’approbation',
  'Not Approved': 'Non approuvé',
};

export const getLanguage = () => {
  try { return localStorage.getItem('_lang') === 'fr' ? 'fr' : 'en'; } catch (e) { return 'en'; }
};

const fill = (text, values) => (values
  ? String(text).replace(/\{(\w+)\}/g, (match, key) => (values[key] !== undefined && values[key] !== null ? values[key] : match))
  : text);

export const tr = (text, values) => {
  if (getLanguage() === 'fr' && Object.prototype.hasOwnProperty.call(fr, text)) return fill(fr[text], values);
  return fill(text, values);
};
