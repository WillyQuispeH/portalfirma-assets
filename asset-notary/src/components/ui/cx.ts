/** une clases y descarta las vacías */
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
