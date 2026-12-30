/** Every email the app sends: its file in `templates/`, subject, inbox preview line and the values it needs. */
export interface EmailTemplates {
  'verify-email': { email: string; url: string; expiresIn: string };
  welcome: { url: string };
  'password-reset': { email: string; url: string; expiresIn: string };
  'password-changed': { email: string; url: string };
  /** For a new admin: the link that lets them choose a password. */
  'admin-invite': { name: string; url: string; expiresIn: string };
  /** For a trader: the team answered their feedback. Says nothing of what was written. */
  'feedback-reply': { name: string; url: string };
  /** For a trader: the team replied to their support ticket. Says nothing of what was written. */
  'team-reply': { name: string; url: string };
  /** For an admin who asked to reset their password. */
  'admin-password-reset': { name: string; url: string; expiresIn: string };
  /** For the team: a trader opened a support ticket or wrote in one. */
  'team-chat': { from: string; message: string };
  /** For the team: a trader sent feedback. `tool` and `rating` are empty when not given. */
  'team-feedback': { from: string; kind: string; tool: string; rating: string; message: string };
  /** For the team: someone finished the survey. `answers` is one "question: answer" per line. */
  'team-survey': { answers: string };
}

export type EmailTemplateName = keyof EmailTemplates;

export const EMAIL_TEMPLATE_META: Record<EmailTemplateName, { subject: string; preheader: string }> = {
  'verify-email': {
    subject: 'Confirm your email for Vireo Trading',
    preheader: 'One click to confirm your email address.',
  },
  welcome: {
    subject: 'Welcome to Vireo Trading',
    preheader: 'Your email is confirmed and your account is ready.',
  },
  'password-reset': {
    subject: 'Reset your Vireo Trading password',
    preheader: 'Use this link to choose a new password.',
  },
  'password-changed': {
    subject: 'Your Vireo Trading password was changed',
    preheader: "If this wasn't you, reset your password right away.",
  },
  'admin-invite': { subject: 'You have been invited to the Vireo admin dashboard', preheader: 'Create a password to get started.' },
  'feedback-reply': { subject: 'The Vireo team answered your feedback', preheader: 'Thank you for telling us. Open your Support page to read it.' },
  'team-reply': { subject: 'The Vireo team replied to you', preheader: 'Open your support ticket to read the reply.' },
  'admin-password-reset': { subject: 'Reset your Vireo admin password', preheader: 'Use this link to choose a new password.' },
  'team-chat': { subject: 'New message from a trader', preheader: 'Someone opened a support ticket or wrote in one.' },
  'team-feedback': { subject: 'New feedback from a trader', preheader: 'Someone sent the team feedback.' },
  'team-survey': { subject: 'A trader finished the survey', preheader: 'New survey answers have come in.' },
};

/** "1 hour", "45 minutes": how long a link lives, for the email text. */
export function describeDuration(milliseconds: number): string {
  const minutes = Math.max(Math.round(milliseconds / 60_000), 1);
  if (minutes >= 60) {
    const hours = Math.round(minutes / 60);
    return hours === 1 ? '1 hour' : `${hours} hours`;
  }
  return minutes === 1 ? '1 minute' : `${minutes} minutes`;
}
