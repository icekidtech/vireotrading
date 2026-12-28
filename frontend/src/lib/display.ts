/** What to call a person on screen: their name, or their address if they have not given one. */
export const displayName = (user: { name: string | null; email: string }): string => user.name ?? user.email;

/** The letter in their round picture: the first letter of their name, or of their address. */
export const initialOf = (user: { name: string | null; email: string }): string => Array.from(displayName(user).trim())[0]?.toLocaleUpperCase() ?? "?";
