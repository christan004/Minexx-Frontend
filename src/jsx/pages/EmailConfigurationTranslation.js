/**
 * Language of the Email Configuration page: English or French, as chosen in the header (`_lang`).
 * t('Some text') → the French text below, or the English text.
 * t('{n} companies', { n: 3 }) → values replace {name} placeholders. Text missing here stays in English.
 */
import { getLanguage } from './ApprovalTranslation';

const fr = {
  // Header
  'Settings': 'Paramètres',
  'Email Configuration': 'Configuration des e-mails',
  'Choose who is notified when a company submits a record for a module. The Supervisor receives new submissions to review; the Trace Agent receives the approval or disapproval of submitted data; CC recipients are copied on both.':
    'Choisissez qui est notifié lorsqu’une entreprise soumet un enregistrement pour un module. Le superviseur reçoit les nouvelles soumissions à examiner ; l’agent de traçabilité reçoit l’approbation ou la désapprobation des données soumises ; les destinataires en copie (CC) reçoivent les deux.',
  'Email Configuration is available to Minexx administrators only.': 'La configuration des e-mails est réservée aux administrateurs Minexx.',
  'Loading configurations…': 'Chargement des configurations…',

  // Company and module
  'Company': 'Entreprise',
  'Module': 'Module',
  '{n} company in {country}': '{n} entreprise en {country}',
  '{n} companies in {country}': '{n} entreprises en {country}',
  'No assigned modules': 'Aucun module attribué',
  'No companies are available for {country} on this platform.': 'Aucune entreprise n’est disponible pour {country} sur cette plateforme.',
  'Select a module to configure recipients.': 'Sélectionnez un module pour configurer les destinataires.',

  // Recipients
  'Recipients · {company} · {module}': 'Destinataires · {company} · {module}',
  'No configuration saved: submissions for this company and module are kept for review, but no email is sent until a recipient is saved.':
    'Aucune configuration enregistrée : les soumissions de cette entreprise et de ce module sont conservées pour examen, mais aucun e-mail n’est envoyé tant qu’aucun destinataire n’est enregistré.',
  'This configuration is disabled: no emails are sent for this company and module.': 'Cette configuration est désactivée : aucun e-mail n’est envoyé pour cette entreprise et ce module.',
  'Supervisor Emails': 'E-mails des superviseurs',
  'Responsible Trace Agent Emails': 'E-mails des agents de traçabilité responsables',
  'Each Supervisor receives every new submission and can approve or disapprove it.': 'Chaque superviseur reçoit chaque nouvelle soumission et peut l’approuver ou la désapprouver.',
  'Each Trace Agent receives the outcome when submitted data is approved or disapproved.': 'Chaque agent de traçabilité reçoit le résultat lorsque les données soumises sont approuvées ou désapprouvées.',
  'Search by name or email, or type an address': 'Rechercher par nom ou e-mail, ou saisir une adresse',
  'Add': 'Ajouter',
  'Nobody added yet.': 'Personne n’a encore été ajouté.',
  'Remove {email}': 'Retirer {email}',
  'CC Emails': 'E-mails en copie (CC)',
  'No CC recipients. Press Enter or Add to include an address.': 'Aucun destinataire en copie. Appuyez sur Entrée ou Ajouter pour inclure une adresse.',
  'Send notifications for this company and module': 'Envoyer des notifications pour cette entreprise et ce module',
  'Remove': 'Supprimer',
  'Saving…': 'Enregistrement…',
  'Save configuration': 'Enregistrer la configuration',

  // Messages
  'Enter or select a valid Supervisor email.': 'Saisissez ou sélectionnez un e-mail de superviseur valide.',
  'Enter or select a valid Trace Agent email.': 'Saisissez ou sélectionnez un e-mail d’agent de traçabilité valide.',
  'This address is already in the configuration.': 'Cette adresse figure déjà dans la configuration.',
  'Enter a valid CC email address.': 'Saisissez une adresse e-mail en copie valide.',
  'Select a module and company.': 'Sélectionnez un module et une entreprise.',
  'Press Add to include the typed Supervisor or Trace Agent, or clear the field.': 'Appuyez sur Ajouter pour inclure le superviseur ou l’agent de traçabilité saisi, ou videz le champ.',
  'Add at least one Supervisor or Trace Agent.': 'Ajoutez au moins un superviseur ou un agent de traçabilité.',
  'Remove invalid CC email addresses before saving.': 'Retirez les adresses en copie invalides avant d’enregistrer.',
  'Company email configuration saved.': 'Configuration des e-mails de l’entreprise enregistrée.',
  'Unable to save email configuration.': 'Impossible d’enregistrer la configuration des e-mails.',
  'Remove the {module} email configuration for {company}?': 'Supprimer la configuration des e-mails {module} pour {company} ?',
  'Company email configuration removed.': 'Configuration des e-mails de l’entreprise supprimée.',
  'Unable to remove email configuration.': 'Impossible de supprimer la configuration des e-mails.',
  'Unable to load email delivery history.': 'Impossible de charger l’historique des envois d’e-mails.',
  'Unable to load company modules.': 'Impossible de charger les modules de l’entreprise.',
  'Unable to load configuration history.': 'Impossible de charger l’historique de la configuration.',

  // Saved configuration
  'Saved configuration': 'Configuration enregistrée',
  'No configuration saved': 'Aucune configuration enregistrée',
  'Configuration disabled': 'Configuration désactivée',
  'Configuration active': 'Configuration active',
  'Supervisors': 'Superviseurs',
  'Trace Agents': 'Agents de traçabilité',
  'CC': 'CC',
  'Last change': 'Dernière modification',
  'Revision {n} · {date} by {who}': 'Révision {n} · {date} par {who}',
  'administrator': 'administrateur',

  // Status
  'Not configured': 'Non configuré',
  'Disabled': 'Désactivé',
  'Active': 'Actif',
  'Status': 'Statut',

  // Tabs
  'Coverage': 'Couverture',
  'Coverage · {active}/{total} active': 'Couverture · {active}/{total} actives',
  'Companies using {module} and who receives their notifications.': 'Entreprises utilisant {module} et destinataires de leurs notifications.',
  'this module': 'ce module',
  'No companies for this module in {country}.': 'Aucune entreprise pour ce module en {country}.',
  'Delivery log': 'Journal des envois',
  'Recent notification emails and whether they were delivered.': 'E-mails de notification récents et leur statut de livraison.',
  'Loading email delivery history…': 'Chargement de l’historique des envois…',
  'No delivery events recorded.': 'Aucun envoi enregistré.',
  'Event': 'Événement',
  'Details': 'Détails',
  'Updated': 'Mis à jour',
  'Rows per page': 'Lignes par page',
  'Showing {from}–{to} of {total}': 'Affichage de {from} à {to} sur {total}',
  'Change history': 'Historique des modifications',
  'Changes to the {module} recipients of {company}.': 'Modifications des destinataires {module} de {company}.',
  'Loading configuration history…': 'Chargement de l’historique de la configuration…',
  'No configuration changes recorded.': 'Aucune modification de configuration enregistrée.',
  'Action': 'Action',
  'Previous assignments': 'Attributions précédentes',
  'New assignments': 'Nouvelles attributions',
  'Changed by': 'Modifié par',
  'When': 'Date',
  'Supervisors: {s} · Trace Agents: {t} · CC: {cc}': 'Superviseurs : {s} · Agents de traçabilité : {t} · CC : {cc}',

  // Values from the server
  'sent': 'envoyé',
  'failed': 'échec',
  'pending': 'en attente',
  'sending': 'envoi en cours',
  'skipped': 'ignoré',
  'unknown': 'inconnu',
  'created': 'créée',
  'updated': 'modifiée',
  'disabled': 'désactivée',
  'removed': 'supprimée',
};

const fill = (text, values) => (values
  ? String(text).replace(/\{(\w+)\}/g, (match, key) => (values[key] !== undefined && values[key] !== null ? values[key] : match))
  : text);

export const t = (text, values) => {
  if (getLanguage() === 'fr' && Object.prototype.hasOwnProperty.call(fr, text)) return fill(fr[text], values);
  return fill(text, values);
};

/** Dates in the page's language. */
export const locale = () => (getLanguage() === 'fr' ? 'fr-FR' : undefined);
