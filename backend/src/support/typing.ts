/** How long "is typing" lasts after the last keystroke the person's browser reported. */
export const TYPING_SECONDS = 6;

export const typingKey = (userId: string) => `support:typing:${userId}`;
