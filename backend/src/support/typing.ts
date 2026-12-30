/** How long "is typing" lasts after the last keystroke the person's browser reported. */
export const TYPING_SECONDS = 6;

/** Typing is per ticket: the team sees it in the ticket that is open. */
export const typingKey = (ticketId: string) => `support:typing:${ticketId}`;
