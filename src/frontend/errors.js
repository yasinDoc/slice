// Forge wraps resolver errors as "There was an error invoking the function - <message>".
// Show staff only the message Slice wrote.
export const errorText = (e) => String(e?.message || e).replace('There was an error invoking the function - ', '');
