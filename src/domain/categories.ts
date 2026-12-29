export const CATEGORIES = [
  'golocinas',
  'ropa',
  'libros/papelería',
  'belleza',
  'regalos',
  'otros',
] as const;

export type Category = typeof CATEGORIES[number];

export function isCategory(value: unknown): value is Category {
  return typeof value === 'string' && (CATEGORIES as readonly string[]).includes(value);
}

export function normalizeCategory(value: unknown): Category {
  if (typeof value !== 'string' || value.trim() === '') {
    return 'otros';
  }
  if (isCategory(value)) {
    return value;
  }
  return value as Category;
}
