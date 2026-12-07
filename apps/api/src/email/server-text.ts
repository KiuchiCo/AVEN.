/**
 * The few server-written sentences that are addressed to one person and so can follow that person's interface language
 * (User.language: en, es, fr, de; empty means English): the notification summary email and the Knowledge review reminder.
 * Anything a member wrote stays as they wrote it. Other server text (error messages, activity messages stored for everyone,
 * starter templates) is English only; see the localisation inventory in docs/release/AGENT-3-REPORT.md.
 */
export type ServerLanguage = 'en' | 'es' | 'fr' | 'de';
export const serverLanguage = (value: string | null | undefined): ServerLanguage => (value === 'es' || value === 'fr' || value === 'de' ? value : 'en');

type Words = {
  /** Singular or plural noun phrase for n updates, e.g. "3 new updates". */
  updates: (n: number) => string;
  there: string;
  hi: (name: string) => string;
  /** Subject: "AVEN: 3 new updates in Workspace". */
  subject: (n: number, workspace: string | null) => string;
  textIntro: (n: number) => string;
  htmlIntro: (n: number) => string;
  more: (extra: number) => string;
  moreWithLink: (extra: number, link: string) => string;
  openInbox: string;
  openInboxWithLink: (link: string) => string;
  footerText: (link: string) => string;
  footerLead: string;
  footerLink: string;
  reminderOverdue: (title: string, due: string | null) => string;
  reminderDue: (title: string, due: string | null) => string;
};

const words: Record<ServerLanguage, Words> = {
  en: {
    updates: (n) => `${n} new ${n === 1 ? 'update' : 'updates'}`, there: 'there', hi: (name) => `Hi ${name},`,
    subject: (n, ws) => `AVEN: ${n} new ${n === 1 ? 'update' : 'updates'}${ws ? ` in ${ws}` : ''}`,
    textIntro: (n) => `You have ${n} new ${n === 1 ? 'update' : 'updates'} in AVEN:`, htmlIntro: (n) => `you have ${n} new ${n === 1 ? 'update' : 'updates'}.`,
    more: (extra) => `…and ${extra} more in your Inbox.`, moreWithLink: (extra, link) => `…and ${extra} more in your Inbox: ${link}`,
    openInbox: 'Open your Inbox', openInboxWithLink: (link) => `Open your Inbox: ${link}`,
    footerText: (link) => `You’re getting this because email notifications are on. Turn them off in Settings: ${link}`, footerLead: 'You’re getting this because email notifications are on.', footerLink: 'Change this in Settings',
    reminderOverdue: (title, due) => `Knowledge item “${title}” is overdue for review${due ? ` (${due})` : ''}`, reminderDue: (title, due) => `Knowledge item “${title}” is due for review${due ? ` (${due})` : ''}`,
  },
  de: {
    updates: (n) => `${n} ${n === 1 ? 'neue Aktualisierung' : 'neue Aktualisierungen'}`, there: '', hi: (name) => (name ? `Hallo ${name},` : 'Hallo,'),
    subject: (n, ws) => `AVEN: ${n} ${n === 1 ? 'neue Aktualisierung' : 'neue Aktualisierungen'}${ws ? ` in ${ws}` : ''}`,
    textIntro: (n) => `Du hast ${n} ${n === 1 ? 'neue Aktualisierung' : 'neue Aktualisierungen'} in AVEN:`, htmlIntro: (n) => `du hast ${n} ${n === 1 ? 'neue Aktualisierung' : 'neue Aktualisierungen'}.`,
    more: (extra) => `…und ${extra} weitere in deinem Posteingang.`, moreWithLink: (extra, link) => `…und ${extra} weitere in deinem Posteingang: ${link}`,
    openInbox: 'Posteingang öffnen', openInboxWithLink: (link) => `Posteingang öffnen: ${link}`,
    footerText: (link) => `Du erhältst diese E-Mail, weil E-Mail-Benachrichtigungen eingeschaltet sind. Du kannst sie in den Einstellungen ausschalten: ${link}`, footerLead: 'Du erhältst diese E-Mail, weil E-Mail-Benachrichtigungen eingeschaltet sind.', footerLink: 'In den Einstellungen ändern',
    reminderOverdue: (title, due) => `Der Wissenseintrag „${title}“ ist überfällig zur Überprüfung${due ? ` (${due})` : ''}`, reminderDue: (title, due) => `Der Wissenseintrag „${title}“ ist zur Überprüfung fällig${due ? ` (${due})` : ''}`,
  },
  es: {
    updates: (n) => `${n} ${n === 1 ? 'novedad' : 'novedades'}`, there: '', hi: (name) => (name ? `Hola ${name},` : 'Hola,'),
    subject: (n, ws) => `AVEN: ${n} ${n === 1 ? 'novedad' : 'novedades'}${ws ? ` en ${ws}` : ''}`,
    textIntro: (n) => `Tienes ${n} ${n === 1 ? 'novedad' : 'novedades'} en AVEN:`, htmlIntro: (n) => `tienes ${n} ${n === 1 ? 'novedad' : 'novedades'}.`,
    more: (extra) => `…y ${extra} más en tu bandeja de entrada.`, moreWithLink: (extra, link) => `…y ${extra} más en tu bandeja de entrada: ${link}`,
    openInbox: 'Abrir tu bandeja de entrada', openInboxWithLink: (link) => `Abrir tu bandeja de entrada: ${link}`,
    footerText: (link) => `Recibes este correo porque las notificaciones por correo están activadas. Puedes desactivarlas en Ajustes: ${link}`, footerLead: 'Recibes este correo porque las notificaciones por correo están activadas.', footerLink: 'Cambiar en Ajustes',
    reminderOverdue: (title, due) => `El elemento de conocimiento «${title}» tiene la revisión atrasada${due ? ` (${due})` : ''}`, reminderDue: (title, due) => `El elemento de conocimiento «${title}» debe revisarse${due ? ` (${due})` : ''}`,
  },
  fr: {
    updates: (n) => `${n} ${n === 1 ? 'nouveauté' : 'nouveautés'}`, there: '', hi: (name) => (name ? `Bonjour ${name},` : 'Bonjour,'),
    subject: (n, ws) => `AVEN : ${n} ${n === 1 ? 'nouveauté' : 'nouveautés'}${ws ? ` dans ${ws}` : ''}`,
    textIntro: (n) => `Vous avez ${n} ${n === 1 ? 'nouveauté' : 'nouveautés'} dans AVEN :`, htmlIntro: (n) => `vous avez ${n} ${n === 1 ? 'nouveauté' : 'nouveautés'}.`,
    more: (extra) => `…et ${extra} de plus dans votre boîte de réception.`, moreWithLink: (extra, link) => `…et ${extra} de plus dans votre boîte de réception : ${link}`,
    openInbox: 'Ouvrir votre boîte de réception', openInboxWithLink: (link) => `Ouvrir votre boîte de réception : ${link}`,
    footerText: (link) => `Vous recevez ce message car les notifications par e-mail sont activées. Vous pouvez les désactiver dans les Paramètres : ${link}`, footerLead: 'Vous recevez ce message car les notifications par e-mail sont activées.', footerLink: 'Modifier dans les Paramètres',
    reminderOverdue: (title, due) => `L’élément de connaissance « ${title} » est en retard de révision${due ? ` (${due})` : ''}`, reminderDue: (title, due) => `L’élément de connaissance « ${title} » doit être révisé${due ? ` (${due})` : ''}`,
  },
};

export const serverText = (language: string | null | undefined): Words => words[serverLanguage(language)];
export const serverTextLanguages = Object.keys(words) as ServerLanguage[];
